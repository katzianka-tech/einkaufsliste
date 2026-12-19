// Testfälle aus echter Texterkennung (Tesseract.js 7, Sprache "deu") auf nachgebauten Instagram-Screenshots.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { cleanOcrText, parseText, formatItem } from '../js/parse.js';

const fixture = (n) => readFileSync(new URL(`./fixtures/ocr-${n}.txt`, import.meta.url), 'utf8');
const KUERBISPASTA = [
  '250 g Spaghetti', '400 g Butternut-Kürbis', '1 Zwiebel', '2 Knoblauchzehen', '1,5 dl Rahm',
  '50 g Parmesan', '0,5 TL Muskatnuss', 'Salz', 'Pfeffer',
];

for (const mode of ['light', 'dark']) {
  test(`Instagram-Screenshot (${mode}): genau die Zutaten, Portionen erkannt, Störtext entfernt`, () => {
    const r = parseText(cleanOcrText(fixture(mode)));
    assert.deepEqual(r.items.map(formatItem), KUERBISPASTA);
    assert.equal(r.servings, 2);
  });
}

test('Text auf Foto: Titel weg, lesbare Zeilen bleiben', () => {
  const names = parseText(cleanOcrText(fixture('overlay'))).items.map((i) => i.name);
  assert.ok(!names.includes('SHAKSHUKA'));
  assert.ok(names.includes('Eier'));
});

test('Bedienelemente und Fliesstext werden entfernt', () => {
  const cleaned = cleanOcrText(`kochen_mit_lea · Folgen
♡ 💬 ➤
Gefällt 2.341 Mal
1.234 Likes
* 200 g Mehl
e 2 Eier
Den Teig gut kneten und eine Stunde ruhen lassen bis er aufgeht
mischen.
Alle 87 Kommentare ansehen
vor 2 Tagen · Übersetzung anzeigen
#backen #brot`);
  assert.deepEqual(parseText(cleaned).items.map(formatItem), ['200 g Mehl', '2 Eier']);
});

test('Typische Lesefehler', () => {
  assert.equal(cleanOcrText('e 1,5 di Rahm'), '- 1,5 dl Rahm');
  assert.equal(cleanOcrText('eY% TL Salz'), '½ TL Salz');
  assert.equal(cleanOcrText('* °Y% TIL Muskatnuss'), '- ½ TL Muskatnuss');
  assert.equal(cleanOcrText('- 2 EIL Öl'), '- 2 EL Öl');
  assert.equal(cleanOcrText('* 250 9 Spaghetti'), '- 250 g Spaghetti');
  assert.equal(cleanOcrText('Zutaten fiir 4 Personen'), 'Zutaten für 4 Personen');
  assert.equal(cleanOcrText('- 200 ml Milch'), '- 200 ml Milch', 'korrekter Text bleibt unverändert');
});
