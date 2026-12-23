# Rondine — note di progetto (app screen, tasteskill)

Stile: true-black-flat (seed 1436179650), scelto perché Rondine si usa di sera, a colpo d'occhio o per un quarto d'ora,
e Vedetta (il marchio dell'utente) è già nero puro con tile morbide: elevazione per luminosità, colore solo sui dati.
--keep palette,type: volt #d4ff1f come unico colore dei dati (ed è anche --positive), Anton + Inter da Vedetta.
Ridisegni: nessuno. Nav in vetro di Vedetta NON portata: la regola della casa vieta il vetro; barra piatta sul nero.

Inventario dati: viaggi (soluzioni) con biglietti e tratte, prezzi € (Europa 30-120, lungo raggio 230-800), bagaglio €,
treno da Termini €, ore porta a porta, rischio coincidenza %, prezzo giusto €, trucchi; calendario giorno per giorno;
mesi vicini; voli sorvegliati con storico giornaliero, verdetto, P(calo 14 g), curva di prenotazione; due reti con
il rapporto del giudice; chat; consiglio; impostazioni (chiavi, bagaglio, valore dell'ora, quota Google).
Persone: una persona a Roma, sul Mac, la sera. Lavoro più frequente: cercare una meta; poi "sorveglia questo volo".

Domande per schermata:
- Cerca: "Qual è il modo più economico per arrivare lì da Roma, e quando?" → la cifra più grande è il totale porta a porta.
  Scoperta: il risparmio rispetto al biglietto da Fiumicino, o il mese che costa meno.
- Vedetta: "Compro adesso o aspetto?" → la parola COMPRA/ASPETTA e il prezzo di oggi.
- Reti: "Posso fidarmi delle reti?" → il verdetto del giudice, l'errore misurato sul periodo di prova.
- Chiedi: "Cosa mi consiglia Claude / il consiglio?".
- Impostazioni: "Da dove vengono i prezzi?".

Faccia: le cifre in Anton (il carattere di Vedetta) e il volt solo sull'elemento dati principale (i voli della rotta,
la linea del prezzo di oggi, la rete nel confronto del giudice).
Elemento firma: la rotta porta a porta — una corsia orizzontale da Roma Termini alla meta, lunga quanto il tempo:
treno, attesa in aeroporto, voli (volt), scali, notte; con i costi sotto ogni tratto.
Griglia: colonna centrata 1152 = 12 × 81,33 + 11 × 16. Righe: 7/5 (672 + 16 + 464 = 1152), 5/7 nella vedetta.
