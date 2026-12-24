// Rondine — aggiunge ai dati di studio i prezzi veri trovati da Claude in chat.
// Uso: node scripts/studia.mjs offerte.json   (oppure il JSON su stdin)
// Il file: { "from": "ROM", "to": "LIS", "offers": [...], "tips": [...], "consulted": [...] }
//      o:  { "from": "ROM", "destinations": [...], "consulted": [...] }   per le mete verso ovunque
// Le offerte hanno il formato di lib/providers/claude-web.mjs (tratta 1 = andata, tratta 2 = ritorno).
// Il sito in locale si aggiorna da solo; con "npm run pubblica" i dati vanno anche online.
import fs from 'node:fs';
import * as studio from '../lib/studio.mjs';
const raw = process.argv[2] ? fs.readFileSync(process.argv[2], 'utf8') : fs.readFileSync(0, 'utf8');
const inputs = [].concat(JSON.parse(raw));
const snap = studio.load();
for (const x of inputs) {
  if (x.to) { const r = studio.addRoute(snap, x); console.log(`${r.route}: ${r.out} andate e ${r.back} ritorni nuovi (in tutto ${r.totOut} e ${r.totBack})${r.scartate ? `, ${r.scartate} offerte scartate perché non di questa rotta o senza data` : ''}`); }
  if (x.destinations?.length) { const r = studio.addAnywhere(snap, x); console.log(`ovunque: ${r.mete} mete nuove (in tutto ${r.tot})`); }
}
studio.expire(snap); studio.save(snap);
console.log(`dati di studio: ${Object.keys(snap.routes).length} rotte, ${snap.mete.length} mete, aggiornati al ${snap.at}`);
