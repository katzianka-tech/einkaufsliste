// Zerlegt beliebig formatierten Text in Einkaufsposten.
// Reine Funktionen ohne DOM, damit sie im Browser und in Node-Tests gleich laufen.
//
// Ein Posten: { name, amount, unit, note, category, done }
//   amount: Text, z. B. "2", "1,5", "2-3", "ein paar" oder "" (keine Menge)
//   done:   true, wenn der Posten in der Quelle schon abgehakt war ([x], ✅, ~~durchgestrichen~~)

import { categorize } from './categories.js';

// ---------- Einheiten ----------
// Schlüssel: angezeigte Schreibweise. Werte: erkannte Varianten (klein, ohne Punkt).
const UNIT_ALIASES = {
  g: ['g', 'gr', 'gramm', 'grams', 'gram'],
  kg: ['kg', 'kilo', 'kilogramm', 'kilos'],
  mg: ['mg'],
  l: ['l', 'ltr', 'liter', 'litre', 'liters'],
  ml: ['ml', 'milliliter'],
  cl: ['cl'],
  dl: ['dl', 'deziliter'],
  EL: ['el', 'essl', 'esslöffel', 'tbsp', 'tablespoon', 'tablespoons'],
  TL: ['tl', 'teel', 'teelöffel', 'tsp', 'teaspoon', 'teaspoons'],
  Msp: ['msp', 'messerspitze', 'messerspitzen'],
  Prise: ['prise', 'prisen', 'pinch'],
  Pck: ['pck', 'pkg', 'pk', 'pack', 'packung', 'packungen', 'päckchen', 'päckli', 'pckg', 'packs', 'package'],
  Bund: ['bund', 'bd', 'bunch'],
  Dose: ['dose', 'dosen', 'ds', 'can', 'cans'],
  Becher: ['becher', 'be'],
  Glas: ['glas', 'gläser', 'gl', 'jar', 'jars'],
  Flasche: ['flasche', 'flaschen', 'fl', 'bottle', 'bottles'],
  Stk: ['stk', 'st', 'stück', 'stck', 'pcs', 'pc', 'piece', 'pieces'],
  Scheibe: ['scheibe', 'scheiben', 'slice', 'slices'],
  Zehe: ['zehe', 'zehen', 'clove', 'cloves'],
  Kopf: ['kopf', 'köpfe'],
  Tüte: ['tüte', 'tüten'],
  Beutel: ['beutel', 'btl'],
  Netz: ['netz', 'netze'],
  Schale: ['schale', 'schalen', 'schälchen'],
  Tasse: ['tasse', 'tassen', 'cup', 'cups'],
  Rolle: ['rolle', 'rollen', 'roll', 'rolls'],
  Tafel: ['tafel', 'tafeln'],
  Karton: ['karton', 'kartons'],
  Kiste: ['kiste', 'kisten', 'harass'],
  Sack: ['sack', 'säcke'],
  Stange: ['stange', 'stangen', 'stängel', 'stalk', 'stalks'],
  Würfel: ['würfel'],
  Zweig: ['zweig', 'zweige', 'sprig', 'sprigs'],
  Blatt: ['blatt', 'blätter'],
  Handvoll: ['handvoll', 'handful'],
  Spritzer: ['spritzer', 'schuss', 'dash'],
  Stängel: ['stiel', 'stiele'],
  oz: ['oz', 'ounce', 'ounces'],
  lb: ['lb', 'lbs', 'pound', 'pounds'],
};
const UNIT_LOOKUP = new Map();
for (const [canon, aliases] of Object.entries(UNIT_ALIASES)) {
  for (const a of aliases) UNIT_LOOKUP.set(a, canon);
}

// Masseinheiten werden vereinheitlicht ("Gramm" → "g"), Zähl-Einheiten bleiben wie geschrieben ("Flaschen").
const METRIC = new Set(['g', 'kg', 'mg', 'l', 'ml', 'cl', 'dl', 'EL', 'TL', 'oz', 'lb']);
function displayUnit(word) {
  const canon = normalizeUnit(word);
  if (!canon) return '';
  return METRIC.has(canon) ? canon : word;
}

/** Gibt die einheitliche Schreibweise einer Einheit zurück oder '' wenn unbekannt. */
export function normalizeUnit(word) {
  if (!word) return '';
  return UNIT_LOOKUP.get(word.toLowerCase().replace(/\.$/, '')) || '';
}

// ---------- Mengen ----------
const FRACTIONS = { '½': 0.5, '¼': 0.25, '¾': 0.75, '⅓': 1 / 3, '⅔': 2 / 3, '⅛': 0.125 };
const NUMBER_WORDS = {
  ein: 1, eine: 1, einen: 1, einer: 1, eins: 1, zwei: 2, drei: 3, vier: 4, fünf: 5, sechs: 6,
  sieben: 7, acht: 8, neun: 9, zehn: 10, elf: 11, zwölf: 12, halbe: 0.5, halber: 0.5, halbes: 0.5,
  one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, dozen: 12, dutzend: 12,
};
const VAGUE = ['ein paar', 'einige', 'etwas', 'wenig', 'viel', 'some', 'a few', 'n. b.', 'nach belieben'];

// Eine Zahl: 2 | 1,5 | 1.5 | 1/2 | 1 1/2 | ½ | 1½
const NUM = String.raw`(?:\d+\s+\d+\/\d+|\d+\/\d+|\d+(?:[.,]\d+)?[½¼¾⅓⅔⅛]?|[½¼¾⅓⅔⅛])`;
// Eine Menge: Zahl oder Bereich (2-3, 2 bis 3)
const AMOUNT = String.raw`${NUM}(?:\s*(?:-|–|bis)\s*${NUM})?`;
const UNIT_WORD = String.raw`[A-Za-zÄÖÜäöüß]+\.?`;

/** Wandelt einen Mengentext in eine Zahl um. Bereiche, Wörter wie "ein paar" usw. ergeben NaN. */
export function amountToNumber(text) {
  if (text == null) return NaN;
  const t = String(text).trim().toLowerCase();
  if (!t) return NaN;
  if (t in NUMBER_WORDS) return NUMBER_WORDS[t];
  let m = t.match(/^(\d+)\s+(\d+)\/(\d+)$/);
  if (m) return +m[1] + +m[2] / +m[3];
  m = t.match(/^(\d+)\/(\d+)$/);
  if (m) return +m[2] ? +m[1] / +m[2] : NaN;
  m = t.match(/^(\d+(?:[.,]\d+)?)?([½¼¾⅓⅔⅛])?$/);
  if (m && (m[1] || m[2])) return (m[1] ? parseFloat(m[1].replace(',', '.')) : 0) + (m[2] ? FRACTIONS[m[2]] : 0);
  return NaN;
}

/** Zahl als deutsch formatierter Text: 1.5 → "1,5", 0.3333 → "0,33". */
export function formatNumber(n) {
  const r = Math.round(n * 100) / 100;
  return String(r).replace('.', ',');
}

/** Vereinheitlicht einen Mengentext: "1.5" → "1,5", "1/2" → "0,5", "2 bis 3" → "2-3". */
function normalizeAmount(text) {
  const t = text.trim().replace(/\s*(?:–|bis)\s*/g, '-').replace(/\s*-\s*/g, '-');
  if (t.includes('-')) {
    return t.split('-').map((p) => {
      const n = amountToNumber(p);
      return Number.isNaN(n) ? p : formatNumber(n);
    }).join('-');
  }
  const n = amountToNumber(t);
  return Number.isNaN(n) ? t : formatNumber(n);
}

/** Multipliziert eine Menge, z. B. für Rezepte mit anderer Portionenzahl. "2-3" × 2 → "4-6". */
export function scaleAmount(amount, factor) {
  if (!amount || factor === 1) return amount;
  const parts = String(amount).split('-');
  const nums = parts.map(amountToNumber);
  if (nums.some(Number.isNaN)) return amount;
  return nums.map((n) => formatNumber(n * factor)).join('-');
}

// ---------- Zeilen säubern ----------
const INVISIBLE = /[​-‏‪-‮⁠﻿]/g;
// WhatsApp-Export: "[13.12.26, 14:03:22] Anna: Milch" oder "13.12.26, 14:03 - Anna: Milch" oder "12/13/26, 2:03 PM - Anna: Milch"
const WHATSAPP_PREFIX = /^\[?\d{1,4}[./-]\d{1,2}[./-]\d{1,4},?\s+\d{1,2}:\d{2}(?::\d{2})?(?:\s?[AaPp]\.?[Mm]\.?)?\]?\s*(?:[-–]\s*)?[^:\n]{1,50}?:\s+/;
const SYSTEM_LINES = [
  /medien ausgeschlossen/i, /media omitted/i, /nachricht wurde gelöscht/i, /message was deleted/i,
  /ende-zu-ende-verschlüsselt/i, /end-to-end encrypted/i, /^<.*>$/, /bild weggelassen/i, /image omitted/i,
];
// Aufzählungszeichen und Kästchen am Zeilenanfang
const BULLET = /^(?:[-–—*•·○●◦▪▫■□►▸➤→+>]|\d{1,3}[.)]\s|\(\d{1,3}\)|[a-z]\)\s)\s*/;
const BOX_OPEN = /^(?:\[\s?\]|☐|⬜|◻️?|🔲|⭕)\s*/;
const BOX_DONE = /^(?:\[[xX✓✔]\]|☑️?|☒|✅|✔️?|✓|☑)\s*/;

// Zeilen, die keine Artikel sind (Überschriften der ganzen Liste)
const TITLE_WORDS = /^(?:einkaufs?liste|einkaufszettel|einkauf(?:en)?|liste|zutaten(?:liste)?|ingredients|shopping ?list|groceries|todo|to do|bitte kaufen|bitte mitbringen|noch kaufen|nicht vergessen)\b[\s:!.]*$/i;
// Ab diesen Überschriften folgt in Rezepten die Anleitung, nicht mehr die Zutaten
const STOP_HEADERS = /^(?:zubereitung|anleitung|so geht'?s|so wird'?s gemacht|arbeitsschritte|instructions|method|directions|preparation|schritt 1)\b/i;
// Hinweis zur Portionenzahl in Rezepten
const SERVINGS = /^(?:für|zutaten für|for|serves|portionen:?)\s*(\d+)\s*(?:personen|portionen|pers\.?|people|servings|stück|stk)?\b[\s:)]*$/i;

const CAP_UNIT_WORDS = new Set(['Type', 'Typ', 'Nr', 'Nr.', 'No', 'No.', 'Gr', 'Gr.', 'Grösse', 'Größe', 'Size']);

function cleanLine(raw) {
  let line = raw.replace(INVISIBLE, '').replace(/\t/g, ' ').trim();
  line = line.replace(WHATSAPP_PREFIX, '');
  // Markdown: **fett**, __fett__
  line = line.replace(/\*\*(.+?)\*\*/g, '$1').replace(/__(.+?)__/g, '$1');
  return line.trim();
}

/** Zerlegt eine Zeile wie "Milch, Eier, Brot" in mehrere Teile. Kommas zwischen Ziffern (1,5) bleiben. */
function splitLine(line) {
  const parts = line
    .split(/;|\s\|\s|,(?!\d)|(?<!\d),/)
    .map((p) => p.trim())
    .filter(Boolean);
  // "1 Zwiebel, gewürfelt": kleingeschriebener Zusatz nach einer Zutat mit Menge ist eine Notiz.
  // Bei "milch, eier, brot" (ohne Mengen) wird dagegen getrennt.
  const out = [];
  for (const p of parts) {
    const prev = out[out.length - 1];
    const isLowerAddon = prev && !/\d/.test(p) && (
      NOTE_WORDS.test(p) || (/^[a-zäöü]/.test(p) && /^[\d½¼¾⅓⅔⅛]/.test(prev.text) && /[A-ZÄÖÜ]/.test(prev.text))
    );
    if (isLowerAddon) prev.notes.push(p);
    else out.push({ text: p, notes: [] });
  }
  return out;
}

const NOTE_WORDS = /^(?:optional|nach belieben|nach geschmack|zum \w+|für \w+|fein|grob|frisch|gehackt|gewürfelt|gerieben|geschält|zimmerwarm|weich|kalt|in \w+ geschnitten)\b/i;

function capitalize(s) {
  return s ? s.charAt(0).toUpperCase() + s.slice(1) : s;
}

const LEADING = new RegExp(String.raw`^(?:ca\.?|circa|etwa|ungefähr|approx\.?|about)?\s*(${AMOUNT})(?![.,]?\d|\s*%)\s*(?:([x×])(?![A-Za-zÄÖÜäöüß])\s*|(${UNIT_WORD})(?=\s|$)\s*)?(.*)$`, 'i');
const TRAILING = new RegExp(String.raw`^(.*?)(?:\s*[:=–-]\s*|\s+)(?:ca\.?\s*)?(?:([x×])\s*)?(${AMOUNT})\s*(?:([x×])|(${UNIT_WORD}))?$`, 'i');

/** Liest Menge, Einheit und Name aus einem einzelnen Eintrag. */
export function parseItem(text) {
  let rest = text.trim();
  const notes = [];

  // Klammern: "(laktosefrei)" wird Notiz, "(2)" oder "(500 g)" wird Menge
  let parenAmount = null;
  rest = rest.replace(/\s*\(([^()]*)\)\s*/g, (_, inner) => {
    const m = inner.trim().match(new RegExp(String.raw`^(?:ca\.?\s*)?(${AMOUNT})\s*(?:[x×]|(${UNIT_WORD}))?$`, 'i'));
    if (m && !parenAmount && (!m[2] || normalizeUnit(m[2]))) {
      parenAmount = { amount: normalizeAmount(m[1]), unit: displayUnit(m[2]) };
    } else if (inner.trim()) {
      notes.push(inner.trim());
    }
    return ' ';
  }).trim();

  let amount = '';
  let unit = '';
  let name = rest;

  const vague = VAGUE.find((v) => rest.toLowerCase().startsWith(v + ' '));
  const wordNum = rest.match(/^([A-Za-zäöüß]+)\s+(.+)$/);
  const lead = rest.match(LEADING);

  if (vague) {
    amount = vague;
    name = rest.slice(vague.length).trim();
  } else if (lead && lead[4] !== undefined && (lead[4].trim() || lead[3])) {
    const [, amt, times, unitWord, after] = lead;
    const u = unitWord ? normalizeUnit(unitWord) : '';
    if (unitWord && !u) {
      // "2 grosse Zwiebeln": Wort nach der Zahl ist keine Einheit, sondern Teil des Namens
      amount = normalizeAmount(amt);
      name = `${unitWord} ${after}`.trim();
    } else if (u && !after.trim()) {
      // "2 Dosen" ohne weiteren Namen: Einheitswort ist der Name
      amount = normalizeAmount(amt);
      name = unitWord.replace(/\.$/, '');
    } else {
      amount = normalizeAmount(amt);
      unit = displayUnit(unitWord);
      name = after.trim();
    }
    void times;
  } else if (wordNum && wordNum[1].toLowerCase() in NUMBER_WORDS && wordNum[2].length > 1) {
    const n = NUMBER_WORDS[wordNum[1].toLowerCase()];
    const after = wordNum[2];
    const um = after.match(/^([A-Za-zÄÖÜäöüß]+\.?)\s+(.+)$/);
    amount = formatNumber(n);
    if (um && normalizeUnit(um[1])) {
      unit = displayUnit(um[1]);
      name = um[2];
    } else {
      name = after;
    }
  } else {
    const trail = rest.match(TRAILING);
    if (trail && trail[1].trim()) {
      const [, before, timesA, amt, timesB, unitWord] = trail;
      const lastWord = before.trim().split(/\s+/).pop();
      const u = unitWord ? normalizeUnit(unitWord) : '';
      void timesA; void timesB;
      if (!CAP_UNIT_WORDS.has(lastWord) && (!unitWord || u)) {
        amount = normalizeAmount(amt);
        unit = displayUnit(unitWord);
        name = before.trim();
      }
    }
  }

  if (!amount && parenAmount) {
    amount = parenAmount.amount;
    unit = parenAmount.unit;
  } else if (parenAmount) {
    notes.push(parenAmount.unit ? `${parenAmount.amount} ${parenAmount.unit}` : parenAmount.amount);
  }

  // "Milch: laktosefrei" → Name "Milch", Notiz "laktosefrei"
  const colon = name.match(/^([^:]+):\s*(.+)$/);
  if (colon) {
    name = colon[1];
    notes.unshift(colon[2]);
  }

  name = name.replace(/^(?:von|vom|of)\s+/i, '').replace(/[\s,.;:–-]+$/, '').replace(/^[\s,.;:–-]+/, '').replace(/\s{2,}/g, ' ').trim();
  return { name: capitalize(name), amount, unit, note: notes.join(', ') };
}

const URL_RE = /https?:\/\/[^\s<>"']+/gi;

/**
 * Hauptfunktion: nimmt beliebigen Text und liefert
 * { items: [...], urls: [...], servings: Zahl|null }
 */
export function parseText(input) {
  const result = { items: [], urls: [], servings: null };
  if (!input) return result;

  const text = String(input).replace(/\r\n?/g, '\n');
  let section = '';
  let stopped = false;

  for (const raw of text.split('\n')) {
    let line = cleanLine(raw);
    if (!line) continue;

    // Links merken und aus der Zeile entfernen
    const urls = line.match(URL_RE);
    if (urls) {
      for (const u of urls) if (!result.urls.includes(u)) result.urls.push(u.replace(/[).,]+$/, ''));
      line = line.replace(URL_RE, '').trim();
      if (!line) continue;
    }
    if (SYSTEM_LINES.some((re) => re.test(line))) continue;
    // Nur Hashtags oder Erwähnungen ("#pasta #herbst", "@kochen_mit_lea")
    if (line.split(/\s+/).every((w) => /^[#@]/.test(w))) continue;

    // Markdown-Überschrift oder "Obst:" als Abschnitt
    const md = line.match(/^#{1,6}\s*(.+)$/);
    const headerText = md ? md[1] : (/^[^\d:]{2,40}:$/.test(line) && line.split(/\s+/).length <= 4 ? line.slice(0, -1) : null);
    if (headerText) {
      if (STOP_HEADERS.test(headerText)) { stopped = true; continue; }
      if (stopped && /zutat|ingredient|für den|für die|for the/i.test(headerText)) stopped = false;
      const sv = headerText.match(/(\d+)\s*(?:personen|portionen|people|servings)/i);
      if (sv && !result.servings) result.servings = +sv[1];
      section = TITLE_WORDS.test(headerText) ? '' : headerText.trim();
      continue;
    }
    if (STOP_HEADERS.test(line) && line.split(/\s+/).length <= 4) { stopped = true; continue; }
    if (stopped) continue;

    const sv = line.match(SERVINGS);
    if (sv) { if (!result.servings) result.servings = +sv[1]; continue; }
    if (TITLE_WORDS.test(line)) continue;

    // Fliesstext (z. B. Anleitung ohne Überschrift) überspringen
    const words = line.split(/\s+/).length;
    if (words > 10 && /[.!?]$/.test(line)) continue;

    let done = false;
    let rest = line;
    for (let i = 0; i < 3; i++) {
      const before = rest;
      if (BOX_DONE.test(rest)) { done = true; rest = rest.replace(BOX_DONE, ''); }
      rest = rest.replace(BOX_OPEN, '').replace(BULLET, '');
      if (rest === before) break;
    }
    const strike = rest.match(/^~~(.+)~~$/);
    if (strike) { done = true; rest = strike[1]; }
    rest = rest.trim();
    if (!rest || /^[\p{P}\p{S}\s]+$/u.test(rest)) continue;

    for (const part of splitLine(rest)) {
      const item = parseItem(part.text);
      if (!item.name || !/[\p{L}\p{N}]/u.test(item.name)) continue;
      if (part.notes.length) item.note = [item.note, ...part.notes].filter(Boolean).join(', ');
      item.category = categorize(item.name) || categorize(section) || '';
      item.done = done;
      result.items.push(item);
    }
  }
  return result;
}

// ---------- Texterkennung (Screenshots) ----------
// Bedienelemente von Instagram, TikTok, Facebook usw., die auf Screenshots mitgelesen werden
const SOCIAL_UI = [
  /^gefällt\b/i, /\bgefällt .*mal\b/i, /^\d[\d.,' ]*\s*(?:likes?|mal gefällt|kommentare?|comments?|aufrufe|views)\b/i,
  /kommentare? (?:ansehen|anzeigen)/i, /view all .*comments/i, /^antworten$/i, /^reply$/i,
  /übersetzung anzeigen/i, /see translation/i, /^(?:mehr|more|\.\.\. ?mehr|mehr anzeigen|weniger)$/i,
  /^vor \d+\s*(?:sek|min|std|stunden?|tag(?:en)?|wochen?|monat(?:en)?|jahr(?:en)?)/i, /^\d+\s*(?:min|h|d|w)\.?$/i,
  /\b(?:folgen|follow|gesponsert|sponsored|originalton|original audio|audio)\b/i,
];

/**
 * Säubert Text aus der Texterkennung, bevor er an parseText geht:
 * entfernt Bedienelemente, Benutzernamen und Fliesstext und korrigiert typische Lesefehler.
 */
export function cleanOcrText(text) {
  const out = [];
  for (let line of String(text || '').replace(/\r\n?/g, '\n').split('\n')) {
    line = line.replace(/[|¦]/g, ' ').replace(/\s{2,}/g, ' ').trim();
    if (!line) continue;
    // Aufzählungspunkte werden oft als "*", "e", "o", "°", "»" gelesen
    line = line.replace(/^(?:[*•·°»«>~=+]|[eoa©®](?=\s+[\d½¼¾A-ZÄÖÜa-zäöü]))\s+/, '- ');
    // Häufige Lesefehler
    line = line
      .replace(/\b(?:fiir|fur|flr|fiur|fÜr)\b/g, 'für')
      .replace(/(\d)\s?[lI](?=\d)/g, '$11') // "1l0 g" → "110 g"
      .replace(/\b(\d+)[oO](?=\s|g\b|ml\b|$)/g, '$10') // "10O g" → "100 g"
      .replace(/(^|[\s-])[°*•·eEo]?Y[%z](?=\s)/g, '$1½') // "½" wird oft als "Y%" gelesen
      .replace(/\bT[Il1|]L\b/g, 'TL').replace(/\bE[Il1|]L\b/g, 'EL')
      .replace(/(\d)\s?(?:di|Di|DI|dI|d1)\b/g, '$1 dl')
      .replace(/(\d)\s?m1\b/g, '$1 ml')
      .replace(/(\d) 9 (?=[A-ZÄÖÜ])/g, '$1 g '); // "250 9 Spaghetti" → "250 g Spaghetti"
    const words = line.split(/\s+/);
    const letters = (line.match(/\p{L}/gu) || []).length;
    if (letters < 2) continue; // Symbole, Symbolleisten ("♡ 💬 ➤", "OP® >")
    if (letters / line.replace(/\s/g, '').length < 0.5 && !/\d/.test(line)) continue;
    if (line.length <= 5 && /[^\p{L}\p{N}\s.,-]/u.test(line)) continue; // Reste von Symbolen ("OCI>")
    if (/^\p{Lu}{5,}$/u.test(line)) continue; // Titel in Grossbuchstaben ("SHAKSHUKA")
    if (SOCIAL_UI.some((re) => re.test(line))) continue;
    // Zeile beginnt mit einem Benutzernamen (enthält _ oder .), z. B. "kochen_mit_lea Cremige Pasta"
    if (/^[a-z0-9]+[._][a-z0-9._]+$/i.test(words[0]) && !/^\d+[.,]\d+$/.test(words[0])) continue;
    // Fliesstext: lange Zeilen ohne Menge vorne, Satzgrenzen mitten in der Zeile, einzelne Satzenden
    const startsWithAmount = /^(?:-\s*)?[\d½¼¾⅓]/.test(line);
    if (!startsWithAmount && words.length >= 7) continue;
    if (!startsWithAmount && /[a-zäöü]{2}[.!?]\s+[A-ZÄÖÜ]/.test(line)) continue;
    if (words.length === 1 && /[.!?]$/.test(line)) continue;
    out.push(line);
  }
  return out.join('\n');
}

/** Formatiert einen Posten als eine Zeile Text, z. B. "500 g Mehl (Type 405)". Gegenstück zu parseItem. */
export function formatItem(item) {
  const head = [item.amount, item.unit, item.name].filter(Boolean).join(' ');
  return item.note ? `${head} (${item.note})` : head;
}
