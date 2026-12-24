// Rondine — il tuo Claude cerca i prezzi sul web.
// Avvia Claude Code (il comando `claude`, con il tuo account) in modalità non interattiva, con due soli strumenti:
// la ricerca web e la lettura di pagine pubbliche. Claude cerca su Google Voli, Skyscanner, Kayak, Momondo, Kiwi,
// agenzie e siti delle compagnie, e restituisce le offerte che ha visto davvero, ognuna con il link della pagina.
// Niente login, niente captcha aggirati, niente hidden city. Consuma i limiti del tuo piano Claude.
'use strict';
import { spawn, execFile } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

// dove trovare `claude`: la variabile RONDINE_CLAUDE, il PATH, le installazioni ufficiali
export function findClaude() {
  const home = os.homedir(), c = [];
  if (process.env.RONDINE_CLAUDE) c.push(process.env.RONDINE_CLAUDE);
  for (const d of (process.env.PATH || '').split(':')) if (d) c.push(path.join(d, 'claude'));
  c.push(path.join(home, '.local/bin/claude'), path.join(home, '.claude/local/claude'), '/opt/homebrew/bin/claude', '/usr/local/bin/claude', path.join(home, '.npm-global/bin/claude'));
  // l'ultima scelta: il Claude Code che viene con l'app Claude (funziona se hai fatto l'accesso da terminale)
  try { const base = path.join(home, 'Library/Application Support/Claude/claude-code'); for (const v of fs.readdirSync(base).filter((x) => /^\d/.test(x)).sort((x, y) => y.localeCompare(x, undefined, { numeric: true }))) for (const h of fs.readdirSync(path.join(base, v))) c.push(path.join(base, v, h, 'claude.app/Contents/MacOS/claude')); } catch {}
  for (const p of c) { try { fs.accessSync(p, fs.constants.X_OK); if (fs.statSync(p).isFile() || fs.lstatSync(p).isSymbolicLink()) return p; } catch {} }
  return null;
}

let cached = null;
// { ok, bin, why, account }
export async function status(force = false) {
  if (cached && !force && Date.now() - cached.at < 10 * 60e3) return cached.v;
  const bin = findClaude();
  if (!bin) { cached = { at: Date.now(), v: { ok: false, bin: null, why: 'il comando claude non è installato' } }; return cached.v; }
  const v = await new Promise((res) => execFile(bin, ['auth', 'status'], { timeout: 15000, env: cleanEnv() }, (err, out, errOut) => {
    const text = `${out || ''}\n${errOut || ''}`;
    let j = null; try { j = JSON.parse(out); } catch {}
    const logged = j ? !!(j.loggedIn ?? j.logged_in ?? j.authenticated) : !err && !/not logged in|non.*accesso|no credential/i.test(text);
    res(logged ? { ok: true, bin, account: j?.email || j?.account?.email || null } : { ok: false, bin, why: 'claude è installato ma non hai fatto l\'accesso' });
  }));
  cached = { at: Date.now(), v }; return v;
}
// senza le variabili di una sessione di Claude Code già aperta, che confonderebbero quella nuova
function cleanEnv() { const e = { ...process.env }; for (const k of Object.keys(e)) if (/^CLAUDE_CODE_|^CLAUDECODE$/.test(k)) delete e[k]; return e; }

const OFFER = {
  type: 'object', additionalProperties: false,
  properties: {
    tratta: { type: 'integer', description: 'Numero della tratta a cui si riferisce (1 per la prima)' },
    from: { type: 'string', description: 'Codice IATA dell\'aeroporto di partenza' },
    to: { type: 'string', description: 'Codice IATA dell\'aeroporto di arrivo' },
    date: { type: 'string', description: 'Data di partenza AAAA-MM-GG' },
    return_date: { type: ['string', 'null'], description: 'Data del ritorno se il prezzo è di andata e ritorno, altrimenti null' },
    dep_time: { type: ['string', 'null'], description: 'Ora di partenza HH:MM se la pagina la mostra' },
    arr_time: { type: ['string', 'null'], description: 'Ora di arrivo HH:MM se la pagina la mostra' },
    duration_min: { type: ['integer', 'null'] },
    price_eur: { type: 'number', description: 'Prezzo totale per una persona in euro, come mostrato' },
    airline: { type: 'string', description: 'Compagnia o compagnie, per esempio "Ryanair" o "Turkish Airlines"' },
    airline_code: { type: ['string', 'null'], description: 'Codice IATA a due caratteri della compagnia, se lo sai' },
    stops: { type: ['integer', 'null'] },
    via: { type: ['string', 'null'], description: 'Città o aeroporti di scalo' },
    exact: { type: 'boolean', description: 'true se è il prezzo di un volo preciso; false se la pagina dice "da X €" o è una media' },
    source_name: { type: 'string', description: 'Il sito, per esempio "Skyscanner" o "Google Voli"' },
    source_url: { type: 'string', description: 'L\'indirizzo della pagina dove hai visto il prezzo' },
  },
  required: ['tratta', 'from', 'to', 'date', 'return_date', 'dep_time', 'arr_time', 'duration_min', 'price_eur', 'airline', 'airline_code', 'stops', 'via', 'exact', 'source_name', 'source_url'],
};
const SCHEMA = {
  type: 'object', additionalProperties: false,
  properties: {
    offers: { type: 'array', items: OFFER },
    destinations: { type: 'array', description: 'Solo per le ricerche verso ovunque: le mete più economiche viste', items: { type: 'object', additionalProperties: false, properties: { city: { type: 'string' }, iata: { type: 'string' }, country: { type: 'string' }, price_eur: { type: 'number' }, date: { type: ['string', 'null'] }, return_date: { type: ['string', 'null'] }, airline: { type: ['string', 'null'] }, exact: { type: 'boolean' }, source_name: { type: 'string' }, source_url: { type: 'string' } }, required: ['city', 'iata', 'country', 'price_eur', 'date', 'return_date', 'airline', 'exact', 'source_name', 'source_url'] } },
    tips: { type: 'array', items: { type: 'string' }, description: 'Trucchi utili trovati: aeroporti vicini più economici, stopover gratuiti, mesi più economici, compagnie low cost' },
    consulted: { type: 'array', items: { type: 'string' }, description: 'I siti che hai consultato' },
  },
  required: ['offers', 'destinations', 'tips', 'consulted'],
};
const SYSTEM = `Sei il ricercatore di prezzi di Rondine, un sito che trova voli economici. Lavori solo con la ricerca web e la lettura di pagine pubbliche.
Regole:
- Riporta solo prezzi che hai visto davvero in una pagina o in un risultato di ricerca, con il suo indirizzo. Non inventare mai un prezzo, una data, un orario o un volo; se un dato manca, mettilo a null.
- Se una pagina dice "da 389 €", è un prezzo indicativo: exact = false.
- Prezzi in euro per una persona; se la pagina usa un'altra valuta, converti e dillo nei trucchi.
- Prova più fonti: Google Voli, Skyscanner, Kayak, Momondo, Kiwi.com, eDreams, Opodo, Trip.com e i siti delle compagnie (anche Ryanair, Wizz Air, easyJet, Vueling, Volotea).
- Non aprire pagine che chiedono di accedere e non aggirare blocchi o captcha: passa a un'altra fonte.
- Non proporre mai biglietti hidden city (scendere a uno scalo).
- Fermati dopo circa 12 ricerche e 10 pagine lette. Rispondi in italiano, solo con il JSON richiesto.`;

// Esegue una ricerca. task: il testo della richiesta. onStep: ({ kind: 'cerca'|'legge'|'pensa', text }) per mostrare il lavoro.
export async function research(task, { onStep = () => {}, timeoutMs = 6 * 60e3, model = null } = {}) {
  const st = await status(); if (!st.ok) throw new Error(`Il tuo Claude non è pronto: ${st.why}.`);
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rondine-claude-'));
  const args = ['-p', task, '--output-format', 'stream-json', '--verbose', '--json-schema', JSON.stringify(SCHEMA), '--append-system-prompt', SYSTEM,
    '--tools', 'WebSearch,WebFetch', '--allowedTools', 'WebSearch,WebFetch', '--strict-mcp-config', '--setting-sources', '', '--no-session-persistence'];
  if (model) args.push('--model', model);
  return await new Promise((resolve, reject) => {
    const child = spawn(st.bin, args, { cwd: dir, env: cleanEnv(), stdio: ['ignore', 'pipe', 'pipe'] });
    let buf = '', errTxt = '', final = null, searches = 0, fetches = 0;
    const timer = setTimeout(() => { child.kill('SIGTERM'); reject(new Error('Claude ci ha messo troppo: riprova o restringi il periodo.')); }, timeoutMs);
    child.stdout.on('data', (d) => {
      buf += d; let i;
      while ((i = buf.indexOf('\n')) >= 0) {
        const line = buf.slice(0, i).trim(); buf = buf.slice(i + 1); if (!line) continue;
        let m; try { m = JSON.parse(line); } catch { continue; }
        if (m.type === 'assistant') for (const b of m.message?.content || []) {
          if (b.type === 'tool_use' && b.name === 'WebSearch') { searches++; onStep({ kind: 'cerca', text: b.input?.query || '' }); }
          else if (b.type === 'tool_use' && b.name === 'WebFetch') { fetches++; let host = b.input?.url || ''; try { host = new URL(host).hostname.replace(/^www\./, ''); } catch {} onStep({ kind: 'legge', text: host, url: b.input?.url }); }
          else if (b.type === 'server_tool_use' && b.name === 'web_search') { searches++; onStep({ kind: 'cerca', text: b.input?.query || '' }); }
        }
        else if (m.type === 'result') final = m;
      }
    });
    child.stderr.on('data', (d) => { errTxt += d; });
    child.on('error', (e) => { clearTimeout(timer); reject(e); });
    child.on('close', () => {
      clearTimeout(timer); fs.rmSync(dir, { recursive: true, force: true });
      if (!final) return reject(new Error(`Claude non ha risposto${errTxt ? ': ' + errTxt.trim().slice(0, 200) : ''}.`));
      if (final.is_error) return reject(new Error(/login|credential/i.test(final.result || final.api_error || '') ? 'Il tuo Claude non ha fatto l\'accesso: apri il terminale e lancia claude, poi /login.' : `Claude ha dato un errore: ${(final.result || final.api_error || '').slice(0, 200)}`));
      let out = final.structured_output;
      if (!out && final.result) { const t = String(final.result), a = t.indexOf('{'), b = t.lastIndexOf('}'); try { out = JSON.parse(t.slice(a, b + 1)); } catch {} }
      if (!out || !Array.isArray(out.offers)) return reject(new Error('Claude non ha restituito offerte leggibili.'));
      resolve({ ...out, destinations: out.destinations || [], tips: out.tips || [], consulted: out.consulted || [], searches, fetches, costUsd: final.total_cost_usd ?? null });
    });
  });
}
