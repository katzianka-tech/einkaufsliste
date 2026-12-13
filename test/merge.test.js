import { test } from 'node:test';
import assert from 'node:assert/strict';
import { planMerge, nameKey } from '../js/merge.js';

const item = (id, name, amount = '', unit = '', extra = {}) => ({ id, name, amount, unit, note: '', checked: false, ...extra });

test('Gleiche Artikel werden zusammengezählt', () => {
  const r = planMerge([item('a', 'Milch', '2')], [{ name: 'Milch', amount: '1', unit: '' }]);
  assert.deepEqual(r.add, []);
  assert.deepEqual(r.update, [{ id: 'a', patch: { amount: '3', unit: '', note: '' } }]);
});

test('Gramm und Kilogramm werden umgerechnet', () => {
  const r = planMerge([item('a', 'Mehl', '500', 'g')], [{ name: 'mehl', amount: '1', unit: 'kg' }]);
  assert.deepEqual(r.update[0].patch, { amount: '1,5', unit: 'kg', note: '' });
});

test('Zähleinheiten in verschiedenen Schreibweisen', () => {
  const r = planMerge([item('a', 'Tomaten', '1', 'Dose')], [{ name: 'Tomaten', amount: '2', unit: 'Dosen' }]);
  assert.deepEqual(r.update[0].patch, { amount: '3', unit: 'Dosen', note: '' });
});

test('Nicht addierbare Mengen ergeben einen zweiten Posten', () => {
  const r = planMerge([item('a', 'Petersilie', '1', 'Bund')], [{ name: 'Petersilie', amount: '20', unit: 'g' }]);
  assert.equal(r.add.length, 1);
  assert.equal(r.update.length, 0);
});

test('Abgehakte Posten werden nicht erweitert', () => {
  const r = planMerge([item('a', 'Milch', '2', '', { checked: true })], [{ name: 'Milch', amount: '1', unit: '' }]);
  assert.equal(r.add.length, 1);
});

test('Ohne Menge: Duplikat wird übersprungen, Menge gewinnt', () => {
  assert.deepEqual(planMerge([item('a', 'Brot')], [{ name: 'Brot', amount: '', unit: '' }]), { add: [], update: [] });
  const r = planMerge([item('a', 'Milch')], [{ name: 'Milch', amount: '2', unit: 'l' }]);
  assert.deepEqual(r.update[0].patch, { amount: '2', unit: 'l', note: '' });
});

test('Duplikate innerhalb eines Imports', () => {
  const r = planMerge([], [{ name: 'Zwiebel', amount: '1', unit: '' }, { name: 'Zwiebeln', amount: '2', unit: '' }]);
  assert.equal(r.add.length, 1);
  assert.equal(r.add[0].amount, '3');
});

test('Namensvergleich', () => {
  assert.equal(nameKey('Tomaten'), nameKey('tomate'));
  assert.equal(nameKey('Äpfel'), nameKey('apfel'));
  assert.notEqual(nameKey('Milch'), nameKey('Hafermilch'));
});
