// Führt importierte Posten mit der bestehenden Liste zusammen:
// "2 Milch" + "1 Milch" ergibt "3 Milch" statt zwei Einträge.

import { amountToNumber, formatNumber, normalizeUnit } from './parse.js';

const unitKey = (u) => normalizeUnit(u) || String(u || '').toLowerCase();

/** Vergleichsschlüssel für Namen: Gross/klein, Umlaute-Varianten und einfache Mehrzahl ignorieren. */
export function nameKey(name) {
  let k = String(name || '').toLowerCase().normalize('NFC')
    .replace(/ä/g, 'a').replace(/ö/g, 'o').replace(/ü/g, 'u').replace(/ß/g, 'ss')
    .replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
  // Einfache Mehrzahl: Tomaten/Tomate, Eier bleibt Eier (zu kurz für sichere Regeln)
  k = k.split(' ').map((w) => (w.length > 4 ? w.replace(/(?:en|n|e|s)$/, '') : w)).join(' ');
  return k;
}

// Umrechnung, damit 500 g + 1 kg zusammengezählt werden kann
const BASE = { g: ['g', 1], kg: ['g', 1000], mg: ['g', 0.001], ml: ['ml', 1], cl: ['ml', 10], dl: ['ml', 100], l: ['ml', 1000] };

function addAmounts(a, b) {
  // "Milch" + "2 l Milch": die Angabe mit Menge gilt
  if (!a.amount) return { amount: b.amount, unit: b.unit || '' };
  if (!b.amount) return { amount: a.amount, unit: a.unit || '' };
  const na = amountToNumber(a.amount);
  const nb = amountToNumber(b.amount);
  if (Number.isNaN(na) || Number.isNaN(nb)) return null;
  const ua = unitKey(a.unit);
  const ub = unitKey(b.unit);
  if (ua === ub) {
    // Bei Zähl-Einheiten die Mehrzahl übernehmen, falls vorhanden ("1 Dose" + "2 Dosen" = "3 Dosen")
    const unit = (b.unit || '').length > (a.unit || '').length ? b.unit : a.unit;
    return { amount: formatNumber(na + nb), unit: unit || '' };
  }
  const ba = BASE[ua];
  const bb = BASE[ub];
  if (ba && bb && ba[0] === bb[0]) {
    const total = na * ba[1] + nb * bb[1];
    // Grössere Einheit verwenden, wenn eine der beiden sie hatte (1 kg + 500 g = 1,5 kg)
    const big = ba[1] >= bb[1] ? ua : ub;
    return { amount: formatNumber(total / BASE[big][1]), unit: big };
  }
  return null;
}

/**
 * Plant das Zusammenführen.
 * existing: Posten der Liste (mit id), incoming: neue Posten ohne id.
 * Ergebnis: { add: [neue Posten], update: [{ id, patch }] }
 * Abgehakte Posten der Liste werden nicht erweitert, sondern der neue Posten kommt neu dazu.
 */
export function planMerge(existing, incoming) {
  const open = new Map();
  for (const it of existing) {
    if (!it.checked) open.set(nameKey(it.name), { ...it });
  }
  const add = [];
  const addIndex = new Map();
  const touched = new Map();

  for (const inc of incoming) {
    const key = nameKey(inc.name);
    const target = addIndex.has(key) ? add[addIndex.get(key)] : open.get(key);
    if (target) {
      // Beide ohne Menge: einfach doppelt, nichts zu tun
      if (!target.amount && !inc.amount) {
        if (inc.note && !String(target.note || '').includes(inc.note)) {
          target.note = [target.note, inc.note].filter(Boolean).join(', ');
          if (target.id) touched.set(target.id, target);
        }
        continue;
      }
      const sum = addAmounts(target, inc);
      if (sum) {
        target.amount = sum.amount;
        target.unit = sum.unit;
        if (inc.note && !String(target.note || '').includes(inc.note)) target.note = [target.note, inc.note].filter(Boolean).join(', ');
        if (target.id) touched.set(target.id, target);
        continue;
      }
      // Nicht addierbar (z. B. "1 Bund" und "200 g"): als zweiten Posten aufnehmen
    }
    const copy = { ...inc };
    addIndex.set(key, add.length);
    add.push(copy);
  }

  const update = [...touched.values()].map((t) => ({
    id: t.id,
    patch: { amount: t.amount || '', unit: t.unit || '', note: t.note || '' },
  }));
  return { add, update };
}
