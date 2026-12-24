import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
process.env.RONDINE_DATA = fs.mkdtempSync(path.join(os.tmpdir(), 'rondine-claude-'));   // mai i dati veri
process.env.RONDINE_STUDIO = fs.mkdtempSync(path.join(os.tmpdir(), 'rondine-studio-'));   // né i dati di studio
process.env.RONDINE_CLAUDE = path.join(path.dirname(fileURLToPath(import.meta.url)), 'fixtures', 'finto-claude.mjs');
const research = await import('../lib/research.mjs');
const claude = await import('../lib/providers/claude-web.mjs');
const { readObservations } = await import('../lib/store.mjs');

test('trova il comando claude e legge l\'accesso', async () => { const s = await claude.status(true); assert.equal(s.ok, true); assert.equal(s.account, 'prova@example.com'); });
test('una meta: andata, ritorno, fonti e storico', async () => {
  const steps = [];
  const r = await research.plan({ from: 'Roma', to: 'Bangkok', when: 'quando costa meno', nightsMin: 9, nightsMax: 12 }, (p) => steps.push(p.msg));
  assert.ok(steps.some((m) => /^Claude \(Skyscanner\) cerca: /.test(m)) && steps.some((m) => /^Claude \(Compagnie low cost\) legge /.test(m)), 'i gruppi di fonti lavorano tutti');
  assert.equal(r.research.groups.length, claude.SOURCE_GROUPS.length, 'un Claude per ogni gruppo di fonti');
  assert.equal(r.demo, false); assert.equal(r.by, 'claude');
  assert.ok(r.candidates.length >= 2);
  const c = r.candidates.find((x) => !x.rt); assert.ok(c.back, 'manca il ritorno'); assert.ok(c.back.tickets[0].link.startsWith('https://'));
  assert.ok(r.candidates.some((x) => x.rt), 'manca il biglietto di andata e ritorno');
  assert.ok(r.candidates.every((x) => x.fair == null), 'niente prezzo giusto da una rete allenata sui prezzi inventati');
  assert.ok(r.notes[0].includes('Prezzi veri trovati dal tuo Claude'));
  const obs = readObservations(); assert.ok(obs.length >= 5 && obs.every((o) => o.source.startsWith('claude:')));
});
test('tutte le fonti insieme: le offerte uguali si contano una volta', async () => {
  const r = await claude.researchAll('prova', { groups: ['google', 'skyscanner', 'lowcost'] });
  assert.deepEqual(r.groups, ['Google Voli', 'Skyscanner', 'Compagnie low cost']);
  assert.equal(r.offers.length, 5, 'tre Claude hanno visto le stesse cinque offerte');
  assert.equal(r.searches, 3);
});
test('ovunque: le mete con la fonte', async () => { const r = await research.explore({ from: 'Roma', to: 'Ovunque', when: 'un weekend' }); assert.equal(r.results[0].code, 'LIS'); assert.equal(r.results[0].source, 'Kayak'); });
test('andata e ritorno: solo le durate chieste, mai un\'altra durata', async () => {
  // il finto claude ha ritorni solo dopo 11 notti: con 2-4 notti non deve proporre niente
  await assert.rejects(research.plan({ from: 'Roma', to: 'Bangkok', when: 'quando costa meno', nightsMin: 2, nightsMax: 4 }), /nessun ritorno dopo 2-4 notti/);
  const r = await research.plan({ from: 'Roma', to: 'Bangkok', when: 'quando costa meno', nightsMin: 9, nightsMax: 12 });
  for (const c of r.candidates) assert.ok(c.nights >= 8 && c.nights <= 13, `${c.kind} con ${c.nights} notti`);
});
