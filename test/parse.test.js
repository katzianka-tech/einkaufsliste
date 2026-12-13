import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseText, parseItem, scaleAmount, amountToNumber, formatItem } from '../js/parse.js';
import { categorize } from '../js/categories.js';

const pick = (items) => items.map((i) => [i.amount, i.unit, i.name, i.note]);

test('WhatsApp-Export mit Zeitstempeln und Namen', () => {
  const r = parseText(`[13.12.26, 14:03:22] Anna: Kannst du noch mitbringen:
[13.12.26, 14:03:40] Anna: 2x Milch
[13.12.26, 14:03:41] Anna: Eier, Brot, 500g Mehl
13.12.26, 14:05 - Ben: Butter (laktosefrei)
12/13/26, 2:06 PM - Ben: Käse
‎<Medien ausgeschlossen>`);
  assert.deepEqual(pick(r.items), [
    ['2', '', 'Milch', ''],
    ['', '', 'Eier', ''],
    ['', '', 'Brot', ''],
    ['500', 'g', 'Mehl', ''],
    ['', '', 'Butter', 'laktosefrei'],
    ['', '', 'Käse', ''],
  ]);
});

test('Aufzählungen, Kästchen und abgehakte Einträge', () => {
  const r = parseText(`Einkaufsliste
- [ ] Tomaten 1kg
- [x] Bananen
☐ 1,5 l Milch
✅ Kaffee
* ~~Zucker~~
1. Mehl Type 405
2) Käse x2
• Wasser 6 Flaschen`);
  assert.deepEqual(r.items.map((i) => [i.name, i.done]), [
    ['Tomaten', false], ['Bananen', true], ['Milch', false], ['Kaffee', true], ['Zucker', true],
    ['Mehl Type 405', false], ['Käse', false], ['Wasser', false],
  ]);
  assert.deepEqual(pick(r.items).slice(0, 3), [['1', 'kg', 'Tomaten', ''], ['', '', 'Bananen', ''], ['1,5', 'l', 'Milch', '']]);
  assert.equal(r.items[5].amount, '', 'Type 405 ist keine Menge');
  assert.deepEqual(pick([r.items[7]]), [['6', 'Flaschen', 'Wasser', '']]);
});

test('Rezepttext: Portionen, Brüche, Bereiche, Notizen, Anleitung wird ignoriert', () => {
  const r = parseText(`Zutaten für 4 Personen
200 g Spaghetti
1 Zwiebel, fein gehackt
1 Dose Tomaten (400 g)
½ TL Salz
1 1/2 EL Olivenöl
2-3 Zweige Thymian
ca. 50 g Parmesan, gerieben
Salz, Pfeffer
Zubereitung:
Die Zwiebel fein hacken und in Olivenöl andünsten. Dann den Knoblauch dazugeben.
1 Prise Liebe
https://www.example.ch/rezept/123`);
  assert.equal(r.servings, 4);
  assert.deepEqual(r.urls, ['https://www.example.ch/rezept/123']);
  assert.deepEqual(pick(r.items), [
    ['200', 'g', 'Spaghetti', ''],
    ['1', '', 'Zwiebel', 'fein gehackt'],
    ['1', 'Dose', 'Tomaten', '400 g'],
    ['0,5', 'TL', 'Salz', ''],
    ['1,5', 'EL', 'Olivenöl', ''],
    ['2-3', 'Zweige', 'Thymian', ''],
    ['50', 'g', 'Parmesan', 'gerieben'],
    ['', '', 'Salz', ''],
    ['', '', 'Pfeffer', ''],
  ]);
});

test('Kleingeschriebene Komma-Liste wird getrennt, Dezimalkomma nicht', () => {
  assert.deepEqual(parseText('milch, eier, brot').items.map((i) => i.name), ['Milch', 'Eier', 'Brot']);
  assert.deepEqual(pick(parseText('1,5 l Milch; 2,5 kg Kartoffeln').items), [['1,5', 'l', 'Milch', ''], ['2,5', 'kg', 'Kartoffeln', '']]);
});

test('Abschnitte wie "Obst:" sind keine Artikel', () => {
  const r = parseText('Obst:\nÄpfel\n## Drogerie\nZahnpasta');
  assert.deepEqual(r.items.map((i) => [i.name, i.category]), [['Äpfel', 'Obst & Gemüse'], ['Zahnpasta', 'Drogerie']]);
});

test('Einzelne Einträge', () => {
  const cases = {
    '2x Milch': ['2', '', 'Milch'],
    '2 x Milch': ['2', '', 'Milch'],
    'Milch x2': ['2', '', 'Milch'],
    'Milch 2x': ['2', '', 'Milch'],
    'Milch (2)': ['2', '', 'Milch'],
    'Mehl 500g': ['500', 'g', 'Mehl'],
    'Milch - 2 Liter': ['2', 'l', 'Milch'],
    '500 Gramm Hackfleisch': ['500', 'g', 'Hackfleisch'],
    'eine Gurke': ['1', '', 'Gurke'],
    'zwei Pck. Butter': ['2', 'Pck.', 'Butter'],
    'ein paar Äpfel': ['ein paar', '', 'Äpfel'],
    '2 bis 3 Zwiebeln': ['2-3', '', 'Zwiebeln'],
    '1/2 Zitrone': ['0,5', '', 'Zitrone'],
    '1½ kg Kartoffeln': ['1,5', 'kg', 'Kartoffeln'],
    '3,5% Milch': ['', '', '3,5% Milch'],
    '2 Dosen': ['2', '', 'Dosen'],
    '2 grosse Zwiebeln': ['2', '', 'Grosse Zwiebeln'],
    'Rahm 2dl': ['2', 'dl', 'Rahm'],
  };
  for (const [input, [amount, unit, name]] of Object.entries(cases)) {
    const r = parseItem(input);
    assert.deepEqual([r.amount, r.unit, r.name], [amount, unit, name], input);
  }
});

test('formatItem und parseItem passen zusammen', () => {
  for (const s of ['500 g Mehl (Type 405)', '2 Milch', 'Brot', '1,5 l Milch (laktosefrei)']) {
    assert.equal(formatItem(parseItem(s)), s);
  }
});

test('Mengen umrechnen und skalieren', () => {
  assert.equal(amountToNumber('1 1/2'), 1.5);
  assert.equal(amountToNumber('¾'), 0.75);
  assert.ok(Number.isNaN(amountToNumber('2-3')));
  assert.equal(scaleAmount('200', 1.5), '300');
  assert.equal(scaleAmount('2-3', 2), '4-6');
  assert.equal(scaleAmount('0,5', 3), '1,5');
  assert.equal(scaleAmount('ein paar', 2), 'ein paar');
  assert.equal(scaleAmount('', 2), '');
});

test('Leere und unsinnige Eingaben', () => {
  assert.deepEqual(parseText('').items, []);
  assert.deepEqual(parseText('\n\n  - \n•\n---').items, []);
  assert.deepEqual(parseText(null).items, []);
});

test('Kategorien: Grundwort am Ende entscheidet', () => {
  assert.equal(categorize('Hafermilch'), 'Milch & Käse');
  assert.equal(categorize('Milchschokolade'), 'Süsses & Snacks');
  assert.equal(categorize('Orangensaft'), 'Getränke');
  assert.equal(categorize('Preiselbeeren'), 'Obst & Gemüse');
  assert.equal(categorize('Reis'), 'Vorrat');
  assert.equal(categorize('TK-Erbsen'), 'Tiefkühl');
  assert.equal(categorize('Eier'), 'Milch & Käse');
  assert.equal(categorize('Eisbergsalat'), 'Obst & Gemüse');
  assert.equal(categorize('Hackfleisch'), 'Fleisch & Fisch');
  assert.equal(categorize('Toilettenpapier'), 'Haushalt');
  assert.equal(categorize('Xylophon'), '');
});
