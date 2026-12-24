// Rondine — l'agente.
// Claude conversa in italiano e usa gli strumenti di Rondine: il motore dei trucchi, il calendario, la ricerca dei
// voli, la vedetta dei prezzi, la rete del prezzo giusto e la conoscenza dei trucchi. Non inventa numeri: ogni
// prezzo che scrive viene da uno strumento. Il giro degli strumenti è nostro (Messages API, ciclo manuale in
// streaming): tutto gira sul Mac, la storia della conversazione resta in memoria nel server.
'use strict';
import Anthropic from '@anthropic-ai/sdk';
import * as engine from './engine.mjs';
import * as research from './research.mjs';
import * as P from './providers/index.mjs';
import * as watch from './watch.mjs';
import * as brain from './brain.mjs';
import { HACKS, STOPOVERS, carrierName } from './hacks.mjs';
import { searchAirports, resolvePlace, cityOf } from './airports.mjs';
import { log } from './store.mjs';
import { TOOLS, validate } from './agent-tools.mjs';
import * as studio from './studio.mjs';
import * as claudeWeb from './providers/claude-web.mjs';
import { spawn } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const HERE = path.dirname(fileURLToPath(import.meta.url));

export const MODEL = process.env.RONDINE_MODEL || 'claude-opus-5-5';
const BETAS = ['server-side-fallback-2026-07-01'];   // se il modello rifiuta, l'API riprova da sola su un modello di riserva
let client = null;
export const anthropic = () => (client ||= new Anthropic());

// ------------------------------------------------------------------ c'è Claude?
let aiCache = null;
export async function aiStatus(force = false) {
  if (aiCache && !force && Date.now() - aiCache.at < 10 * 6e4) return aiCache;
  try { await anthropic().models.retrieve(MODEL, { timeout: 8000, maxRetries: 0 }); aiCache = { ok: true, via: 'api', model: MODEL, at: Date.now() }; }
  catch (e) {
    const why = e instanceof Anthropic.AuthenticationError ? 'credenziali non valide o assenti' : e instanceof Anthropic.PermissionDeniedError ? 'la chiave non può usare questo modello' : e instanceof Anthropic.APIConnectionError ? 'nessuna connessione con l\'API' : e?.message?.includes('apiKey') || e?.message?.includes('authToken') ? 'nessuna credenziale' : (e?.message || 'errore').slice(0, 120);
    aiCache = { ok: false, model: MODEL, why, at: Date.now() };
    // senza la Messages API, la chat e il consiglio usano il tuo Claude (Claude Code, il tuo piano)
    const cs = await claudeWeb.status(force);
    if (cs.ok) aiCache = { ok: true, via: 'claude', model: 'il tuo Claude', bin: cs.bin, at: Date.now() };
  }
  return aiCache;
}

// ------------------------------------------------------------------ gli strumenti
const brief = (c) => ({ id: c.id, posto: c.rank, tipo: c.kind, andata_e_ritorno_unico: !!c.rt, notti: c.nights, etichetta: c.badge || null, descrizione: c.text, totale_euro: c.total, voli_euro: c.price, bagaglio_euro: c.bags, terra: c.ground ? `${c.ground.how}: ${c.ground.eur} €, ${c.ground.min} min` : null, notte_euro: c.hotel || 0, ore_porta_a_porta: Math.round(c.totalMin / 6) / 10, rischio_coincidenza: c.risk ? `${(c.risk.p * 100).toFixed(1)}% (margine ${Math.round(c.risk.buffer / 60 * 10) / 10} h)` : null, prezzo_giusto: c.fair ?? null, affare_percento: c.deal ?? null, affare_significativo: c.dealSignificant ?? null, trucchi: c.hacks, note: c.notes, fonti: c.sources, ritorno: c.back ? { data: c.back.date, euro: c.back.price, totale_euro: c.back.total, verso: c.back.to, descrizione: c.back.unknown ? 'compreso nel biglietto' : c.back.tickets.map((t) => `${t.legs[0].from}-${t.legs.at(-1).to} ${t.carriers.map(carrierName).join('+')} ${t.legs[0].dep}`).join(', ') } : null });

async function runTool(name, input, emit) {
  switch (name) {
    case 'cerca_viaggio': {
      const r0 = await (P.source() === 'claude' ? research : engine).plan({ from: input.da || 'ROM', to: input.meta, when: input.quando, oneWay: input.solo_andata, nightsMin: input.notti_min ?? undefined, nightsMax: input.notti_max ?? undefined, bag: input.bagaglio, risk: input.rischio }, (p) => emit({ t: 'progresso', msg: p.msg }));
      const r = P.source() === 'raccolta' ? studio.decorate(r0, P.snap()) : r0;
      emit({ t: 'viaggio', data: r });
      const v = r.best ? watch.report({ id: 'tmp', from: 'ROM', to: r.place.code, dep: r.best.dep.slice(0, 10) }).verdict : null;
      return { dati_dimostrativi: r.demo, meta: r.place, periodo: r.period, viaggio: r.trip, finestra_scelta: [r.query.start, r.query.end], date_provate: r.dates, ricerche: r.searches, mesi: r.months, risparmio_rispetto_al_biglietto_da_roma: r.saving, note: r.notes, soluzioni: r.candidates.slice(0, 7).map(brief), vedetta_sulla_migliore: v && { decisione: v.decision, chi_decide: v.by, probabilita_calo_14g: v.pDrop, prezzo: v.stats.price, minimo_30g: v.stats.min30 }, errore_medio_prezzo_giusto: r.candidates[0]?.dealErr ?? null };
    }
    case 'cerca_ovunque': {
      const qx = { from: input.da || 'ROM', to: input.area ? 'ovunque in ' + input.area : 'ovunque', when: input.quando, oneWay: input.solo_andata, nightsMin: input.notti_min ?? undefined, nightsMax: input.notti_max ?? undefined, bag: input.bagaglio };
      const r = P.source() === 'raccolta' ? studio.explore(P.snap(), qx) : await (P.source() === 'claude' ? research : engine).explore({ from: input.da || 'ROM', to: input.area ? 'ovunque in ' + input.area : 'ovunque', when: input.quando, oneWay: input.solo_andata, nightsMin: input.notti_min ?? undefined, nightsMax: input.notti_max ?? undefined, bag: input.bagaglio }, (p) => emit({ t: 'progresso', msg: p.msg }));
      emit({ t: 'viaggio', data: r });
      return { dati_dimostrativi: r.demo, periodo: r.period, viaggio: r.trip, mete_provate: r.tried, mete: r.results.slice(0, 15).map((x) => ({ meta: x.name, codice: x.code, paese: x.country, totale_stimato_euro: x.total, voli_euro: x.price, andata: x.out, ritorno: x.back, notti: x.nights })), nota: 'Il totale stima bagaglio e treno per l\'aeroporto; per i dettagli e i trucchi chiama cerca_viaggio sulla meta scelta.' };
    }
    case 'cerca_multitratta': {
      const r = await (P.source() === 'claude' ? research : engine).multi({ from: input.da || 'ROM', stops: (input.tappe || []).map((x) => ({ to: x.citta, nights: x.notti })), back: input.ritorno_a_casa !== false, when: input.quando, bag: input.bagaglio }, (p) => emit({ t: 'progresso', msg: p.msg }));
      emit({ t: 'viaggio', data: r });
      return { dati_dimostrativi: r.demo, totale_euro: r.total, tratte: r.legs.map((l) => ({ da: l.fromName, a: l.toName, data: l.date, euro: l.part?.total ?? null, compagnie: l.part ? l.part.tickets[0].carriers.map(carrierName) : [], fonte: l.part?.tickets[0].link || null })), altre_date: r.options, note: r.notes };
    }
    case 'calendario': {
      const p = resolvePlace(input.meta); if (!p) throw new Error('meta sconosciuta');
      const c = await P.calendar({ from: 'ROM', to: p.code, start: input.dal, end: input.al });
      const days = c.days.filter((d) => d.price).map((d) => { const f = brain.fair({ from: 'FCO', to: p.airports[0].iata, dep: d.date, stops: d.stops ?? 1, ctype: 'fs', oneWay: true }); return { data: d.date, euro: d.price, scali: d.stops, giusto: f?.fair ?? null }; });
      emit({ t: 'calendario', data: { place: p.name, days: c.days, demo: c.demo } });
      return { dati_dimostrativi: c.demo, fonte: c.source, giorni: days, piu_economici: days.slice().sort((a, b) => a.euro - b.euro).slice(0, 5) };
    }
    case 'cerca_voli': {
      const a = resolvePlace(input.da), b = resolvePlace(input.a); if (!a || !b) throw new Error('aeroporto sconosciuto');
      const r = await P.search({ from: a.code, to: b.code, date: input.data, mode: 'confirm' });
      return { dati_dimostrativi: r.demo, fonte: r.source, voli: r.items.slice(0, 8).map((it) => ({ euro: it.price, compagnie: it.carriers.map(carrierName), scali: it.stops, partenza: it.legs[0].dep, arrivo: it.legs.at(-1).arr, tratte: it.legs.map((l) => `${l.from}-${l.to} ${l.flight}`).join(', '), link: it.link })), storico_google: r.insights ? { livello: r.insights.level, tipico: r.insights.typical } : null };
    }
    case 'andamento_prezzo': {
      const a = resolvePlace(input.da), b = resolvePlace(input.a); if (!a || !b) throw new Error('aeroporto sconosciuto');
      const r = watch.report({ id: 'tmp', from: a.code, to: b.code, dep: input.data });
      emit({ t: 'vedetta', data: r });
      const h = r.hist; return { dati_dimostrativi: r.demo, osservazioni: h.length, ultimi_prezzi: h.slice(-14).map((x) => `${x.seen}: ${x.price} €`), verdetto: r.verdict, curva_di_prenotazione: r.curve && { zona_migliore_giorni_prima: [r.curve.best.lo, r.curve.best.hi], punti: r.curve.points.map((p) => `${p.lo}-${p.hi} giorni prima: ${Math.round((p.rel - 1) * 100)}% sopra il minimo`) } };
    }
    case 'sorveglia_volo': { const r = watch.add({ from: input.da, to: input.a, dep: input.data, below: input.soglia_euro }); emit({ t: 'sorveglia', data: { id: r.id } }); return { ok: true, id: r.id, verdetto_iniziale: r.verdict?.decision, prezzo: r.verdict?.stats.price }; }
    case 'prezzo_giusto': { const f = brain.fair({ from: input.da, to: input.a, dep: input.data, stops: input.scali, ctype: input.low_cost ? 'lc' : 'fs', oneWay: true }); if (!f) throw new Error('rete non pronta o aeroporti sconosciuti'); return { ...f, prezzo: input.prezzo, scarto_percento: Math.round((input.prezzo / f.fair - 1) * 100), giudice: brain.info().reports?.ticket?.verdict }; }
    case 'trucchi': { const q = (input.tema || '').toLowerCase(); const hs = HACKS.filter((h) => !q || (h.id + h.name + h.what).toLowerCase().includes(q)); return { trucchi: hs, stopover: !q || q.includes('stop') ? STOPOVERS : undefined }; }
    case 'trova_aeroporti': return { risultati: searchAirports(input.testo, 10) };
    case 'salva_prezzi': {
      const snap = studio.load(), res = studio.addRoute(snap, { from: input.da, to: input.a, offers: input.offerte || [], tips: input.trucchi || [], consulted: input.fonti || [] });
      studio.expire(snap); studio.save(snap);   // il server se ne accorge e il sito si aggiorna da solo
      emit({ t: 'progresso', msg: `Salvati i prezzi di ${res.route}` });
      return { salvati: true, rotta: res.route, andate_nuove: res.out, ritorni_nuovi: res.back, andate_in_tutto: res.totOut, ritorni_in_tutto: res.totBack, scartate: res.scartate, nota: 'Il sito si aggiorna da solo. Per mandarli online serve "npm run pubblica".' };
    }
    default: throw new Error('strumento sconosciuto');
  }
}

function system() {
  const today = new Date().toISOString().slice(0, 10), demo = P.isDemo(), b = brain.info();
  return `Sei Rondine, un esperto di travel hacking che lavora per una sola persona: vive a Roma e vuole arrivare dove sogna spendendo il meno possibile, senza farsi male.

Oggi è il ${today}. Le date relative ("a febbraio", "a Pasqua") sono le prossime nel futuro.

Come lavori:
- Per ogni domanda su come andare in un posto preciso chiama prima cerca_viaggio; se la persona non ha una meta ("un weekend ovunque", "dove vado a marzo?") chiama cerca_ovunque, poi cerca_viaggio sulla meta migliore. Passa il periodo così come lo dice la persona ("un weekend a marzo", "in primavera"); se non lo dice usa "quando costa meno". Considera sempre andata e ritorno, salvo che chieda solo andata. Se manca il bagaglio usa trolley. Non fare domande prima di aver cercato: cerca, poi chiedi solo ciò che cambia davvero la risposta.
- Ogni prezzo, orario e compagnia che scrivi viene da uno strumento. Non inventare mai numeri, non stimare prezzi a memoria.
- ${P.source() === 'raccolta' ? 'I prezzi vengono dai dati di studio: prezzi veri visti sul web, ognuno con fonte e giorno. Molti sono "a partire da": dillo, e consiglia di controllare il link. Se una meta non è studiata e la persona vuole, studiala: cerca con la ricerca web e la lettura delle pagine (comparatori, agenzie, siti delle compagnie), poi usa salva_prezzi solo con prezzi visti davvero, e richiama cerca_viaggio.' : demo ? 'In questo momento le fonti sono quelle del MONDO DIMOSTRATIVO: i prezzi sono sintetici. Scrivilo chiaramente in ogni risposta che contiene prezzi.' : 'Le fonti sono reali; i prezzi di Aviasales sono in cache delle ultime 48 ore e vanno confermati, quelli di Google Flights e Duffel sono dal vivo.'}
- Usa la vedetta (andamento_prezzo) quando la persona chiede quando comprare o se aspettare. Di' sempre chi ha deciso: la rete, se il giudice l'ha promossa, o la regola semplice.
- La rete del prezzo giusto ha un errore medio misurato: un "affare" conta solo se è significativo. Non presentare mai una stima come una certezza.
- Trucchi: spiega quello usato in parole semplici. I biglietti separati hanno un rischio: dillo sempre, con il margine in ore. Gli stopover vanno verificati sul sito della compagnia. Non proporre mai il hidden city (scendere allo scalo): viola le condizioni di trasporto; se lo chiedono, spiega perché no.
- Se la persona vuole essere avvisata, usa sorveglia_volo.

Come rispondi, in italiano semplice, senza gergo:
1. Una frase con il verdetto: come arrivare, quanto costa porta a porta, quando partire.
2. Le due o tre alternative migliori, ognuna con il trucco usato, il costo vero (volo + bagaglio + viaggio via terra) e il rischio.
3. Il periodo migliore, se i mesi vicini costano meno.
4. Compro adesso o aspetto, secondo la vedetta.
5. Un solo passo successivo concreto.
Paragrafi brevi, al massimo un elenco puntato, niente tabelle.

Stato delle reti: ${b.trained ? `allenate su ${b.source === 'reale' ? 'prezzi veri' : 'mondo dimostrativo'}. Giudice prezzo giusto: ${b.reports?.ticket?.verdict} Giudice vedetta: ${b.reports?.watch?.verdict}` : 'non ancora allenate.'}`;
}

// ------------------------------------------------------------------ il tuo Claude con gli strumenti di Rondine
// Il server passa porta e codice: il server MCP (lib/mcp-rondine.mjs) chiama /api/strumento con questo codice.
let LOCAL = { port: 8788, token: crypto.randomBytes(24).toString('hex') };
export const configure = (o) => { LOCAL = { ...LOCAL, ...o }; return LOCAL; };
export const toolToken = () => LOCAL.token;
const active = new Map();   // chat → emit della conversazione in corso
export async function toolCall(chatId, name, input) {
  const tool = TOOLS.find((t) => t.name === name); if (!tool) throw new Error('strumento sconosciuto');
  const bad = validate(tool, input); if (bad) throw new Error(`INVALID_INPUT: ${bad}. Correggi l'input e riprova.`);
  const emit = active.get(chatId) || (() => {});
  try { const out = await runTool(name, input, emit); emit({ t: 'risultato', name, ok: true }); return out; }
  catch (e) { emit({ t: 'risultato', name, ok: false, msg: e.message }); throw e; }
}
const sessions = new Map();   // chat → la sessione del tuo Claude, per continuare la conversazione
async function chatViaClaude(id, text, emit) {
  const cs = await claudeWeb.status(); if (!cs.ok) { emit({ t: 'errore', msg: `Il tuo Claude non è pronto: ${cs.why}.` }); return; }
  const ses = sessions.get(id) || { sid: crypto.randomUUID(), started: false };
  const mcp = { mcpServers: { rondine: { command: process.execPath, args: [path.join(HERE, 'mcp-rondine.mjs')], env: { RONDINE_URL: `http://127.0.0.1:${LOCAL.port}`, RONDINE_TOKEN: LOCAL.token, RONDINE_CHAT: id } } } };
  const dir = path.join(HERE, '..', 'data', 'claude-chat'); fs.mkdirSync(dir, { recursive: true });
  const args = ['-p', text, '--output-format', 'stream-json', '--verbose', '--include-partial-messages', '--system-prompt', system(), '--mcp-config', JSON.stringify(mcp), '--strict-mcp-config',
    '--tools', 'WebSearch,WebFetch', '--allowedTools', 'mcp__rondine,WebSearch,WebFetch', '--setting-sources', ''];
  args.push(ses.started ? '--resume' : '--session-id', ses.sid);
  const env = { ...process.env }; for (const k of Object.keys(env)) if (/^CLAUDE_CODE_|^CLAUDECODE$/.test(k) && k !== 'CLAUDE_CODE_OAUTH_TOKEN') delete env[k];
  active.set(id, emit);
  await new Promise((resolve) => {
    const child = spawn(cs.bin, args, { cwd: dir, env, stdio: ['ignore', 'pipe', 'pipe'] });
    let buf = '', errTxt = '', streamed = false, done = false;
    const finish = (m) => { if (done) return; done = true; if (m) emit(m); resolve(); };
    const timer = setTimeout(() => { child.kill('SIGTERM'); finish({ t: 'errore', msg: 'Il tuo Claude ci ha messo troppo: riprova.' }); }, 15 * 60e3);
    child.stdout.on('data', (d) => {
      buf += d; let i;
      while ((i = buf.indexOf('\n')) >= 0) {
        const line = buf.slice(0, i).trim(); buf = buf.slice(i + 1); if (!line) continue;
        let m; try { m = JSON.parse(line); } catch { continue; }
        if (m.type === 'stream_event') {
          const e = m.event;
          if (e?.type === 'content_block_delta' && e.delta?.type === 'text_delta') { streamed = true; emit({ t: 'testo', d: e.delta.text }); }
          else if (e?.type === 'content_block_delta' && e.delta?.type === 'thinking_delta') emit({ t: 'pensiero', d: e.delta.thinking });
          else if (e?.type === 'message_start') streamed = false;
        } else if (m.type === 'assistant') {
          for (const b of m.message?.content || []) {
            if (b.type === 'tool_use') emit({ t: 'strumento', name: String(b.name).replace(/^mcp__rondine__/, ''), input: b.input });
            else if (b.type === 'text' && !streamed && b.text) emit({ t: 'testo', d: b.text });
          }
        } else if (m.type === 'result') {
          clearTimeout(timer); ses.started = true; sessions.set(id, ses);
          if (m.is_error) finish({ t: 'errore', msg: /limit/i.test(m.result || '') ? `Hai raggiunto il limite del tuo piano Claude: ${m.result}` : `Il tuo Claude ha dato un errore: ${String(m.result || m.api_error || '').slice(0, 300)}` });
          else finish(null);
        }
      }
    });
    child.stderr.on('data', (d) => { errTxt += d; });
    child.on('error', (e) => { clearTimeout(timer); finish({ t: 'errore', msg: e.message }); });
    child.on('close', () => { clearTimeout(timer); finish(errTxt.trim() ? { t: 'errore', msg: `Il tuo Claude si è fermato: ${errTxt.trim().slice(0, 300)}` } : null); });
  });
  active.delete(id);
  emit({ t: 'fine' });
}

// ------------------------------------------------------------------ la conversazione
const convos = new Map();   // id → messages, solo in aggiunta: mai riscritti
export async function chat(id, text, emit) {
  const st0 = await aiStatus(); if (st0.ok && st0.via === 'claude') return chatViaClaude(id, text, emit);
  const st = st0; if (!st.ok) { emit({ t: 'errore', msg: `Claude non è collegato (${st.why}). Accedi con "ant auth login" oppure imposta ANTHROPIC_API_KEY, poi riavvia Rondine.` }); return; }
  let messages = convos.get(id); if (!messages) convos.set(id, (messages = []));
  const mark = messages.length;   // se il turno fallisce si torna qui, così la storia resta valida
  messages.push({ role: 'user', content: text });
  let retries = 0;
  for (let turn = 0; turn < 12; turn++) {
    const stream = anthropic().beta.messages.stream({
      model: MODEL, max_tokens: 64000, betas: BETAS, fallbacks: 'default', cache_control: { type: 'ephemeral' },
      thinking: { type: 'adaptive', display: 'summarized' }, output_config: { effort: 'medium' },
      system: system(), tools: TOOLS, messages,
    });
    stream.on('text', (d) => emit({ t: 'testo', d }));
    stream.on('thinking', (d) => emit({ t: 'pensiero', d }));
    let msg;
    try { msg = await stream.finalMessage(); retries = 0; }
    catch (e) {
      if (e instanceof Anthropic.APIError || retries++ >= 2) { log('agente errore', e.message); emit({ t: 'errore', msg: e instanceof Anthropic.RateLimitError ? 'Troppe richieste a Claude: riprova fra poco.' : `Errore di Claude: ${e.message}` }); messages.length = mark; return; }
      emit({ t: 'progresso', msg: 'connessione interrotta, riprovo' }); continue;
    }
    messages.push({ role: 'assistant', content: msg.content });
    if (msg.stop_reason === 'refusal') { emit({ t: 'errore', msg: 'Claude ha rifiutato questa richiesta.' }); messages.length = mark; break; }
    if (msg.stop_reason === 'max_tokens') { emit({ t: 'errore', msg: 'La risposta era troppo lunga ed è stata tagliata.' }); messages.length = mark; break; }
    if (msg.stop_reason === 'pause_turn') continue;
    const calls = msg.content.filter((b) => b.type === 'tool_use');
    if (!calls.length) break;
    const results = await Promise.all(calls.map(async (c) => {
      const tool = TOOLS.find((t) => t.name === c.name), bad = tool ? validate(tool, c.input) : 'strumento sconosciuto';
      emit({ t: 'strumento', name: c.name, input: c.input });
      if (bad) return { type: 'tool_result', tool_use_id: c.id, content: `INVALID_INPUT: ${bad}. Correggi l'input e riprova.`, is_error: true };
      try { const out = await runTool(c.name, c.input, emit); emit({ t: 'risultato', name: c.name, ok: true }); return { type: 'tool_result', tool_use_id: c.id, content: JSON.stringify(out) }; }
      catch (e) { emit({ t: 'risultato', name: c.name, ok: false, msg: e.message }); return { type: 'tool_result', tool_use_id: c.id, content: `Errore: ${e.message}`, is_error: true }; }
    }));
    messages.push({ role: 'user', content: results });   // tutti i risultati in un solo messaggio
  }
  emit({ t: 'fine' });
}
export const reset = (id) => { convos.delete(id); sessions.delete(id); };
