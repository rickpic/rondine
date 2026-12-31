// Rondine — il motore dei trucchi.
// Da Roma a una meta (o ovunque), in un periodo detto anche a parole ("un weekend a marzo", "in primavera",
// "quando costa meno"), andata e ritorno o solo andata. Prova il calendario e i mesi del periodo, gli aeroporti
// alternativi in partenza e in arrivo, i biglietti separati con scalo fai da te negli hub, il ritorno con le sue
// date (anche verso un altro aeroporto italiano) e il biglietto di andata e ritorno unico contro due sole andate.
// Aggiunge bagaglio, viaggio via terra, cambio d'aeroporto, notte in albergo e rischio di perdere la coincidenza,
// e mette tutto in fila per costo vero. La rete dice quanto dovrebbe costare ogni biglietto. Mai il hidden city.
'use strict';
import { resolvePlace, BY_IATA, km, HOME, ALT_ORIGINS, GROUND_FROM_ROME, transferBetween, cityOf, METROS, AIRPORTS, originOf } from './airports.mjs';
import { HUBS, GATEWAYS, STOPOVERS, bagCost, carrierName, carrierType } from './hacks.mjs';
import { resolveWhen, resolveTrip, nightsFor, isWeekendStart } from './periods.mjs';
import * as P from './providers/index.mjs';
import * as brain from './brain.mjs';
import { routeTricks } from './tricks.mjs';
import { withCapitals } from './studio-view.mjs';
import { settings } from './store.mjs';

const DAY = 864e5;
const dayNum = (s) => Math.floor(Date.parse(s.slice(0, 10) + 'T00:00:00Z') / DAY);
const dateOf = (n) => new Date(n * DAY).toISOString().slice(0, 10);
const addDays = (s, n) => dateOf(dayNum(s) + n);
const minutesBetween = (a, b) => (Date.parse(b) - Date.parse(a)) / 6e4;
const today = () => new Date().toISOString().slice(0, 10);
const air = (c) => BY_IATA.get(c) || AIRPORTS.find((a) => a.metro === c);

async function pool(tasks, n = 4) {   // poche ricerche alla volta, per non farsi bloccare dalle fonti
  const out = new Array(tasks.length); let i = 0;
  const yieldUI = typeof window !== 'undefined' ? () => new Promise((r) => setTimeout(r, 0)) : null;   // nel browser lascia respirare l'animazione
  await Promise.all(Array.from({ length: Math.min(n, tasks.length) }, async () => { while (i < tasks.length) { const k = i++; if (yieldUI) await yieldUI(); try { out[k] = await tasks[k](); } catch (e) { out[k] = { items: [], error: e.message }; } } }));
  return out;
}

export function bagsFor(it, bag, legs = it.legs) { if (!legs?.length) return 0; const long = legs.some((l) => km(air(l.from), air(l.to)) >= 4200); let eur = 0; const seen = new Set(); for (const l of legs) { if (it.oneTicket && seen.has(l.carrier)) continue; seen.add(l.carrier); eur += bagCost(l.carrier, bag, long); } return eur; }
const groundFor = (code) => (GROUND_FROM_ROME[code] ? { ...GROUND_FROM_ROME[code] } : null);
const missP = (buffer) => Math.max(0, .12 * Math.exp(-(buffer - 60) / 120));   // perdere la coincidenza, dal margine in minuti
const fmtDay = (s) => new Date(s + ':00Z').toLocaleString('it-IT', { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', timeZone: 'UTC' });
const describeTickets = (ts) => ts.filter((t) => t.legs?.length).map((t) => `${cityOf(t.legs[0].from)} → ${cityOf(t.legs.at(-1).to)} con ${[...new Set(t.carriers)].map(carrierName).join(' + ')}, ${fmtDay(t.legs[0].dep)}${t.stops ? `, ${t.stops} scal${t.stops > 1 ? 'i' : 'o'}` : ', diretto'}${t.price ? `: ${t.price} €` : ''}`).join(' · poi · ');

// un tratto (andata o ritorno): biglietti, viaggio via terra a Roma, bagaglio, extra
export function leg({ kind, tickets, ground, transfer, hotel, risk, hub, hacks, bag, hourValue, notes = [], bagLegs }) {
  const price = tickets.reduce((s, t) => s + (t.price || 0), 0), bags = bagLegs != null ? bagLegs : tickets.reduce((s, t) => s + bagsFor(t, bag), 0);
  const first = tickets[0].legs[0], last = tickets.at(-1).legs.at(-1);
  const flightMin = minutesBetween(first.dep, last.arr) || tickets.reduce((s, t) => s + (t.durationMin || 0), 0);
  const totalMin = flightMin + (ground?.min || 0) + 90;   // 90 minuti di aeroporto prima del primo volo
  const extras = (ground?.eur || 0) + (transfer?.eur || 0) + (hotel || 0);
  const total = price + bags + extras;
  return { kind, hub: hub || null, tickets, price, bags, ground, transfer, hotel: hotel || 0, risk: risk || null, total: Math.round(total), totalMin: Math.round(totalMin), score: Math.round(total + (totalMin / 60) * hourValue + (risk?.eur || 0)), hacks, notes, from: first.from, to: last.to, dep: first.dep, arr: last.arr, sources: [...new Set(tickets.map((t) => t.source))] };
}
const STOPOVER_NOTE = (via, sto) => `Scalo a ${cityOf(via)} con ${sto.carrier}: ${sto.text.charAt(0).toLowerCase() + sto.text.slice(1)}. Verifica le condizioni sul sito della compagnia.`;
export function hacksOf(it, extra = []) {
  const h = [...extra], via = it.legs.length > 1 ? it.legs[0].to : null;
  const sto = via && STOPOVERS[via] && it.carriers.some((c) => STOPOVERS[via].carrier.toLowerCase().includes(carrierName(c).toLowerCase().split(' ')[0])) ? STOPOVERS[via] : null;
  if (sto) h.push('stopover'); if (via && ['DXB', 'AUH', 'DOH', 'IST', 'SAW', 'MCT'].includes(via)) h.push('golfo');
  if (it.selfTransfer) h.push('auto-trasferimento');
  return { hacks: h, notes: sto ? [STOPOVER_NOTE(via, sto)] : [] };
}

// sceglie la finestra del periodo che costa meno (un mese di una stagione, uno dei prossimi sei mesi...)
async function pickWindow(when, dest, weekend, flexNeighbours, from = 'ROM') {
  const months = [];
  const minOf = (days) => days.filter((d) => d.price && (!weekend || isWeekendStart(d.date))).sort((a, b) => a.price - b.price)[0];
  for (const w of when.windows.slice(0, 6)) { const c = await P.calendar({ from, to: dest, start: w.start, end: w.end }); const b = minOf(c.days); months.push({ month: w.start.slice(0, 7), label: w.label, start: w.start, end: w.end, min: b?.price ?? null, date: b?.date ?? null, days: c.days, demo: c.demo }); }
  let chosen = months.filter((m) => m.min != null).sort((a, b) => a.min - b.min)[0] || months[0];
  if (when.windows.length === 1 && flexNeighbours && when.kind !== 'festa') {
    for (const off of [-1, 1]) {
      const m0 = new Date(chosen.start + 'T00:00:00Z'); m0.setUTCDate(1); m0.setUTCMonth(m0.getUTCMonth() + off); const ms = m0.toISOString().slice(0, 10);
      const me = new Date(Date.UTC(m0.getUTCFullYear(), m0.getUTCMonth() + 1, 0)).toISOString().slice(0, 10);
      if (me < addDays(today(), 3)) continue;
      const s = ms < addDays(today(), 2) ? addDays(today(), 2) : ms, c = await P.calendar({ from, to: dest, start: s, end: me }), b = minOf(c.days);
      if (b) months.push({ month: ms.slice(0, 7), label: '', start: s, end: me, min: b.price, date: b.date, neighbour: true });
    }
  }
  months.sort((a, b) => (a.month < b.month ? -1 : 1));
  chosen.current = true;
  return { chosen, months: months.map(({ days, ...m }) => m) };
}

// ------------------------------------------------------------------ una meta
// q: { to, when (testo o {start,end}) | start+end, oneWay, nightsMin, nightsMax, bag, hourValue, risk: 'basso'|'medio', flex }
export async function plan(q, onProgress = () => {}) {
  const s = settings(), bag = q.bag || s.bag, hourValue = q.hourValue ?? s.hourValue, allowSelf = q.risk !== 'basso';
  const O = originOf(q.from || 'ROM'); if (!O) throw new Error(`Non conosco la partenza "${q.from}". Scrivi una città o un codice IATA.`);
  const HOMEA = O.airports;
  const useGround = (q.ground ?? !!s.groundTransport) && O.isRome, G = (code) => (useGround ? groundFor(code) || groundFor('FCO') : null);   // il treno fino all'aeroporto si sa solo da Roma   // il treno o il bus fino all'aeroporto
  const place = resolvePlace(q.to); if (!place) throw new Error(`Non conosco la meta "${q.to}". Prova con il codice IATA o il nome di una città.`);
  const dest = place.code, destAir = place.airports, D0 = destAir[0], region = D0.region;
  if (O.code === dest || HOMEA.some((c) => destAir.some((a) => a.iata === c))) throw new Error('La partenza e la meta coincidono.');
  const dist = km(O.main, D0), long = dist >= 4200, t0 = today();
  const when = q.start ? resolveWhen({ start: q.start, end: q.end || q.start, weekend: q.weekend }, t0) : resolveWhen(q.when || '', t0);
  if (!when.windows.length) throw new Error('Quel periodo è già passato: scegline uno futuro.');
  const trip = resolveTrip(typeof q.when === 'string' ? q.when : '', { oneWay: q.oneWay, nightsMin: q.nightsMin ?? q.stay, nightsMax: q.nightsMax ?? q.stay });
  if (when.weekend || q.weekend) { trip.weekend = true; if (q.nightsMin == null) Object.assign(trip, { nightsMin: 1, nightsMax: 3 }); }
  const st = P.status(), sparse = st.source === 'raccolta', cheapExplore = st.demo || sparse || ['aviasales', 'kiwi', 'skyscanner'].some((id) => st.sources.find((x) => x.id === id)?.configured);
  const budget = sparse ? { dates: 8, alts: 0, hubs: 0, back: 60 } : cheapExplore ? { dates: q.maxDates || 3, alts: long ? 3 : 5, hubs: 7, back: 10 } : { dates: 1, alts: 2, hubs: 3, back: 3 };
  // con i prezzi raccolti (pochi giorni sparsi) il ritorno si cerca dopo ogni durata possibile, con un giorno di margine
  const nightsList = (d) => (sparse && !trip.oneWay ? (trip.weekend ? nightsFor(d, trip) : Array.from({ length: trip.nightsMax - trip.nightsMin + 3 }, (_, i) => trip.nightsMin - 1 + i).filter((n) => n >= 1)) : nightsFor(d, trip));
  const notes = [];
  if (!cheapExplore) notes.push('Senza Aviasales, Kiwi o Skyscanner esploro poco per non consumare le ricerche di Google: collega il token gratuito di Aviasales per provare più date e più hub.');

  // 1. il periodo: la finestra che costa meno, il calendario, i mesi vicini
  onProgress({ step: 'calendario', msg: `Guardo ${when.windows.length > 1 ? `${when.windows.length} mesi (${when.label})` : `ogni giorno ${when.windows[0].label ? 'di ' + when.windows[0].label : `dal ${when.windows[0].start} al ${when.windows[0].end}`}`} per ${place.name}` });
  const { chosen, months } = await pickWindow(when, dest, trip.weekend, q.flex !== false, O.code);
  const start = chosen.start, end = chosen.end;
  const cal = await P.calendar({ from: O.code, to: dest, start, end });
  const fairDay = (date) => brain.fair({ from: O.main.iata, to: D0.iata, dep: date, seen: t0, stops: long ? 1 : 0, ctype: long ? 'fs' : 'lc', oneWay: true });
  const calendar = cal.days.map((d) => { const f = fairDay(d.date); return { ...d, fair: f?.fair ?? null, weekendOk: !trip.weekend || isWeekendStart(d.date) }; });
  let dates = calendar.filter((d) => d.price && d.weekendOk).sort((a, b) => a.price - b.price).slice(0, budget.dates).map((d) => d.date);
  if (!dates.length) dates = [calendar.find((d) => d.weekendOk)?.date || start];
  onProgress({ step: 'date', msg: `Le partenze più promettenti: ${dates.join(', ')}` });

  // 2. l'andata: da Roma, dagli aeroporti alternativi, verso gli hub e dagli hub
  const alts = O.isRome ? ALT_ORIGINS.filter((c) => !long || ['NAP', 'MXP', 'BLQ', 'BGY', 'PSA', 'VCE'].includes(c)).sort((a, b) => GROUND_FROM_ROME[a].eur - GROUND_FROM_ROME[b].eur).slice(0, budget.alts) : O.alts.slice(0, budget.alts);
  const hubs = [...new Set([...(GATEWAYS[D0.iata] || []), ...(HUBS[region] || [])])].filter((h) => !destAir.some((a) => a.iata === h) && !HOMEA.includes(h) && h !== dest && h !== O.code && (BY_IATA.get(h)?.metro !== dest) && (BY_IATA.get(h)?.metro !== O.code)).filter((h) => air(h) && km(O.main, air(h)) < dist * 1.05 && km(O.main, air(h)) > 250).slice(0, budget.hubs);
  const jobs = [], tag = [];
  for (const d of dates) {
    jobs.push(() => P.search({ from: O.code, to: dest, date: d })); tag.push({ t: 'home', d });
    for (const a of alts) { jobs.push(() => P.search({ from: a, to: dest, date: d })); tag.push({ t: 'alt', d, a }); }
    if (allowSelf) for (const h of hubs) for (const dd of [d, addDays(d, -1)]) { jobs.push(() => P.search({ from: O.code, to: h, date: dd })); tag.push({ t: 'leg1', d, h, dd }); }
    if (allowSelf) for (const h of hubs) for (const dd of [d, addDays(d, 1)]) { jobs.push(() => P.search({ from: h, to: dest, date: dd })); tag.push({ t: 'leg2', d, h, dd }); }
  }
  onProgress({ step: 'ricerche', msg: `${jobs.length} ricerche per l'andata: ${O.name}, ${alts.length} aeroporti alternativi${allowSelf ? `, ${hubs.length} hub (${hubs.join(', ')})` : ''}` });
  const res = await pool(jobs, cheapExplore && !st.demo ? 4 : 8);
  let anyDemo = res.some((r) => r?.demo), nSearch = jobs.length;

  const cands = [];
  for (let i = 0; i < jobs.length; i++) {
    const tg = tag[i], items = res[i]?.items || [];
    if (tg.t === 'home' || tg.t === 'alt') for (const it of items.slice(0, 4)) {
      const o = it.legs[0].from, ground = G(o);
      const base = []; if (tg.t === 'alt') base.push('alt-partenza'); if (destAir.length > 1 && it.legs.at(-1).to !== destAir[0].iata) base.push('alt-arrivo'); if (dates.length > 1 || when.windows.length > 1) base.push('date-flessibili');
      const { hacks, notes: n } = hacksOf(it, base);
      cands.push({ out: leg({ kind: tg.t === 'alt' ? 'altro-aeroporto' : 'biglietto-unico', tickets: [it], ground, hacks, bag, hourValue, notes: n }) });
    }
  }
  if (allowSelf) for (const d of dates) for (const h of hubs) {
    const L1 = tag.map((t, i) => (t.t === 'leg1' && t.d === d && t.h === h ? res[i]?.items || [] : [])).flat().slice(0, 12);
    const L2 = tag.map((t, i) => (t.t === 'leg2' && t.d === d && t.h === h ? res[i]?.items || [] : [])).flat().slice(0, 12);
    let best = null;
    for (const a of L1) for (const b of L2) {
      const arrA = a.legs.at(-1), depB = b.legs[0]; if (!arrA.arr || !depB.dep) continue;
      const tr = transferBetween(arrA.to, depB.from); if (!tr) continue;
      const lay = minutesBetween(arrA.arr, depB.dep), need = (km(air(depB.from), air(b.legs.at(-1).to)) >= 4200 ? 240 : 180) + tr.min;
      if (lay < need || lay > 26 * 60) continue;
      const night = lay > 8 * 60 && (new Date(arrA.arr + ':00Z').getUTCHours() >= 20 || new Date(depB.dep + ':00Z').getUTCHours() < 8 || lay > 14 * 60);
      const p = missP(lay - tr.min), risk = { p, eur: Math.round(p * b.price * 1.6), buffer: Math.round(lay) };
      const hacks = ['auto-trasferimento']; if (dates.length > 1) hacks.push('date-flessibili');
      if (['DXB', 'AUH', 'SHJ', 'DOH', 'IST', 'SAW', 'MCT'].includes(h)) hacks.push('golfo');
      if (b.ctype === 'lh') hacks.push('lowcost-lungo'); if (GATEWAYS[D0.iata]?.includes(h)) hacks.push('posizionamento');
      const n = [`Due biglietti separati: a ${cityOf(h)} hai ${Math.floor(lay / 60)} h ${Math.round(lay % 60)} min${tr.min ? `, compreso il cambio d'aeroporto (${tr.min} min)` : ''}. Se il primo volo ritarda nessuno ti protegge.`];
      if (bag === 'stiva') n.push(`Con la valigia in stiva devi ritirarla e riconsegnarla a ${cityOf(h)}: controlla se ti serve un visto per uscire dall'aeroporto.`);
      if (night) n.push(`Notte a ${cityOf(h)}: ho aggiunto 55 € di albergo vicino all'aeroporto.`);
      if (STOPOVERS[h]) n.push(`Già che ci sei: ${STOPOVERS[h].text}.`);
      const c = leg({ kind: 'fai-da-te', hub: h, tickets: [a, b], ground: G(a.legs[0].from), transfer: tr.min ? tr : null, hotel: night ? 55 : 0, risk, hacks, bag, hourValue, notes: n });
      if (!best || c.score < best.score) best = c;
    }
    if (best) cands.push({ out: best });
  }

  // 3. il ritorno: sole andate verso Roma (o verso un aeroporto vicino a casa) e biglietti di andata e ritorno
  let rtNote = null;
  if (!trip.oneWay) {
    cands.sort((a, b) => a.out.score - b.out.score);
    const backDates = [];
    for (const c of cands) for (const n of nightsList((c.out.arr || c.out.dep).slice(0, 10))) { const r = addDays((c.out.arr || c.out.dep).slice(0, 10), n); if (!backDates.includes(r) && backDates.length < budget.back) backDates.push(r); }
    const homeAlts = long ? alts.slice(0, 1) : alts.slice(0, 2);
    const bj = [], bt = [];
    for (const r of backDates) { bj.push(() => P.search({ from: dest, to: O.code, date: r })); bt.push({ r, to: O.code }); for (const a of homeAlts) { bj.push(() => P.search({ from: dest, to: a, date: r })); bt.push({ r, to: a }); } }
    // andata e ritorno con lo stesso biglietto: le due date migliori, per ogni durata
    for (const d of dates.slice(0, 2)) for (const n of nightsFor(d, trip)) { const r = addDays(d, n + (long ? 1 : 0)); bj.push(() => P.search({ from: O.code, to: dest, date: d, ret: r })); bt.push({ rt: true, d, r }); }
    onProgress({ step: 'ritorno', msg: `${bj.length} ricerche per il ritorno: ${backDates.length} date${homeAlts.length ? `, anche verso ${homeAlts.map(cityOf).join(' e ')}` : ''}, e l'andata e ritorno con un biglietto solo` });
    const br = await pool(bj, cheapExplore && !st.demo ? 4 : 8); nSearch += bj.length; anyDemo ||= br.some((x) => x?.demo);
    const backBy = new Map();
    br.forEach((x, i) => {
      const tg = bt[i]; if (tg.rt) return;
      for (const it of (x?.items || []).slice(0, 4)) {
        const home = it.legs.at(-1).to, ground = G(home);
        const base = []; if (!HOMEA.includes(home)) base.push('open-jaw');
        const { hacks, notes: n } = hacksOf(it, base);
        if (!HOMEA.includes(home)) n.push(ground ? `Torni a ${cityOf(home)} e prosegui per Roma: ${ground.how}, ${ground.eur} €.` : `Torni a ${cityOf(home)}, non a ${O.name}: conta il viaggio fino a casa.`);
        const r = leg({ kind: 'sola-andata', tickets: [it], ground, hacks, bag, hourValue, notes: n }); r.date = tg.r;
        (backBy.get(tg.r) || backBy.set(tg.r, []).get(tg.r)).push(r);
      }
    });
    for (const c of cands) {
      let best = null;
      for (const n of nightsList((c.out.arr || c.out.dep).slice(0, 10))) for (const r of backBy.get(addDays((c.out.arr || c.out.dep).slice(0, 10), n)) || []) { if (r.dep <= c.out.arr) continue; if (!best || r.score < best.score) { best = r; best.nights = n; } }
      c.back = best;
    }
    // i biglietti di andata e ritorno unici
    br.forEach((x, i) => {
      const tg = bt[i]; if (!tg.rt) return;
      for (const it of (x?.items || []).filter((y) => y.roundTrip).slice(0, 3)) {
        const outT = { ...it }, ground = G(it.legs[0].from), { hacks, notes: n } = hacksOf(it, dates.length > 1 ? ['date-flessibili'] : []);
        const out = leg({ kind: 'andata-ritorno', tickets: [outT], ground, hacks, bag, hourValue, notes: n, bagLegs: bagsFor(it, bag) });
        let back;
        if (it.backLegs?.length) { const bT = { ...it, link: it.backLink || it.link, seller: it.backSeller || it.seller, legs: it.backLegs, price: 0, stops: it.backStops ?? it.backLegs.length - 1, carriers: it.backCarriers || [...new Set(it.backLegs.map((l) => l.carrier))], durationMin: it.backDurationMin }; back = leg({ kind: 'stesso-biglietto', tickets: [bT], ground: G(it.backLegs.at(-1).to), hacks: [], bag, hourValue, notes: it.twoPurchases ? ['Andata e ritorno si comprano con due acquisti separati: il link del ritorno è qui.'] : [], bagLegs: bagsFor(it, bag, it.backLegs) }); }
        else { const g = G(it.legs[0].from), bg = bagsFor(it, bag); back = { kind: 'stesso-biglietto', unknown: true, tickets: [], price: 0, bags: bg, ground: g, total: bg + (g?.eur || 0), totalMin: (it.durationMin || 600) + (g?.min || 0) + 90, score: bg + (g?.eur || 0) + (((it.durationMin || 600) + (g?.min || 0) + 90) / 60) * hourValue, hacks: [], notes: ['Gli orari del ritorno li scegli sul sito: il prezzo è già quello di andata e ritorno.'], dep: tg.r + 'T12:00', arr: tg.r + 'T20:00', from: dest, to: it.legs[0].from }; }
        back.date = tg.r; back.nights = dayNum(tg.r) - dayNum((it.legs.at(-1).arr || it.legs[0].dep).slice(0, 10));
        cands.push({ out, back, rt: true });
      }
    });
    const pairs = cands.filter((c) => c.back);
    const bestRT = pairs.filter((c) => c.rt).sort((a, b) => a.out.total + a.back.total - (b.out.total + b.back.total))[0], bestOW = pairs.filter((c) => !c.rt).sort((a, b) => a.out.total + a.back.total - (b.out.total + b.back.total))[0];
    if (bestRT && bestOW) { const d = bestRT.out.total + bestRT.back.total - (bestOW.out.total + bestOW.back.total); rtNote = d > 0 ? `Due sole andate costano ${d} € meno del miglior biglietto di andata e ritorno (${bestRT.out.total + bestRT.back.total} €).` : `Il biglietto di andata e ritorno costa ${-d} € meno di due sole andate: con le compagnie tradizionali succede spesso.`; if (d > 0) bestOW.out.hacks.push('sole-andate'); }
    for (let i = cands.length - 1; i >= 0; i--) if (!cands[i].back) cands.splice(i, 1);
    if (rtNote) notes.push(rtNote);
  }

  return finishPlan({ cands, O, HOMEA, useGround, q, start, end, bag, hourValue, when, trip, chosen, dest, place, destAir, region, dist, D0, dates, calendar, months, notes, demo: anyDemo || st.demo, hubs, alts, nSearch, t0 });
}

// La fine di ogni ricerca verso una meta: il prezzo giusto della rete, l'affare, la classifica, i nomi per l'interfaccia.
export function finishPlan({ cands, O, HOMEA, useGround = false, q, start, end, bag, hourValue, when, trip, chosen, dest, place, destAir, region, dist, D0, dates, calendar, months, notes, demo, hubs = [], alts = [], nSearch = 0, t0, extra = {} }) {
  // 4. il prezzo giusto della rete per ogni biglietto, e l'affare (conta solo se supera l'errore misurato dal giudice)
  const bi = brain.info(), pr = bi.reports?.ticket?.price, err = pr ? Math.round(pr.promoted ? pr.rete : Math.min(pr.lineare, pr.mediana)) : 30;
  const fairOk = demo || bi.source !== 'demo';   // il prezzo giusto di una rete allenata sui prezzi inventati non vale per i prezzi veri
  const sols = cands.map((c) => {
    const parts = [c.out, c.back].filter(Boolean), tickets = parts.flatMap((p) => p.tickets.map((t) => ({ t, self: p.kind === 'fai-da-te' })));
    let fairSum = 0, ok = true, pd = [];
    for (const { t, self } of tickets) {
      if (!t.legs?.length) continue;
      const f = brain.fair({ from: t.legs[0].from, to: t.legs.at(-1).to, dep: t.legs[0].dep.slice(0, 10), seen: t0, stops: t.stops, ctype: t.ctype, durationMin: t.durationMin, self, oneWay: true });
      if (!f) { ok = false; break; } fairSum += f.fair; pd.push(f.pDrop); t.fair = f.fair; t.fairBy = f.by;
    }
    if (c.back?.unknown) { const t = c.out.tickets[0], f = brain.fair({ from: t.legs.at(-1).to, to: t.legs[0].from, dep: c.back.date, seen: t0, stops: t.stops, ctype: t.ctype, oneWay: true }); if (f) fairSum += f.fair; }
    const price = parts.reduce((s, p) => s + p.price, 0), total = parts.reduce((s, p) => s + p.total, 0), score = parts.reduce((s, p) => s + p.score, 0);
    const hacks = [...new Set(parts.flatMap((p) => p.hacks))]; if (bag !== 'zaino' && parts.some((p) => p.bags > 0)) hacks.push('bagaglio');
    const sol = { kind: c.rt ? 'andata-ritorno' : c.out.kind, rt: !!c.rt, out: c.out, back: c.back || null, nights: c.back?.nights ?? null, price, total, score, totalMin: c.out.totalMin, backMin: c.back?.totalMin ?? null, hacks, notes: [...new Set(parts.flatMap((p) => p.notes))], risk: c.out.risk || c.back?.risk || null, hub: c.out.hub, from: c.out.from, to: c.out.to, dep: c.out.dep, arr: c.out.arr, sources: [...new Set(parts.flatMap((p) => p.sources))] };
    // per l'interfaccia: i biglietti dell'andata restano in "tickets", come prima
    Object.assign(sol, { tickets: c.out.tickets, ground: c.out.ground, transfer: c.out.transfer, hotel: c.out.hotel + (c.back?.hotel || 0), bags: parts.reduce((s, p) => s + p.bags, 0) });
    if (ok && fairSum && fairOk) { sol.fair = Math.round(fairSum); sol.deal = Math.round((1 - price / fairSum) * 100); sol.dealErr = err; sol.dealSignificant = sol.deal > err; sol.pDrop = pd.length ? Math.max(...pd) : null; if (!c.rt && sol.deal >= Math.max(55, err + 25)) sol.hacks.push('tariffe-errate'); }
    sol.text = describeTickets(c.out.tickets) + (c.back ? (c.back.unknown ? ` · ritorno il ${c.back.date} con lo stesso biglietto` : ` · ritorno: ${describeTickets(c.back.tickets)}`) : '');
    return sol;
  });

  // 5. in fila
  const keyOf = (c) => `${c.kind}|${c.from}|${c.hub}|${c.out.tickets.map((t) => t.carriers.join('')).join('-')}|${c.dep.slice(0, 10)}|${c.back ? c.back.date + c.back.to + c.back.tickets.map((t) => t.carriers.join('')).join('') : ''}`;
  const uniq = new Map(); for (const c of sols) { const k = keyOf(c); if (!uniq.has(k) || uniq.get(k).score > c.score) uniq.set(k, c); }
  const list = [...uniq.values()].sort((a, b) => a.score - b.score).slice(0, 14);
  list.forEach((c, i) => { c.rank = i + 1; c.id = `s${i + 1}`; });
  const cheapest = list.slice().sort((a, b) => a.total - b.total)[0], fastest = list.slice().sort((a, b) => a.totalMin + (a.backMin || 0) - (b.totalMin + (b.backMin || 0)))[0], direct = list.find((c) => (c.kind === 'biglietto-unico' || c.kind === 'andata-ritorno') && HOMEA.includes(c.from) && (!c.back || HOMEA.includes(c.back.to)));
  if (cheapest) cheapest.badge = 'la più economica'; if (fastest && fastest !== cheapest) fastest.badge = 'la più veloce'; if (list[0] && !list[0].badge) list[0].badge = 'il miglior equilibrio';
  const saving = direct && cheapest && cheapest !== direct ? direct.total - cheapest.total : 0;
  if (months.length > 1) { const cur = months.find((m) => m.current), best = months.filter((m) => m.min != null).sort((a, b) => a.min - b.min)[0]; if (cur && best && best !== cur && best.min < cur.min * .9) notes.push(`Se puoi spostarti: a ${new Date(best.month + '-15').toLocaleString('it-IT', { month: 'long' })} l'andata più economica costa ${best.min} €, contro ${cur.min} € del periodo che ho scelto.`); }
  // gli scali scritti a parole ("Istanbul", "via DOH e IST") diventano aeroporti: la rondine ci rimbalza sopra
  const viaCodes = (l) => { if (l.viaCodes || !l.via) return l.viaCodes || []; const out = []; for (const p of String(l.via).split(/,|;|\/|\+|\be\b|\band\b|\bvia\b|→|-/i)) { const t = p.replace(/[()]/g, ' ').trim(); if (!t) continue; const m = t.match(/\b[A-Z]{3}\b/); const a = (m && BY_IATA.get(m[0])) || resolvePlace(t)?.airports?.[0]; if (a && !out.includes(a.iata) && a.iata !== l.from && a.iata !== l.to) out.push(a.iata); } l.viaCodes = out; return out; };
  const names = {}, airlines = {}, apts = {}; const addN = (c) => { if (c && !names[c]) { names[c] = cityOf(c); const a = BY_IATA.get(c); if (a?.metro) apts[c] = a.city; } };
  for (const c of list) { addN(c.from); addN(c.to); addN(c.hub); addN(c.back?.hub); for (const t of [...c.out.tickets, ...(c.back?.tickets || [])]) for (const l of t.legs || []) { addN(l.from); addN(l.to); viaCodes(l).forEach(addN); airlines[l.carrier] ||= carrierName(l.carrier); } }
  const coords = {}; for (const k of Object.keys(names)) { const a = air(k); if (a) coords[k] = [a.lon, a.lat]; }
  addN(O.main.iata); coords[O.main.iata] = [O.main.lon, O.main.lat];
  return { home: { code: O.code, name: O.name, lon: O.lon, lat: O.lat }, ground: useGround, names, apts, airlines, coords, query: { ...q, start, end, bag, hourValue }, period: { kind: when.kind, label: when.label, weekend: !!trip.weekend, chosen: chosen.label || `${start} – ${end}` }, trip, place: { code: dest, name: place.name, airports: destAir.map((a) => a.iata), region, km: Math.round(dist), lon: D0.lon, lat: D0.lat }, dates, calendar, months, candidates: list, best: list[0] || null, cheapest, fastest, direct, saving, notes, demo, hubs, alts, searches: nSearch, tricks: routeTricks({ from: O, to: place, months, period: when?.label || '', tips: extra.studyTips || [] }), ...extra };
}

// ------------------------------------------------------------------ ovunque
const DESTS = 'LON PAR BCN MAD LIS OPO AMS BER MUC VIE PRG BUD KRK WAW ATH IST CPH ARN OSL HEL DUB EDI BRU ZRH GVA NCE MRS SVQ VLC AGP PMI IBZ TFS LPA MLA SPU DBV TIA SOF OTP BEG KEF RAK TUN CMN CAI HRG SSH TLV AMM DXB DOH MCT BKK HKT TYO ICN SIN KUL HAN SGN DPS DEL BOM MLE CMB BJS HKG TPE MNL NYC MIA LAX SFO BOS YYZ YUL MEX CUN HAV BOG LIM GRU EZE PUJ CPT JNB NBO ZNZ MRU SYD MEL AKL RIX TLL VNO ZAG SKG HER RHO JTR CFU FAO LYS SEA ORD CTA PMO CAG OLB'.split(' ');
// le aree di "ovunque": continenti, zone e paesi. Ogni area è un filtro sugli aeroporti.
const C = (...cs) => (a) => cs.includes(a.country), R = (...rs) => (a) => rs.includes(a.region);
const NORD_AFRICA = ['Marocco', 'Tunisia', 'Egitto', 'Algeria'], CARAIBI = ['Cuba', 'Rep. Dominicana', 'Giamaica', 'Francia (Guadalupa)', 'Francia (Martinica)', 'Porto Rico', 'Aruba', 'Curaçao'];
export const AREAS = [
  { id: 'europa', words: ['europa'], label: 'in Europa', test: R('EU') },
  { id: 'italia', words: ['italia'], label: 'in Italia', test: C('Italia') },
  { id: 'scandinavia', words: ['scandinavia', 'nord europa', 'europa del nord', 'paesi nordici'], label: 'nel Nord Europa', test: C('Danimarca', 'Svezia', 'Norvegia', 'Finlandia', 'Islanda', 'Estonia', 'Lettonia', 'Lituania') },
  { id: 'balcani', words: ['balcani', 'est europa', 'europa dell\'est'], label: 'nei Balcani e nell\'Est', test: C('Croazia', 'Albania', 'Serbia', 'Bulgaria', 'Romania', 'Ungheria', 'Polonia', 'Cechia') },
  { id: 'mediterraneo', words: ['mediterraneo', 'mare', 'isole'], label: 'sul Mediterraneo', test: (a) => a.lat < 44.5 && a.lat > 30 && a.lon > -10 && a.lon < 36 && !['Italia'].includes(a.country) || ['CTA', 'PMO', 'CAG', 'OLB'].includes(a.iata) },
  { id: 'nordafrica', words: ['nord africa', 'nordafrica', 'maghreb'], label: 'in Nord Africa', test: C(...NORD_AFRICA) },
  { id: 'africa', words: ['africa'], label: 'in Africa', test: (a) => a.region === 'AF' || NORD_AFRICA.includes(a.country) },
  { id: 'medioriente', words: ['medio oriente', 'golfo'], label: 'in Medio Oriente', test: (a) => a.region === 'ME' && !NORD_AFRICA.includes(a.country) },
  { id: 'sudest', words: ['sud-est asiatico', 'sudest asiatico', 'sud est asiatico', 'sudest asia'], label: 'nel Sud-est asiatico', test: C('Thailandia', 'Vietnam', 'Malesia', 'Singapore', 'Indonesia', 'Filippine', 'Cambogia') },
  { id: 'asia', words: ['asia', 'oriente'], label: 'in Asia', test: R('AS') },
  { id: 'usa', words: ['stati uniti', 'usa', 'america del nord', 'nord america', 'nordamerica'], label: 'in Nord America', test: R('NA') },
  { id: 'caraibi', words: ['caraibi', 'carabi'], label: 'ai Caraibi', test: (a) => CARAIBI.includes(a.country) || ['CUN', 'PUJ'].includes(a.iata) },
  { id: 'sudamerica', words: ['sud america', 'sudamerica', 'america latina', 'america del sud', 'centro america'], label: 'in America Latina', test: R('LA') },
  { id: 'america', words: ['america', 'americhe'], label: 'nelle Americhe', test: R('NA', 'LA') },
  { id: 'oceania', words: ['oceania', 'australia'], label: 'in Oceania', test: R('OC') },
];
const norm = (s) => String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/\s+/g, ' ').trim();
const COUNTRIES = [...new Set(AIRPORTS.map((a) => a.country))];
// "ovunque in asia", "Asia", "ovunque in Grecia" -> l'area; null se non c'è
export function areaFrom(text) {
  const t = norm(text).replace(/^(ovunque|dovunque|qualsiasi posto|anywhere)\s*/, '').replace(/^(in|nel|nei|nella|nelle|negli|ai|al|sul|sulle)\s+/, '');
  if (!t) return null;
  for (const ar of AREAS) for (const w of ar.words.slice().sort((x, y) => y.length - x.length)) if (t === w || t.startsWith(w + ' ') || t.endsWith(' ' + w)) return ar;
  const c = COUNTRIES.find((x) => norm(x) === t); if (c) return { id: 'paese:' + c, label: `in ${c}`, test: (a) => a.country === c };
  return null;
}
// cerco ovunque? sì con "ovunque…", o con il solo nome di un continente o di una zona
export function isAnywhere(text) {
  const t = norm(text); if (!t || /^(ovunque|dovunque|qualsiasi|anywhere)/.test(t)) return true;
  const ar = areaFrom(t); return !!ar && !ar.id.startsWith('paese:');
}
export const regionFrom = (text) => areaFrom(text)?.id || null;
// q: { when, oneWay, nightsMin, nightsMax, bag, region, maxKm, limit }
export async function explore(q, onProgress = () => {}) {
  const O = originOf(q.from || 'ROM'); if (!O) throw new Error(`Non conosco la partenza "${q.from}".`);
  const s = settings(), bag = q.bag || s.bag, t0 = today(), gEst = (q.ground ?? !!s.groundTransport) && O.isRome ? 14 : 0;
  const when = q.start ? resolveWhen({ start: q.start, end: q.end || q.start, weekend: q.weekend }, t0) : resolveWhen(q.when || '', t0);
  if (!when.windows.length) throw new Error('Quel periodo è già passato: scegline uno futuro.');
  const trip = resolveTrip(typeof q.when === 'string' ? q.when : '', { oneWay: q.oneWay, nightsMin: q.nightsMin, nightsMax: q.nightsMax });
  if (when.weekend || q.weekend) { trip.weekend = true; if (q.nightsMin == null) Object.assign(trip, { nightsMin: 1, nightsMax: 3 }); }
  const area = (q.region && AREAS.find((x) => x.id === q.region)) || areaFrom(q.to);
  const maxKm = q.maxKm || (area ? 20000 : trip.weekend ? 3400 : trip.nightsMax && trip.nightsMax <= 4 ? 4800 : 20000);   // con un'area scelta non c'è limite di distanza
  const start = when.windows[0].start, end = when.windows.at(-1).end;
  const inArea = (a) => !area || area.test(a), far = (a) => km(O.main, a) <= maxKm && km(O.main, a) > 350 && (a.metro || a.iata) !== O.code;   // sotto i 350 km da Roma si va in treno
  let dests;
  if (area) {   // tutti gli aeroporti dell'area, uno per città
    const seen = new Set(); dests = [];
    for (const a of AIRPORTS) { const c = a.metro || a.iata; if (O.airports.includes(a.iata) || c === O.code || seen.has(c) || !inArea(a) || !far(a)) continue; seen.add(c); dests.push({ c, a: air(c) }); }
    dests = dests.slice(0, 48);
  } else dests = DESTS.map((c) => ({ c, a: air(c) })).filter((x) => x.a && far(x.a));
  // con le fonti vere: prima una domanda sola verso ovunque, poi solo le mete che costano meno
  const LIMIT = q.limit || (area ? 50 : 80);   // il mondo intero ha più mete: se ne tengono di più, così non resta solo l'Europa economica
  const any = await P.anywhere({ from: O.code, start, end, roundTrip: !trip.oneWay });
  const metroOf0 = (code) => air(code)?.metro || code, rtBy = new Map();   // i biglietti di andata e ritorno già visti, per meta
  for (const x of any || []) if (x.returnDate) { const k = metroOf0(x.to); if (!rtBy.has(k)) rtBy.set(k, []); rtBy.get(k).push(x); }
  if (any?.length) {
    const metroOf = (code) => air(code)?.metro || code, best = new Map(), rtOnly = !trip.oneWay && rtBy.size; for (const x of any) { if (rtOnly && !x.returnDate && rtBy.has(metroOf(x.to))) continue; const k = metroOf(x.to); if (!best.has(k) || best.get(k).price > x.price) best.set(k, x); }
    const ranked = [...best.entries()].filter(([k]) => air(k) && inArea(air(k)) && far(air(k))).sort((a, b) => a[1].price - b[1].price).slice(0, LIMIT).map(([k]) => ({ c: k, a: air(k) }));   // con Aviasales: le mete più economiche (80 nel mondo, 50 in un’area), con i loro biglietti di andata e ritorno
    if (ranked.length) dests = ranked;
  }
  onProgress({ step: 'ovunque', msg: `Provo ${dests.length} mete${area ? ' ' + area.label : ''} ${when.label === 'quando costa meno' ? 'nei prossimi sei mesi' : when.label}${trip.oneWay ? ', solo andata' : trip.weekend ? ', partenza giovedì-sabato e ritorno domenica o lunedì' : `, ${trip.nightsMin}-${trip.nightsMax} notti`}` });
  const st = P.status();
  const rows = await pool(dests.map(({ c, a }) => async () => {
    // prima i biglietti di andata e ritorno che Aviasales ha già visto, se le notti vanno bene: niente altre domande
    if (!trip.oneWay && rtBy.has(c)) {
      const long0 = km(O.main, a) >= 4200, lo = trip.nightsMin || 1, hi = (trip.nightsMax || 3) + (long0 ? 1 : 0);
      const fits = rtBy.get(c).map((x) => ({ x, n: Math.round((Date.parse(x.returnDate) - Date.parse(x.date)) / 864e5) })).filter(({ x, n }) => n >= lo && n <= hi && (!trip.weekend || isWeekendStart(x.date)));
      if (fits.length) {
        const bag0 = bagCost(fits[0].x.carriers?.[0] || (long0 ? 'TK' : 'FR'), bag, long0);
        const { x, n } = fits.map((f) => ({ ...f, total: f.x.price + 2 * bag0 + 2 * gEst })).sort((p, q) => p.total - q.total)[0];
        const cs = (x.carriers || []).map(carrierName);
        return { code: c, iata: a.iata, name: cityOf(c), country: a.country, region: a.region, lon: a.lon, lat: a.lat, km: Math.round(km(O.main, a)), total: Math.round(x.price + 2 * bag0 + 2 * gEst), price: x.price, out: { date: x.date, price: x.price, stops: x.stops, carriers: cs }, back: { date: x.returnDate, price: null, stops: x.backStops, carriers: cs }, nights: n, oneTicket: true, link: x.link, lc: (x.carriers || []).every((y) => carrierType(y) !== 'fs') };
      }
    }
    const outD = []; for (const w of when.windows.slice(0, 6)) outD.push(...(await P.calendar({ from: O.code, to: c, start: w.start, end: w.end })).days);
    const out = outD.filter((d) => d.price && (!trip.weekend || isWeekendStart(d.date)));
    if (!out.length) return null;
    let back = null;
    if (!trip.oneWay) { const bs = addDays(out.map((d) => d.date).sort()[0], trip.nightsMin || 1), be = addDays(out.map((d) => d.date).sort().at(-1), (trip.nightsMax || 3) + 1); back = new Map((await P.calendar({ from: c, to: O.code, start: bs, end: be })).days.filter((d) => d.price).map((d) => [d.date, d])); }
    const long = km(O.main, a) >= 4200, bagEst = (cs) => bagCost(cs?.[0] || (long ? 'TK' : 'FR'), bag, long);
    let best = null;
    for (const d of out) {
      const ns = trip.oneWay ? [null] : nightsFor(d.date, trip).map((n) => n + (long ? 1 : 0));
      for (const n of ns) {
        const b = n == null ? null : back.get(addDays(d.date, n)); if (n != null && !b) continue;
        const total = d.price + bagEst(d.carriers) + gEst + (b ? b.price + bagEst(b.carriers) + gEst : 0);
        if (!best || total < best.total) best = { total, out: d, back: b, nights: n };
      }
    }
    if (!best) return null;
    return { code: c, iata: a.iata, name: cityOf(c), country: a.country, region: a.region, lon: a.lon, lat: a.lat, km: Math.round(km(O.main, a)), total: Math.round(best.total), price: best.out.price + (best.back?.price || 0), out: { date: best.out.date, price: best.out.price, stops: best.out.stops, carriers: (best.out.carriers || []).map(carrierName) }, back: best.back ? { date: best.back.date, price: best.back.price, stops: best.back.stops, carriers: (best.back.carriers || []).map(carrierName) } : null, nights: best.nights, lc: (best.out.carriers || []).every((x) => carrierType(x) !== 'fs') };
  }), st.demo ? 10 : 4);
  const list = rows.filter(Boolean).sort((a, b) => a.total - b.total).slice(0, LIMIT);
  list.forEach((r, i) => { r.rank = i + 1; });
  return { kind: 'ovunque', ground: gEst > 0, query: { ...q, bag, start, end }, period: { kind: when.kind, label: when.label, weekend: !!trip.weekend }, trip, region: area?.id || null, area: area ? { id: area.id, label: area.label } : null, results: st.demo ? list : withCapitals(list, { home: O.main, ok: (a) => inArea(a) && far(a), O, area }), demo: st.demo, tried: dests.length, home: { code: O.code, name: O.name, lon: O.lon, lat: O.lat } };
}

// ------------------------------------------------------------------ più tappe (multitratta)
// q: { from, stops: [{ to, nights }], back, when | start+end, bag, flex }
// Per ogni tratta il calendario dei prezzi; poi la combinazione di date più economica che rispetta le notti
// in ogni tappa (± flex giorni); infine i voli veri per quelle date. src permette di usare un'altra fonte
// (per esempio le offerte trovate dal tuo Claude): { calendar(i, from, to, start, end) -> [{date, price}], items(i, from, to, date) -> item[] }
export function multiLegs(q) {
  const O = originOf(q.from || 'ROM'); if (!O) throw new Error(`Non conosco la partenza "${q.from}".`);
  const stops = (q.stops || []).filter((x) => x?.to).slice(0, 6).map((x) => { const p = resolvePlace(x.to); if (!p) throw new Error(`Non conosco la tappa "${x.to}".`); return { place: p, code: p.code, name: p.name, nights: Math.max(1, Math.min(30, Math.round(+x.nights || 4))) }; });
  if (!stops.length) throw new Error('Aggiungi almeno una tappa.');
  const codes = [O.code, ...stops.map((x) => x.code), ...(q.back !== false ? [O.code] : [])];
  const legs = codes.slice(0, -1).map((from, i) => ({ from, to: codes[i + 1], nights: i === 0 ? 0 : stops[i - 1].nights }));
  for (const l of legs) if (l.from === l.to) throw new Error(`Due tappe di fila nello stesso posto (${cityOf(l.from)}).`);
  return { O, stops, legs };
}
const mainOf = (code) => air(code);
export async function multi(q, onProgress = () => {}, src = null) {
  const s = settings(), bag = q.bag || s.bag, hourValue = q.hourValue ?? s.hourValue, t0 = today(), flex = q.flex ?? 1;
  const { O, stops, legs } = multiLegs(q);
  const when = q.start ? resolveWhen({ start: q.start, end: q.end || q.start }, t0) : resolveWhen(q.when || '', t0);
  if (!when.windows.length) throw new Error('Quel periodo è già passato: scegline uno futuro.');
  const st = P.status(); let nSearch = 0, anyDemo = st.demo;
  const S = src || {
    calendar: async (i, from, to, start, end) => { nSearch++; const c = await P.calendar({ from, to, start, end }); anyDemo ||= c.demo; return c.days; },
    items: async (i, from, to, date) => { nSearch++; const r = await P.search({ from, to, date }); anyDemo ||= !!r.demo; return r.items || []; },
  };
  // la prima tratta: la finestra del periodo (al massimo tre mesi, per non esagerare)
  const w0 = when.windows.slice(0, 3);
  onProgress({ step: 'calendario', msg: `Guardo i prezzi di ${legs.length} tratte: ${[...legs.map((l) => cityOf(l.from)), cityOf(legs.at(-1).to)].join(' → ')}` });
  let layer = new Map();   // data -> { cost, prev, price }
  for (const w of w0) for (const d of await S.calendar(0, legs[0].from, legs[0].to, w.start, w.end)) if (d.price) layer.set(d.date, { cost: d.price, prev: null, price: d.price });
  const layers = [layer];
  for (let i = 1; i < legs.length; i++) {
    const prev = layers[i - 1]; if (!prev.size) break;
    const shift = km(mainOf(legs[i - 1].from), mainOf(legs[i - 1].to)) >= 6000 ? 1 : 0, n = legs[i].nights;
    const ds = [...prev.keys()].sort(), lo = addDays(ds[0], shift + n - flex), hi = addDays(ds.at(-1), shift + n + flex);
    const cal = new Map(); for (let a = lo; a <= hi; a = addDays(a, 62)) { const b = addDays(a, 61) < hi ? addDays(a, 61) : hi; for (const d of await S.calendar(i, legs[i].from, legs[i].to, a, b)) if (d.price) cal.set(d.date, d.price); }
    const next = new Map();
    for (const [p, v] of prev) for (let off = -flex; off <= flex; off++) {
      const d = addDays(p, shift + n + off); if (d <= p) continue; const price = cal.get(d); if (price == null) continue;
      const cost = v.cost + price + Math.abs(off) * 3;   // un giorno in più o in meno costa un poco, così vince la durata chiesta a parità di prezzo
      if (!next.has(d) || next.get(d).cost > cost) next.set(d, { cost, prev: p, price, off });
    }
    layers.push(next);
    onProgress({ step: 'tratta', msg: `Tratta ${i + 1}: ${cityOf(legs[i].from)} → ${cityOf(legs[i].to)}, ${next.size} date possibili` });
  }
  const last = layers.at(-1);
  if (layers.length < legs.length || !last.size) return { kind: 'multitratta', home: { code: O.code, name: O.name, lon: O.lon, lat: O.lat }, stops: stops.map((x) => ({ code: x.code, name: x.name, nights: x.nights })), legs: [], options: [], total: null, notes: ['Non ho trovato prezzi per tutte le tratte in questo periodo: prova un altro periodo o cambia le notti.'], demo: anyDemo, searches: nSearch, period: { label: when.label }, query: { ...q, bag } };
  // le combinazioni migliori, con primo giorno diverso
  const back = (d) => { const out = []; for (let i = layers.length - 1; i >= 0; i--) { const v = layers[i].get(d); out.unshift({ date: d, price: v.price, off: v.off || 0 }); d = v.prev; } return out; };
  const combos = []; const seen = new Set();
  for (const [d, v] of [...last.entries()].sort((a, b) => a[1].cost - b[1].cost)) { const c = back(d); if (seen.has(c[0].date)) continue; seen.add(c[0].date); combos.push({ dates: c, est: c.reduce((s2, x) => s2 + x.price, 0) }); if (combos.length >= 4) break; }
  // i voli veri della combinazione migliore
  const best = combos[0], parts = [];
  onProgress({ step: 'voli', msg: `Le date migliori: ${best.dates.map((x) => x.date).join(', ')}. Cerco i voli.` });
  const useGround = (q.ground ?? !!s.groundTransport) && O.isRome;
  for (let i = 0; i < legs.length; i++) {
    const its = (await S.items(i, legs[i].from, legs[i].to, best.dates[i].date)).slice().sort((a, b) => a.price + bagsFor(a, bag) - (b.price + bagsFor(b, bag)));
    const it = its[0]; if (!it) { parts.push(null); continue; }
    const g = useGround && (i === 0 ? groundFor(it.legs[0].from) : i === legs.length - 1 && q.back !== false ? groundFor(it.legs.at(-1).to) : null);
    const { hacks, notes } = hacksOf(it, best.dates[i].off ? ['date-flessibili'] : []);
    const p = leg({ kind: 'tratta', tickets: [it], ground: g || null, hacks, bag, hourValue, notes });
    p.date = best.dates[i].date; p.off = best.dates[i].off; p.nightsBefore = legs[i].nights;
    parts.push(p);
  }
  const ok = parts.filter(Boolean), total = ok.reduce((s2, p) => s2 + p.total, 0);
  const names = {}, airlines = {}, coords = {}; const addN = (c) => { if (c && !names[c]) { names[c] = cityOf(c); const a = air(c); if (a) coords[c] = [a.lon, a.lat]; } };
  addN(O.main.iata); coords[O.main.iata] = [O.main.lon, O.main.lat];
  for (const p of ok) for (const t of p.tickets) for (const l of t.legs) { addN(l.from); addN(l.to); airlines[l.carrier] ||= carrierName(l.carrier); }
  for (const x of stops) { const a = x.place.airports[0]; if (a) { names[x.code] ||= x.name; coords[x.code] = [a.lon, a.lat]; } }
  const notes = [];
  if (parts.some((p) => !p)) notes.push('Per qualche tratta non ho trovato un volo preciso in quel giorno: il totale conta solo le tratte trovate.');
  if (best.dates.some((x) => x.off)) notes.push('Per spendere meno ho spostato qualche tratta di un giorno rispetto alle notti che hai scelto: lo vedi tratta per tratta.');
  notes.push('Ogni tratta è un biglietto separato. Con le compagnie tradizionali un biglietto multitratta unico a volte costa meno o protegge le coincidenze: confrontalo su Google Voli o Kayak con i link qui sotto.');
  return { kind: 'multitratta', home: { code: O.code, name: O.name, lon: O.lon, lat: O.lat }, ground: useGround, stops: stops.map((x) => ({ code: x.code, name: x.name, nights: x.nights })), legs: legs.map((l, i) => ({ ...l, fromName: cityOf(l.from), toName: cityOf(l.to), date: best.dates[i].date, part: parts[i] })), options: combos.map((c) => ({ dates: c.dates.map((x) => x.date), est: c.est })), total, price: ok.reduce((s2, p) => s2 + p.price, 0), bags: ok.reduce((s2, p) => s2 + p.bags, 0), totalMin: ok.reduce((s2, p) => s2 + p.totalMin, 0), names, airlines, coords, notes, demo: anyDemo, searches: nSearch, period: { label: when.label }, query: { ...q, bag, hourValue } };
}
