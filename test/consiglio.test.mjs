import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
process.env.RONDINE_DATA = fs.mkdtempSync(path.join(os.tmpdir(), 'rondine-consiglio-'));   // mai i dati veri
process.env.RONDINE_STUDIO = fs.mkdtempSync(path.join(os.tmpdir(), 'rondine-studio-'));   // né i dati di studio
process.env.RONDINE_CLAUDE = path.join(path.dirname(fileURLToPath(import.meta.url)), 'fixtures', 'finto-claude.mjs');
delete process.env.ANTHROPIC_API_KEY; delete process.env.ANTHROPIC_AUTH_TOKEN;
const council = await import('../lib/council.mjs');
const agent = await import('../lib/agent.mjs');

test('senza la Messages API il consiglio usa il tuo Claude', async () => {
  const st = await agent.aiStatus(true);
  if (st.via === 'api') return;   // su un Mac con l'accesso alla Console questa prova non serve
  assert.equal(st.via, 'claude');
  const ev = [];
  await council.deliberate({ problem: 'Roma–Lisbona a febbraio: quale soluzione?', options: [{ label: 's1', text: 'Ryanair da Ciampino, 54 €' }, { label: 'aspetta', text: 'Aspetta un prezzo migliore' }] }, (m) => ev.push(m));
  assert.ok(!ev.some((m) => m.t === 'errore'), JSON.stringify(ev.find((m) => m.t === 'errore')));
  assert.ok(ev.some((m) => m.t === 'giro1') && ev.some((m) => m.t === 'giro2'), 'mancano i due giri');
  const tally = ev.find((m) => m.t === 'conteggio'); assert.ok(tally, 'manca il conteggio');
  assert.equal(tally.tally.winner, 's1');
  assert.ok(ev.some((m) => m.t === 'verdetto'), 'manca il verdetto del presidente');
});
