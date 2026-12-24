import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT = fs.mkdtempSync(path.join(os.tmpdir(), 'rondine-raccolta-'));
process.env.RONDINE_DATA = fs.mkdtempSync(path.join(os.tmpdir(), 'rondine-dati-'));   // mai i dati veri
process.env.RONDINE_STUDIO = fs.mkdtempSync(path.join(os.tmpdir(), 'rondine-studio-'));   // né i dati di studio

test('la raccolta scrive i prezzi di oggi e lo storico, e scarta le offerte di altre rotte', () => {
  execFileSync(process.execPath, [path.join(ROOT, 'scripts', 'raccogli.mjs')], { env: { ...process.env, RONDINE_CLAUDE: path.join(ROOT, 'test', 'fixtures', 'finto-claude.mjs'), RONDINE_RACCOLTA_OUT: OUT, RONDINE_METE: 'BKK,LON' }, stdio: 'pipe' });
  const snap = JSON.parse(fs.readFileSync(path.join(OUT, 'prezzi.json'), 'utf8'));
  assert.ok(snap.routes['ROM-BKK'].items.length >= 2 && snap.routes['BKK-ROM'].items.length >= 1);
  assert.equal(snap.routes['ROM-LON'].items.length, 0, 'i voli per Bangkok non sono di Londra');
  assert.ok(snap.anywhere.rows.length >= 1);
  const lines = fs.readFileSync(path.join(OUT, 'storico', snap.storico[0]), 'utf8').trim().split('\n');
  assert.ok(lines.length >= 5 && lines.every((l) => JSON.parse(l).source.startsWith('claude:')));
});
test('il sito online usa i prezzi raccolti come fonte vera', async () => {
  globalThis.__RONDINE_PREZZI = JSON.parse(fs.readFileSync(path.join(OUT, 'prezzi.json'), 'utf8'));
  const P = await import('../lib/providers/index.mjs'), engine = await import('../lib/engine.mjs');
  assert.equal(P.source(), 'raccolta');
  const r = await engine.plan({ to: 'Bangkok', when: 'quando costa meno', nightsMin: 9, nightsMax: 12 });
  assert.equal(r.demo, false);
  assert.ok(r.candidates.length >= 1, 'nessuna soluzione dai prezzi raccolti');
  assert.ok(r.candidates.every((c) => c.out.tickets[0].source === 'claude' && c.out.tickets[0].link));
  const none = await engine.plan({ to: 'Tokyo', when: 'quando costa meno', nightsMin: 9, nightsMax: 12 });
  assert.equal(none.candidates.length, 0, 'Tokyo non è tra le mete raccolte: niente prezzi inventati');
  delete globalThis.__RONDINE_PREZZI;
});
