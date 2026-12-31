// Rondine — la memoria.
// Tutto resta sul Mac, nella cartella data/: le impostazioni (con le chiavi delle fonti), la cache delle ricerche,
// ogni prezzo visto con il giorno in cui è stato visto (osservazioni.jsonl, solo in aggiunta, mai corretto),
// le rotte sorvegliate, le reti allenate e i verdetti del giudice.
'use strict';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const DATA = process.env.RONDINE_DATA || path.join(ROOT, 'data');
const CACHE = path.join(DATA, 'cache');
fs.mkdirSync(CACHE, { recursive: true });

export function readJSON(name, def) {
  try { return JSON.parse(fs.readFileSync(path.join(DATA, name), 'utf8')); } catch { return structuredClone(def); }
}
export function writeJSON(name, obj) {
  const f = path.join(DATA, name), tmp = f + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(obj)); fs.renameSync(tmp, f);
}

// ------------------------------------------------------------------ diario
const LOG = path.join(DATA, 'server.log');
export function log(...a) {
  const line = `[${new Date().toISOString().slice(0, 19).replace('T', ' ')}] ${a.join(' ')}`;
  console.log(line); try { fs.appendFileSync(LOG, line + '\n'); } catch {}
}

// ------------------------------------------------------------------ impostazioni
const DEFAULTS = { keys: { travelpayouts: '', serpapi: '', duffel: '', kiwi: '', skyscanner: '', amadeus: '', ignav: '' }, bag: 'trolley', hourValue: 10, groundTransport: false, priceSource: 'auto', claudeModel: '', claudeGroups: [], maxSerpPerMonth: 200, councilMembers: ['munger', 'taleb', 'kahneman'] };
export function settings() { const s = readJSON('impostazioni.json', DEFAULTS); return { ...DEFAULTS, ...s, keys: { ...DEFAULTS.keys, ...(s.keys || {}) } }; }
export function saveSettings(patch) {
  const s = settings();
  if (patch.keys) for (const [k, v] of Object.entries(patch.keys)) if (k in s.keys && typeof v === 'string' && !v.includes('•')) s.keys[k] = v.trim();
  // tutte le impostazioni che il server accetta (le ha già controllate): prima se ne salvavano solo quattro
  for (const k of ['bag', 'hourValue', 'maxSerpPerMonth', 'councilMembers', 'priceSource', 'claudeModel', 'claudeGroups', 'groundTransport', 'notify']) if (patch[k] != null) s[k] = patch[k];
  writeJSON('impostazioni.json', s); return s;
}
export const masked = (v) => (v ? v.slice(0, 3) + '•'.repeat(Math.max(4, v.length - 6)) + v.slice(-3) : '');

// ------------------------------------------------------------------ cache delle ricerche
const keyOf = (k) => crypto.createHash('sha1').update(k).digest('hex').slice(0, 20);
export function cacheGet(k, ttlMs) {
  try { const f = path.join(CACHE, keyOf(k) + '.json'), st = fs.statSync(f); if (Date.now() - st.mtimeMs > ttlMs) return null; return JSON.parse(fs.readFileSync(f, 'utf8')); } catch { return null; }
}
export function cacheSet(k, v) { try { fs.writeFileSync(path.join(CACHE, keyOf(k) + '.json'), JSON.stringify(v)); } catch {} }

// ------------------------------------------------------------------ osservazioni: ogni prezzo visto, per sempre
const OBS = path.join(DATA, 'osservazioni.jsonl');
export function appendObservations(rows) {
  if (!rows.length) return;
  fs.appendFileSync(OBS, rows.map((r) => JSON.stringify(r)).join('\n') + '\n');
}
const parseLines = (t) => t.split('\n').filter(Boolean).map((l) => { try { return JSON.parse(l); } catch { return null; } }).filter(Boolean);
// i prezzi visti sul Mac, più lo storico dei dati di studio (docs/data/storico), gli stessi del sito online
export function readObservations() {
  let out = []; try { out = parseLines(fs.readFileSync(OBS, 'utf8')); } catch {}
  const dir = process.env.RONDINE_STUDIO || path.join(ROOT, 'docs', 'data', 'storico');
  const sdir = process.env.RONDINE_STUDIO ? path.join(dir, 'storico') : dir;
  try { for (const f of fs.readdirSync(sdir).filter((x) => x.endsWith('.jsonl')).sort()) out.push(...parseLines(fs.readFileSync(path.join(sdir, f), 'utf8'))); } catch {}
  return out;
}

// ------------------------------------------------------------------ quante ricerche a pagamento abbiamo usato
export function quota(provider) { const q = readJSON('quote.json', {}), m = new Date().toISOString().slice(0, 7); return q[provider]?.[m] || 0; }
export function useQuota(provider, n = 1) { const q = readJSON('quote.json', {}), m = new Date().toISOString().slice(0, 7); (q[provider] ||= {})[m] = (q[provider][m] || 0) + n; writeJSON('quote.json', q); }
