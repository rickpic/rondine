// Rondine — la raccolta giornaliera dei prezzi veri per il sito online.
// Il tuo Claude (su GitHub con il codice di "claude setup-token", sul Mac con il tuo accesso) cerca sul web le mete
// più economiche dalla partenza e, a rotazione, i prezzi di alcune rotte nei prossimi mesi, andata e ritorno.
// Scrive:
//   docs/data/prezzi.json             le offerte ancora valide, con fonte e giorno della raccolta
//   docs/data/storico/AAAA-MM.jsonl   ogni prezzo visto, una riga ciascuno: lo storico della vedetta e delle reti
// Uso: node scripts/raccogli.mjs   (RONDINE_RACCOLTA_OUT per scrivere altrove, RONDINE_METE="LON,BKK" per scegliere)
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as claude from '../lib/providers/claude-web.mjs';
import { itemOf } from '../lib/research.mjs';
import { resolvePlace, originOf, cityOf, BY_IATA, AIRPORTS } from '../lib/airports.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT = process.env.RONDINE_RACCOLTA_OUT || path.join(ROOT, 'docs', 'data');
const CONF = { ...JSON.parse(fs.readFileSync(path.join(ROOT, 'scripts', 'raccolta.json'), 'utf8')) };
if (process.env.RONDINE_METE) CONF.mete = process.env.RONDINE_METE.split(',').map((x) => x.trim()).filter(Boolean);
if (process.env.RONDINE_PER_GIORNO) CONF.perGiorno = +process.env.RONDINE_PER_GIORNO;
// i gruppi di fonti da usare insieme (di base tutti): RONDINE_GRUPPI="google,skyscanner,lowcost"
const GROUPS = (process.env.RONDINE_GRUPPI || (CONF.gruppi || []).join(',')).split(',').map((x) => x.trim()).filter(Boolean);
const DAY = 864e5, today = new Date().toISOString().slice(0, 10);
const addDays = (s, n) => new Date(Date.parse(s + 'T00:00:00Z') + n * DAY).toISOString().slice(0, 10);
const host = (u) => { try { return new URL(u).hostname.replace(/^www\./, ''); } catch { return ''; } };
const say = (...a) => console.log(`[raccolta ${new Date().toISOString().slice(11, 19)}]`, ...a);
const air = (c) => BY_IATA.get(c) || AIRPORTS.find((a) => a.metro === c);

const st = await claude.status(true);
if (!st.ok) {
  console.log(`::warning::Il tuo Claude non è collegato (${st.why}). Crea il codice con "claude setup-token" e salvalo nel segreto CLAUDE_CODE_OAUTH_TOKEN del repository.`);
  process.exit(0);
}
const O = originOf(CONF.origine || 'ROM'), start = addDays(today, 2), end = addDays(today, 30 * (CONF.mesi || 3));
fs.mkdirSync(path.join(OUT, 'storico'), { recursive: true });
const file = path.join(OUT, 'prezzi.json');
const prev = fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : { routes: {}, anywhere: null };
const rows = [];   // le righe nuove dello storico
const obs = (it, source) => ({ seen: today, dep: it.legs[0].dep.slice(0, 10), from: it.legs[0].from, to: it.legs.at(-1).to, price: it.price, stops: it.stops, durationMin: it.durationMin, carriers: it.carriers, ctype: it.ctype, self: false, oneWay: !it.roundTrip, source: `claude:${source || 'web'}`, exact: it.exact, url: it.link });

// le mete di oggi: quelle aggiornate da più tempo
const due = CONF.mete.map((m) => ({ m, at: prev.routes?.[`${O.code}-${m}`]?.at || '' })).sort((a, b) => (a.at < b.at ? -1 : a.at > b.at ? 1 : 0)).slice(0, CONF.perGiorno || 5).map((x) => x.m);
say(`partenza ${O.name}, dal ${start} al ${end}; oggi: ${due.map(cityOf).join(', ')}${CONF.ovunque ? ' e ovunque' : ''}`);
const routes = { ...(prev.routes || {}) }, consulted = new Set();
let ok = 0, failed = 0;
for (const m of due) {
  const P = resolvePlace(m); if (!P) { say('meta sconosciuta', m); continue; }
  const destAir = P.airports.map((a) => a.iata), D0 = P.airports[0];
  const task = `Trova i prezzi più bassi dei voli di sola andata da ${O.name} (aeroporti ${O.airports.join(', ')}) a ${P.name} (aeroporti ${destAir.join(', ')}) e da ${P.name} a ${O.name}, con partenza tra il ${start} e il ${end}.
Riporta da 12 a 30 offerte con date diverse sparse nel periodo: tratta 1 = andata da ${O.name} a ${P.name}, tratta 2 = ritorno da ${P.name} a ${O.name}. Se vedi solo prezzi di andata e ritorno, mettili nella tratta 1 con return_date. Nei trucchi scrivi i mesi e i giorni della settimana più economici che hai notato. Oggi è il ${today}.`;
  try {
    const r = await claude.researchAll(task, { groups: GROUPS, onStep: (x) => say(`  ${x.group}: ${x.kind === 'cerca' ? 'cerca' : 'legge'} ${x.text}`) });
    const fromOk = new Set([...O.airports, ...O.alts]), toOk = new Set(destAir);
    const out = [], back = [];
    for (const o of r.offers) {
      const isBack = o.tratta === 2, it = itemOf(o, isBack ? D0.iata : O.main.iata, isBack ? O.main.iata : D0.iata); if (!it) continue;
      const a = it.legs[0].from, b = it.legs.at(-1).to;
      if (!isBack && fromOk.has(a) && toOk.has(b)) out.push(it);
      else if (isBack && toOk.has(a) && fromOk.has(b)) back.push(it);   // un'offerta che non è di questa rotta si scarta
    }
    routes[`${O.code}-${m}`] = { at: today, items: out, tips: r.tips, consulted: r.consulted };
    routes[`${m}-${O.code}`] = { at: today, items: back };
    for (const it of [...out, ...back]) rows.push(obs(it, it.sourceName));
    r.consulted.forEach((c) => consulted.add(c));
    ok++; say(`${P.name}: ${out.length} andate e ${back.length} ritorni da ${[...new Set([...out, ...back].map((x) => x.sourceName))].join(', ') || 'nessuna fonte'}${r.failed?.length ? ` (non riusciti: ${r.failed.join(', ')})` : ''}`);
  } catch (e) { failed++; say(`${P.name}: non riuscito (${e.message})`); }
}

// ovunque: le mete più economiche, con il prezzo "da" delle pagine dei comparatori
let anywhere = prev.anywhere || null;
if (CONF.ovunque) {
  const task = `Trova le mete più economiche da ${O.name} (aeroporti ${O.airports.join(', ')}) verso ovunque, con partenza tra il ${start} e il ${end}. Usa le pagine "Ovunque", "mete economiche da ${O.name}" e "voli economici da ${O.name}" di Skyscanner, Kayak, Momondo, Google Voli e simili. Riporta in destinations da 20 a 40 mete diverse, in Europa e nel mondo, con il prezzo più basso visto, il codice IATA e le date se ci sono; se il prezzo è di andata e ritorno metti anche return_date. Lascia offers vuoto. Oggi è il ${today}.`;
  try {
    const r = await claude.researchAll(task, { groups: GROUPS, onStep: (x) => say(`  ${x.group}: ${x.kind === 'cerca' ? 'cerca' : 'legge'} ${x.text}`) });
    const list = [];
    for (const d of r.destinations) {
      const a = air(String(d.iata || '').toUpperCase()) || resolvePlace(d.city)?.airports?.[0]; if (!a || !(d.price_eur > 0)) continue;
      const c = a.metro || a.iata; if (c === O.code || O.airports.includes(a.iata)) continue;
      list.push({ code: c, name: cityOf(c) || d.city, country: a.country, region: a.region, lon: a.lon, lat: a.lat, price: Math.round(d.price_eur), date: /^\d{4}-\d{2}-\d{2}$/.test(d.date || '') ? d.date : null, returnDate: /^\d{4}-\d{2}-\d{2}$/.test(d.return_date || '') ? d.return_date : null, airline: d.airline || null, exact: !!d.exact, source: d.source_name || host(d.source_url), link: d.source_url || null });
      if (list.at(-1).date) rows.push({ seen: today, dep: list.at(-1).date, from: O.main.iata, to: c, price: list.at(-1).price, stops: null, carriers: d.airline ? [d.airline] : [], ctype: null, self: false, oneWay: !list.at(-1).returnDate, source: `claude:${list.at(-1).source}`, exact: !!d.exact, url: d.source_url });
    }
    anywhere = { at: today, rows: list, consulted: r.consulted, tips: r.tips };
    r.consulted.forEach((c) => consulted.add(c));
    ok++; say(`ovunque: ${list.length} mete`);
  } catch (e) { failed++; say(`ovunque: non riuscito (${e.message})`); }
}

// via le offerte passate e quelle raccolte troppo tempo fa
const maxAge = CONF.giorniValidi || 3;
for (const [k, v] of Object.entries(routes)) {
  if (!v?.at || (Date.parse(today) - Date.parse(v.at)) / DAY > maxAge) { delete routes[k]; continue; }
  v.items = (v.items || []).filter((it) => it.legs[0].dep.slice(0, 10) > today);
}
if (anywhere && (Date.parse(today) - Date.parse(anywhere.at)) / DAY > maxAge) anywhere = null;
if (anywhere) anywhere.rows = anywhere.rows.filter((x) => !x.date || x.date > today);

// lo storico: una riga per prezzo visto, un file al mese
if (rows.length) fs.appendFileSync(path.join(OUT, 'storico', `${today.slice(0, 7)}.jsonl`), rows.map((x) => JSON.stringify(x)).join('\n') + '\n');
const storico = fs.readdirSync(path.join(OUT, 'storico')).filter((f) => f.endsWith('.jsonl')).sort();
const snap = { at: today, origin: { code: O.code, name: O.name, lon: O.lon, lat: O.lat }, start, end, mete: CONF.mete, routes, anywhere, storico, consulted: [...consulted], by: st.via === 'token' ? 'github' : 'mac' };
fs.writeFileSync(file, JSON.stringify(snap));
say(`fatto: ${ok} ricerche riuscite, ${failed} non riuscite, ${rows.length} prezzi nuovi nello storico`);
if (!ok && failed) process.exitCode = 1;
