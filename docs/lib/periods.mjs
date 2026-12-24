// Rondine — i periodi detti a parole: "un weekend a marzo", "in primavera", "a Pasqua", "quando costa meno",
// "una settimana ad aprile", "3-5 notti", "solo andata". Diventano una o più finestre di partenza (al massimo
// 62 giorni l'una) e la durata del viaggio.
'use strict';
const DAY = 864e5;
const dnum = (s) => Math.floor(Date.parse(s.slice(0, 10) + 'T00:00:00Z') / DAY);
const dstr = (n) => new Date(n * DAY).toISOString().slice(0, 10);
const MONTHS = ['gennaio', 'febbraio', 'marzo', 'aprile', 'maggio', 'giugno', 'luglio', 'agosto', 'settembre', 'ottobre', 'novembre', 'dicembre'];
const SEASONS = { primavera: [3, 4, 5], estate: [6, 7, 8], autunno: [9, 10, 11], inverno: [12, 1, 2] };
const norm = (s) => String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/\s+/g, ' ').trim();

function easter(y) { const a = y % 19, b = Math.floor(y / 100), c = y % 100, d = Math.floor(b / 4), e = b % 4, f = Math.floor((b + 8) / 25), g = Math.floor((b - f + 1) / 3), h = (19 * a + b - d - g + 15) % 30, i = Math.floor(c / 4), k = c % 4, l = (32 + 2 * e + 2 * i - h - k) % 7, m = Math.floor((a + 11 * h + 22 * l) / 451), mo = Math.floor((h + l - 7 * m + 114) / 31), da = ((h + l - 7 * m + 114) % 31) + 1; return `${y}-${String(mo).padStart(2, '0')}-${String(da).padStart(2, '0')}`; }
// il prossimo mese m (1-12) che non è già finito
function monthWindow(m, today, year = null) {
  const t = new Date(today + 'T00:00:00Z'); let y = year || t.getUTCFullYear(); if (!year && m < t.getUTCMonth() + 1) y++;
  const start = `${y}-${String(m).padStart(2, '0')}-01`, end = dstr(dnum(new Date(Date.UTC(y, m, 1)).toISOString()) - 1);
  return { start: start < today ? dstr(dnum(today) + 2) : start, end, label: `${MONTHS[m - 1]} ${y}` };
}
const clip = (w, today) => { const min = dstr(dnum(today) + 2); if (w.end < min) return null; if (w.start < min) w.start = min; if (dnum(w.end) - dnum(w.start) > 62) w.end = dstr(dnum(w.start) + 62); return w; };

// le feste e i ponti italiani: la finestra di partenza (pochi giorni prima della festa)
const HOLIDAYS = [
  { name: 'Capodanno', re: /capodanno/, md: '12-31', before: 5, after: 1 },
  { name: 'Epifania', re: /epifania|befana/, md: '01-06', before: 3, after: 0 },
  { name: 'Ponte del 25 aprile', re: /25 aprile|liberazione/, md: '04-25', before: 3, after: 0, ponte: true },
  { name: 'Ponte del 1° maggio', re: /1 ?° ?maggio|primo maggio|festa dei lavoratori/, md: '05-01', before: 3, after: 0, ponte: true },
  { name: 'Ponte del 2 giugno', re: /2 giugno|festa della repubblica/, md: '06-02', before: 3, after: 0, ponte: true },
  { name: 'Ferragosto', re: /ferragosto/, md: '08-15', before: 7, after: 7 },
  { name: 'Ognissanti', re: /ognissanti|1 novembre|tutti i santi/, md: '11-01', before: 3, after: 0, ponte: true },
  { name: 'Ponte dell\'Immacolata', re: /immacolata|8 dicembre/, md: '12-08', before: 3, after: 0, ponte: true },
  { name: 'Natale', re: /natale/, md: '12-25', before: 7, after: 12 },
  { name: 'Pasqua', re: /pasqua|pasquetta/, easter: true, before: 5, after: 2 },
];
function holidayWindow(h, today, year = null) {
  const min = dstr(dnum(today) + 2);
  for (const y of year ? [year] : [+today.slice(0, 4), +today.slice(0, 4) + 1]) {
    const d = h.easter ? easter(y) : `${y}-${h.md}`, w = { start: dstr(dnum(d) - h.before), end: dstr(dnum(d) + h.after), label: `${h.name} ${y}` };
    if (d >= min || year) return w;   // una festa già arrivata vale per l'anno dopo
  }
}
const SHORT = ['gen', 'feb', 'mar', 'apr', 'mag', 'giu', 'lug', 'ago', 'set', 'ott', 'nov', 'dic'];
const fmt = (d) => `${+d.slice(8, 10)} ${SHORT[+d.slice(5, 7) - 1]}`;
const span = (a, b) => (a.slice(0, 4) === b.slice(0, 4) ? `${fmt(a)} – ${fmt(b)} ${b.slice(0, 4)}` : `${fmt(a)} ${a.slice(0, 4)} – ${fmt(b)} ${b.slice(0, 4)}`);
const cap = (t) => t.charAt(0).toUpperCase() + t.slice(1);
// le scelte del menu "Quando", calcolate dal giorno di oggi: [{ group, items: [{ label, hint, trip? }] }]
export function presets(today = new Date().toISOString().slice(0, 10)) {
  const hint = (text) => { const w = resolveWhen(text, today).windows; return w.length ? span(w[0].start, w.at(-1).end) : null; };
  const t = new Date(today + 'T00:00:00Z'), months = [];
  for (let k = 0; k < 13; k++) {
    const m = ((t.getUTCMonth() + k) % 12) + 1, y = t.getUTCFullYear() + Math.floor((t.getUTCMonth() + k) / 12), w = clip(monthWindow(m, today, y), today);
    if (w && dnum(w.end) - dnum(w.start) >= 6 && months.length < 12) months.push({ label: `${cap(MONTHS[m - 1])} ${y}`, hint: span(w.start, w.end) });
  }
  const seasons = Object.keys(SEASONS).map((n) => { const r = resolveWhen(n, today); return r.windows.length ? { label: cap(r.label === 'inverno' ? 'inverno' : n) + (n === 'inverno' ? '' : ` ${r.windows[0].start.slice(0, 4)}`), hint: span(r.windows[0].start, r.windows.at(-1).end), at: r.windows[0].start } : null; }).filter(Boolean).sort((a, b) => (a.at < b.at ? -1 : 1)).map(({ at, ...x }) => x);
  const feste = HOLIDAYS.map((h) => { const w = clip({ ...holidayWindow(h, today) }, today); return w ? { label: h.name, hint: span(w.start, w.end), trip: h.ponte ? '2-4' : null, at: w.start } : null; }).filter(Boolean).sort((a, b) => (a.at < b.at ? -1 : 1)).map(({ at, ...x }) => x);
  return [
    { group: 'Flessibile', items: [{ label: 'Quando costa meno', hint: 'i prossimi sei mesi' }, { label: 'I prossimi weekend', hint: hint('weekend'), trip: 'weekend' }, { label: 'La prossima settimana', hint: hint('prossima settimana') }] },
    { group: 'Mesi', items: months },
    { group: 'Stagioni', items: seasons },
    { group: 'Feste e ponti', items: feste },
  ];
}

// w: testo, oppure { start, end }. Ritorna { kind, label, windows: [{start, end, label}], weekend }
export function resolveWhen(w, today = new Date().toISOString().slice(0, 10)) {
  if (w && typeof w === 'object' && w.start) return { kind: 'date', label: `dal ${w.start} al ${w.end || w.start}`, weekend: !!w.weekend, windows: [clip({ start: w.start, end: w.end || w.start, label: '' }, today)].filter(Boolean) };
  const s = norm(w), weekend = /\b(weekend|wk|wknd|week-end|fine ?settimana|fds)\b/.test(s);
  const iso = s.match(/\d{4}-\d{2}-\d{2}/g);
  if (iso?.length) { const a = iso[0], b = iso[1] || iso[0]; return { kind: 'date', label: iso[1] ? `dal ${a} al ${b}` : `il ${a}`, weekend, windows: [clip({ start: a, end: b, label: '' }, today)].filter(Boolean) }; }
  const out = (kind, label, windows) => ({ kind, label, weekend, windows: windows.map((x) => clip({ ...x }, today)).filter(Boolean) });
  const y = +today.slice(0, 4), yr = +(s.match(/\b(20\d{2})\b/)?.[1] || 0) || null;
  for (const h of HOLIDAYS) if (h.re.test(s)) { const w = holidayWindow(h, today, yr); return out('festa', `${h.name} ${w.start.slice(0, 4)}`, [w]); }
  if (/prossima settimana/.test(s)) return out('vicino', 'la prossima settimana', [{ start: dstr(dnum(today) + 7 - ((new Date(today).getUTCDay() + 6) % 7)), end: dstr(dnum(today) + 13 - ((new Date(today).getUTCDay() + 6) % 7)), label: 'prossima settimana' }]);
  if (/questo mese/.test(s)) { const m = new Date(today).getUTCMonth() + 1; return out('mese', 'questo mese', [monthWindow(m, today)]); }
  if (/prossimo mese/.test(s)) { const m = (new Date(today).getUTCMonth() + 1) % 12 + 1; return out('mese', 'il prossimo mese', [monthWindow(m, today)]); }
  const ms = MONTHS.map((m, i) => (new RegExp(`\\b${m}\\b`).test(s) ? i + 1 : 0)).filter(Boolean);
  if (ms.length) { const ws = ms.map((m) => monthWindow(m, today, yr)); return out('mese', ws.map((w) => w.label).join(' o '), ws); }
  for (const [name, list] of Object.entries(SEASONS)) if (s.includes(name)) {
    // con l'anno: primavera 2027 = mar-mag 2027; inverno 2027 = dic 2027 - feb 2028
    const ws = yr ? list.map((m) => monthWindow(m, today, name === 'inverno' && m < 12 ? yr + 1 : yr)) : list.map((m) => monthWindow(m, today));
    return out('stagione', yr ? `${name} ${yr}` : name, ws.sort((a, b) => (a.start < b.start ? -1 : 1)));
  }
  // "quando costa meno", "qualsiasi", "flessibile", niente: i prossimi sei mesi, un mese alla volta
  const t = new Date(today + 'T00:00:00Z'), ws = [];
  if (weekend && !/mesi|costa meno|flessibil|qualsiasi|quando vuoi|sempre/.test(s)) return out('weekend', 'i prossimi weekend', [{ start: dstr(dnum(today) + 3), end: dstr(dnum(today) + 59), label: 'prossimi 8 weekend' }]);
  for (let k = 0; k < 6; k++) { const m = ((t.getUTCMonth() + k) % 12) + 1; ws.push(monthWindow(m, today)); }
  return out('flessibile', 'quando costa meno', ws);
}

// La durata: "solo andata", "3 notti", "3-5 notti", "una settimana", "10 giorni", "weekend". Ritorna { oneWay, nightsMin, nightsMax, weekend }
export function resolveTrip(text, { oneWay, nightsMin, nightsMax } = {}) {
  const s = norm(text);
  if (oneWay === true || /solo andata|sola andata|one ?way/.test(s)) return { oneWay: true };
  const weekend = /\b(weekend|wk|wknd|fine ?settimana)\b/.test(s);
  if (Number.isFinite(+nightsMin) && +nightsMin > 0) return { oneWay: false, nightsMin: +nightsMin, nightsMax: Math.max(+nightsMin, +nightsMax || +nightsMin), weekend };
  let m;
  if ((m = s.match(/(\d+)\s*[-–a]\s*(\d+)\s*(notti|giorni)/))) { const k = m[3] === 'giorni' ? 1 : 0; return { oneWay: false, nightsMin: +m[1] - k, nightsMax: +m[2] - k, weekend }; }
  if ((m = s.match(/(\d+)\s*(notti|giorni)/))) { const n = +m[1] - (m[2] === 'giorni' ? 1 : 0); return { oneWay: false, nightsMin: n, nightsMax: n, weekend }; }
  if (/due settimane|15 giorni|quindici giorni/.test(s)) return { oneWay: false, nightsMin: 12, nightsMax: 15, weekend };
  if (/settimana/.test(s) && !/prossima settimana/.test(s)) return { oneWay: false, nightsMin: 6, nightsMax: 8, weekend };
  if (weekend) return { oneWay: false, nightsMin: 1, nightsMax: 3, weekend: true };
  return { oneWay: false, nightsMin: 4, nightsMax: 8, weekend };
}

// le notti possibili per una partenza in un certo giorno: nel weekend si torna di domenica o di lunedì
export function nightsFor(depDate, trip) {
  if (trip.oneWay) return [];
  const dow = new Date(depDate + 'T12:00:00Z').getUTCDay();   // 0 domenica
  if (trip.weekend) { const toSun = (7 - dow) % 7; return [toSun, toSun + 1].filter((n) => n >= 1 && n <= 4); }
  const a = trip.nightsMin, b = trip.nightsMax; return [...new Set([a, Math.round((a + b) / 2), b])];
}
export const isWeekendStart = (d) => [4, 5, 6].includes(new Date(d + 'T12:00:00Z').getUTCDay());   // gio, ven, sab
