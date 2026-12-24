// Rondine — il mondo dimostrativo.
// Un mercato dei voli sintetico ma con la struttura di quello vero: distanza, stagione, giorno della settimana,
// festività, curva di prenotazione, low cost contro tradizionali, hub più economici, offerte lampo e rumore.
// Serve a far girare il sito senza chiavi, ad allenare la rete prima che ci siano dati veri e a tarare il
// giudice: in questo mondo sappiamo qual è la verità, quindi possiamo misurare se la rete la trova.
// Tutto è deterministico: la stessa domanda nello stesso giorno dà sempre la stessa risposta.
// NIENTE di quello che esce da qui è un prezzo reale: il sito lo scrive ovunque.
'use strict';
import { BY_IATA, AIRPORTS, km, HOME } from './airports.mjs';
import { carrierType, peakness } from './hacks.mjs';

// ------------------------------------------------------------------ caso deterministico
function fnv(s) { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; }
function mix(a, b) { let h = (a ^ Math.imul(b, 0x9e3779b1)) >>> 0; h = Math.imul(h ^ (h >>> 16), 0x85ebca6b); h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; }
const u = (key) => mix(fnv(key), 7);
const gauss = (key) => { const a = Math.max(1e-9, u(key + '|a')), b = u(key + '|b'); return Math.sqrt(-2 * Math.log(a)) * Math.cos(2 * Math.PI * b); };
const DAY = 864e5;
export const dayNum = (s) => Math.floor(Date.parse(s.slice(0, 10) + 'T00:00:00Z') / DAY);
const DATES = new Map();
export const dateOf = (n) => { let d = DATES.get(n); if (!d) { d = new Date(n * DAY).toISOString().slice(0, 10); DATES.set(n, d); } return d; };

// ------------------------------------------------------------------ chi vola dove
const BIG = new Set(['FCO', 'MXP', 'LHR', 'LGW', 'CDG', 'ORY', 'AMS', 'FRA', 'MUC', 'MAD', 'BCN', 'LIS', 'IST', 'SAW', 'ATH', 'VIE', 'ZRH', 'CPH', 'DUB', 'BRU', 'BER', 'WAW', 'BUD', 'PRG', 'DXB', 'DOH', 'AUH', 'CAI', 'TLV', 'JFK', 'EWR', 'BKK', 'SIN', 'HKG', 'ICN', 'NRT', 'HND', 'DEL', 'KUL', 'GRU', 'MEX', 'BOG', 'LAX', 'MIA', 'ORD', 'YYZ', 'SYD', 'JNB', 'NBO', 'ADD']);
const LCBASE = { CIA: ['FR', 'W6'], BGY: ['FR', 'W6'], NAP: ['U2', 'FR', 'V7', 'W6'], PSA: ['FR', 'U2'], BLQ: ['FR', 'W6'], PSR: ['FR'], PEG: ['FR'], FCO: ['FR', 'VY', 'U2', 'W6', 'V7'], MXP: ['U2', 'FR', 'W6'], FLR: ['VY', 'V7'], BRI: ['FR', 'W6', 'V7'], VCE: ['U2', 'V7', 'FR'], TSF: ['FR'], LIN: [] };
const FLAG = { 'Regno Unito': 'BA', Francia: 'AF', Germania: 'LH', 'Paesi Bassi': 'KL', Spagna: 'IB', Portogallo: 'TP', Grecia: 'A3', Turchia: 'TK', Svizzera: 'LX', Austria: 'OS', Danimarca: 'SK', Svezia: 'SK', Norvegia: 'SK', Finlandia: 'AY', Polonia: 'LO', Irlanda: 'EI', Islanda: 'FI', Egitto: 'MS', Marocco: 'AT', Giordania: 'RJ', 'Emirati Arabi': 'EK', Qatar: 'QR', Oman: 'WY', 'Arabia Saudita': 'SV', Etiopia: 'ET', Kenya: 'KQ', Thailandia: 'TG', Singapore: 'SQ', Malesia: 'MH', India: 'AI', 'Sri Lanka': 'UL', 'Corea del Sud': 'KE', Cina: 'MU', Giappone: 'JL', 'Hong Kong': 'CX', Vietnam: 'VN', Uzbekistan: 'HY', Kazakistan: 'KC', 'Stati Uniti': 'DL', Canada: 'AC', Messico: 'AM', Brasile: 'LA', Argentina: 'AZ', Colombia: 'AV', 'Panamá': 'CM', 'Perù': 'LA', Cile: 'LA', Australia: 'QF', 'Nuova Zelanda': 'NZ', Indonesia: 'GA', Filippine: 'PR' };
const HUB_OF = { TK: ['IST'], PC: ['SAW'], EK: ['DXB'], FZ: ['DXB'], QR: ['DOH'], EY: ['AUH'], G9: ['SHJ'], LH: ['FRA', 'MUC'], AF: ['CDG'], KL: ['AMS'], BA: ['LHR'], IB: ['MAD'], UX: ['MAD'], TP: ['LIS'], AY: ['HEL'], LX: ['ZRH'], OS: ['VIE'], SK: ['CPH'], LO: ['WAW'], A3: ['ATH'], ET: ['ADD'], MS: ['CAI'], AT: ['CMN'], RJ: ['AMM'], WY: ['MCT'], SV: ['JED'], HY: ['TAS'], KC: ['ALA'], DL: ['JFK', 'ATL'], UA: ['EWR', 'IAD'], AC: ['YYZ', 'YUL'], FI: ['KEF'], EI: ['DUB'], AZ: ['FCO'], AI: ['DEL'], UL: ['CMB'], TG: ['BKK'], SQ: ['SIN'], MH: ['KUL'], CX: ['HKG'], KE: ['ICN'], MU: ['PVG'], CA: ['PEK'], VN: ['SGN', 'HAN'], CM: ['PTY'], AV: ['BOG'], LA: ['GRU', 'LIM'], AM: ['MEX'], KQ: ['NBO'], QF: ['SIN'], NZ: ['AKL'] };
const BY_REGION = {
  EU: ['LH', 'AF', 'KL', 'OS', 'LX', 'SK', 'AY', 'LO', 'A3', 'TK', 'IB', 'TP'], ME: ['TK', 'EK', 'QR', 'EY', 'MS', 'RJ', 'LH', 'AF', 'A3', 'PC'],
  AF: ['ET', 'TK', 'EK', 'QR', 'KQ', 'AF', 'KL', 'LH', 'MS', 'AT'], AS: ['TK', 'EK', 'QR', 'EY', 'LH', 'AF', 'KL', 'AY', 'HY', 'KC'],
  NA: ['DL', 'UA', 'LH', 'AF', 'KL', 'BA', 'IB', 'TP', 'AC', 'FI', 'EI', 'LX'], LA: ['IB', 'UX', 'TP', 'AF', 'KL', 'LH', 'LA', 'AV', 'CM', 'AM'],
  OC: ['EK', 'QR', 'EY', 'SQ', 'CX', 'TK', 'MH'],
};
const LONG_DIRECT = {
  FCO: ['JFK', 'EWR', 'BOS', 'IAD', 'ORD', 'ATL', 'MIA', 'LAX', 'SFO', 'YYZ', 'YUL', 'GRU', 'EZE', 'HND', 'ICN', 'PVG', 'PEK', 'DEL', 'DXB', 'AUH', 'DOH', 'ADD', 'MLE', 'PUJ', 'HAV', 'CUN', 'ZNZ', 'BKK'],
  MXP: ['JFK', 'EWR', 'MIA', 'DXB', 'DOH', 'SIN', 'ICN', 'BKK', 'HAV', 'PUJ', 'MLE', 'ZNZ', 'NBO', 'GRU'],
};
// le low cost a lungo raggio partono solo dai loro hub
const LH_LINES = { N0: { from: ['LGW', 'OSL'], to: ['JFK', 'MCO', 'LAX', 'MIA', 'BOS', 'BKK'] }, LV: { from: ['BCN'], to: ['JFK', 'BOS', 'MIA', 'LAX', 'SFO', 'EZE', 'SCL', 'LIM', 'BOG', 'PUJ', 'HAV'] }, BF: { from: ['ORY'], to: ['JFK', 'LAX', 'SFO', 'MIA', 'PPT', 'RUN', 'PUJ'] }, TR: { from: ['ATH', 'BER'], to: ['SIN'] } };
const REGIONAL_LC = { Thailandia: 'FD', Malesia: 'AK', Singapore: 'TR', Vietnam: 'VJ', India: '6E', Filippine: '5J', Giappone: 'JQ', Indonesia: 'AK', Cambogia: 'FD', Sudafrica: 'FA', 'Emirati Arabi': 'FZ', Turchia: 'PC', Australia: 'JQ', 'Nuova Zelanda': 'JQ' };

const SEASON = {   // moltiplicatore per mese (gen..dic) per regione di arrivo, visto da chi parte dall'Italia
  EU: [.78, .74, .85, .95, 1, 1.18, 1.42, 1.48, 1.08, .9, .8, 1.14], ME: [.95, .9, .95, 1.05, .95, .85, .9, 1.18, .95, 1, 1, 1.22],
  AF: [1.05, .95, .9, .95, .88, .9, 1.15, 1.35, 1, .95, .95, 1.3], AS: [1.18, .98, .92, 1.02, .86, .88, 1.08, 1.28, .88, .9, .95, 1.3],
  NA: [.8, .78, .86, .95, 1.02, 1.22, 1.34, 1.3, 1.02, .92, .86, 1.18], LA: [1.28, 1.15, 1.1, 1.02, .86, .84, 1.08, 1.25, .84, .85, .95, 1.32],
  OC: [1.3, 1.08, .95, .95, .9, .88, .92, .95, .9, .95, 1.02, 1.36],
};
const REGION_F = { EU: 1, ME: .95, AF: 1.25, AS: .9, NA: 1, LA: 1.1, OC: 1.1 };
const DOW_F = [1, .9, .9, 1.02, 1.15, .98, 1.12];   // lun..dom
const CARRIER_F = { TK: .9, EK: 1.05, QR: 1.05, EY: .95, BA: 1.05, LX: 1.08, AZ: 1.02, IB: .95, TP: .92, AY: .95, PC: .8 };

const base = (d) => 25 + 11.5 * Math.pow(d / 100, .84);
function bookingCurve(ahead, long) {
  return long ? 1 + 1.0 * Math.exp(-ahead / 12) + .3 * Math.exp(-ahead / 35) + .0009 * Math.max(0, ahead - 120)
    : 1 + 1.5 * Math.exp(-ahead / 8) + .25 * Math.exp(-ahead / 25) + .0012 * Math.max(0, ahead - 75);
}
// la parte che si muove giorno per giorno: onde lente, rumore e offerte lampo
function dynamics(key, obs) {
  const h = fnv(key), p1 = mix(h, 1) * 6.283, p2 = mix(h, 2) * 6.283;
  let v = .028 * Math.sin(obs * 6.283 / 11.3 + p1) + .018 * Math.sin(obs * 6.283 / 4.7 + p2) + .04 * (mix(h, obs) - .5);
  for (let k = 0; k < 3; k++) if (mix(h ^ 0x5a5a, obs - k) < .014) { v -= .28; break; }
  return Math.exp(v);
}

const LC_ONLY = new Set(['CIA', 'BGY', 'TSF', 'PSR', 'PEG', 'BVA', 'CRL', 'STN', 'LTN', 'EIN', 'SAW', 'DWC', 'SHJ', 'DMK', 'KUT']);
const sizeOf = (c) => (BIG.has(c) ? 1 : BY_IATA.get(c)?.metro ? .65 : .4);
const legMin = (a, b) => Math.round((km(a, b) / 800 * 60 + 40) / 5) * 5;
const pad = (n) => String(n).padStart(2, '0');
const at = (day, min) => `${dateOf(day + Math.floor(min / 1440))}T${pad(Math.floor((min % 1440) / 60))}:${pad(min % 60)}`;

// La struttura degli itinerari di una rotta in un giorno: chi vola, a che ora, con quali scali. Non dipende da
// quando guardi; il prezzo sì.
const STRUCT = new Map();
function structure(O, D, dep) {
  const k = `${O}|${D}|${dep}`; if (STRUCT.has(k)) return STRUCT.get(k);
  const A = BY_IATA.get(O), B = BY_IATA.get(D); if (!A || !B || O === D) return [];
  const dist = km(A, B), long = dist >= 4200, depDay = dayNum(dep), out = [];
  const pushDirect = (c, tag) => {
    const t0 = (6 + Math.floor(u(`${k}|${c}|${tag}|h`) * 16)) * 60 + Math.floor(u(`${k}|${c}|m`) * 12) * 5, m = legMin(O, D);
    out.push({ legs: [{ from: O, to: D, dep: at(depDay, t0), arr: at(depDay, t0 + m), carrier: c, flight: c + (100 + Math.floor(u(`${k}|${c}|n`) * 8900)), min: m }], carriers: [c], stops: 0, dist });
  };
  if (!long) {
    const p = Math.min(.95, .15 + .55 * sizeOf(O) * sizeOf(D) + (LCBASE[O]?.length ? .2 : 0));
    if (u(`dir|${O}|${D}`) < p) {
      const cands = [...(LCBASE[O] || ['FR', 'U2', 'W6', 'V7']), ...(FLAG[B.country] ? [FLAG[B.country]] : []), ...(O === 'FCO' || O === 'MXP' ? ['AZ'] : [])];
      for (const c of [...new Set(cands)]) if (u(`op|${O}|${D}|${c}`) < .55) pushDirect(c, 'd');
    }
    const lc = REGIONAL_LC[A.country]; if (lc && A.country === B.country) pushDirect(lc, 'r');
    // tra grandi aeroporti fuori dall'Italia volano sempre le compagnie di bandiera dei due paesi (le rotte dall'Italia restano come sono)
    if (A.country !== 'Italia' && BIG.has(O) && BIG.has(D)) for (const c of [...new Set([FLAG[A.country], FLAG[B.country]].filter(Boolean))]) if (!out.some((x) => x.carriers[0] === c) && u(`fl|${O}|${D}|${c}`) < .85) pushDirect(c, 'f');
  } else if (LONG_DIRECT[O]?.includes(D)) pushDirect(u(`ld|${O}|${D}`) < .5 && FLAG[B.country] ? FLAG[B.country] : 'AZ', 'l');
  // fuori dall'Europa, tra paesi della stessa regione: le compagnie di bandiera e le low cost locali volano dirette
  if (A.region === B.region && A.region !== 'EU') for (const c of [...new Set([FLAG[A.country], FLAG[B.country], REGIONAL_LC[A.country], REGIONAL_LC[B.country]].filter(Boolean))]) if (u(`rg|${O}|${D}|${c}`) < .75) pushDirect(c, 'rg');
  for (const [c, line] of Object.entries(LH_LINES)) if (line.from.includes(O) && line.to.includes(D)) pushDirect(c, 'lh');
  // biglietto unico con uno scalo nell'hub della compagnia (non dagli aeroporti solo low cost)
  if (LC_ONLY.has(O) || LC_ONLY.has(D)) { finish(k, out); return out; }
  const regional = A.region === B.region && !long;
  const pool = regional ? BY_REGION.EU : BY_REGION[B.region] || BY_REGION.EU;
  for (const c of pool) {
    const hubs = (HUB_OF[c] || []).filter((h) => h !== O && h !== D); if (!hubs.length) continue;
    if (u(`c|${O}|${D}|${c}`) > (long ? .62 : .35)) continue;
    const H = hubs[Math.floor(u(`h|${O}|${D}|${c}`) * hubs.length)];
    const d1 = km(O, H), d2 = km(H, D); if (d1 + d2 > dist * 1.45 + 600) continue;
    const m1 = legMin(O, H), m2 = legMin(H, D), lay = 70 + Math.floor(u(`${k}|${c}|lay`) * 48) * 5;
    const t0 = (6 + Math.floor(u(`${k}|${c}|h`) * 15)) * 60 + Math.floor(u(`${k}|${c}|m`) * 12) * 5;
    const n1 = 100 + Math.floor(u(`${k}|${c}|n1`) * 8900), n2 = 100 + Math.floor(u(`${k}|${c}|n2`) * 8900);
    out.push({ legs: [{ from: O, to: H, dep: at(depDay, t0), arr: at(depDay, t0 + m1), carrier: c, flight: c + n1, min: m1 }, { from: H, to: D, dep: at(depDay, t0 + m1 + lay), arr: at(depDay, t0 + m1 + lay + m2), carrier: c, flight: c + n2, min: m2 }], carriers: [c], stops: 1, dist });
  }
  finish(k, out);
  return out;
}
function finish(k, out) {
  out.forEach((it, i) => { it.id = `demo-${fnv(k + '|' + i).toString(36)}`; it.noise = Math.exp(.09 * gauss(k + '|n' + i)); });
  STRUCT.set(k, out); if (STRUCT.size > 60000) STRUCT.delete(STRUCT.keys().next().value);
}

function staticPrice(it, O, D, dep, ncomp) {
  const B = BY_IATA.get(D), A = BY_IATA.get(O), long = it.dist >= 4200, c = it.carriers[0], t = carrierType(c);
  const d = new Date(dep + 'T00:00:00Z'), dow = (d.getUTCDay() + 6) % 7;
  let p = base(it.dist) * REGION_F[B.region] * SEASON[B.region][d.getUTCMonth()] * DOW_F[dow] * (1 + .35 * peakness(dep));
  p *= t === 'lc' ? .52 : t === 'lh' ? .68 : CARRIER_F[c] || 1;
  p *= it.stops === 0 ? (long ? 1.12 : 1) : long ? 1 : 1.18;
  if (t === 'lc' && ['CIA', 'BGY', 'PSR', 'PEG', 'TSF'].includes(O)) p *= .88;
  // gli hub hanno più concorrenza in uscita: è il motivo per cui l'auto-trasferimento a volte vince
  if (['IST', 'SAW', 'DXB', 'AUH', 'SHJ', 'DOH', 'MCT'].includes(O) && ['AS', 'OC', 'AF'].includes(B.region)) p *= .8;
  if (['LIS', 'MAD', 'BCN'].includes(O) && B.region === 'LA') p *= .82;
  if (['LGW', 'OSL', 'ORY', 'BCN', 'DUB', 'KEF'].includes(O) && B.region === 'NA') p *= .86;
  if (A.region === B.region && A.region !== 'EU' && t === 'lc') p *= .8;
  p *= Math.max(.82, 1.12 - .035 * ncomp);
  return p * it.noise;
}

// ------------------------------------------------------------------ le domande che il sito fa al mondo
export const TODAY = () => new Date().toISOString().slice(0, 10);
export function priceAt(it, O, D, dep, obsDay, ncomp) {
  const ahead = dayNum(dep) - obsDay; if (ahead < 0) return NaN;
  const p = staticPrice(it, O, D, dep, ncomp) * bookingCurve(ahead, it.dist >= 4200) * dynamics(`${O}|${D}|${dep}|${it.carriers[0]}`, obsDay);
  return Math.max(9, Math.round(p));
}
export function search(O, D, dep, obs = TODAY()) {
  const its = structure(O, D, dep), obsDay = dayNum(obs), n = its.length;
  return its.map((it) => {
    const price = priceAt(it, O, D, dep, obsDay, n); if (!isFinite(price)) return null;
    const legs = it.legs, durationMin = Math.round((Date.parse(legs[legs.length - 1].arr) - Date.parse(legs[0].dep)) / 6e4);
    const types = [...new Set(it.carriers.map(carrierType))];
    return { id: it.id, price, currency: 'EUR', legs, stops: it.stops, durationMin, carriers: it.carriers, ctype: types.length > 1 ? 'mix' : types[0], oneTicket: true, source: 'demo', link: null };
  }).filter(Boolean).sort((a, b) => a.price - b.price);
}
export function cheapest(O, D, dep, obs = TODAY()) { const r = search(O, D, dep, obs); return r[0] || null; }
export function calendar(O, D, from, to, obs = TODAY()) {
  const out = []; for (let d = dayNum(from); d <= dayNum(to); d++) { const c = cheapest(O, D, dateOf(d), obs); out.push({ date: dateOf(d), price: c?.price ?? null, stops: c?.stops ?? null, carriers: c?.carriers ?? [], source: 'demo' }); }
  return out;
}
// lo storico di un volo come l'avrebbe visto una vedetta, giorno per giorno
export function history(O, D, dep, days = 120, obs = TODAY()) {
  const end = Math.min(dayNum(obs), dayNum(dep)), out = [];
  for (let t = end - days; t <= end; t++) { const c = cheapest(O, D, dep, dateOf(t)); if (c) out.push({ seen: dateOf(t), price: c.price, stops: c.stops, carriers: c.carriers }); }
  return out;
}

// ------------------------------------------------------------------ il passato sintetico per allenare la rete
// Righe: una rotta, un giorno di partenza, il giorno in cui il prezzo è stato visto. Ogni riga sa anche
// se nei 14 giorni successivi il prezzo è sceso di almeno il 5%, se quei giorni sono già passati.
export function syntheticObservations({ days = 180, step = 3, perDay = 3, obs = TODAY(), origins = ['FCO', 'CIA', 'NAP', 'BGY', 'MXP', 'PSA', 'BLQ'], hubLegs = true } = {}) {
  const today = dayNum(obs), rows = [];
  const dests = AIRPORTS.filter((a) => !HOME.includes(a.iata) && a.country !== 'Italia').filter((a) => u('dest|' + a.iata) < .42).map((a) => a.iata);
  const routes = []; for (const O of origins) for (const D of dests) if (u(`r|${O}|${D}`) < .32) routes.push([O, D]);
  if (hubLegs) for (const [H, list] of Object.entries({ IST: ['BKK', 'DEL', 'TAS', 'SIN', 'NBO'], DXB: ['BKK', 'MLE', 'SYD', 'ZNZ', 'CMB'], LGW: ['JFK', 'MCO', 'LAX'], BCN: ['JFK', 'EZE', 'BOG'], LIS: ['GRU', 'BOS'], BKK: ['HKT', 'CNX'], KUL: ['DPS', 'PEN'] })) for (const D of list) routes.push([H, D]);
  for (const [O, D] of routes) {
    for (let t = today - days; t < today; t += step) {
      for (let j = 0; j < perDay; j++) {
        const ahead = 2 + Math.floor(Math.pow(u(`a|${O}|${D}|${t}|${j}`), 1.3) * 300), dep = dateOf(t + ahead);
        const its = structure(O, D, dep); if (!its.length) continue;
        // si impara il prezzo che si vede in cima ai risultati: il più economico, a volte il secondo
        const n = its.length, ranked = its.map((it) => [priceAt(it, O, D, dep, t, n), it]).filter((x) => isFinite(x[0])).sort((a, b) => a[0] - b[0]);
        if (!ranked.length) continue;
        const [price, pick] = ranked[ranked.length > 1 && u(`p|${O}|${D}|${t}|${j}`) < .3 ? 1 : 0];
        let drop = -1;
        if (t + 14 < today && ahead > 14) { let m = Infinity; for (let s = 1; s <= 14; s++) m = Math.min(m, priceAt(pick, O, D, dep, t + s, n)); drop = m < price * .95 ? 1 : 0; }
        const dur = Math.round((Date.parse(pick.legs[pick.legs.length - 1].arr) - Date.parse(pick.legs[0].dep)) / 6e4);
        rows.push({ seen: dateOf(t), dep, from: O, to: D, price, stops: pick.stops, durationMin: dur, carriers: pick.carriers, ctype: carrierType(pick.carriers[0]), self: false, oneWay: true, drop, source: 'demo' });
      }
    }
  }
  return rows;
}
