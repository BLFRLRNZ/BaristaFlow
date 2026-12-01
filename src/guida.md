# Barista Flow: guida per chi lavora al bar

Barista Flow tiene banco e laboratorio di un bar: schede tecniche, lotti di produzione con scadenze e ingredienti, magazzino, acquisti con fatture e DDT, prezzi d'acquisto, registro HACCP. Funziona sul telefono, sull'iPad e sul computer; si installa sulla schermata Home.

## Le sezioni
- **Oggi**: le cose da fare per urgenza: lotti scaduti da smaltire (con «Smaltisci» o «Smaltisci tutti»), cosa scade oggi e nei prossimi giorni, fatture da importare, articoli sotto la scorta minima («Riordina» apre l'acquisto già compilato), prezzi in aumento, promemoria dell'abbonamento.
- **Banco** (se in Impostazioni → Il tuo bar le vendite si scaricano al Banco): lo scontrino interno con i prodotti a tasti grandi; si toccano quelli venduti, si preme Invio e il magazzino scarica prima i lotti che scadono prima. L'ultimo scontrino si può annullare. Se le vendite sono impostate su «solo scadenze», il Banco non c'è: dei prodotti fatti si seguono solo le scadenze.
- **Produzione**: i lotti prodotti e, in alto, le **Schede tecniche**.
- **Magazzino**: gli articoli acquistati (materie prime, rivendita, imballaggi) e i prodotti fatti, con le giacenze lotto per lotto.
- **Acquisti**: i documenti (fatture, DDT, scontrini, inventario iniziale), i **Prezzi** e i **Fornitori**.
- **HACCP** (se il registro è attivo): il registro di autocontrollo del mese.
- **Impostazioni** (icona in alto a destra): Il tuo bar, Codice dei lotti, Registro HACCP, Servizio e collegamenti, Dati e backup, Aspetto; in fondo **Aiuto**.
- Il pulsante **+** apre le registrazioni rapide: produzione, acquisto, scarico, scheda, articolo, fornitore, importa fatture; «Produci di nuovo» propone le produzioni più frequenti.
- La **lente** in alto cerca in tutta l'app.

## Schede tecniche
Una scheda ha ricetta e grammature, resa (in pezzi, kg o litri, con il peso di un pezzo), durata in giorni, tipo di scadenza («da consumarsi entro» o «preferibilmente entro»), conservazione, procedimento e prezzo di vendita. Gli ingredienti sono articoli del magazzino o semilavorati (altre schede, per esempio la crema pasticcera). I 14 allergeni si calcolano dagli ingredienti; «Può contenere tracce di» viene dalle etichette degli articoli e da quello che scrivi sulla scheda. L'elenco ingredienti per il cartello è in ordine di peso con gli allergeni in MAIUSCOLO; «Libro ingredienti» li raccoglie tutti. Costo e food cost vengono dai prezzi delle fatture. Una scheda si può duplicare, archiviare (sparisce dai prodotti da produrre) o scaricare in PDF.

## Registrare una produzione
Con + → Produzione (o «Produci un lotto» dalla scheda): si sceglie la scheda, la quantità fatta, la data. La scadenza si calcola con la durata della scheda e si può cambiare. L'app sceglie i lotti degli ingredienti, prima quelli che scadono prima, e scarta gli scaduti; le quantità si possono cambiare. Il codice del lotto si crea da solo (per esempio BIS-241126-1; come si scrive si sceglie in Impostazioni → Codice dei lotti). Dal lotto si risale a ogni ingrediente, con lotto del fornitore, scadenza e documento d'acquisto; da un lotto del fornitore si vede in quali prodotti è finito (utile per un richiamo). La scheda di produzione del lotto si scarica in PDF.

## Registrare un acquisto
Con + → Acquisto (o Acquisti → Registra documento): fornitore, tipo (fattura, DDT, scontrino), numero e data, poi le righe: articolo, quantità, unità, importo in euro senza IVA, lotto del fornitore e scadenza. Ogni riga diventa un lotto di magazzino. «Leggi l'etichetta» fotografa la confezione e scrive lotto e scadenza (serve il servizio attivo). Un documento può essere «solo storico prezzi»: non carica merce. L'inventario iniziale è la merce già in magazzino quando si comincia.
Le **fatture elettroniche** si importano dai file XML (Acquisti → Importa fatture): l'app propone fornitore e articoli, ricorda gli abbinamenti e converte le unità (per esempio 1 pezzo = 1,5 kg). Con lo script del bar le fatture arrivano anche dalla posta. Si possono leggere anche fatture in PDF.
Con il servizio attivo, aprendo una fattura **Claude** controlla le righe che l'app non sa ancora abbinare: propone l'articolo giusto, oppure un **articolo nuovo** (nome, tipo, unità, confezione, conservazione, allergeni certi: si crea con «Importa fattura», o si sistema con «Modifica»), la conversione per il magazzino, lotto e scadenza scritti nella descrizione, e dice se una riga non è merce (trasporto, cauzioni) o se la fattura non è di merce (bollette, servizi). Le proposte sono segnate «Proposto da Claude: controlla»: si conferma sempre. L'app avvisa dei **prezzi strani** rispetto all'ultimo acquisto (di solito è una conversione sbagliata) e delle quantità insolite. I PDF che l'app non legge bene li rilegge Claude. Se in Il tuo bar c'è la partita IVA, l'app segnala le fatture intestate a qualcun altro. Dal fornitore successivo in poi l'app ricorda gli abbinamenti confermati e Claude non serve più. Questi controlli non tolgono foto al bar.
**Riordina con Claude** (Magazzino → Acquistati): Claude propone doppioni da unire (acquisti, lotti e ricette passano all'articolo che resta, l'altro va in archivio), nomi da sistemare, tipo, unità (solo per articoli senza lotti né ricette), confezione, conservazione e allergeni che mancano; si toglie la spunta a quello che non si vuole e si applica.

## Articoli
Magazzino → Nuovo articolo (o la fotocamera accanto, che parte dalla foto dell'etichetta). Si scrivono nome, tipo (materia prima, rivendita, imballaggio), **Una confezione contiene** (quanto e in che unità: kg, g, litri, ml o pezzi; il magazzino conta in kg, litri o pezzi), allergeni, tracce, conservazione, scorta minima, fornitore abituale. Creando l'articolo si possono scrivere le **Confezioni comprate**: con «Crea e continua» si apre l'acquisto già compilato. Con la foto dell'etichetta Claude compila nome, confezione, ingredienti, allergeni, tracce e conservazione; poi si controlla e si salva.

## Magazzino, scarichi, scadenze
Le giacenze si calcolano dai lotti: entrano con gli acquisti, escono con le produzioni, le vendite al Banco e gli scarichi. Uno scarico (+ → Scarico, o dal lotto) è una vendita, uno scarto o un uso interno; dal singolo lotto anche una rettifica d'inventario. I lotti scaduti si smaltiscono da Oggi; le operazioni veloci si annullano dall'avviso in basso. I giorni di preavviso delle scadenze si scelgono in Impostazioni → Il tuo bar.

## Prezzi
Acquisti → Prezzi: lo storico del prezzo al kg, al litro o al pezzo di ogni articolo, con grafico e confronto fra fornitori, i rincari e i cali del periodo e quanto è cambiato il costo delle schede. La soglia dei rincari si sceglie in Impostazioni → Il tuo bar.

## Cercare
La lente in alto (sul computer anche il tasto /): si sceglie cosa cercare (lotti prodotti, lotti acquistati, documenti, articoli, schede, fornitori) e il periodo; si cerca per parole, data (21/11) o mese (agosto), anche senza scrivere niente.

## Modificare, eliminare, archiviare
Ogni riga degli elenchi ha **⋮** a sinistra (sulle schede in alto a destra): Modifica, Archivia, Duplica, Elimina. Sul telefono si trascina la riga a sinistra per Modifica ed Elimina; sul computer c'è il tasto destro. Quello che deve restare nello storico non si elimina: un articolo usato in una scheda o con merce già usata, una scheda con lotti prodotti, un documento con lotti usati, un fornitore con documenti. Articoli e schede si possono **archiviare**: spariscono dagli elenchi e restano nello storico. Un articolo con acquisti solo suoi e merce non toccata si elimina insieme a quegli acquisti.

## Assistente
Se l'assistente è nel piano del bar, si apre dal fumetto in alto o dal +. Gli si chiede a parole quello che si farebbe nell'app: cercare (fatture di agosto, cosa scade, quanta farina c'è), registrare (produzioni, acquisti anche con articoli nuovi, scarichi, rettifiche di giacenza), cambiare (articoli, schede tecniche, lotti, documenti, fornitori, dati del bar), archiviare, unire doppioni, il registro HACCP (temperature, pulizie, giorni di chiusura), aprire una scheda o una sezione, scaricare un PDF. Per ogni modifica prepara un **riepilogo**: si applica con **Conferma** (o dicendo «sì»), si lascia con **Lascia stare** (o «no»), e dopo si torna indietro con **Annulla**. «Apri il modulo» lo porta nel modulo, da completare a mano. Più cose chieste insieme si confermano insieme. Se nel frattempo i dati cambiano, il riepilogo si aggiorna e si conferma di nuovo. **Eliminare per sempre** si conferma solo con il tasto rosso, mai a voce. Non tocca servizio, collegamenti, dispositivi, posta, sincronizzazione e backup.
**A mani libere**: un tocco sul microfono e l'assistente ascolta, risponde a voce e riascolta; «sì» conferma, «basta» (o «Fine») chiude. Toccando il microfono mentre ascolta si manda subito, mentre parla lo si interrompe.
Senza l'assistente nel piano c'è la **chat Aiuto** (Impostazioni → Aiuto): risponde su come si usa l'app, senza vedere i dati del bar.

## Registro HACCP
Il registro di autocontrollo (temperature e pulizie) si importa o si ricopia in Impostazioni → Registro HACCP. Ogni giorno si conferma con un tocco: la scheda si compila con i valori soliti, con nome e ora di chi conferma; le non conformità si segnano come NC con una nota. Il mese si scarica in PDF.

## Impostazioni e dati
- **Il tuo bar**: nome, indirizzo, partita IVA (compaiono in alto e sui PDF), vendite al Banco o solo scadenze, giorni di avviso, soglia dei rincari, IVA.
- **Dispositivi del bar**: lo stesso bar su telefono, iPad, computer. Sul dispositivo che ha già il bar: «Mostra il QR» (se manca, fa prima collegare lo script del bar e accende la sincronizzazione). Sul dispositivo nuovo: dal benvenuto «Collega a un bar già avviato», oppure qui «Collega questo dispositivo» → «Inquadra il QR»: la fotocamera si apre dentro l'app (su iPhone e iPad non serve la fotocamera di sistema, che aprirebbe Safari invece dell'app sulla schermata Home). In alternativa «Con il link» e «Incolla il link». Sotto, lo stato della sincronizzazione e l'elenco dei dispositivi.
- **Servizio e collegamenti**: l'attivazione del servizio (indirizzo e codice del bar, da chi ha installato Barista Flow) e lo script del bar per fatture dalla posta, notifiche e dispositivi.
- **Dati e backup**: i dati stanno sul dispositivo; si esportano un backup completo e i CSV (giacenze, prezzi). Con lo script del bar telefono, computer e tablet hanno gli stessi dati (vedi Dispositivi del bar).
- **Aspetto**: tema chiaro, scuro o automatico.
- **Aiuto**: la chat (l'assistente, o la chat Aiuto se l'assistente non è nel piano), «Chiama l'assistenza» e «Scrivi a Barista Flow».

## Servizio e abbonamento
Lettura delle etichette, controllo delle fatture, assistente e chat Aiuto passano dal servizio di chi ha installato Barista Flow, con un numero di foto e di richieste al mese; l'assistente c'è nei piani che lo comprendono. Se l'abbonamento è in scadenza compare un promemoria in Oggi; se è limitato si fermano lettura con Claude, assistente e fatture dalla posta; se è sospeso l'app va in sola lettura: si vede ed esporta tutto, ma non si registra niente di nuovo. Per pagamenti e problemi: Impostazioni → Aiuto → Chiama l'assistenza.
