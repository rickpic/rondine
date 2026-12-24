// Rondine — i trucchi di una rotta: cosa provare per spendere meno, anche prima di avere prezzi studiati.
// Viene solo da quello che Rondine sa della rotta (aeroporti vicini, hub, programmi di stopover, compagnie che
// passano dal Golfo, low cost a lungo raggio, mesi visti), mai da prezzi inventati. Ogni trucco ha una domanda
// pronta per la chat ("Fammelo studiare"). Senza moduli di Node: lo usano il server e il sito online.
'use strict';
import { originOf, resolvePlace, cityOf, km, GROUND_FROM_ROME, BY_IATA, AIRPORTS } from './airports.mjs';
import { HACKS, HUBS, GATEWAYS, STOPOVERS } from './hacks.mjs';

const air = (c) => BY_IATA.get(c) || AIRPORTS.find((a) => a.metro === c);
const NAME = Object.fromEntries(HACKS.map((h) => [h.id, h.name]));
const list = (xs) => (xs.length <= 1 ? xs.join('') : `${xs.slice(0, -1).join(', ')} e ${xs.at(-1)}`);
// i "trucchi" che sono solo il racconto della ricerca (blocchi, cose non trovate, fonti per altri paesi) non servono
export const usefulTip = (t) => !!t && t.length < 400 && !/non (ho|sono|è stat[oa]|si è) (trovat|potut|riuscit|verificat|disponibil)|non trovo|nessun (prezzo|risultato|dato)|blocc|cookie|consenso|captcha|verifica della sessione|non mostra|non riport|pensat[oa] per|viaggiatori (usa|americani)|in dollari|non specific|ho messo|ho riportato|ho inserito|il risultato dice|non conferma|fuori dalle fonti/i.test(t);
const MESI = ['gennaio', 'febbraio', 'marzo', 'aprile', 'maggio', 'giugno', 'luglio', 'agosto', 'settembre', 'ottobre', 'novembre', 'dicembre'];

// { from, to, months: [{month:'2027-03', min}], tips: [testo], period: 'marzo' } -> [{ id, name, how, study }]
export function routeTricks({ from = 'ROM', to, months = [], tips = [], period = '' }) {
  const O = typeof from === 'object' ? from : originOf(from), P = typeof to === 'object' ? to : resolvePlace(to);
  if (!O || !P?.airports?.length) return [];
  const D0 = P.airports[0], region = D0.region, dist = km(O.main, D0), long = dist >= 4200, quando = period ? ` per ${period}` : '';
  const out = [], add = (id, how, study, name = NAME[id]) => out.push({ id, name, how, study });
  // da dove partire
  const alts = O.alts.filter((c) => !long || ['NAP', 'MXP', 'BLQ', 'BGY', 'PSA', 'VCE', 'LIN'].includes(c)).slice(0, 5);
  if (alts.length) add('alt-partenza', `Prova a partire da ${list(alts.map(cityOf))}${O.isRome ? ', che raggiungi in treno o in bus' : ''}: a volte la stessa meta costa molto meno da lì.${O.isRome && GROUND_FROM_ROME[alts[0]] ? ` Per ${cityOf(alts[0])}: ${GROUND_FROM_ROME[alts[0]].how}.` : ''}`, `Studia i voli da ${cityOf(alts[0])} a ${P.name}${quando}`);
  // dove atterrare
  if (P.airports.length > 1) add('alt-arrivo', `${P.name} ha più aeroporti: ${list(P.airports.map((a) => `${a.city.replace(P.name + ' ', '')} (${a.iata})`))}. Le low cost spesso usano quelli più lontani dal centro.`, `Studia i voli da ${O.name} a tutti gli aeroporti di ${P.name}${quando}`);
  // lo scalo fai da te negli hub
  const hubs = [...new Set([...(GATEWAYS[D0.iata] || []), ...(HUBS[region] || [])])].filter((h) => { const a = air(h); return a && !O.airports.includes(h) && !P.airports.some((x) => x.iata === h) && km(O.main, a) > 250 && km(O.main, a) < dist * 1.05; }).slice(0, 4);
  if (hubs.length) add('auto-trasferimento', `Due biglietti separati con scalo fai da te a ${list(hubs.map(cityOf))}: spesso un volo economico fino all'hub più uno da lì costano meno del biglietto unico. Lascia almeno ${long ? 4 : 3} ore tra i due voli: se il primo ritarda, nessuno ti protegge.`, `Studia un fai da te da ${O.name} a ${P.name} con scalo a ${cityOf(hubs[0])}: i voli ${O.name}–${cityOf(hubs[0])} e ${cityOf(hubs[0])}–${P.name}${quando}`);
  // il volo di posizionamento verso una porta d'ingresso
  if (GATEWAYS[D0.iata]?.length) add('posizionamento', `Arriva prima a ${list(GATEWAYS[D0.iata].map(cityOf))} con un volo lungo economico, poi prosegui con una low cost locale per ${P.name}.`, `Studia i voli da ${O.name} a ${cityOf(GATEWAYS[D0.iata][0])} e da lì a ${P.name}${quando}`);
  // gli stopover gratuiti negli hub sulla strada
  const east = ['AS', 'OC', 'ME'].includes(region) || (region === 'AF' && D0.lon > 20), west = ['NA', 'LA'].includes(region);
  const st = Object.entries(STOPOVERS).filter(([h]) => (east && ['IST', 'DOH', 'AUH', 'DXB', 'HEL', 'SIN'].includes(h)) || (west && ['KEF', 'LIS', 'OPO'].includes(h)) || (!long && h === D0.iata));
  if (st.length) add('stopover', st.slice(0, 3).map(([h, v]) => `${v.carrier} a ${cityOf(h)}: ${v.text.charAt(0).toLowerCase() + v.text.slice(1)}`).join('. ') + '. Verifica le condizioni sul sito della compagnia.', `Studia i voli da ${O.name} a ${P.name} con ${st[0][1].carrier} e lo stopover a ${cityOf(st[0][0])}${quando}`);
  // il Golfo e Istanbul per l'Asia, l'Oceania e l'Africa orientale
  if (long && east) add('golfo', 'Emirates, Qatar Airways, Etihad e Turkish Airlines passano da Dubai, Doha, Abu Dhabi e Istanbul e spesso costano meno delle compagnie europee, con il bagaglio in stiva compreso.', `Studia i voli da ${O.name} a ${P.name} con Emirates, Qatar, Etihad e Turkish${quando}`);
  // le low cost a lungo raggio
  if (long && region === 'NA') add('lowcost-lungo', 'Verso gli Stati Uniti volano anche low cost a lungo raggio: Norse da Londra e Oslo, LEVEL da Barcellona, PLAY con scalo a Reykjavík. Con un volo low cost fino all\'hub il totale può scendere molto.', `Studia i voli low cost a lungo raggio verso ${P.name}: Norse, LEVEL e PLAY, con il volo da ${O.name} all'hub${quando}`);
  if (long && region === 'LA') add('lowcost-lungo', 'Verso il Sud America e i Caraibi LEVEL vola da Barcellona e Air Europa e Iberia da Madrid: spesso conviene arrivare prima in Spagna.', `Studia i voli da Barcellona e Madrid verso ${P.name}${quando}`);
  if (long && ['AS', 'OC'].includes(region)) add('lowcost-lungo', 'In Asia AirAsia X, Scoot, Jetstar e IndiGo coprono molte rotte lunghe a poco: arrivato in un hub asiatico, i voli interni costano poco.', `Studia i voli economici da Bangkok, Kuala Lumpur e Singapore verso ${P.name}${quando}`);
  // quando partire
  const ms = months.filter((m) => m.min != null).sort((a, b) => a.min - b.min);
  if (ms.length > 1) add('spalla', `Tra i mesi visti, ${MESI[+ms[0].month.slice(5, 7) - 1]} costa meno: da ${ms[0].min} € a tratta, contro ${ms.at(-1).min} € di ${MESI[+ms.at(-1).month.slice(5, 7) - 1]}.`, `Studia i voli da ${O.name} a ${P.name} per ${MESI[+ms[0].month.slice(5, 7) - 1]}`);
  add('date-flessibili', 'Sposta la partenza di un giorno o due: martedì e mercoledì spesso costano meno, la domenica al ritorno costa di più.', `Studia i voli da ${O.name} a ${P.name}${quando}, giorno per giorno, per trovare i giorni più economici`);
  add('sole-andate', 'Confronta due sole andate, anche con compagnie diverse, con il biglietto di andata e ritorno: con le low cost conviene quasi sempre, con le compagnie tradizionali a volte no.', `Studia sia le sole andate sia l'andata e ritorno da ${O.name} a ${P.name}${quando}`);
  if (long) add('open-jaw', `Arriva a ${P.name} e riparti da un'altra città vicina: a volte costa uguale e vedi di più.`, `Studia un viaggio che arriva a ${P.name} e riparte da una città vicina${quando}`);
  add('bagaglio', 'Con le low cost il trolley e la valigia si pagano a parte: con il solo zaino il prezzo resta quello visto. Rondine aggiunge già il bagaglio che scegli.', null);
  for (const t of tips.filter(usefulTip).slice(-3)) out.push({ id: 'studio', name: 'Da quello che ho studiato', how: t, study: null });
  return out;
}
