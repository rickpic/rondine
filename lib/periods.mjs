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
function monthWindow(m, today) {
  const t = new Date(today + 'T00:00:00Z'); let y = t.getUTCFullYear(); if (m < t.getUTCMonth() + 1) y++;
  const start = `${y}-${String(m).padStart(2, '0')}-01`, end = dstr(dnum(new Date(Date.UTC(y, m, 1)).toISOString()) - 1);
  return { start: start < today ? dstr(dnum(today) + 2) : start, end, label: `${MONTHS[m - 1]} ${y}` };
}
const clip = (w, today) => { const min = dstr(dnum(today) + 2); if (w.end < min) return null; if (w.start < min) w.start = min; if (dnum(w.end) - dnum(w.start) > 62) w.end = dstr(dnum(w.start) + 62); return w; };

// w: testo, oppure { start, end }. Ritorna { kind, label, windows: [{start, end, label}], weekend }
export function resolveWhen(w, today = new Date().toISOString().slice(0, 10)) {
  if (w && typeof w === 'object' && w.start) return { kind: 'date', label: `dal ${w.start} al ${w.end || w.start}`, weekend: !!w.weekend, windows: [clip({ start: w.start, end: w.end || w.start, label: '' }, today)].filter(Boolean) };
  const s = norm(w), weekend = /\b(weekend|wk|wknd|week-end|fine ?settimana|fds)\b/.test(s);
  const iso = s.match(/\d{4}-\d{2}-\d{2}/g);
  if (iso?.length) { const a = iso[0], b = iso[1] || iso[0]; return { kind: 'date', label: iso[1] ? `dal ${a} al ${b}` : `il ${a}`, weekend, windows: [clip({ start: a, end: b, label: '' }, today)].filter(Boolean) }; }
  const out = (kind, label, windows) => ({ kind, label, weekend, windows: windows.map((x) => clip({ ...x }, today)).filter(Boolean) });
  const y = +today.slice(0, 4);
  if (/natale/.test(s)) { const yy = today > `${y}-12-20` ? y + 1 : y; return out('festa', 'Natale', [{ start: `${yy}-12-18`, end: `${yy + 1}-01-06`, label: `Natale ${yy}` }]); }
  if (/capodanno/.test(s)) { const yy = today > `${y}-12-29` ? y + 1 : y; return out('festa', 'Capodanno', [{ start: `${yy}-12-26`, end: `${yy + 1}-01-02`, label: `Capodanno ${yy}` }]); }
  if (/pasqua/.test(s)) { let e = easter(y); if (e < today) e = easter(y + 1); return out('festa', 'Pasqua', [{ start: dstr(dnum(e) - 5), end: dstr(dnum(e) + 2), label: `Pasqua ${e.slice(0, 4)}` }]); }
  if (/ferragosto/.test(s)) { const yy = today > `${y}-08-10` ? y + 1 : y; return out('festa', 'Ferragosto', [{ start: `${yy}-08-08`, end: `${yy}-08-22`, label: `Ferragosto ${yy}` }]); }
  if (/prossima settimana/.test(s)) return out('vicino', 'la prossima settimana', [{ start: dstr(dnum(today) + 7 - ((new Date(today).getUTCDay() + 6) % 7)), end: dstr(dnum(today) + 13 - ((new Date(today).getUTCDay() + 6) % 7)), label: 'prossima settimana' }]);
  if (/questo mese/.test(s)) { const m = new Date(today).getUTCMonth() + 1; return out('mese', 'questo mese', [monthWindow(m, today)]); }
  if (/prossimo mese/.test(s)) { const m = (new Date(today).getUTCMonth() + 1) % 12 + 1; return out('mese', 'il prossimo mese', [monthWindow(m, today)]); }
  const ms = MONTHS.map((m, i) => (new RegExp(`\\b${m}\\b`).test(s) ? i + 1 : 0)).filter(Boolean);
  if (ms.length) return out('mese', ms.map((m) => MONTHS[m - 1]).join(' o '), ms.map((m) => monthWindow(m, today)));
  for (const [name, list] of Object.entries(SEASONS)) if (s.includes(name)) return out('stagione', name, list.map((m) => monthWindow(m, today)).sort((a, b) => (a.start < b.start ? -1 : 1)));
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
