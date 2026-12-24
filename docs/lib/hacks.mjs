// Rondine — i trucchi.
// La conoscenza a priori: quali trucchi esistono, quando funzionano, quanto rischiano, e i dati che servono al
// motore per usarli (hub per regione, compagnie, bagagli, festività). Ogni voce dice se il motore la usa da solo
// o se è solo un consiglio. Le condizioni delle compagnie cambiano: le voci "verifica" vanno controllate prima di pagare.
'use strict';

export const HACKS = [
  { id: 'alt-partenza', name: 'Parti da un altro aeroporto', engine: true, risk: 'basso',
    what: 'Da Roma si arriva in treno o in bus a Napoli, Pescara, Perugia, Firenze, Pisa, Bologna e Milano. A volte la stessa meta costa molto meno da lì, anche contando il viaggio via terra.',
    when: 'Mete servite dalle low cost da basi diverse da Roma; voli intercontinentali in partenza da Milano.' },
  { id: 'alt-arrivo', name: 'Atterra nell\'aeroporto vicino', engine: true, risk: 'basso',
    what: 'Molte città hanno più aeroporti: Londra ne ha quattro, Parigi tre, Tokyo due. Il motore li cerca tutti e aggiunge il trasferimento in città.',
    when: 'Città con aeroporti secondari serviti dalle low cost.' },
  { id: 'auto-trasferimento', name: 'Biglietti separati con scalo fai da te', engine: true, risk: 'medio',
    what: 'Un volo economico fino a un hub e un secondo biglietto da lì alla meta. Spesso è il modo più economico per l\'Asia o le Americhe.',
    when: 'Quando l\'hub ha voli di linea o low cost a lungo raggio molto più economici di quelli da Roma.',
    caveat: 'Se il primo volo ritarda e perdi il secondo, nessuno ti protegge: il secondo biglietto è perso. Il motore tiene almeno 3 ore di margine (4 per il lungo raggio), aggiunge il rischio atteso al costo e ti dice se devi ritirare e riconsegnare il bagaglio.' },
  { id: 'date-flessibili', name: 'Sposta la partenza di qualche giorno', engine: true, risk: 'basso',
    what: 'Martedì e mercoledì costano di solito meno di venerdì e domenica. Il calendario del mese mostra ogni giorno con il suo prezzo e il prezzo giusto stimato dalla rete.',
    when: 'Sempre, se hai anche solo due o tre giorni di margine.' },
  { id: 'spalla', name: 'Viaggia in bassa stagione o in stagione di spalla', engine: true, risk: 'basso',
    what: 'Le settimane prima e dopo l\'alta stagione hanno spesso lo stesso clima e prezzi più bassi. Il motore confronta più mesi e la rete stima l\'effetto del mese.',
    when: 'Mete con una stagione alta marcata: Caraibi, Giappone in primavera, Mediterraneo d\'estate.' },
  { id: 'anticipo', name: 'Prenota nella finestra giusta', engine: true, risk: 'basso',
    what: 'Per l\'Europa di solito conviene 1–3 mesi prima, per il lungo raggio 2–6. Sotto le tre settimane i prezzi salgono quasi sempre. La rete stima la probabilità che il prezzo scenda se aspetti.',
    when: 'Quando hai già le date.' },
  { id: 'sole-andate', name: 'Due sole andate invece di andata e ritorno', engine: true, risk: 'basso',
    what: 'Con le low cost l\'andata e ritorno è la somma di due sole andate: puoi mescolare compagnie e aeroporti. Con le compagnie tradizionali invece l\'andata e ritorno a volte costa meno di una sola andata.',
    when: 'Quando l\'andata conviene con una compagnia e il ritorno con un\'altra.' },
  { id: 'open-jaw', name: 'Arriva in una città, riparti da un\'altra', engine: false, risk: 'basso',
    what: 'Un biglietto multitratta: atterri a Tokyo e riparti da Osaka, atterri a Bangkok e riparti da Singapore. Eviti di tornare indietro e spesso costa come un andata e ritorno.',
    when: 'Viaggi itineranti.' },
  { id: 'stopover', name: 'Uno stopover gratis nell\'hub', engine: true, risk: 'basso',
    what: 'Alcune compagnie ti fanno fermare giorni nell\'hub senza pagare di più il volo: due viaggi al prezzo di uno.',
    when: 'Quando il percorso migliore passa da Lisbona, Reykjavík, Istanbul, Doha, Abu Dhabi, Dubai, Helsinki o Singapore.' },
  { id: 'golfo', name: 'Passa dal Golfo o da Istanbul per l\'Asia', engine: true, risk: 'basso',
    what: 'Dubai, Abu Dhabi, Doha e Istanbul sono a metà strada verso l\'Asia e l\'Oceania e hanno molta concorrenza: spesso i prezzi più bassi passano da lì, anche come biglietto unico.',
    when: 'Asia, Oceania, Africa orientale.' },
  { id: 'lowcost-lungo', name: 'Low cost a lungo raggio da un hub europeo', engine: true, risk: 'medio',
    what: 'Alcune compagnie low cost attraversano l\'oceano da Londra, Parigi, Oslo, Barcellona: bastano due biglietti per arrivare in America a metà prezzo.',
    when: 'Nord America, Caraibi, Oceano Indiano.' },
  { id: 'posizionamento', name: 'Volo di posizionamento', engine: true, risk: 'medio',
    what: 'Se da un\'altra città d\'Europa esce un\'offerta per la tua meta, un volo low cost da Roma fino a lì può costare meno della differenza.',
    when: 'Offerte lampo o tariffe errate in partenza da altri paesi.' },
  { id: 'tariffe-errate', name: 'Tariffe errate e offerte lampo', engine: false, risk: 'medio',
    what: 'Ogni tanto una tariffa esce sbagliata. Si prenota subito e si aspetta l\'emissione del biglietto prima di prenotare il resto. Per i voli da e per gli Stati Uniti spesso c\'è una cancellazione gratuita entro 24 ore.',
    when: 'Quando la rete segnala un prezzo molto sotto il prezzo giusto.', caveat: 'La compagnia può annullare la tariffa: non prenotare hotel non rimborsabili finché il biglietto non è emesso.' },
  { id: 'bagaglio', name: 'Viaggia con lo zaino', engine: true, risk: 'basso',
    what: 'Con le low cost il bagaglio può costare più del volo. Il motore aggiunge il bagaglio che scegli a ogni tratta, così la classifica è onesta.',
    when: 'Sempre: scegli il bagaglio prima di cercare.' },
  { id: 'valuta', name: 'Prova un altro mercato o un\'altra valuta', engine: false, risk: 'basso',
    what: 'Lo stesso volo a volte costa un po\' meno pagato in un\'altra valuta sul sito di un altro paese. Il vantaggio di solito è piccolo e la carta può aggiungere commissioni di cambio.',
    when: 'Biglietti cari, con una carta senza commissioni sull\'estero.' },
  { id: 'hidden-city', name: 'Scendere allo scalo (hidden city)', engine: false, risk: 'alto', banned: true,
    what: 'Comprare un volo con scalo nella tua vera meta e non prendere l\'ultimo tratto. Rondine non lo propone mai.',
    when: 'Mai.', caveat: 'Viola le condizioni di trasporto: la compagnia cancella i voli successivi, compreso il ritorno, il bagaglio in stiva arriva alla destinazione finale e puoi perdere miglia o vederti chiedere la differenza.' },
  { id: 'mito-incognito', name: 'Mito: la navigazione in incognito abbassa i prezzi', engine: false, risk: 'basso', myth: true,
    what: 'Non ci sono prove solide che i siti alzino i prezzi a chi ha già cercato. I prezzi cambiano perché cambiano i posti rimasti, non per i cookie.', when: '—' },
  { id: 'mito-martedi', name: 'Mito: prenotare di martedì costa meno', engine: false, risk: 'basso', myth: true,
    what: 'Conta il giorno in cui voli, non quello in cui prenoti. Martedì e mercoledì costano meno come giorni di partenza.', when: '—' },
];

// Programmi di stopover. Esistono da anni ma le condizioni cambiano: sono sempre da verificare.
export const STOPOVERS = {
  LIS: { carrier: 'TAP Air Portugal', text: 'Portugal Stopover: fino a 10 giorni a Lisbona o Porto senza costi aggiuntivi sul volo' },
  OPO: { carrier: 'TAP Air Portugal', text: 'Portugal Stopover: fino a 10 giorni a Lisbona o Porto senza costi aggiuntivi sul volo' },
  KEF: { carrier: 'Icelandair', text: 'Icelandair Stopover: fino a 7 giorni in Islanda senza costi aggiuntivi sul volo' },
  IST: { carrier: 'Turkish Airlines', text: 'Stopover in Istanbul con notti d\'albergo offerte per scali lunghi su alcune tariffe, e Touristanbul per gli scali di qualche ora' },
  DOH: { carrier: 'Qatar Airways', text: 'pacchetti stopover a Doha con albergo a prezzo ridotto' },
  AUH: { carrier: 'Etihad', text: 'Abu Dhabi Stopover: notti d\'albergo offerte in alcuni periodi' },
  DXB: { carrier: 'Emirates', text: 'Dubai Connect: albergo offerto per alcune coincidenze lunghe, e pacchetti stopover' },
  HEL: { carrier: 'Finnair', text: 'Finnair Stopover: fino a 5 giorni a Helsinki' },
  SIN: { carrier: 'Singapore Airlines', text: 'Singapore Stopover Holiday: pacchetti con albergo e trasporti' },
};

// Gli hub da provare per regione di arrivo, dal più promettente. I gateway regionali servono per le mete minori:
// un volo fino a Bangkok e un volo locale per Phuket.
export const HUBS = {
  EU: ['BGY', 'BCN', 'BUD', 'VIE', 'WAW', 'STN', 'MAD', 'LIS', 'ATH', 'IST'],
  ME: ['IST', 'SAW', 'ATH', 'BUD', 'LCA', 'AUH'],
  AF: ['IST', 'CAI', 'ADD', 'DXB', 'DOH', 'CMN', 'MAD', 'LIS', 'CDG', 'AMS'],
  AS: ['IST', 'SAW', 'DXB', 'AUH', 'SHJ', 'DOH', 'MCT', 'TAS', 'ALA', 'HEL', 'DEL'],
  NA: ['LIS', 'MAD', 'BCN', 'DUB', 'KEF', 'LGW', 'OSL', 'ORY', 'AMS', 'FRA'],
  LA: ['MAD', 'LIS', 'ORY', 'AMS', 'FRA', 'MIA', 'FLL', 'BOG', 'PTY'],
  OC: ['DXB', 'DOH', 'AUH', 'SIN', 'KUL', 'BKK', 'HKG', 'IST'],
};
export const GATEWAYS = {
  HKT: ['BKK', 'KUL', 'SIN'], CNX: ['BKK'], KBV: ['BKK', 'KUL'], USM: ['BKK'], DPS: ['KUL', 'SIN', 'CGK'], PEN: ['KUL'], CEB: ['MNL', 'HKG'],
  DAD: ['SGN', 'HAN', 'BKK'], SAI: ['BKK', 'SGN'], GOI: ['BOM', 'DEL'], MLE: ['CMB', 'DXB', 'DOH'], ZNZ: ['NBO', 'ADD', 'DAR'], JRO: ['NBO', 'ADD'],
  NOS: ['TNR', 'ADD'], CPT: ['JNB'], WDH: ['JNB'], OKA: ['TYO', 'ICN', 'TPE'], CTS: ['TYO', 'ICN'], FUK: ['ICN', 'TYO'], KIX: ['ICN', 'TYO'],
  CUN: ['MEX', 'MIA'], CUZ: ['LIM'], CTG: ['BOG'], MDE: ['BOG'], SSA: ['GRU', 'LIS'], FOR: ['LIS', 'GRU'], GIG: ['GRU', 'LIS'],
  PPT: ['LAX', 'AKL'], NAN: ['AKL', 'SYD'], HNL: ['LAX', 'SFO'], MBJ: ['MIA'], VRA: ['HAV', 'MIA'], PUJ: ['MIA', 'MAD'], SJO: ['MIA', 'MAD'],
  AUA: ['AMS', 'MIA'], CUR: ['AMS', 'MIA'], SKD: ['TAS'], TOS: ['OSL'], RVN: ['HEL'],
};

// Le compagnie: tipo e regole del bagaglio. lc = low cost corto raggio, lh = low cost lungo raggio, fs = tradizionale.
export const CARRIERS = {
  FR: ['Ryanair', 'lc'], U2: ['easyJet', 'lc'], W6: ['Wizz Air', 'lc'], VY: ['Vueling', 'lc'], V7: ['Volotea', 'lc'], HV: ['Transavia', 'lc'],
  PC: ['Pegasus', 'lc'], DY: ['Norwegian', 'lc'], EW: ['Eurowings', 'lc'], FZ: ['flydubai', 'lc'], G9: ['Air Arabia', 'lc'], J9: ['Jazeera', 'lc'],
  AK: ['AirAsia', 'lc'], FD: ['Thai AirAsia', 'lc'], D7: ['AirAsia X', 'lh'], TR: ['Scoot', 'lh'], N0: ['Norse Atlantic', 'lh'], BF: ['French bee', 'lh'],
  LV: ['Level', 'lh'], VJ: ['VietJet', 'lc'], '6E': ['IndiGo', 'lc'], '5J': ['Cebu Pacific', 'lc'], JQ: ['Jetstar', 'lc'], FA: ['FlySafair', 'lc'],
  AZ: ['ITA Airways', 'fs'], LH: ['Lufthansa', 'fs'], AF: ['Air France', 'fs'], KL: ['KLM', 'fs'], BA: ['British Airways', 'fs'], IB: ['Iberia', 'fs'],
  TP: ['TAP Air Portugal', 'fs'], TK: ['Turkish Airlines', 'fs'], EK: ['Emirates', 'fs'], QR: ['Qatar Airways', 'fs'], EY: ['Etihad', 'fs'],
  SQ: ['Singapore Airlines', 'fs'], CX: ['Cathay Pacific', 'fs'], JL: ['Japan Airlines', 'fs'], NH: ['ANA', 'fs'], AY: ['Finnair', 'fs'],
  SK: ['SAS', 'fs'], LX: ['Swiss', 'fs'], OS: ['Austrian', 'fs'], DL: ['Delta', 'fs'], UA: ['United', 'fs'], AA: ['American Airlines', 'fs'],
  AC: ['Air Canada', 'fs'], AM: ['Aeroméxico', 'fs'], LA: ['LATAM', 'fs'], AV: ['Avianca', 'fs'], ET: ['Ethiopian', 'fs'], KQ: ['Kenya Airways', 'fs'],
  MS: ['EgyptAir', 'fs'], AT: ['Royal Air Maroc', 'fs'], RJ: ['Royal Jordanian', 'fs'], WY: ['Oman Air', 'fs'], SV: ['Saudia', 'fs'], TG: ['Thai Airways', 'fs'],
  VN: ['Vietnam Airlines', 'fs'], AI: ['Air India', 'fs'], UL: ['SriLankan', 'fs'], KE: ['Korean Air', 'fs'], OZ: ['Asiana', 'fs'], MU: ['China Eastern', 'fs'],
  CA: ['Air China', 'fs'], CZ: ['China Southern', 'fs'], QF: ['Qantas', 'fs'], NZ: ['Air New Zealand', 'fs'], FI: ['Icelandair', 'fs'], EI: ['Aer Lingus', 'fs'],
  UX: ['Air Europa', 'fs'], LO: ['LOT', 'fs'], A3: ['Aegean', 'fs'], HY: ['Uzbekistan Airways', 'fs'], KC: ['Air Astana', 'fs'], MH: ['Malaysia Airlines', 'fs'],
  GA: ['Garuda', 'fs'], PR: ['Philippine Airlines', 'fs'], CM: ['Copa', 'fs'], TX: ['Air Caraïbes', 'fs'], SS: ['Corsair', 'fs'], NO: ['Neos', 'fs'],
  // dall'elenco delle compagnie: low cost
  I2: ['Iberia Express', 'lc'], LS: ['Jet2', 'lc'], XZ: ['Aeroitalia', 'lc'], OG: ['PLAY', 'lh'], '5F': ['FlyOne', 'lc'], XQ: ['SunExpress', 'lc'], TO: ['Transavia France', 'lc'],
  WN: ['Southwest', 'lc'], F9: ['Frontier', 'lc'], G4: ['Allegiant', 'lc'], SY: ['Sun Country', 'lc'], NK: ['Spirit', 'lc'], B6: ['JetBlue', 'lh'], RV: ['Air Canada Rouge', 'fs'],
  JA: ['JetSMART', 'lc'], H2: ['SKY Airline', 'lc'], G3: ['Gol', 'lc'], P5: ['Wingo', 'lc'], UO: ['HK Express', 'lc'], MM: ['Peach', 'lc'], ZG: ['ZIPAIR', 'lh'], '9C': ['Spring Airlines', 'lc'],
  XY: ['Flynas', 'lc'], F3: ['flyadeal', 'lc'], OV: ['SalamAir', 'lc'], QP: ['Akasa Air', 'lc'], IX: ['Air India Express', 'lc'], SG: ['SpiceJet', 'lc'], GE: ['LIFT', 'lc'], SM: ['Air Cairo', 'lc'], JM: ['Jambojet', 'lc'],
  // dall'elenco delle compagnie: di linea e leisure
  '4Y': ['Discover Airlines', 'fs'], SN: ['Brussels Airlines', 'fs'], DE: ['Condor', 'fs'], X3: ['TUI fly', 'lc'], EN: ['Air Dolomiti', 'fs'], AS: ['Alaska Airlines', 'fs'], WS: ['WestJet', 'fs'],
  // codici visti nei dati di Aviasales da Roma
  W4: ['Wizz Air', 'lc'], W9: ['Wizz Air', 'lc'], '5W': ['Wizz Air', 'lc'], VF: ['AJet', 'lc'], D8: ['Norwegian', 'lc'], JU: ['Air Serbia', 'fs'], '3U': ['Sichuan Airlines', 'fs'], HU: ['Hainan Airlines', 'fs'],
  AD: ['Azul', 'fs'], LY: ['El Al', 'fs'], SA: ['South African Airways', 'fs'], BR: ['EVA Air', 'fs'], CI: ['China Airlines', 'fs'],
};
// i siti ufficiali delle compagnie, per il link "Sito della compagnia"
export const AIRLINE_SITES = {
  FR: 'ryanair.com', U2: 'easyjet.com', W6: 'wizzair.com', W4: 'wizzair.com', W9: 'wizzair.com', '5W': 'wizzair.com', VF: 'ajet.com', VY: 'vueling.com', V7: 'volotea.com', HV: 'transavia.com', TO: 'transavia.com', EW: 'eurowings.com', I2: 'iberiaexpress.com', DY: 'norwegian.com', LS: 'jet2.com', XZ: 'aeroitalia.com',
  LV: 'flylevel.com', N0: 'flynorse.com', PC: 'flypgs.com', XQ: 'sunexpress.com', OG: 'flyplay.com', '5F': 'flyone.eu', BF: 'frenchbee.com',
  WN: 'southwest.com', F9: 'flyfrontier.com', G4: 'allegiantair.com', SY: 'suncountry.com', NK: 'spirit.com', B6: 'jetblue.com', RV: 'aircanada.com', JA: 'jetsmart.com', H2: 'skyairline.com', G3: 'voegol.com.br', P5: 'wingo.com',
  AK: 'airasia.com', FD: 'airasia.com', D7: 'airasia.com', TR: 'flyscoot.com', '6E': 'goindigo.in', JQ: 'jetstar.com', UO: 'hkexpress.com', MM: 'flypeach.com', ZG: 'zipair.net', '9C': 'ch.com', VJ: 'vietjetair.com', '5J': 'cebupacificair.com',
  FZ: 'flydubai.com', G9: 'airarabia.com', J9: 'jazeeraairways.com', XY: 'flynas.com', F3: 'flyadeal.com', OV: 'salamair.com', QP: 'akasaair.com', IX: 'airindiaexpress.com', SG: 'spicejet.com', FA: 'flysafair.co.za', GE: 'lift.co.za', SM: 'aircairo.com', JM: 'jambojet.com',
  AZ: 'ita-airways.com', LH: 'lufthansa.com', '4Y': 'discover-airlines.com', AF: 'airfrance.it', KL: 'klm.it', BA: 'britishairways.com', IB: 'iberia.com', UX: 'aireuropa.com', TP: 'flytap.com', LX: 'swiss.com', OS: 'austrian.com',
  SN: 'brusselsairlines.com', EI: 'aerlingus.com', SK: 'flysas.com', AY: 'finnair.com', A3: 'aegeanair.com', LO: 'lot.com', TK: 'turkishairlines.com', DE: 'condor.com', X3: 'tuifly.com', NO: 'neosair.it', EN: 'airdolomiti.it', FI: 'icelandair.com',
  AA: 'aa.com', DL: 'delta.com', UA: 'united.com', AS: 'alaskaair.com', AC: 'aircanada.com', WS: 'westjet.com', LA: 'latamairlines.com', AM: 'aeromexico.com', AV: 'avianca.com', CM: 'copaair.com', AD: 'voeazul.com.br', TX: 'aircaraibes.com', SS: 'flycorsair.com',
  EK: 'emirates.com', QR: 'qatarairways.com', EY: 'etihad.com', SV: 'saudia.com', WY: 'omanair.com', RJ: 'rj.com', LY: 'elal.com', AT: 'royalairmaroc.com', MS: 'egyptair.com', ET: 'ethiopianairlines.com', KQ: 'kenya-airways.com', SA: 'flysaa.com',
  SQ: 'singaporeair.com', CX: 'cathaypacific.com', JL: 'jal.co.jp', NH: 'ana.co.jp', KE: 'koreanair.com', OZ: 'flyasiana.com', TG: 'thaiairways.com', BR: 'evaair.com', CI: 'china-airlines.com', CA: 'airchina.it', MU: 'ceair.com', CZ: 'csair.com',
  MH: 'malaysiaairlines.com', VN: 'vietnamairlines.com', GA: 'garuda-indonesia.com', AI: 'airindia.com', QF: 'qantas.com', NZ: 'airnewzealand.co.nz', UL: 'srilankan.com', HY: 'uzairways.com', KC: 'airastana.com', PR: 'philippineairlines.com',
};
export const carrierName = (c) => CARRIERS[c]?.[0] || c;
export const carrierType = (c) => CARRIERS[c]?.[1] || 'fs';

// Bagaglio per tratta, in euro, comprato online in anticipo: stime prudenti.
// zaino = solo sotto il sedile; trolley = 10 kg in cabina; stiva = 20–23 kg.
export function bagCost(carrier, bag, longHaul) {
  const t = CARRIERS[carrier] ? carrierType(carrier) : longHaul ? 'fs' : 'lc';
  if (bag === 'zaino') return 0;
  if (t === 'lc') return bag === 'trolley' ? 24 : 38;
  if (t === 'lh') return bag === 'trolley' ? 0 : 60;
  return bag === 'trolley' ? 0 : longHaul ? 0 : 35;   // tradizionali: trolley incluso; stiva inclusa sul lungo raggio
}

// ------------------------------------------------------------------ festività e alta stagione italiana
function easter(y) {   // algoritmo gregoriano anonimo
  const a = y % 19, b = Math.floor(y / 100), c = y % 100, d = Math.floor(b / 4), e = b % 4, f = Math.floor((b + 8) / 25), g = Math.floor((b - f + 1) / 3);
  const h = (19 * a + b - d - g + 15) % 30, i = Math.floor(c / 4), k = c % 4, l = (32 + 2 * e + 2 * i - h - k) % 7, m = Math.floor((a + 11 * h + 22 * l) / 451);
  const month = Math.floor((h + l - 7 * m + 114) / 31), day = ((h + l - 7 * m + 114) % 31) + 1;
  return new Date(Date.UTC(y, month - 1, day));
}
const DAY = 864e5;
// 0 = normale, 1 = alta stagione o ponte, quanto è "picco" per chi parte dall'Italia
export function peakness(dateStr) {
  const d = new Date(dateStr + 'T00:00:00Z'), y = d.getUTCFullYear(), m = d.getUTCMonth() + 1, day = d.getUTCDate();
  if ((m === 12 && day >= 19) || (m === 1 && day <= 6)) return 1;
  if (m === 8 && day >= 3 && day <= 25) return 1;
  if (m === 7 && day >= 20) return .6;
  const e = easter(y).getTime(), t = d.getTime();
  if (t >= e - 4 * DAY && t <= e + 2 * DAY) return 1;
  for (const [mm, dd] of [[4, 25], [5, 1], [6, 2], [11, 1], [12, 8]]) { const h = Date.UTC(y, mm - 1, dd); if (Math.abs(t - h) <= 2 * DAY) return .7; }
  return 0;
}
