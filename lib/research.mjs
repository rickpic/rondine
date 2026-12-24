// Rondine — le ricerche fatte dal tuo Claude sul web (lib/providers/claude-web.mjs), trasformate nelle stesse
// soluzioni del motore: una meta, ovunque, più tappe. Ogni prezzo trovato finisce nello storico con la sua fonte,
// così la vedetta e le reti imparano da prezzi veri.
'use strict';
import * as claude from './providers/claude-web.mjs';
import * as engine from './engine.mjs';
import { resolveWhen, resolveTrip, isWeekendStart } from './periods.mjs';
import { resolvePlace, BY_IATA, AIRPORTS, km, cityOf, originOf, CAPITALS } from './airports.mjs';
import { withCapitals } from './studio-view.mjs';
import { CARRIERS, carrierName, carrierType, bagCost } from './hacks.mjs';
import { settings, log } from './store.mjs';
import * as studio from './studio.mjs';

const DAY = 864e5;
const dnum = (s) => Math.floor(Date.parse(s.slice(0, 10) + 'T00:00:00Z') / DAY);
const dstr = (n) => new Date(n * DAY).toISOString().slice(0, 10);
const addDays = (s, n) => dstr(dnum(s) + n);
const today = () => new Date().toISOString().slice(0, 10);
const air = (c) => BY_IATA.get(c) || AIRPORTS.find((a) => a.metro === c);
const NAME2CODE = new Map(Object.entries(CARRIERS).map(([c, [n]]) => [n.toLowerCase(), c]));
function carrierOf(o) {
  const c = String(o.airline_code || '').toUpperCase(); if (CARRIERS[c]) return c;
  const n = String(o.airline || '').toLowerCase().split(/[+,/]| e /)[0].trim();
  if (NAME2CODE.has(n)) return NAME2CODE.get(n);
  for (const [name, code] of NAME2CODE) if (n && (n.includes(name) || name.includes(n))) return code;
  return o.airline || '??';
}
const isDate = (s) => /^\d{4}-\d{2}-\d{2}$/.test(s || '');
const isTime = (s) => /^\d{1,2}:\d{2}$/.test(s || '');
const host = (u) => { try { return new URL(u).hostname.replace(/^www\./, ''); } catch { return ''; } };

// un'offerta di Claude diventa un biglietto come quelli delle altre fonti
export function itemOf(o, fallbackFrom, fallbackTo) {
  if (!isDate(o.date) || !(o.price_eur > 0) || o.date < today()) return null;
  const from = BY_IATA.has(String(o.from).toUpperCase()) ? String(o.from).toUpperCase() : fallbackFrom;
  const to = BY_IATA.has(String(o.to).toUpperCase()) ? String(o.to).toUpperCase() : fallbackTo;
  if (!from || !to || from === to) return null;
  const c = carrierOf(o), A = air(from), B = air(to);
  const min = o.duration_min > 0 ? o.duration_min : A && B ? Math.round(45 + km(A, B) / 13) : null;
  const dep = `${o.date}T${isTime(o.dep_time) ? o.dep_time.padStart(5, '0') : '00:00'}`;
  let arr = null;
  if (isTime(o.arr_time)) { arr = `${o.date}T${o.arr_time.padStart(5, '0')}`; if (arr <= dep) arr = `${addDays(o.date, 1)}T${o.arr_time.padStart(5, '0')}`; }
  else if (min && isTime(o.dep_time)) arr = new Date(Date.parse(dep + ':00Z') + min * 6e4).toISOString().slice(0, 16);
  const legs = [{ from, to, dep, arr, carrier: c, flight: '', min, noTime: !isTime(o.dep_time), via: o.via || null }];
  return { id: `cl-${from}-${to}-${o.date}-${c}-${o.price_eur}`, price: Math.round(o.price_eur), currency: 'EUR', legs, stops: o.stops ?? (o.via ? 1 : 0), durationMin: min, carriers: [c], ctype: carrierType(c), oneTicket: true, roundTrip: isDate(o.return_date), returnDate: isDate(o.return_date) ? o.return_date : null, source: 'claude', sourceName: o.source_name || host(o.source_url), link: o.source_url || null, exact: !!o.exact };
}
// quello che trova il tuo Claude entra nei dati di studio: gli stessi del sito online (lib/studio.mjs)
function study(fn) { try { const snap = studio.load(); const r = fn(snap); studio.expire(snap); studio.save(snap); return r; } catch (e) { log('studio', e.message); return null; } }
const stepper = (onProgress) => (st) => onProgress({ step: 'claude', kind: st.kind, group: st.group, total: st.total, msg: st.kind === 'inizio' ? `Il tuo Claude verifica ${st.total} gruppi di fonti` : st.kind === 'fatto' ? `${st.group}: ${st.failed ? 'non riuscito' : 'fatto'}` : `${st.group ? `Claude (${st.group})` : 'Claude'} ${st.kind === 'cerca' ? 'cerca: ' : 'legge '}${st.text}` });
const span = (w) => ({ start: w.windows[0].start, end: w.windows.slice(0, 6).at(-1).end });

// ------------------------------------------------------------------ una meta
export async function plan(q, onProgress = () => {}, { signal = null } = {}) {
  const s = settings(), bag = q.bag || s.bag, hourValue = q.hourValue ?? s.hourValue, t0 = today();
  const O = originOf(q.from || 'ROM'); if (!O) throw new Error(`Non conosco la partenza "${q.from}".`);
  const place = resolvePlace(q.to); if (!place) throw new Error(`Non conosco la meta "${q.to}".`);
  const dest = place.code, destAir = place.airports, D0 = destAir[0], dist = km(O.main, D0);
  const when = q.start ? resolveWhen({ start: q.start, end: q.end || q.start, weekend: q.weekend }, t0) : resolveWhen(q.when || '', t0);
  if (!when.windows.length) throw new Error('Quel periodo è già passato: scegline uno futuro.');
  const trip = resolveTrip(typeof q.when === 'string' ? q.when : '', { oneWay: q.oneWay, nightsMin: q.nightsMin, nightsMax: q.nightsMax });
  if (when.weekend || q.weekend) { trip.weekend = true; if (q.nightsMin == null) Object.assign(trip, { nightsMin: 1, nightsMax: 3 }); }
  const { start, end } = span(when);
  const alts = O.alts.slice(0, 3).map(cityOf);
  const task = `Trova i voli più economici da ${O.name} (aeroporti ${O.airports.join(', ')}) a ${place.name} (aeroporti ${destAir.map((a) => a.iata).join(', ')}), con partenza tra il ${start} e il ${end}${trip.oneWay ? ', solo andata' : `, andata e ritorno con ${trip.nightsMin}-${trip.nightsMax} notti sul posto${trip.weekend ? ' (partenza giovedì, venerdì o sabato e ritorno domenica o lunedì)' : ''}`}. Bagaglio: ${({ zaino: 'solo uno zaino sotto il sedile', trolley: 'un trolley a bordo', stiva: 'una valigia in stiva' })[bag] || bag}.
Riporta le offerte trovate: l'andata è la tratta 1${trip.oneWay ? '' : ', il ritorno la tratta 2 (da ' + place.name + ' a ' + O.name + '); un prezzo di andata e ritorno è la tratta 1 con return_date'}. Per ogni offerta indica la compagnia e, se la pagina li mostra, orari, durata e scali. Cerca in particolare i giorni e i mesi più economici del periodo, le partenze da aeroporti vicini (${alts.join(', ')}), gli scali con due biglietti separati negli hub, le compagnie low cost anche a lungo raggio. Oggi è il ${t0}.`;
  onProgress({ step: 'claude', msg: `Chiedo a ${(s.claudeGroups?.length || claude.SOURCE_GROUPS.length)} Claude insieme di cercare ${O.name} → ${place.name}, ognuno su un gruppo di fonti` });
  const r = await claude.researchAll(task, { onStep: stepper(onProgress), model: s.claudeModel || 'sonnet', groups: s.claudeGroups, signal });
  const outs = [], backs = [], rts = [];
  for (const o of r.offers) {
    const back = o.tratta === 2;
    const it = itemOf(o, back ? D0.iata : O.main.iata, back ? O.main.iata : D0.iata); if (!it) continue;
    if (it.roundTrip) rts.push(it); else (back ? backs : outs).push(it);
  }
  study((snap) => studio.addRoute(snap, { from: O.code, to: dest, offers: r.offers, tips: r.tips, consulted: r.consulted }));
  if (!outs.length && !rts.length) throw new Error(`Claude non ha trovato prezzi per ${place.name} in questo periodo${r.tips.length ? ': ' + r.tips[0] : ''}. Prova un altro periodo.`);
  const mk = (it, kind, extra = []) => { const { hacks, notes } = engine.hacksOf(it, extra); const p = engine.leg({ kind, tickets: [it], ground: null, hacks, bag, hourValue, notes }); return p; };
  const cands = [];
  const outParts = outs.map((it) => mk(it, O.airports.includes(it.legs[0].from) ? 'biglietto-unico' : 'altro-aeroporto', O.airports.includes(it.legs[0].from) ? [] : ['alt-partenza']));
  if (trip.oneWay) for (const p of outParts) cands.push({ out: p });
  else {
    const backParts = backs.map((it) => { const p = mk(it, 'sola-andata', O.airports.includes(it.legs.at(-1).to) ? [] : ['open-jaw']); p.date = it.legs[0].dep.slice(0, 10); return p; });
    for (const o of outParts) {
      const d0 = o.dep.slice(0, 10); let best = null;
      for (const b of backParts) { const n = dnum(b.date) - dnum(d0); if (n < Math.max(1, trip.nightsMin - 1) || n > trip.nightsMax + 1 || b.dep <= (o.arr || o.dep)) continue; if (!best || b.score < best.score) { best = b; best.nights = n; } }
      if (best) cands.push({ out: o, back: best });
    }
    for (const it of rts) {
      // un andata e ritorno vale solo se dura quanto hai chiesto (con un giorno di margine), e mai nello stesso giorno
      const nn = dnum(it.returnDate) - dnum(it.legs[0].dep.slice(0, 10));
      if (nn < Math.max(1, trip.nightsMin - 1) || nn > trip.nightsMax + 1) continue;
      const out = mk(it, 'andata-ritorno', []);
      const ret = it.returnDate, bk = { kind: 'stesso-biglietto', unknown: true, tickets: [], price: 0, bags: bagsOf(it, bag), ground: null, hacks: [], notes: ['Gli orari del ritorno li scegli sul sito: il prezzo trovato è già di andata e ritorno.'], dep: ret + 'T12:00', arr: ret + 'T20:00', from: dest, to: it.legs[0].from, date: ret, nights: dnum(ret) - dnum(it.legs[0].dep.slice(0, 10)) };
      bk.total = bk.bags; bk.totalMin = it.durationMin || out.totalMin; bk.score = bk.total + (bk.totalMin / 60) * hourValue;
      cands.push({ out, back: bk, rt: true });
    }
    // nessuna coppia con le notti chieste: non propongo un'altra durata (prima lo faceva, ed era sbagliato)
  }
  if (!cands.length) throw new Error(outs.length && backs.length ? `Claude ha trovato andate e ritorni, ma nessun ritorno dopo ${trip.nightsMin}-${trip.nightsMax} notti: prova con più notti, un altro periodo o "Solo andata".` : 'Claude ha trovato solo l\'andata o solo il ritorno: prova con "Solo andata" o un periodo più ampio.');
  // il calendario: il prezzo più basso visto per ogni giorno di partenza
  const byDay = new Map(); for (const it of [...outs, ...rts]) { const d = it.legs[0].dep.slice(0, 10); if (!byDay.has(d) || byDay.get(d).price > it.price) byDay.set(d, { date: d, price: it.price, carriers: it.carriers, source: 'claude' }); }
  // il calendario copre solo i mesi in cui Claude ha visto prezzi (al massimo due), non tutto il periodo
  const calendar = []; const c0 = [...byDay.keys()].sort();
  let cs = c0[0].slice(0, 8) + '01'; const last = c0.at(-1), ce = dstr(dnum(new Date(Date.UTC(+last.slice(0, 4), +last.slice(5, 7), 1)).toISOString()) - 1);
  if (dnum(ce) - dnum(cs) > 61) cs = last.slice(0, 8) + '01'; if (cs < addDays(t0, 1)) cs = addDays(t0, 1);
  for (let d = cs; d <= ce && calendar.length < 70; d = addDays(d, 1)) calendar.push({ ...(byDay.get(d) || { date: d, price: null }), weekendOk: !trip.weekend || isWeekendStart(d) });
  const months = [], mm = new Map(); for (const [d, v] of byDay) { const m = d.slice(0, 7); if (!mm.has(m) || mm.get(m).min > v.price) mm.set(m, { month: m, min: v.price, date: d }); }
  for (const v of [...mm.values()].sort((a, b) => (a.month < b.month ? -1 : 1))) months.push(v);
  const cheapM = months.slice().sort((a, b) => a.min - b.min)[0]; if (cheapM) cheapM.current = true;
  const sources = [...new Set([...outs, ...backs, ...rts].map((x) => x.sourceName).filter(Boolean))];
  const notes = [`Prezzi veri trovati dal tuo Claude sul web il ${t0}${sources.length ? ' su ' + sources.join(', ') : ''}. Un prezzo "da" è indicativo: aprilo dal link e controllalo prima di pagare.`];
  return engine.finishPlan({ cands, O, HOMEA: O.airports, useGround: false, q, start: cs, end: ce, bag, hourValue, when, trip, chosen: { label: when.label }, dest, place, destAir, region: D0.region, dist, D0, dates: [...byDay.keys()].sort().slice(0, 3), calendar, months, notes, demo: false, nSearch: r.searches, t0, extra: { by: 'claude', studyTips: r.tips, research: { searches: r.searches, fetches: r.fetches, consulted: r.consulted, sources, groups: r.groups, failed: r.failed } } });
}
function bagsOf(it, bag) { const long = (it.durationMin || 0) > 330; return bagCost(it.carriers[0], bag, long) * (it.roundTrip ? 2 : 1); }

// ------------------------------------------------------------------ ovunque
export async function explore(q, onProgress = () => {}, { signal = null } = {}) {
  const s = settings(), bag = q.bag || s.bag, t0 = today();
  const O = originOf(q.from || 'ROM'); if (!O) throw new Error(`Non conosco la partenza "${q.from}".`);
  const when = q.start ? resolveWhen({ start: q.start, end: q.end || q.start, weekend: q.weekend }, t0) : resolveWhen(q.when || '', t0);
  if (!when.windows.length) throw new Error('Quel periodo è già passato: scegline uno futuro.');
  const trip = resolveTrip(typeof q.when === 'string' ? q.when : '', { oneWay: q.oneWay, nightsMin: q.nightsMin, nightsMax: q.nightsMax });
  if (when.weekend || q.weekend) { trip.weekend = true; if (q.nightsMin == null) Object.assign(trip, { nightsMin: 1, nightsMax: 3 }); }
  const area = engine.areaFrom(q.to), { start, end } = span(when);
  // le capitali della zona: Claude deve guardarle tutte, non solo le prime mete di una pagina "Ovunque"
  const caps = CAPITALS.map((c) => BY_IATA.get(c) || AIRPORTS.find((a) => a.metro === c)).filter((a) => a && (!area || area.test(a)) && !O.airports.includes(a.iata) && a.metro !== O.code).map((a) => cityOf(a.metro || a.iata) || a.city);
  const task = `Trova le mete più economiche da ${O.name} (aeroporti ${O.airports.join(', ')})${area ? ' ' + area.label : ' verso ovunque nel mondo'}, con partenza tra il ${start} e il ${end}${trip.oneWay ? ', solo andata' : `, andata e ritorno con ${trip.nightsMin}-${trip.nightsMax} notti${trip.weekend ? ' (un weekend)' : ''}`}. Usa le pagine "Ovunque", "mete economiche da ${O.name}", "voli economici da ${O.name}" di Skyscanner, Kayak, Momondo, Google Voli e simili. Riporta in destinations da 20 a 60 mete diverse con il prezzo più basso visto, il codice IATA della città o dell'aeroporto e le date se le vedi; il prezzo è di andata e ritorno se ${trip.oneWay ? 'mai' : 'la pagina lo dice, altrimenti di sola andata (mettilo nei trucchi)'}. Lascia offers vuoto. Per ogni meta indica sempre il giorno di partenza (date) e la compagnia (airline) di quel prezzo; se la pagina "Ovunque" non li mostra, apri la pagina della rotta su quel sito e prendili da lì. Una meta senza data vale poco. Oltre alle mete più economiche, cerca un prezzo per ognuna di queste capitali e mettile in destinations se lo trovi: ${caps.join(', ')}${area ? `; poi aggiungi tutte le altre città ${area.label} che trovi con un prezzo` : ''}. Oggi è il ${t0}.`;
  onProgress({ step: 'claude', msg: `Chiedo al tuo Claude le mete più economiche da ${O.name}${area ? ' ' + area.label : ''}` });
  const r = await claude.researchAll(task, { onStep: stepper(onProgress), model: s.claudeModel || 'sonnet', groups: s.claudeGroups, signal });
  const seen = new Map();
  for (const d of r.destinations) {
    const code = String(d.iata || '').toUpperCase(), a = air(code) || resolvePlace(d.city)?.airports?.[0]; if (!a || !(d.price_eur > 0)) continue;
    const c = a.metro || a.iata; if (O.airports.includes(a.iata) || c === O.code) continue; if (area && !area.test(a)) continue;
    // senza la data di ritorno il prezzo è di sola andata: il bagaglio si conta una volta e la meta resta un «da»
    const partial = !trip.oneWay && !isDate(d.return_date), long = km(O.main, a) >= 4200, est = Math.round(d.price_eur + bagCost(long ? 'TK' : 'FR', bag, long) * (trip.oneWay || partial ? 1 : 2));
    const row = { code: c, iata: a.iata, name: cityOf(c) || d.city, country: a.country, region: a.region, lon: a.lon, lat: a.lat, km: Math.round(km(O.main, a)), total: est, partial, undated: !isDate(d.date), seen: t0, price: Math.round(d.price_eur), out: { date: isDate(d.date) ? d.date : null, price: Math.round(d.price_eur), stops: null, carriers: d.airline ? [d.airline] : [] }, back: isDate(d.return_date) ? { date: d.return_date, price: null, carriers: [] } : null, nights: isDate(d.date) && isDate(d.return_date) ? dnum(d.return_date) - dnum(d.date) : null, source: d.source_name || host(d.source_url), link: d.source_url, exact: !!d.exact };
    if (!seen.has(c) || seen.get(c).total > row.total) seen.set(c, row);
  }
  const soft = (x) => (x.partial || x.undated ? 1 : 0), list = [...seen.values()].sort((a, b) => soft(a) - soft(b) || a.total - b.total).slice(0, 40); list.forEach((x, i) => { x.rank = i + 1; });
  if (!list.length) throw new Error('Claude non ha trovato mete con un prezzo in questo periodo: prova un periodo più ampio.');
  study((snap) => studio.addAnywhere(snap, { from: O.code, destinations: r.destinations, consulted: r.consulted }));
  return { kind: 'ovunque', by: 'claude', ground: false, query: { ...q, bag, start, end }, period: { kind: when.kind, label: when.label, weekend: !!trip.weekend }, trip, region: area?.id || null, area: area ? { id: area.id, label: area.label } : null, results: withCapitals(list, { home: O.main, ok: (a) => !area || area.test(a), O, area }), demo: false, tried: list.length, home: { code: O.code, name: O.name, lon: O.lon, lat: O.lat }, research: { searches: r.searches, fetches: r.fetches, consulted: r.consulted, tips: r.tips } };
}

// ------------------------------------------------------------------ più tappe
export async function multi(q, onProgress = () => {}, { signal = null } = {}) {
  const s = settings(), t0 = today();
  const { O, legs } = engine.multiLegs(q);
  const when = q.start ? resolveWhen({ start: q.start, end: q.end || q.start }, t0) : resolveWhen(q.when || '', t0);
  if (!when.windows.length) throw new Error('Quel periodo è già passato: scegline uno futuro.');
  const { start, end } = { start: when.windows[0].start, end: when.windows.slice(0, 3).at(-1).end };
  let lo = start, hi = end; const ranges = legs.map((l, i) => { if (i) { lo = addDays(lo, l.nights - 1); hi = addDays(hi, l.nights + 2); } return [lo, hi]; });
  const task = `Trova i prezzi più bassi per questo viaggio a più tappe, un biglietto per tratta:\n${legs.map((l, i) => `tratta ${i + 1}: da ${cityOf(l.from)} a ${cityOf(l.to)}, partenza tra il ${ranges[i][0]} e il ${ranges[i][1]}${i ? ` (dopo circa ${l.nights} notti)` : ''}`).join('\n')}\nPer ogni tratta riporta più offerte con date diverse, così posso combinare le date più economiche. Bagaglio: ${q.bag || s.bag}. Oggi è il ${t0}.`;
  onProgress({ step: 'claude', msg: `Chiedo al tuo Claude i prezzi di ${legs.length} tratte` });
  const r = await claude.researchAll(task, { onStep: stepper(onProgress), model: s.claudeModel || 'sonnet', groups: s.claudeGroups, signal });
  const per = legs.map(() => []);
  for (const o of r.offers) { const i = (o.tratta || 1) - 1; if (!legs[i]) continue; const L = legs[i], it = itemOf(o, air(L.from)?.iata, air(L.to)?.iata); if (it && !it.roundTrip) per[i].push(it); }
  study((snap) => legs.forEach((L, i) => studio.addRoute(snap, { from: L.from, to: L.to, offers: r.offers.filter((o) => (o.tratta || 1) - 1 === i).map((o) => ({ ...o, tratta: 1 })), consulted: r.consulted })));
  const src = {
    calendar: async (i, from, to, a, b) => { const m = new Map(); for (const it of per[i]) { const d = it.legs[0].dep.slice(0, 10); if (d >= a && d <= b && (!m.has(d) || m.get(d) > it.price)) m.set(d, it.price); } return [...m].map(([date, price]) => ({ date, price })); },
    items: async (i, from, to, date) => per[i].filter((it) => it.legs[0].dep.startsWith(date)),
  };
  const res = await engine.multi({ ...q, flex: 2 }, onProgress, src);
  return { ...res, by: 'claude', demo: false, searches: r.searches, notes: [`Prezzi veri trovati dal tuo Claude sul web il ${t0}.`, ...res.notes, ...r.tips], research: { searches: r.searches, fetches: r.fetches, consulted: r.consulted } };
}

// la vedetta: il prezzo di oggi di un volo preciso (solo andata)
export async function priceToday({ from, to, date }) {
  const s = settings(), task = `Trova il prezzo più basso di oggi per un volo di sola andata da ${cityOf(from)} (${from}) a ${cityOf(to)} (${to}) il ${date}. Riporta da 3 a 8 offerte (tratta 1) da fonti diverse. Oggi è il ${today()}.`;
  const r = await claude.researchAll(task, { model: s.claudeModel || 'sonnet', timeoutMs: 4 * 60e3, groups: s.claudeGroups, perGroup: { searches: 3, pages: 3 } });
  const items = r.offers.map((o) => itemOf(o, air(from)?.iata, air(to)?.iata)).filter((x) => x && !x.roundTrip && x.legs[0].dep.startsWith(date));
  study((snap) => studio.addRoute(snap, { from, to, offers: r.offers.map((o) => ({ ...o, tratta: 1 })), consulted: r.consulted })); log('vedetta claude', from, to, date, items.length, 'prezzi');
  return items;
}
