// Rondine — la raccolta automatica dei prezzi veri (su GitHub ogni mattina alle 7:01, o sul Mac a mano).
// Il tuo Claude (su GitHub con il codice di "claude setup-token", sul Mac con il tuo accesso) cerca sul web le mete
// più economiche dalla partenza e, a rotazione, i prezzi di alcune rotte nei prossimi mesi, andata e ritorno.
// Aggiunge ai dati di studio (lib/studio.mjs) senza cancellare quello che è già stato studiato in locale.
// Uso: node scripts/raccogli.mjs   (RONDINE_RACCOLTA_OUT per scrivere altrove, RONDINE_METE="LON,BKK" per scegliere,
//      RONDINE_GRUPPI="kayak,lowcost" per i gruppi di fonti, RONDINE_PER_GIORNO=2 per quante mete)
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as claude from '../lib/providers/claude-web.mjs';
import * as studio from '../lib/studio.mjs';
import { resolvePlace, originOf, cityOf } from '../lib/airports.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT = process.env.RONDINE_RACCOLTA_OUT || studio.DIR;
const CONF = JSON.parse(fs.readFileSync(path.join(ROOT, 'scripts', 'raccolta.json'), 'utf8'));
if (process.env.RONDINE_METE) CONF.mete = process.env.RONDINE_METE.split(',').map((x) => x.trim()).filter(Boolean);
if (process.env.RONDINE_PER_GIORNO) CONF.perGiorno = +process.env.RONDINE_PER_GIORNO;
const GROUPS = (process.env.RONDINE_GRUPPI || (CONF.gruppi || []).join(',')).split(',').map((x) => x.trim()).filter(Boolean);
const DAY = 864e5, today = new Date().toISOString().slice(0, 10);
const addDays = (s, n) => new Date(Date.parse(s + 'T00:00:00Z') + n * DAY).toISOString().slice(0, 10);
const say = (...a) => console.log(`[raccolta ${new Date().toISOString().slice(11, 19)}]`, ...a);
const step = (x) => { if (x.kind === 'fatto') say(`  ${x.group}: ${x.failed ? 'non riuscito' : 'fatto'}`); };

const st = await claude.status(true);
if (!st.ok) {
  console.log(`::warning::Il tuo Claude non è collegato (${st.why}). Crea il codice con "claude setup-token" e salvalo nel segreto CLAUDE_CODE_OAUTH_TOKEN del repository.`);
  process.exit(0);
}
const O = originOf(CONF.origine || 'ROM'), start = addDays(today, 2), end = addDays(today, 30 * (CONF.mesi || 3));
const snap = studio.load(OUT);   // i dati di studio di prima, anche quelli studiati in locale: si aggiunge, non si cancella

// le mete di oggi: quelle studiate da più tempo
const due = CONF.mete.map((m) => ({ m, at: snap.routes?.[`${O.code}-${m}`]?.at || '' })).sort((a, b) => (a.at < b.at ? -1 : a.at > b.at ? 1 : 0)).slice(0, CONF.perGiorno || 2).map((x) => x.m);
say(`partenza ${O.name}, dal ${start} al ${end}; oggi: ${due.map(cityOf).join(', ')}${CONF.ovunque ? ' e ovunque' : ''}; gruppi di fonti: ${GROUPS.length || 'tutti'}`);
let ok = 0, failed = 0;
for (const m of due) {
  const P = resolvePlace(m); if (!P) { say('meta sconosciuta', m); continue; }
  const destAir = P.airports.map((a) => a.iata);
  const task = `Trova i prezzi più bassi dei voli di sola andata da ${O.name} (aeroporti ${O.airports.join(', ')}) a ${P.name} (aeroporti ${destAir.join(', ')}) e da ${P.name} a ${O.name}, con partenza tra il ${start} e il ${end}.
Riporta da 12 a 30 offerte con date diverse sparse nel periodo: tratta 1 = andata da ${O.name} a ${P.name}, tratta 2 = ritorno da ${P.name} a ${O.name}. Se vedi solo prezzi di andata e ritorno, mettili nella tratta 1 con return_date. Per ogni offerta indica la compagnia e, se la pagina li mostra, orari, durata e scali. Nei trucchi scrivi i mesi e i giorni della settimana più economici che hai notato. Oggi è il ${today}.`;
  try {
    const r = await claude.researchAll(task, { groups: GROUPS, onStep: step });
    const res = studio.addRoute(snap, { from: O.code, to: m, offers: r.offers, tips: r.tips, consulted: r.consulted }, OUT);
    ok++; say(`${P.name}: ${res.out} andate e ${res.back} ritorni nuovi (in tutto ${res.totOut} e ${res.totBack})${r.failed?.length ? `; non riusciti: ${r.failed.join(', ')}` : ''}`);
  } catch (e) { failed++; say(`${P.name}: non riuscito (${e.message})`); if (/limit/i.test(e.message)) break; }   // al limite del piano ci si ferma
}
if (CONF.ovunque && !(failed && !ok)) {
  const task = `Trova le mete più economiche da ${O.name} (aeroporti ${O.airports.join(', ')}) verso ovunque, con partenza tra il ${start} e il ${end}. Usa le pagine "Ovunque", "mete economiche da ${O.name}" e "voli economici da ${O.name}" di Skyscanner, Kayak, Momondo, Google Voli e simili. Riporta in destinations da 20 a 40 mete diverse, in Europa e nel mondo, con il prezzo più basso visto, il codice IATA e le date se ci sono; se il prezzo è di andata e ritorno metti anche return_date. Lascia offers vuoto. Per ogni meta indica sempre il giorno di partenza (date) e la compagnia (airline) di quel prezzo; se la pagina "Ovunque" non li mostra, apri la pagina della rotta su quel sito e prendili da lì. Una meta senza data vale poco. Oggi è il ${today}.`;
  try {
    const r = await claude.researchAll(task, { groups: GROUPS, onStep: step });
    const res = studio.addAnywhere(snap, { from: O.code, destinations: r.destinations, consulted: r.consulted }, OUT);
    ok++; say(`ovunque: ${res.mete} mete nuove (in tutto ${res.tot})`);
  } catch (e) { failed++; say(`ovunque: non riuscito (${e.message})`); }
}
studio.expire(snap, CONF.giorniValidi || studio.MAX_AGE);
studio.save(snap, OUT);
say(`fatto: ${ok} ricerche riuscite, ${failed} non riuscite; dati di studio con ${Object.keys(snap.routes).length} rotte e ${snap.mete.length} mete`);
if (!ok && failed) process.exitCode = 1;
