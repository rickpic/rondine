# Rondine

Voli economici da Roma. Scrivi una meta, oppure **Ovunque**, e un periodo anche a parole ("un weekend a marzo",
"in primavera", "a Pasqua", "quando costa meno"). Rondine ti dice come arrivarci spendendo meno, andata e ritorno,
con quali trucchi, in che periodo, e se conviene comprare adesso o aspettare.

Mentre cerca, una rondine gira intorno al globo. Poi vola lungo la rotta e atterra sulla meta.

## Come si avvia

Fai doppio clic su **Avvia Rondine.command**, oppure scrivi nel terminale:

```bash
npm install
npm start
```

Poi apri http://localhost:8788. Rondine ascolta solo sul tuo Mac.

C'è anche una versione online, solo con prezzi dimostrativi e senza Claude, che gira tutta nel browser:
`npm run online` la ricostruisce nella cartella `docs/` per GitHub Pages.

## Cosa fa

- **Il motore dei trucchi** (`lib/engine.mjs`). Per una meta prova:
  - il calendario del periodo e i mesi vicini;
  - Fiumicino e Ciampino, e gli aeroporti che raggiungi in treno (Napoli, Pisa, Bologna, Milano…);
  - tutti gli aeroporti della meta;
  - due biglietti separati con scalo fai da te negli hub, con almeno 3 ore di margine (4 sul lungo raggio);
  - il ritorno, anche verso un altro aeroporto vicino a casa;
  - il biglietto di andata e ritorno unico contro due sole andate.

  Aggiunge bagaglio, cambio d'aeroporto, notti e il rischio di perdere la coincidenza. Il treno o il bus fino
  all'aeroporto si conta solo se lo attivi in Impostazioni: di base non c'è. Poi mette le soluzioni in fila per
  costo vero: il prezzo più il valore del tuo tempo. Il hidden city non lo propone mai.
- **Ovunque**. Le mete più economiche in un periodo, anche per un weekend: si parte giovedì, venerdì o sabato e si
  torna domenica o lunedì. Si può restringere a una regione ("Ovunque in Asia").
- **I periodi a parole** (`lib/periods.mjs`). Rondine capisce:
  - weekend, mesi e stagioni;
  - Natale, Capodanno, Pasqua e Ferragosto;
  - "prossima settimana" e "quando costa meno" (i prossimi sei mesi);
  - durate come "3-5 notti", "una settimana", "10 giorni" e "solo andata".
- **La vedetta dei prezzi** (`lib/watch.mjs`). Sorveglia i voli che le chiedi. Ogni giro salva il prezzo con il
  giorno in cui l'ha visto e studia la curva di prenotazione della rotta. Poi dice "compra ora" o "aspetta", e chi
  l'ha deciso. Avvisa quando il prezzo scende, tocca la tua soglia o è il momento di comprare.
- **Due reti neurali come in Vedetta** (`public/neural.mjs`). Sono MLP scritte a mano, con tanh, Adam e uno stop
  anticipato sulla convalida.
  - *Prezzo giusto*: quanto dovrebbe costare un biglietto, per riconoscere un affare.
  - *Vedetta*: la probabilità che il prezzo scenda entro 14 giorni.
- **Il giudice** (`lib/judge.mjs`). Una rete decide solo se batte i modelli semplici su un periodo che non ha
  mai visto, con almeno il 90% di probabilità (bootstrap a blocchi di settimane). Il prezzo giusto si confronta
  con una regressione lineare e con la mediana della rotta. La vedetta si confronta con "compra subito",
  "compra a N giorni" e "compra al minimo del mese", simulando gli acquisti sui voli già partiti. Se la rete
  non vince, decide la regola semplice e il sito lo scrive.
- **Claude** (`lib/agent.mjs`). Usa Claude Opus 5.5 con gli stessi strumenti del sito. Non inventa prezzi.
  Il ripiego automatico su un altro modello è attivo se una risposta viene rifiutata.
- **Il consiglio** (`lib/council.mjs`). Usa la skill council installata (Munger, Taleb, Kahneman, o i membri che
  scegli). Sono due giri anonimi, poi un voto pesato e il verdetto del presidente.

## Da dove vengono i prezzi

Senza chiavi, Rondine usa un **mondo dimostrativo**: prezzi sintetici ma credibili, per provare tutto. Il sito lo
dice sempre. I prezzi veri e quelli finti non si mescolano mai.

Le chiavi si inseriscono in **Impostazioni** e restano in `data/impostazioni.json`, sul Mac.

| Fonte | Che cosa dà | Come averla |
| --- | --- | --- |
| Aviasales (Travelpayouts) | prezzi delle ultime 48 ore, mesi interi, anche verso ovunque | gratis, su travelpayouts.com |
| Google Flights (SerpApi) | prezzi dal vivo e storico del prezzo | piano gratuito limitato, poi a pagamento |
| Duffel | offerte dal vivo delle compagnie | registrazione libera su duffel.com |
| Kiwi.com (Tequila) | scali fai da te già combinati, ricerche verso ovunque | solo per partner approvati |
| Skyscanner (Partners API) | prezzi dal vivo e indicativi, anche verso ovunque | solo per partner approvati |

Amadeus Self-Service ha chiuso a luglio 2026. Expedia e Rome2Rio danno accesso solo ai partner. Rondine non legge
i siti che vietano l'accesso automatico. Gli adattatori di Kiwi e Skyscanner seguono la documentazione pubblica ma
non sono stati provati con una chiave vera.

## Claude

Per la chat e il consiglio, accedi dal tuo terminale con:

```bash
ant auth login
```

Se `ant` manca, installalo con `brew install anthropics/tap/ant`. In alternativa imposta `ANTHROPIC_API_KEY`
prima di avviare Rondine. Il resto del sito funziona anche senza.

## I dati

Tutto sta in `data/`, che non finisce mai su git: le chiavi, i prezzi visti (`osservazioni.jsonl`), i voli
sorvegliati, le reti allenate e il registro. Quando ci sono almeno 3.000 prezzi veri su 30 giorni diversi, le reti
si riallenano su quelli.

## Prove

```bash
npm test
```

La mappa del globo viene da Natural Earth 1:50m (pubblico dominio), tramite il pacchetto world-atlas:
`vendor/countries-50m.json`. `npm run globo` la trasforma nei punti della terra (`public/globe-dots.json`) e nelle
coste e nei confini dei paesi (`public/globe-lines.json`).
