# Rondine

Voli economici da Roma, o dalla città che scegli. Scrivi una meta, oppure **Ovunque** (anche "Ovunque in Asia",
"Ovunque in Italia"), o più tappe, e un periodo anche a parole ("un weekend a marzo", "in primavera", "a Pasqua",
"quando costa meno"). Rondine ti dice come arrivarci spendendo meno, andata e ritorno, con quali trucchi, in che
periodo, e se conviene comprare adesso o aspettare.

I prezzi veri li trova **il tuo Claude**, che li cerca sul web come faresti tu (vedi sotto), oppure le fonti con
chiave. Senza nessuna delle due, Rondine usa prezzi **inventati** per farti provare il sito, e lo scrive in ogni
risultato.

Mentre cerca, una rondine gira intorno al globo. Poi vola lungo la rotta e atterra sulla meta.

## Come si avvia

Fai doppio clic su **Avvia Rondine.command**, oppure scrivi nel terminale:

```bash
npm install
npm start
```

Poi apri http://localhost:8788. Rondine ascolta solo sul tuo Mac.

C'è anche una versione online che gira tutta nel browser, senza server: https://rickpic.github.io/rondine/.
Lì i prezzi veri sono quelli che il tuo Claude raccoglie ogni mattina su GitHub (vedi sotto); senza la raccolta
sono inventati. `npm run online` la ricostruisce nella cartella `docs/` (tranne `docs/data`, i prezzi raccolti).

## I prezzi veri con il tuo Claude

Rondine avvia Claude Code (il comando `claude`, con il tuo account Claude) senza finestra, con due soli strumenti:
la ricerca web e la lettura di pagine pubbliche. Per ogni ricerca partono **nove Claude insieme**, uno per gruppo
di fonti, e alla fine le offerte si uniscono senza doppioni:

| Gruppo | Fonti |
| --- | --- |
| Google Voli | Google Voli e i risultati di Google |
| Skyscanner | Skyscanner, con le pagine delle rotte e del mese più economico |
| Kayak, Momondo, Cheapflights | Kayak, Momondo, Cheapflights |
| Kiwi, Aviasales, Jetcost, Trabber | Kiwi.com, Aviasales, Jetcost, Trabber |
| Agenzie italiane ed europee | eDreams, Opodo, Volagratis, lastminute.com, Bravofly, eSky, Gotogate, Mytrip, Logitravel, Destinia, Govolo |
| Agenzie internazionali | Trip.com, Expedia, Booking.com, Agoda, Priceline, CheapTickets, Hotwire |
| Compagnie low cost | i siti delle low cost che volano su quella rotta (Ryanair, easyJet, Wizz Air, Vueling, Volotea, LEVEL, Norse, AirAsia…) |
| Compagnie di linea | i siti delle compagnie di linea che volano su quella rotta (ITA, Lufthansa, Air France-KLM, Turkish, Emirates, Qatar…) |
| Hopper e Going | le pagine pubbliche di prezzi, previsioni e offerte |

Ogni Claude fa al massimo 5 ricerche e legge 5 pagine. Restituisce solo i prezzi che ha visto davvero, ognuno con il
link della pagina; se la pagina dice "da 389 €" lo segna come indicativo. Non entra dove serve un accesso, non aggira
blocchi o captcha e non propone mai il hidden city. In Impostazioni puoi spegnere i gruppi che non ti servono:
ogni gruppo acceso è un Claude in più, quindi la ricerca dura uguale ma usa più limiti del tuo piano.

Per collegarlo, una volta sola, nel Terminale:

```bash
curl -fsSL https://claude.ai/install.sh | bash
```

```bash
claude auth login
```

Poi in **Impostazioni → Da dove vengono i prezzi** premi *Ricontrolla*. Ogni ricerca dura uno o due minuti e usa i
limiti del tuo piano Claude. Ogni prezzo trovato finisce nello storico (`data/osservazioni.jsonl`) con la sua fonte:
la vedetta lo usa per decidere quando comprare, e ricontrolla ogni volo sorvegliato una volta al giorno.

Finché le reti sono allenate sui prezzi inventati, con i prezzi veri Rondine non mostra il "prezzo giusto": sarebbe
un confronto sbagliato.

## Studiare con Claude in chat (come in Vedetta)

Il modo principale per avere prezzi veri: apri questo progetto in Claude Code e chiedi, per esempio, "studia i voli
Roma–Lisbona per febbraio". Claude cerca con i suoi strumenti (comparatori, agenzie, siti delle compagnie), salva le
offerte con `npm run studia` e il sito in locale **si aggiorna da solo in tempo reale**: compare un avviso e la
ricerca aperta si rifà con i prezzi nuovi. Con `npm run pubblica` gli stessi dati vanno online.

I dati di studio sono `docs/data/prezzi.json` (le offerte valide, ognuna con fonte e giorno in cui è stata vista) e
`docs/data/storico/` (ogni prezzo visto): **sono gli stessi file per il sito in locale e per quello online**, e li
usano anche la vedetta e le reti. In locale il sito risponde da lì, subito e senza consumare il piano; per una meta
non ancora studiata ti propone di chiederla in chat, oppure un pulsante per farla cercare al tuo Claude sul momento.

## I prezzi veri sul sito online: la raccolta giornaliera

Ogni mattina alle 7:01 (6:01 UTC, appena riparte il limite del piano) GitHub esegue `.github/workflows/prezzi.yml`: installa Claude Code e, con il tuo codice di
accesso, lancia `scripts/raccogli.mjs`. Il tuo Claude (con tutti i gruppi di fonti insieme) cerca le mete più
economiche da Roma e, a rotazione, andata e ritorno per alcune mete nei prossimi tre mesi. I risultati finiscono in
`docs/data/prezzi.json` e in `docs/data/storico/`, aggiunti a quelli studiati in chat (non li cancella), e il sito
online li usa da solo. Per non esaurire il piano fa 2 mete al giorno più Ovunque, con 4 gruppi di fonti: 12 sessioni. Le mete, quante al giorno e i gruppi si scelgono in `scripts/raccolta.json`.

Per attivarla, una volta sola, nel Terminale del Mac (dopo aver installato Claude Code):

```bash
claude setup-token
```

Copia il codice che stampa, poi salvalo come segreto del repository (il comando te lo chiede, incollalo lì):

```bash
gh secret set CLAUDE_CODE_OAUTH_TOKEN --repo rickpic/rondine
```

Per la prima raccolta senza aspettare la mattina:

```bash
gh workflow run prezzi.yml --repo rickpic/rondine
```

Il codice dà accesso al tuo piano Claude: resta nei segreti di GitHub, non finisce mai nel sito né nel codice, e
puoi revocarlo quando vuoi. La raccolta usa Sonnet per consumare meno; si cambia con `RONDINE_MODELLO` nel file
dell'automazione. Senza il segreto la raccolta non parte e il sito resta con i prezzi inventati.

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
- **La partenza**. Roma con gli aeroporti che raggiungi in treno, oppure qualsiasi città o aeroporto (Milano,
  Napoli, Catania, Londra…), con gli aeroporti vicini come alternativa.
- **Ovunque**. Le mete più economiche in un periodo, anche per un weekend: si parte giovedì, venerdì o sabato e si
  torna domenica o lunedì. Si restringe a un continente, a una zona o a un paese: "Ovunque in Asia", "nel Sud-est
  asiatico", "ai Caraibi", "in Italia", "in Grecia". Con un'area scelta non c'è limite di distanza.
- **Più tappe** (multitratta). Per esempio Roma → Tokyo → Bangkok → Roma, con le notti in ogni tappa. Rondine guarda
  il calendario di ogni tratta, sceglie la combinazione di date che costa meno (spostando una tratta di un giorno se
  conviene, e lo dice) e trova un volo per tratta.
- **Confronta**. Ogni risultato si apre su Google Voli, Skyscanner, Kayak, Momondo, Aviasales, eDreams e sul sito
  della compagnia.
- **I periodi a parole** (`lib/periods.mjs`). Il menu Quando propone tutti i mesi dei prossimi dodici, le stagioni,
  le feste e le date precise. Rondine capisce anche:
  - weekend, mesi e stagioni, anche con l'anno ("dicembre 2027");
  - Natale, Capodanno, Epifania, Pasqua, i ponti del 25 aprile, del 1° maggio, del 2 giugno, Ferragosto, Ognissanti
    e l'Immacolata;
  - "prossima settimana" e "quando costa meno" (i prossimi sei mesi);
  - durate come "3-5 notti", "una settimana", "10 giorni" e "solo andata".
- **La vedetta dei prezzi** (`lib/watch.mjs`). Sorveglia i voli che le chiedi. Ogni giro salva il prezzo con il
  giorno in cui l'ha visto e studia la curva di prenotazione della rotta. Poi dice "compra ora" o "aspetta", e chi
  l'ha deciso. Avvisa quando il prezzo scende, tocca la tua soglia o è il momento di comprare.
- **Due reti neurali come in Vedetta** (`public/neural.mjs`). Sono MLP scritte a mano, con tanh, Adam e uno stop
  anticipato sulla convalida. Il prezzo giusto ha tre strati nascosti da 128, 96 e 48 neuroni (circa 20.000 pesi),
  la vedetta da 64, 48 e 24 (circa 5.300). Sugli stessi dati le reti grandi battono quelle piccole di prima: errore
  sul prezzo 28,5% contro 29,5%, rimpianto della vedetta 11,3% contro 14,1% (le piccole non superavano la regola
  "compra a N giorni", le grandi sì).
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

Rondine sceglie da sola, oppure lo scegli tu in Impostazioni:

1. le fonti con chiave, se ne hai collegata una;
2. altrimenti il tuo Claude, se ha fatto l'accesso;
3. altrimenti il **mondo dimostrativo**: prezzi inventati, calcolati con regole credibili (distanza, stagione,
   giorno della settimana, tipo di compagnia, giorni alla partenza), solo per provare il sito. Il sito lo dice in
   ogni risultato. I prezzi veri e quelli inventati non si mescolano mai.

Le chiavi si inseriscono in **Impostazioni** e restano in `data/impostazioni.json`, sul Mac.

| Fonte | Che cosa dà | Come averla |
| --- | --- | --- |
| Aviasales (Travelpayouts) | prezzi delle ultime 48 ore, mesi interi, anche verso ovunque | gratis, su travelpayouts.com |
| Google Flights (SerpApi) | prezzi dal vivo e storico del prezzo | piano gratuito limitato, poi a pagamento |
| Duffel | offerte dal vivo delle compagnie | registrazione libera su duffel.com |
| Kiwi.com (Tequila) | scali fai da te già combinati, ricerche verso ovunque | solo per partner approvati |
| Skyscanner (Partners API) | prezzi dal vivo e indicativi, anche verso ovunque | solo per partner approvati |

Amadeus Self-Service ha chiuso a luglio 2026. Expedia e Rome2Rio danno accesso solo ai partner. Gli adattatori di
Kiwi e Skyscanner seguono la documentazione pubblica ma non sono stati provati con una chiave vera.

Dei siti più noti, Rondine non usa Skiplagged (vende hidden city), Hopper e Going (non hanno pagine da leggere) e
Matrix ITA (non vuole accessi automatici). Le compagnie conosciute sono 125, ognuna con il suo sito ufficiale.

## La chat e il consiglio

La chat e il consiglio usano **il tuo Claude** (Claude Code, con il tuo account): basta l'accesso fatto con
`claude auth login`. Nella chat Claude usa gli strumenti di Rondine (cerca, ovunque, più tappe, calendario, vedetta…)
attraverso un piccolo server MCP (`lib/mcp-rondine.mjs`) che passa le chiamate al server sul Mac, e i risultati
compaiono nella chat. Se gli chiedi di studiare una rotta ("studia i voli Roma–Tokyo per marzo"), cerca sul web e
salva i prezzi con lo strumento `salva_prezzi`: il sito si aggiorna da solo. Nel consiglio ogni membro è una sessione
del tuo Claude senza strumenti. Tutto consuma il tuo piano.

In alternativa la chat e il consiglio possono usare la Messages API, con un account della Claude Console (si paga a
parte): `ant auth login`, oppure `ANTHROPIC_API_KEY` prima di avviare Rondine.

## I dati

Tutto sta in `data/`, che non finisce mai su git: le chiavi, i prezzi visti (`osservazioni.jsonl`), i voli
sorvegliati, le reti allenate e il registro. Quando ci sono almeno 3.000 prezzi veri su 30 giorni diversi, le reti
si riallenano su quelli.

## Prove

```bash
npm test
```

I test non usano mai la rete né il tuo account: per la ricerca con Claude c'è un finto `claude` in `test/fixtures/`.

La mappa del globo viene da Natural Earth 1:50m (pubblico dominio), tramite il pacchetto world-atlas:
`vendor/countries-50m.json`. `npm run globo` la trasforma nei punti della terra (`public/globe-dots.json`) e nelle
coste e nei confini dei paesi (`public/globe-lines.json`).
