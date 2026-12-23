import test from 'node:test';
import assert from 'node:assert/strict';
import { resolveWhen, resolveTrip, nightsFor } from '../lib/periods.mjs';
const T = '2026-12-23';
test('un mese diventa la sua finestra, nel futuro', () => { const r = resolveWhen('a marzo', T); assert.equal(r.kind, 'mese'); assert.equal(r.windows[0].start, '2027-03-01'); assert.equal(r.windows[0].end, '2027-03-31'); });
test('il weekend si riconosce anche come "wk"', () => { assert.ok(resolveWhen('wk ovunque', T).weekend); assert.ok(resolveWhen('un weekend a marzo', T).weekend); });
test('una stagione sono tre mesi', () => assert.equal(resolveWhen('in primavera', T).windows.length, 3));
test('"quando costa meno" sono i prossimi sei mesi', () => { const r = resolveWhen('quando costa meno', T); assert.equal(r.kind, 'flessibile'); assert.equal(r.windows.length, 6); assert.ok(r.windows[0].start >= '2026-12-25'); });
test('Pasqua 2027 è il 28 marzo', () => { const r = resolveWhen('a Pasqua', T); assert.equal(r.windows[0].start, '2027-03-23'); });
test('le durate a parole', () => {
  assert.deepEqual(resolveTrip('solo andata'), { oneWay: true });
  assert.equal(resolveTrip('3-5 notti').nightsMax, 5);
  assert.equal(resolveTrip('una settimana').nightsMin, 6);
  assert.equal(resolveTrip('10 giorni').nightsMin, 9);
});
test('nel weekend si torna di domenica o di lunedì', () => { assert.deepEqual(nightsFor('2027-03-05', { weekend: true }), [2, 3]); assert.deepEqual(nightsFor('2027-03-06', { weekend: true }), [1, 2]); });
