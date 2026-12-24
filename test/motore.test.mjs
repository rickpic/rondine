import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
process.env.RONDINE_DATA = fs.mkdtempSync(path.join(os.tmpdir(), 'rondine-test-'));   // mai i dati veri
process.env.RONDINE_STUDIO = fs.mkdtempSync(path.join(os.tmpdir(), 'rondine-studio-'));   // né i dati di studio
const engine = await import('../lib/engine.mjs');
const world = await import('../lib/world.mjs');
const { HACKS } = await import('../lib/hacks.mjs');

test('il mondo dimostrativo è deterministico', () => { assert.deepEqual(world.search('FCO', 'BKK', '2027-03-10', '2027-01-01')[0], world.search('FCO', 'BKK', '2027-03-10', '2027-01-01')[0]); });
test('andata e ritorno: ogni soluzione ha il ritorno e il totale torna', async () => {
  const r = await engine.plan({ to: 'Londra', when: 'un weekend a marzo' });
  assert.ok(r.candidates.length > 0);
  for (const c of r.candidates) {
    assert.ok(c.back, 'manca il ritorno');
    assert.equal(c.total, c.out.total + c.back.total);
    assert.ok(c.back.dep > c.out.arr, 'il ritorno parte prima di arrivare');
    assert.ok([0, 1].includes(new Date(c.back.dep.slice(0, 10) + 'T12:00:00Z').getUTCDay()), 'nel weekend si torna domenica o lunedì');
  }
});
test('di base il viaggio fino all\'aeroporto non si conta', async () => { const r = await engine.plan({ to: 'Londra', when: 'aprile' }); assert.equal(r.ground, false); assert.ok(r.candidates.every((c) => !c.out.ground && (!c.back || !c.back.ground))); const g = await engine.plan({ to: 'Londra', when: 'aprile', ground: true }); assert.ok(g.candidates.some((c) => c.out.ground)); });
test('solo andata: niente ritorno', async () => { const r = await engine.plan({ to: 'Lisbona', when: 'aprile', oneWay: true }); assert.ok(r.candidates.every((c) => !c.back)); });
test('ovunque restituisce mete in ordine di prezzo', async () => {
  const r = await engine.explore({ to: 'Ovunque', when: 'weekend' });
  assert.ok(r.results.length >= 10);
  for (let i = 1; i < r.results.length; i++) assert.ok(r.results[i].total >= r.results[i - 1].total);
});
test('il motore non propone mai il hidden city', () => { assert.ok(HACKS.find((h) => h.id === 'hidden-city').banned); });
