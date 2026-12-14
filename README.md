# Hestia

Hestia (fino a dicembre 2026 si chiamava Barista Flow) fa parte della linea Cosmos di Cosmos Technology, accanto ad Atlas. L'indirizzo dell'app e il repository restano quelli di prima (BaristaFlow), così l'app già installata nei bar continua a funzionare e ad aggiornarsi da sola.

Web app per gestire banco e laboratorio di un bar: schede tecniche dei prodotti, lotti di produzione con scadenze e fatture degli ingredienti, giacenze di magazzino e analisi dei prezzi d'acquisto. Funziona dal browser, sul telefono come sul computer.

## Cosa fa

- **Schede tecniche**: ricetta e grammature, resa, durata, conservazione, procedimento e prezzo di vendita. I 14 allergeni si calcolano dagli ingredienti. L'elenco ingredienti per il cartello è in ordine di peso, con gli allergeni in maiuscolo. Costo e food cost si calcolano dalle fatture. Un semilavorato (per esempio la crema pasticcera) si può usare come ingrediente di altre schede.
- **Produzione a lotti**: da ogni scheda si registra un lotto, con codice tipo `BIS-241126-1` (come si scrive il codice si sceglie in Impostazioni). L'app propone per primi i lotti di ingredienti che scadono prima e scarta quelli scaduti. La scadenza del lotto si calcola dalla durata della scheda.
- **Tracciabilità nei due sensi**: dal lotto prodotto risali a ogni ingrediente, con lotto del fornitore, scadenza e fattura o DDT (anche la foto o il PDF allegato). Da un lotto del fornitore vedi in quali prodotti è finito, utile in caso di richiamo.
- **Banco, lo scontrino interno**: i prodotti in vendita a tasti grandi. Si toccano quelli venduti, si preme Invio e il magazzino si aggiorna subito (dettagli più sotto).
- **Magazzino**: giacenze lotto per lotto di materie prime, prodotti da rivendere, imballaggi e prodotti propri. Si registrano vendite, scarti, uso interno e rettifiche d'inventario, e si impostano le scorte minime.
- **Prezzi d'acquisto**: storico del prezzo al kg, al litro o al pezzo per ogni prodotto, con grafico e confronto fra fornitori. Mostra quanto si è speso in più nel periodo, quali prodotti sono rincarati o calati e quanto è cambiato il costo delle schede. In «Oggi» compare un avviso per i rincari recenti.
- **Prima nota, incassi e spese**: l'incasso di ogni giorno (il totale della chiusura di cassa, scritto o letto con Claude dalla foto, con contanti, elettronico e reparti), la merce dagli acquisti e le spese generali (bollette, affitto, stipendi, servizi; le fatture elettroniche che non sono merce si registrano come spesa con un tocco). Il mese in quattro numeri senza IVA (incassi, merce, spese, quanto resta), gli incassi giorno per giorno, i giorni che mancano, e il file Excel per il commercialista (dettagli più sotto).
- **Pagina «Oggi»**: in cima la merce acquistata nel mese (fatture, DDT e scontrini dei fornitori, IVA esclusa), con il grafico giorno per giorno sopra la linea tratteggiata del mese prima, e quattro tasti rotondi per quello che si registra tutti i giorni: Produzione, Acquisto, Scarico e Incasso. Sotto, le cose da fare divise per urgenza (da smaltire, scade oggi, fatture da importare, prossimi giorni, da ordinare, prezzi in aumento): le scadenze hanno un anello che si svuota con i giorni che restano, le scorte un anello con quanto ne resta sulla scorta minima, i rincari il piccolo grafico del prezzo. I riquadri con i quattro numeri filtrano l'elenco.
- **Documenti HACCP**: attestati del personale, analisi, disinfestazione e manutenzioni con la foto o il PDF e la scadenza; in «Oggi» quelli da rinnovare, e l'elenco in PDF per i controlli (dettagli più sotto).
- **Esportazioni**: scheda tecnica stampabile, scheda di produzione di un lotto in PDF (quando la chiedi), libro ingredienti, giacenze e storico prezzi in CSV, elenco dei documenti HACCP in PDF, backup completo in JSON (con le foto e i PDF dei documenti HACCP).

## Primo avvio: dati di esempio e registrazione del bar

Al primo avvio l'app propone due strade:

- **Esplora con i dati di esempio**: riempie tutte le sezioni con un bar già avviato. Ci sono 9 fornitori, 34 articoli e 10 schede tecniche, comprese crema pasticcera e pasta frolla usate come semilavorati. Poi quattro settimane di consegne, produzioni, vendite, scarti e inventari, e diciotto mesi di fatture per i grafici dei prezzi, con burro, caffè e nocciole che rincarano, e zucchero e cacao che negli ultimi mesi calano. Le date sono sempre riferite al giorno in cui si caricano: in «Oggi» ci sono un lotto scaduto da smaltire, prodotti in scadenza, due articoli da riordinare e tre rincari recenti.
- **Registra il tuo bar**: nome, indirizzo e partita IVA, che compaiono in alto nell'app e sulle schede tecniche e sui documenti dei lotti scaricati o stampati; facoltativi ragione sociale, referente, telefono ed email, che con nome, indirizzo e partita IVA arrivano a chi gestisce il servizio per la sua anagrafica dei clienti (vedi «L'anagrafica del bar a chi gestisce il servizio»). Nell'app pubblicata sul sito serve anche l'**attivazione del servizio**: l'indirizzo e il codice del bar che dà chi installa Hestia (vedi «Il servizio» più sotto). Il modulo di registrazione li chiede per primi e li prova con il ponte prima di registrare.

Durante la prova si può fare tutto liberamente. Anche quello che si inserisce viene segnato come prova. Quando si registra il bar, i dati di esempio e le prove vengono cancellati e si parte da zero, con una lista di **primi passi**: fornitori, inventario iniziale, prima scheda, prima produzione. Da Impostazioni si possono anche riportare gli esempi alla data di oggi.

Gli esempi si generano in `src/esempi.js` con una simulazione giorno per giorno. Gli acquisti seguono i consumi, si usano prima i lotti che scadono prima e quello che scade si smaltisce: così giacenze, lotti e fatture tornano sempre. `test/check_esempi.js` lo verifica su date diverse.

## Impostazioni, divise per sezioni

Impostazioni apre un indice di sei sezioni, ognuna con una riga che dice com'è messa (il nome del bar, il prossimo codice di lotto, se il servizio è attivo e lo script collegato, quanti dati ci sono sul dispositivo, il tema). Ogni sezione ha la sua pagina, con «‹ Impostazioni» per tornare, e un indirizzo suo (`#impostazioni/servizio`), così il tasto Indietro torna all'indice.

- **Il tuo bar**: nome, ragione sociale, indirizzo, partita IVA, referente, telefono ed email; vendite (scarico al Banco o solo scadenze); avvisi e calcoli (giorni di avviso delle scadenze, soglia dei rincari, IVA sulle vendite).
- **Codice dei lotti**: lettere, sigla, numerazione e cifre, con l'anteprima del prossimo codice.
- **Registro HACCP**: il registro di autocontrollo, importato o ricopiato a mano.
- **Servizio e collegamenti**: i due soli collegamenti dell'app, l'**attivazione del servizio** (indirizzo e codice di chi gestisce il servizio: abbonamento, avvisi, lettura con Claude) e lo **script del bar**, un solo script di Google per fatture dalla posta, notifiche, dispositivi del bar e copia di ogni notte nel Drive. Sotto lo script, quando è collegato, le tre cose che fa, ognuna con le sue scelte.
- **Dati e backup**: l'archivio del dispositivo, backup ed esportazioni, i dati di esempio.
- **Aspetto**: i colori della linea Cosmos (Caffè, Grafite, Chiaro, Automatico).

Sotto l'indice c'è **Aiuto**: «Chiama l'assistenza» con il contatto scritto nella console (console Cosmos, «Il tuo contatto, che il bar vede nei promemoria»), che arriva con la risposta del servizio; se il contatto ha un numero si chiama con un tocco, se ha una mail c'è anche «Scrivi all'assistenza». Sempre c'è «Scrivi a Hestia» (barista.flow.io@gmail.com). Le mail partono con l'oggetto e, in fondo, il nome del bar e la versione dell'app.

In alto, nell'intestazione, c'è il nome del bar e sotto la partita IVA (o l'indirizzo, se la partita IVA manca); finché il bar non ha un nome resta «Hestia».

Ogni sezione salva i suoi campi: «Salva impostazioni» nel codice dei lotti non tocca nome e avvisi, e viceversa.

## Fatture dei fornitori: XML e PDF

In Acquisti, o dal pulsante **+**, «Importa fatture» legge le fatture dei fornitori. Accetta l'XML della fattura elettronica (`.xml`, firmato `.p7m` o tanti insieme in uno `.zip`) oppure il PDF. Gli XML si scaricano dal portale Fatture e Corrispettivi dell'Agenzia delle Entrate o dal gestionale del commercialista; i PDF sono quelli che i fornitori mandano per mail. Tutto si legge nel browser, sul telefono: i file non vengono mandati da nessuna parte.

**Gli zip.** Uno zip, caricato a mano o arrivato per mail, si apre da solo, anche con le cartelle e con altri zip dentro (fino a cinque livelli): ogni XML, `.p7m` e PDF che contiene diventa una voce, e la stessa fattura trovata in più posti resta una voce sola. Si leggono anche gli zip ZIP64, quelli con qualcosa davanti (autoestraenti) e quelli scritti «a flusso». Niente sparisce in silenzio: le ricevute e i metadati del Sistema di Interscambio si contano («N file senza fattura… sono stati saltati»); un XML che non è una fattura elettronica (per esempio un DDT o un ordine nel formato di un gestionale) diventa una riga «Non è una fattura elettronica: non si carica»; un file protetto da password, compresso in un modo che il browser non apre (bzip2, LZMA…), rovinato o troppo grande diventa una riga che lo dice; gli altri file (immagini, testi, fogli) si nominano sotto l'elenco. Ogni riga dice da quale zip viene, e la fattura aperta pure. Per sicurezza al massimo 3.000 file e 300 MB per volta, 60 MB per file.

- Il fornitore si riconosce dalla partita IVA o dal nome; se manca, si crea con partita IVA, sede ed email.
- La prima volta si abbina ogni riga a un articolo, con la conversione proposta dalla descrizione (per esempio «CT 24» diventa 24 pezzi, «6X0,5LT» 3 litri). Le righe che non sono merce, come trasporto e cauzioni, si saltano. Da quel momento le fatture di quel fornitore risultano «Pronte» e si importano con un tocco.
- Se la fattura riporta lotto e scadenza, vengono letti; altrimenti si aggiungono a mano.
- Una fattura differita sui DDT già registrati non carica di nuovo la merce: completa i prezzi dei DDT e li collega alla fattura. Da quel momento la fattura compare accanto al DDT nel dettaglio del lotto e nella scheda di produzione in PDF.
- Se la fattura cita più DDT e nell'app ne manca qualcuno, resta «Da controllare» e dice quale manca. All'importazione completa i prezzi dei DDT registrati e carica solo la merce che quei DDT non coprono, articolo per articolo: riga per riga si vede cosa è «Già in magazzino con i DDT» e cosa è «Da caricare», con lotto e scadenza. Chi quella merce l'ha già caricata in un altro modo toglie la spunta e la lascia solo nello storico prezzi.
- Le note di credito, i file di ricevute e i metadati del Sistema di Interscambio vengono saltati, e le fatture già importate vengono riconosciute.
- **Claude sulle fatture** (servizio attivo, ponte dalla versione 10): le righe che l'app non sa ancora abbinare le controlla Claude, **in sottofondo**, appena la fattura arriva dalla posta o si sceglie il file, senza aprirla (`feSfondo` in `src/fatture.js`, una fattura dopo l'altra). Propone l'articolo, un articolo nuovo o «non è merce», con conversione, lotto e scadenza; i PDF che l'app non legge bene li rilegge. Quando ogni riga ha il suo articolo la fattura dice «Proposte di Claude» e il pulsante **Proposte di Claude** mostra il riepilogo di tutte (righe, conversioni, articoli e fornitori nuovi, prezzi strani e note di Claude) per importarle con un tocco (`fePiano`: come si importerebbe senza aprirla, con gli stessi controlli del modulo). La risposta di Claude resta sul dispositivo finché la fattura non si importa (al massimo 40, per un mese): riaprendo l'app non si paga di nuovo. Dalla versione 12 il ponte tiene per sei ore la risposta alla stessa domanda (stessa fattura, stessi articoli): con più dispositivi aperti il controllo si paga una volta. Le fatture intestate a un altro non si controllano in sottofondo, solo aprendole. Con un ponte più vecchio della versione 10 l'elenco dice che il servizio va aggiornato.

### Fatture in PDF

L'XML contiene i dati esatti della fattura; il PDF è un'impaginazione da cui i dati vanno ricostruiti. Il testo si estrae con [pdf.js](https://mozilla.github.io/pdf.js/) di Mozilla (in `vendor/pdfjs/`, licenza Apache 2.0), che si carica solo quando serve. Poi `src/fatture.js` ricompone righe e colonne dalla posizione delle parole:

- che documento è (fattura, nota di credito, ordine, DDT, preventivo, proforma), fornitore e partita IVA dalla carta intestata, numero e data, imponibile e totale, i DDT citati;
- le righe dalle intestazioni di colonna (Descrizione, Quantità, Prezzo, Importo, anche scritte attaccate) oppure, se non ci sono, dalle righe in cui quantità × prezzo = importo;
- fatture su più pagine, con o senza intestazioni ripetute e righe di riporto, lotto e scadenza scritti sotto la riga, sconti, righe che non sono merce come il trasporto.

Ogni riga si verifica con quantità × prezzo, e la somma delle righe con l'imponibile. Quando i conti tornano e fornitore e articoli sono già abbinati, anche il PDF risulta «Pronto» e si importa con un tocco; altrimenti resta «Da controllare», con numero, data, quantità e importi modificabili e il testo letto dal PDF consultabile. Le scansioni e le foto non contengono testo e non si leggono; i PDF protetti da password e le note di credito vengono riconosciuti e non si caricano.

**Fattura, ordine o altro.** Per mail arrivano anche PDF che non sono fatture: ordini, conferme d'ordine, DDT, preventivi, proforma. Il loro numero non diventa quello di una fattura: nell'elenco compaiono con il loro nome («Ordine n. 4512 del 01/12/2026»). Preventivi, proforma e il resto non si caricano; **DDT e ordini si importano come sono** (vedi sotto). L'app li riconosce da come si presentano (il titolo con il numero), non dai riferimenti: una fattura che cita «Vs. ordine n. 4512» resta una fattura. Con il servizio attivo e il ponte dalla versione 14 lo dice anche Claude, che legge il testo di ogni PDF: riconosce un ordine senza titolo chiaro e una fattura che l'app aveva preso per un ordine (con il suo numero e la sua data), e quello che dice vale più dell'app («È un ordine» invece di «Sembra un ordine»). Per un PDF che l'app riconosce già la domanda è breve (solo il testo, senza righe né articoli); per gli altri il testo va insieme alle righe, in una domanda sola. Un PDF che non è una fattura si apre lo stesso: dice cos'è, chi lo dice e di cosa è il numero, e con «È una fattura» (se l'app o Claude si sono sbagliati) diventa una fattura da controllare, con il suo numero da scrivere. Dalla posta esce dalle fatture arrivate dopo che si è visto nell'elenco e, se c'è Claude, dopo la sua risposta; DDT e ordini restano finché non si importano (o «Non importare»).

**DDT e ordini, importati come sono.** Aperti dall'elenco, hanno **«Importa come DDT»** o **«Importa come ordine»**: si controllano come una fattura, con il loro numero e la loro data (Numero del DDT, Righe dell'ordine…), e diventano un documento di quel tipo negli acquisti. Il **DDT** carica la merce, con lotti e scadenze; quando arriva la fattura differita che lo cita, i prezzi si completano e il DDT si collega senza caricare la merce di nuovo. L'**ordine** resta segnato e basta: niente merce in magazzino, niente lotti né storico dei prezzi (la merce e il prezzo pagato arrivano con il DDT o la fattura); in Acquisti ha il segno «Senza merce». Un ordine scritto dal bar ha in cima il nome del bar: il fornitore si sceglie a mano. A Claude vanno solo le righe da abbinare, senza il testo (che gli farebbe dire «non è una fattura»); un PDF di cui non si leggono le righe (un DDT senza prezzi) ha **«Registra a mano»**, che apre il modulo dell'acquisto già con tipo, numero, data e fornitore. Lo stesso DDT o ordine di nuovo risulta già registrato.

Il lettore di PDF è un modulo JavaScript: funziona se l'app è servita da un indirizzo web (GitHub Pages, o `python3 -m http.server` in locale), non aprendo `index.html` come file.

### Fatture dalla posta

Le fatture che arrivano per mail possono comparire da sole in «Importa fatture», senza scaricarle e caricarle a mano. Serve una casella Gmail, meglio se usata solo per le fatture, in cui arrivino le copie con il file allegato (XML, P7M, ZIP o PDF): dal servizio dove il bar riceve le fatture si attiva l'invio di una copia a quell'indirizzo.

Fa da ponte `apps-script/fatture-dalla-posta.gs`, lo **script del bar**: un piccolo script di Google Apps Script, gratuito, che gira nell'account Google della casella. È lo stesso per tutto quello che passa da Google (fatture dalla posta, notifiche, dispositivi del bar, copia di ogni notte nel Drive), quindi si collega una volta sola. Della posta legge solo gli allegati delle mail che corrispondono alla ricerca impostata nello script (di base tutte quelle con allegati) e li passa all'app. Si installa da Impostazioni → Servizio e collegamenti → «Collega lo script», che guida passo per passo e copia lo script con la chiave del collegamento già scritta:

1. con l'account della casella si crea un progetto su script.google.com e si incolla lo script;
2. si esegue la funzione `prova`, che chiede i permessi (leggere Gmail; usare Google Drive, per i dispositivi del bar e la copia di ogni notte; mandare le notifiche; il controllo ogni 15 minuti);
3. si pubblica come app web (Esegui il deployment → Nuovo deployment → App web; Esegui come: Io; Chi ha accesso: Chiunque) e si incolla nell'app l'URL che finisce con `/exec`.

L'app salva il collegamento sul dispositivo in cui lo fai. Per un secondo dispositivo non si rifà lo script: si collega con il QR o con il link (vedi «Collegare un altro dispositivo» qui sotto). Il collegamento e le fatture arrivate restano di ogni dispositivo, anche con i dispositivi del bar sincronizzati: una fattura importata su uno, sugli altri risulta «Già importata».

### Collegare un altro dispositivo: con il QR o con il link

In Impostazioni → Servizio e collegamenti, nello script del bar, c'è «Collega un altro dispositivo», che fa scegliere:

- **Con il QR**: l'altro dispositivo lo inquadra con la fotocamera e apre il link. Dal computer si parte dal QR, che il telefono inquadra dallo schermo.
- **Con il link**: si copia o si condivide (WhatsApp, mail), e sull'altro dispositivo si apre, oppure si incolla in «Collega a un bar già avviato» (nel benvenuto) o in «Collega lo script». Dal telefono si parte dal link.

Il link apre Hestia con `#collega=` seguito dall'indirizzo dello script e dalla chiave: stanno dopo il `#`, che il browser non manda a nessun sito, e l'app li toglie subito dall'indirizzo e dalla cronologia. Aperto il link, l'app prova lo script, mostra la casella del bar e chiede «Collega»; se il dispositivo che l'ha dato sincronizza i dati, il nuovo riceve anche i dati del bar (vuoto: li prende; con dati suoi: chiede se unirli). Un dispositivo già collegato allo stesso script lo dice e basta.

Su iPhone il QR e i link si aprono in Safari, che ha un archivio diverso da quello dell'app sulla schermata Home: lì Hestia propone «Copia il link», da incollare nell'app sulla schermata Home in «Collega a un bar già avviato» (o «Collega qui in Safari», sconsigliato). Il link contiene la chiave: apre le fatture e, con la sincronizzazione, tutti i dati del bar, quindi va mandato solo a sé stessi. Il link delle versioni di prima (l'URL dello script con `?k=`) si può ancora incollare in «Collega lo script».

L'app controlla la casella quando si apre, quando si torna su di essa e ogni 15 minuti mentre è aperta. Le fatture arrivate si scaricano e si leggono subito, in sottofondo, come i file scelti a mano (una volta sola per sessione, anche se le chiedono insieme l'elenco, il lavoro in sottofondo e l'assistente), e Claude ne controlla le righe nuove: compaiono in «Oggi» («2 sono pronte con le proposte di Claude») e in Acquisti, e «Importa fatture» le trova già pronte. Quelle dei fornitori già abbinati risultano pronte. Se una mail contiene la stessa fattura in XML e in PDF vale l'XML; le fatture che non sono merce, come luce e telefono, si tolgono con «Non importare». Lo script risponde solo a chi conosce l'URL e la chiave.

Il collegamento funziona dall'app pubblicata su un sito, come GitHub Pages; la versione su claude.ai non può chiamare siti esterni.

Per aggiornare uno script già pubblicato: si sostituisce il testo con quello copiato dall'app, poi Esegui il deployment → Gestisci deployment → modifica → Versione: Nuova versione. L'URL resta lo stesso; se Google chiede nuovi permessi si esegue di nuovo `prova`. La versione 4 chiede anche Google Drive, per i dispositivi del bar; la versione 5 passa fra i dispositivi le foto e i PDF dei documenti HACCP e tiene d'occhio lo spazio di Google (vedi «Dispositivi del bar»).

**Dalla versione 5 lo script si aggiorna da solo.** Quando un dispositivo collegato trova lo script più vecchio della versione che conosce l'app, gli chiede «aggiorna» (al massimo una volta l'ora; c'è anche «Aggiorna adesso» nella scheda dello script). Lo script scarica la versione nuova sempre dagli stessi due indirizzi, il file `apps-script/fatture-dalla-posta.gs` di questo repository su GitHub e, se non risponde, lo stesso file sul sito: l'app fa solo partire l'aggiornamento, non manda codice. La controlla (è lo script del bar, più nuova, con la stessa `BASE`, si compila e parte), ci rimette la chiave del bar e la tiene nel Drive, nella cartella «Hestia», come «Script del bar, versione N (non cancellare)», con la sua impronta SHA-256. Da lì ogni richiesta e il controllo ogni 15 minuti la eseguono al posto della versione copiata, dentro una funzione sua (le sue variabili restano sue), con la stessa chiave, gli stessi permessi e lo stesso indirizzo: niente da copiare, niente da ripubblicare. In Impostazioni → Servizio e collegamenti la scheda dello script dice la versione che risponde. Quando va copiato a mano (uno script di prima della 5, o una versione con permessi nuovi) la scheda richiede la versione allo script da sola, tornando sull'app (da script.google.com) e guardandola qualche minuto dopo l'ultimo controllo della posta, e con «Controlla di nuovo». Se Google risponde ancora con quella di prima, dice che manca la pubblicazione (salvare il testo non basta: Gestisci deployment → matita → Nuova versione, non «Nuovo deployment», che crea un altro URL). Lo script del bar si copia sempre da Hestia, non da GitHub: quello di Hestia contiene la chiave del bar, e copiato da GitHub ogni richiesta risponde «La chiave non corrisponde», con l'errore che lo dice.

- Se il file nel Drive sparisce o cambia (non torna con l'impronta) risponde di nuovo la versione copiata, e l'app la fa riscaricare. Cancellare quel file è anche il modo per tornare a mano alla versione copiata.
- Una versione che non parte non si installa; una che si rompe rispondendo tre volte in dieci minuti si mette da parte e non si reinstalla: risponde la versione copiata.
- `BASE` (oggi 1) va alzata in una versione che chiede a Google permessi nuovi o che aggiunge funzioni chiamate dagli attivatori: quella non si installa da sola, e la scheda dello script chiede di copiarla a mano, una volta, come la prima.
- Chi controlla questo repository su GitHub controlla anche il codice che gira negli account Google dei bar: va protetto con la verifica in due passaggi.

### Notifiche sul telefono

Ogni giorno, all'ora scelta, il telefono riceve una notifica di Hestia con i lotti scaduti da smaltire, quelli che scadono oggi o nei prossimi giorni e gli articoli da riordinare, anche con l'app chiusa. Se si vuole, arriva una notifica anche per ogni fattura nella casella. Funzionano con Chrome su Android e, su iPhone e iPad (iOS 16.4 o successivo), con l'app aggiunta alla schermata Home e aperta da lì. Si attivano da Impostazioni → Servizio e collegamenti → Notifiche sul telefono (compare con lo script del bar collegato), dove si sceglie l'ora e si può mandare una notifica di prova.

Le manda lo stesso script di Google, senza servizi di terze parti:

- l'app gli passa un riepilogo (lotti con scadenza nei prossimi 30 giorni o già scaduti, articoli sotto la scorta minima) ogni volta che i dati cambiano;
- lo script controlla ogni 15 minuti e, dall'ora scelta, manda la notifica del giorno una volta sola;
- le notifiche seguono lo standard Web Push: firma VAPID (ES256, con il numero della firma ricavato come nella RFC 6979) e messaggio cifrato per il dispositivo (RFC 8291: ECDH P-256, HKDF, AES-128-GCM), scritti nello script perché Apps Script non li offre. La chiave privata resta nelle proprietà dello script.

Lo script conosce i dati dell'ultima volta che l'app è stata usata: per le scadenze va bene, perché le date si sanno in anticipo; per le scorte vale l'ultimo aggiornamento.

Con «Solo scadenze» (vedi sotto) l'app manda i lotti di produzione a parte: lo script li avvisa il giorno della scadenza e nei giorni prima, poi li lascia stare perché sono in archivio. Serve lo script dalla versione 3; con uno più vecchio l'app chiede di aggiornarlo, e intanto le notifiche non parlano di quei lotti.

### Dispositivi del bar: gli stessi dati su telefono, computer e tablet

Lo stesso script del bar tiene insieme i suoi dispositivi: quello che si registra su uno compare sugli altri, e ogni notte una copia di tutti i dati va nel Google Drive del bar. Non c'è un server di Hestia: tutto passa dall'account Google del bar. Serve lo script dalla versione 4, con il permesso di usare Google Drive.

- **Il primo dispositivo** (quello con i dati del bar): Impostazioni → Servizio e collegamenti → Dispositivi del bar → «Sincronizza questo dispositivo». Manda tutto allo script.
- **Gli altri**: dal primo, «Collega un altro dispositivo» con il QR o con il link; aperto il link, il nuovo si collega allo script e riceve i dati del bar. Un dispositivo vuoto (o con i dati di esempio) li prende; uno che ha già dati suoi chiede se unirli a quelli del bar o usare solo quelli del bar.
- **Come passano le modifiche.** Ogni dispositivo tiene tutti i dati nel suo archivio e lavora anche senza rete. Le modifiche fatte lì si segnano da mandare e partono un attimo dopo il salvataggio; intanto arrivano quelle degli altri. L'app sincronizza all'apertura, tornandoci, quando torna la rete, ogni minuto mentre è aperta e cambiando pagina. Per ogni elemento (un fornitore, un documento, un lotto, un movimento) vince la modifica più recente, con l'ora dello script, anche se arriva dopo perché fatta senza rete; le giacenze si calcolano dai documenti, quindi non si contano mai due volte.
- **Restano sul dispositivo** il collegamento allo script con la sua posta e le notifiche, e i dati di esempio.
- **Codici di lotto doppi.** Due dispositivi che registrano lo stesso prodotto quasi insieme, prima di sentirsi, possono dare lo stesso codice. Oggi lo segnala con «Dai un codice nuovo all'ultimo»: se se ne era già stampata l'etichetta, va ristampata. Per evitarlo, aprendo «Nuova produzione» l'app chiede subito le ultime modifiche.
- **Nel Drive**, nella cartella «Hestia»: in «Sincronizzazione» il registro delle modifiche degli ultimi 30 giorni, a pezzi, e `archivio.json` con tutti i dati, rifatto ogni notte; in «Copie» una copia al giorno nel formato del backup dell'app, che si importa da Impostazioni → Importa backup. Restano le copie degli ultimi 30 giorni e la prima di ogni mese per un anno. «Fai una copia adesso» la fa subito.
- **Un dispositivo fermo da più di 30 giorni** riprende tutti i dati da `archivio.json`. Dei cancellati resta il segno per più di un anno, perché un dispositivo fermo a lungo non li faccia ricomparire.
- **Se i file nel Drive spariscono** (per esempio la cartella cancellata), lo script se ne accorge alla prima modifica e riparte da capo: i dispositivi, che hanno tutti i dati, glieli rimandano.
- «Smetti su questo dispositivo» ferma la sincronizzazione lì; riattivandola, partono le modifiche fatte nel frattempo e arrivano quelle degli altri.
- **Foto e PDF dei documenti HACCP** (script dalla versione 5). Non passano con i dati ma dal Drive del bar, in «Hestia → File»: il dispositivo dove si aggiungono li carica appena salvato il documento (e ritenta a ogni giro, se non c'era rete), gli altri li scaricano quando si apre il documento e da lì li tengono. Ogni dispositivo sceglie in Impostazioni → Dispositivi del bar, «Foto e PDF dei documenti»: «Tieni qui tutti i file» li scarica tutti (si vedono anche senza rete), «Libera spazio su questo dispositivo» toglie quelli che sono già nel Drive. I file che nessun documento usa più vanno nel cestino del Drive la notte dopo. Un file al massimo 10 MB, e in tutto al massimo 2 GB. Ogni dispositivo segna quali file sa nel Drive (`bf-dh-drive` nel browser) e all'apertura e ogni sei ore lo richiede allo script: se un file non c'è più (la cartella cancellata, un file tolto a mano) lo ricarica chi ce l'ha. «Libera spazio» toglie solo quelli che lo script ha appena ritrovato nel Drive, uno per uno; se il Drive non risponde non toglie niente.
- **Lo spazio di Google.** Gmail, Drive e Foto dell'account dividono 15 GB gratuiti, e quando sono pieni le mail non arrivano più, comprese quelle con le fatture. Lo script legge lo spazio di tutto l'account (o, se Google non lo dice, solo quello del Drive) e lo manda all'app con la posta e la sincronizzazione: è nella scheda «Foto e PDF dei documenti»; dall'85% Oggi avvisa «Lo spazio di Google è quasi pieno» (in rosso dal 95%). Oltre il 90% lo script non accetta più foto e PDF, che restano sul dispositivo dove si aggiungono e partono da soli quando lo spazio torna. Per fare un'idea: le mail con le fatture e le foto dei documenti di un bar occupano poche centinaia di MB l'anno, e le copie di ogni notte restano poche e piccole.

## Lettura con Claude: articoli, lotti e scadenze dall'etichetta

Nelle righe di un acquisto, sotto «Lotto del fornitore» e «Scadenza», c'è **Leggi l'etichetta**: si fotografa la confezione (fino a tre foto, per esempio fronte e timbro) e Claude scrive lotto e scadenza nella riga. Si controlla e si salva come sempre. C'è anche nelle righe delle fatture importate, dove lotto e scadenza servono.

- Sotto la riga resta una nota con quello che è stato letto, e se la scadenza è «entro» o «preferibilmente entro».
- La nota avvisa quando qualcosa non torna: lotto o scadenza letti con dubbio, foto senza un'etichetta leggibile, etichetta senza timbro, etichetta che sembra di un altro prodotto rispetto all'articolo della riga, poche foto rimaste nel mese.
- Le foto si rimpiccioliscono sul telefono (lato lungo 2000 pixel, JPEG) prima di partire; né l'app né il ponte le conservano.
- Funziona dall'app pubblicata sul sito (GitHub Pages); su claude.ai la pagina non può chiamare servizi esterni.

**Un articolo nuovo da una foto.** In cima al modulo «Nuovo articolo» c'è **Fotografa l'etichetta**; nel Magazzino, accanto a «Nuovo articolo», la fotocamera apre il modulo e subito la foto, in un tocco. Claude legge nome, contenuto, ingredienti, allergeni e conservazione (il ponte con `cosa: 'articolo'`) e compila il modulo; si controlla e si salva.

- Le foto si sommano: dal fronte nome e confezione, dal retro ingredienti e allergeni. Ogni foto riempie solo i campi che non hai cambiato a mano; gli allergeni letti si aggiungono.
- Nome: com'è in etichetta (il TUTTO MAIUSCOLO diventa Maiuscola iniziale). Nome nell'elenco ingredienti: l'unico ingrediente, o il nome con gli ingredienti tra parentesi, con le parole degli allergeni letti in MAIUSCOLO. Allergeni: solo quelli fra gli ingredienti; quello che segue «può contenere» va in **Può contenere tracce di**, che passa da solo nelle etichette delle schede tecniche che usano l'articolo. Conservazione: frigorifero o congelatore se lo dice l'etichetta prima dell'apertura, altrimenti ambiente. Confezione: quanto ne contiene una, in kg, g, litri o ml (0,5 kg si scrive 500 g); se l'unità l'hai già scelta tu, la confezione non si tocca. Nelle note: marca, EAN e il testo della conservazione.
- Lotto e scadenza della stessa foto non si perdono: con le confezioni comprate e «Crea e continua» l'acquisto si apre con lotto e scadenza; se l'articolo nasce da «+ Nuovo articolo…» nella riga di un acquisto, tornano in quella riga.
- La nota dice cosa ha compilato, se manca il retro con gli ingredienti, se qualcosa è letto con dubbio e se fra gli articoli ce n'è già uno con lo stesso nome. Modificando un articolo che c'è già la fotocamera non c'è.

Funziona con il servizio attivo (vedi qui sotto): nessun collegamento in più.

### L'assistente

Con il servizio attivo, il ponte dalla versione 8 e l'assistente nel piano del bar (dalla versione 11 si sceglie bar per bar in BF Admin), l'app ha un **assistente**: il pulsante con la nuvoletta in alto, «Assistente» in cima al **+** e «Chiedi all'assistente» in Impostazioni → Aiuto. Si scrive, o si parla **a mani libere**. Risponde Claude (Haiku, il modello scelto nel ponte).

- **Come si usa l'app**: con la guida dell'app (`src/guida.md`), che va a Claude insieme alle domande. Se l'app non fa una cosa lo dice, e per il resto rimanda a «Chiama l'assistenza».
- **Le fatture arrivate dalla posta**, che finché non si importano non sono documenti: «sono arrivate le fatture che ho mandato?» usa `fatture_da_importare` (prima aspetta, al massimo 45 secondi, che l'app le scarichi e che Claude le controlli): per ognuna fornitore, numero, data, totali, da dove è arrivata, se si importa subito con quello che entrerebbe in magazzino, o perché va aperta. Sotto la risposta ci sono le fatture, da toccare. `importa_fattura` prepara il riepilogo come «Proposte di Claude» (una chiamata per fattura, si confermano insieme): confermato, la fattura esce da quelle da importare e la mail dalla coda; «Annulla» la riporta. Quelle con righe da abbinare a mano si aprono con `apri`. Nelle istruzioni a Claude c'è quante fatture aspettano; di ogni documento `cerca` dice anche quando è entrato nell'app (`registrato_il`, e il filtro `registrati_dal`), perché la data è quella della fattura.
- **I dati del bar**: «quali fatture ho ricevuto ad agosto?», «che lotti ho fatto dal 10 al 25?», «quanta farina ho?», «cosa scade questa settimana?», «quanto pago il burro?», «cosa c'è nella crema?», «com'è andato il registro HACCP di novembre?». Claude usa gli **strumenti di lettura** dell'app (`src/assistente.js`: cerca, giacenze, scadenze, prezzi, scheda, documento, registro HACCP), che girano sul telefono: a Claude arrivano solo i risultati che servono alla risposta. Sotto la risposta ci sono le righe vere dell'app, da toccare (con il loro ⋮); se sono più di 6, «Vedi tutti» le apre nella lente con gli stessi filtri.
- **Fare le cose**: registrare produzioni, acquisti (anche con articoli nuovi nella stessa riga), scarichi e rettifiche di giacenza; creare e modificare articoli, fornitori, schede tecniche (ingredienti da mettere o togliere, allergeni ricalcolati), lotti e documenti; archiviare e ripristinare, unire due articoli doppioni; il registro HACCP (temperature con i valori soliti, pulizie, non conformità con la nota, giorni di chiusura); i dati del bar; aprire una scheda o una sezione; il pulsante per scaricare scheda tecnica, scheda di produzione o registro del mese. Gli strumenti stanno in `src/azioni.js` e **non scrivono niente**: preparano un **riepilogo** con le differenze (prima → dopo), che nella chat ha **Conferma** e **Lascia stare** («Apri il modulo» lo porta nel modulo compilato, da completare a mano). Più cose chieste insieme si preparano una dopo l'altra, come se le precedenti fossero già scritte (un articolo nuovo e il suo acquisto, due produzioni con la stessa farina, due vendite che non devono superare la giacenza), e si confermano insieme: tutte o niente. Al tocco ogni proposta si rifà sui dati di adesso: se nel frattempo qualcosa è cambiato (per esempio il codice del lotto preso da un'altra produzione) si torna indietro e il riepilogo aggiornato si conferma di nuovo. Dopo, **Annulla** riporta i dati com'erano, se nessuno li ha toccati e quello che si è creato non è già usato. «Sì», «no» e «annulla», scritti o detti, li fa l'app senza chiedere a Claude; cosa è stato confermato, lasciato o annullato arriva a Claude con la richiesta dopo, come nota «[App]», e quello che è confermato Claude non lo richiede. Il riepilogo compare appena Claude lo prepara, ma Conferma e Lascia stare si accendono quando ha finito di scrivere la risposta: confermando prima, la risposta che arriva dopo chiederebbe di confermare una cosa già fatta. **Eliminare per sempre** (documento, lotto, scarico, articolo, scheda, fornitore) ha una carta rossa con «Elimina per sempre», l'unico modo di confermarlo: a voce no. Valgono le stesse regole del menu ⋮ (`elDoc`, `elProd`, `elRic`, `elArt`, `elForn`): quello che resta nello storico non si elimina, e Claude propone l'archivio. Non tocca servizio, collegamenti, dispositivi, posta, sincronizzazione, backup e codice dei lotti. In sola lettura le azioni non si preparano.
- **A mani libere** (`src/voce.js`): un tocco sul microfono e l'app ascolta (il riconoscimento vocale del telefono, in italiano), a fine frase manda la richiesta, legge la risposta ad alta voce (con «Confermi?» se c'è un riepilogo) e riascolta. «Sì» conferma, «no» lascia stare, «basta» o «Fine» chiude; toccando il microfono mentre ascolta si manda subito, mentre legge la si interrompe. Anche un tocco su Conferma o Lascia stare risponde alla domanda: se sta ancora leggendo smette, dice com'è andata («Fatto.») e riascolta. Se il telefono non lascia riascoltare da solo, si tocca il microfono a ogni turno; dopo due silenzi si mette in pausa; si spegne chiudendo la chat o uscendo dall'app. Dove il telefono non ha il riconoscimento vocale o la voce, il microfono resta la dettatura nel campo (e, senza nemmeno quella, apre la tastiera e dice dov'è il suo microfono).
- **La voce** (`src/neurale.js`): a mani libere si legge con la voce scelta in Impostazioni → Voce dell'assistente (anche dalla chat, toccando la voce in cima). Oltre a quella del telefono ci sono voci neurali [Piper](https://github.com/rhasspy/piper) che girano dentro il browser, come in PhisiArc: espeak-ng in WebAssembly fa i fonemi (`vendor/espeak`), onnxruntime-web 1.18 fa girare il modello, il Web Audio lo suona. Motore (circa 12 MB) e voce (circa 63 MB, Riccardo 28) si scaricano una volta, con l'avanzamento, nella cache `barista-flow-voci`, che il service worker non cancella; «Togli» la libera. Si legge una frase alla volta preparando la successiva, con unità, euro, date e sigle a parole («12,5 kg» → «12 chili e mezzo», «18,50 €» → «18 euro e 50», «28/11/2026» → «28 novembre 2026», «DDT» → «di di ti»); se la voce neurale non parte legge quella del telefono. I fonemi si fanno come Piper 1.5 (proposizione per proposizione, con la punteggiatura, i caratteri dopo la NFD, i dittonghi uniti se la voce ha i `vowel_clusters`, gli id con la mappa della voce, il modello una frase alla volta), con la versione di espeak con cui la voce è stata addestrata: le voci di Piper 1.5 o dopo (Serena, Paola nuova) quella di Piper 1.5 (espeak-ng 724808c, che per esempio scrive la r singola ɾ), le altre quella del 2023 (rhasspy 8593723). Sono due moduli compilati qui da `tools/espeak-wasm` con i soli dati dell'italiano (circa 1,5 MB ciascuno, più i dizionari delle parole che l'italiano legge in inglese, francese, spagnolo, tedesco e russo); espeak-ng è GPL-3.0, con licenza e sorgenti in `vendor/espeak/LEGGIMI.md`. Le voci e le loro licenze: Serena (rhasspy/piper-voices, dati serena-synthetic-it di committa, CC BY 4.0), Paola in due versioni (quella della v1.0.0 del catalogo, affinata dal modello inglese Lessac, nato per la ricerca; e quella riaddestrata nel 2026 da hifi_tts, con i dati CC0 di Paola Persico, che chiede Piper 1.5), Riccardo (dati M-AILABS), Aurora, Leonardo e Giorgio (kirys79/piper_italiano, CC BY 4.0, da Multilingual LibriSpeech). Prima di vendere l'app con una voce, si controlla la sua licenza; le CC BY chiedono di citarla (i crediti sono sotto le voci).
- Dal ponte 15 il ragionamento di Claude (con l'impegno medio ragiona più spesso) torna al ponte così com'è da un giro all'altro della stessa risposta: porta il piano di Claude da un passaggio al successivo, per esempio in una produzione preparata a voce (ricetta, lotti, quantità). Non si vede nella chat, e finita la risposta l'app lo toglie dalla conversazione. Con un ponte più vecchio non arriva, e tutto va come prima.
- Ogni richiesta conta una volta sola, anche se Claude usa più strumenti; al massimo 8 giri per richiesta. Il tetto al mese per bar si cambia nella console (BF Admin); quando mancano 10 richieste la chat lo dice. Gli errori (tetto, servizio limitato, assistente fuori dal piano, ponte da aggiornare, rete) restano nella chat con «Riprova».
- La conversazione resta finché l'app è aperta; «Nuova conversazione» ricomincia.

**La chat Aiuto.** I bar che non hanno l'assistente nel piano (ponte dalla versione 11) hanno la **chat Aiuto**, solo in Impostazioni → Aiuto («Chiedi come si usa l'app»): risponde su come si usa l'app con la guida, senza strumenti e senza vedere i dati del bar; il microfono detta nel campo. Ha un suo tetto di domande al mese, nella console.

### Il servizio: attivazione e abbonamento

Chi installa Hestia e ne gestisce il servizio ha un **ponte**, uno script di Google nel suo account, con una **console** da cui segue i bar: clienti, abbonamenti, incassi, letture con Claude, avvisi. Ponte e console stanno in un repository a parte, [Hestia Admin](https://github.com/BLFRLRNZ/Barista-administration-), con le istruzioni per installarli; la console c'è anche come app per telefono e iPad. Il ponte tiene la chiave API di Claude (i bar non la vedono mai), riconosce ogni bar dal codice e gli conta le foto del mese.

Il bar attiva il servizio da Impostazioni → Servizio e collegamenti → «Attiva il servizio», con l'indirizzo del ponte e il codice del bar che gli dà chi gestisce il servizio; l'app li prova con il ponte prima di salvarli e mostra il nome del bar come lo conosce il ponte. Lo stesso indirizzo e lo stesso codice servono all'abbonamento, agli avvisi e alla lettura con Claude. Dopo, si cambia solo il codice («Cambia codice»): con l'attivazione obbligatoria non c'è «Scollega».

**Attivazione obbligatoria dopo la prova.** Con i dati di esempio si prova tutto liberamente. Registrare il bar chiede l'attivazione (nello stesso modulo). Un bar che ha già dati suoi, o è registrato, e non ha attivato il servizio va in **sola lettura**, come da sospeso: «Da attivare» in alto su ogni pagina, l'invito «Attiva il servizio per continuare» in cima a Oggi e alle Impostazioni, i dati visibili ed esportabili, niente di nuovo da registrare finché non si attiva. Un archivio vuoto mostra il benvenuto come sempre. Vale solo dove il ponte si raggiunge, cioè nell'app pubblicata sul sito; la copia su claude.ai non si collega a siti esterni e non lo chiede. Con i dispositivi del bar sincronizzati l'attivazione passa da sola agli altri dispositivi.

### L'anagrafica del bar a chi gestisce il servizio

Dal ponte 16 l'app manda al ponte i dati con cui il bar si è registrato (nome, ragione sociale, partita IVA, referente, telefono, email e indirizzo), così chi gestisce il servizio non li riscrive a mano nell'anagrafica dei clienti della console: lì i campi vuoti si riempiono da soli, e quelli già scritti diversi da quelli del bar compaiono sotto il campo, «Email dal bar: …», con «Usa» e «Tieni il mio». L'app li rimanda quando cambiano (Impostazioni → Il tuo bar, o con l'assistente), e all'avvio se non sono ancora arrivati: un ponte appena aggiornato, la rete che mancava, un codice nuovo. Salvati uguali non ripartono; a un ponte più vecchio non vanno. Il modulo di registrazione e la sezione Il tuo bar dicono al bar dove arrivano. Telefono ed email si controllano prima di salvare.

### L'abbonamento nell'app del bar

All'avvio, ogni dieci minuti mentre resta aperta e quando torna in primo piano (se l'ultima domanda ha più di due minuti: un avviso appena pubblicato si vede riaprendo l'app dal telefono), l'app Hestia del bar chiede al ponte lo stato dell'abbonamento e gli avvisi, con l'indirizzo e il codice dell'attivazione, e manda la sua versione (la console la mostra nella scheda del cliente).

- In cima a Oggi: il promemoria o l'avviso con le date, il tuo contatto («Per rinnovare: …») e, se serve, «Controlla di nuovo»; sotto, i tuoi avvisi (l'importante in rosso). Il bar li chiude con la X, su quel dispositivo; se correggi il testo di un avviso, ricompare anche a chi l'aveva chiuso. In Impostazioni → Servizio e collegamenti → Attivazione del servizio c'è anche quando è stato controllato l'ultima volta.
- **Limitato**: negli acquisti non c'è più «Leggi l'etichetta»; la posta non si controlla e le fatture già arrivate aspettano; il resto funziona.
- **Sospeso**: l'app è in sola lettura, con «Sola lettura» in alto su ogni pagina. Si vede tutto e si esportano backup, giacenze e PDF; non si registra niente, nemmeno al Banco, e un modulo aperto prima non si salva. Le notifiche delle scadenze dei prodotti continuano ad arrivare. Da Impostazioni → Servizio e collegamenti si ricontrolla o si mette un codice nuovo.
- L'ultima risposta resta nel browser: senza rete, o se il ponte non risponde, vale quella. Con un codice cambiato o un bar eliminato i promemoria spariscono, ma un limite o una sospensione restano finché il bar non mette un codice valido.

È un blocco di cortesia: l'app è una pagina statica e chi sa mettere le mani nel browser può aggirarlo. La lettura con Claude invece la rifiuta il ponte, ai bar limitati e sospesi.

### Il foglio

Il foglio resta l'archivio e si può ancora usare: «Bar» ha una riga per cliente (codice, servizio, foto, dati per le fatture, piano, canone, inizio, prova); «Pagamenti», «Interventi» e «Avvisi» quello che registri dalla console; «Letture» ogni lettura con bar, foto, token e costo stimato, compresi gli errori (chiave, crediti finiti, servizio occupato) con il motivo. Nella colonna «Servizio» si scrive automatico, attivo, limitato o sospeso; «Foto nel mese» e «Ultima lettura» si aggiornano da sole e il conteggio riparte ogni mese. Un foglio «Bar» della versione di prima si aggiorna da solo alla prima apertura della console: il «sì» di «Attivo» diventa automatico, il «no» sospeso. Chiave, impostazioni, foto e costi del mese stanno nelle proprietà dello script. Gli errori dell'API non consumano foto; una risposta di Claude inutilizzabile sì, perché i token sono spesi. Il costo è una stima fatta con i prezzi delle Impostazioni: il saldo dei crediti si vede nella Console di Claude.

Se nel browser usi più account Google, apri la console con quello del ponte, per esempio da una finestra in incognito entrando solo con quell'account. Sul telefono conviene salvarla fra i preferiti del browser.

Per aggiornare il ponte: si sostituisce il testo, poi Esegui il deployment → Gestisci deployment → modifica → Versione: Nuova versione. L'URL resta lo stesso. Google chiede i permessi nuovi quando servono: sapere chi apre la pagina (per la console), mandare email ed eseguire lo script ogni mattina (per il riepilogo). Si concedono come la prima volta.

## Prima nota: incassi e spese

Acquisti → Prima nota (sul computer ha la sua voce nella barra laterale). È un quadro per il titolare, non la contabilità: quella resta al commercialista.

- **Incasso del giorno**: dalla pagina, dal + o da «Oggi», dove compare «Incasso di ieri» quando manca (solo se la Prima nota si usa: un incasso nell'ultimo mese). Si scrive il totale della chiusura di cassa, IVA compresa; se si vuole contanti ed elettronico (scritto uno, l'altro è il resto), il non riscosso e i reparti, che l'app ripropone dall'ultima volta. La mattina il modulo propone ieri, se manca. Un giorno si può segnare come giorno di chiusura. Con il servizio attivo e il ponte dalla versione 13, «Fotografa la chiusura» manda la foto dello scontrino di chiusura al ponte (`cosa: 'chiusura'`, con i reparti che il bar usa già), che la legge con Claude: data, totale, contanti, elettronico, non riscosso, scontrini, reparti e riepilogo IVA. I campi si riempiono, la nota dice cosa controllare (dubbi, somme che non tornano) e si salva a mano. Conta come una foto del mese.
- **Spese**: bollette, affitto, stipendi, commercialista, riparazioni, commissioni, con la voce (dieci voci fisse), l'importo pagato IVA compresa, l'aliquota compresa e come è stata pagata; anche le altre entrate che non sono l'incasso del giorno. In Importa fatture una fattura che non è merce («Non è merce? Registrala come spesa», o il pulsante sotto l'avviso di Claude) diventa una spesa con imponibile e IVA presi dal riepilogo della fattura, la voce indovinata dal fornitore e dalle righe: non entra in magazzino, non crea il fornitore ed esce dalle fatture da importare; ricaricata, risulta «Già registrata come spesa».
- **La merce** sono gli acquisti già registrati: fatture, DDT e scontrini, senza quelli solo storico prezzi e senza l'inventario iniziale, alla data del documento, senza IVA. Le fatture differite non contano due volte: i prezzi vanno sui DDT, nella fattura resta solo la merce che i DDT non coprono. I DDT ancora senza prezzi contano zero e il riquadro lo dice.
- **Senza IVA**: tutto si confronta senza IVA. L'incasso si scorpora con le aliquote lette dalla chiusura o, se non ci sono, con l'IVA sulle vendite delle Impostazioni; una spesa con l'imponibile della fattura o con l'aliquota scelta.
- **La pagina** va mese per mese: la frase del mese, quattro numeri (incassi con e senza IVA, merce, spese generali, quanto resta), gli incassi giorno per giorno a barre (i giorni chiusi e quelli che mancano si vedono), i giorni senza incasso da toccare per registrarli, poi i movimenti giorno per giorno con il saldo del giorno, filtrabili (incassi, merce, spese). Ogni riga si apre, e con ⋮ si modifica o si elimina, con Annulla.
- **Excel**: «Esporta in Excel» scrive un file .xlsx vero, senza librerie (`src/excel.js`: XML di Office in uno zip): Riepilogo mese per mese con le note, Prima nota con tutti i movimenti (date vere, euro, intestazione ferma con i filtri, totali con SUBTOTALE che seguono i filtri e quello che resta), Incassi giorno per giorno con contanti, elettronico, una colonna per reparto e i giorni chiusi, Spese per voce. Il periodo: il mese della pagina, l'anno o due date. Sul telefono passa dal foglio di condivisione, come i PDF. Stampato, ogni foglio sta largo in una pagina e ripete l'intestazione.
- **L'assistente** legge la Prima nota (`prima_nota`, anche movimento per movimento), registra l'incasso di un giorno (`registra_incasso`) e le spese (`registra_spesa`), elimina un incasso o una spesa e apre la pagina.

## Banco: lo scontrino interno

Alla cassa il bar batte solo il reparto, quindi l'app non può sapere cosa è stato venduto. Il Banco serve a questo: dopo lo scontrino fiscale si batte lo scontrino interno in Hestia e i prodotti venduti escono dal magazzino, senza dover contare la vetrina a fine giornata.

- Ci sono tutti i prodotti in vendita: le schede tecniche (non i semilavorati) e gli articoli di rivendita, come bibite e cornetti. Sono tasti grandi, divisi per categoria e sempre nello stesso ordine, con giacenza e prezzo. In alto ci sono la ricerca e le categorie.
- Ogni tocco aggiunge un pezzo (100 g o 100 ml per i prodotti a peso o a volume); il tasto **−** ne toglie uno. In basso c'è lo scontrino in corso con il totale: toccandolo si aprono le righe, dove le quantità si cambiano o si scrivono.
- Con **Invio** si registra una vendita per ogni lotto, prima quelli che scadono prima. I lotti scaduti non si vendono e non si va mai oltre la giacenza. Lo scontrino si salva tutto o niente.
- Subito dopo si può annullare dall'avviso. Più tardi lo si annulla dalla riga «Ultimo scontrino» in basso, oppure da «Scontrini di oggi» in fondo alla pagina, dove ci sono anche i pezzi e il totale della giornata. In questi due casi l'app chiede conferma.
- Sul computer lo scontrino sta in un riquadro di lato e basta la tastiera: Invio nella ricerca aggiunge l'unico prodotto trovato, Invio su una quantità la conferma, poi Invio registra.
- Sul telefono si entra dal pulsante **Banco** in «Oggi» (sul computer è nella barra laterale). Se l'app resta sul Banco, quando si riapre torna lì: comodo per il telefono o il tablet della cassa.
- Il prezzo di vendita viene dalla scheda tecnica e, per la rivendita, dall'articolo (campo «Prezzo di vendita», IVA inclusa). Senza prezzo il prodotto si vende lo stesso, ma non entra nel totale.

Nei movimenti le vendite del Banco hanno la nota «Banco, ore 10:42», il codice dello scontrino (`banco`) e il prezzo unitario del momento (`prezzo`).

## Vendite: scarico al Banco o solo scadenze

Battere ogni vendita anche nell'app non sempre si può fare: con la coda al banco rallenta troppo. In Impostazioni → Vendite si sceglie come lavora il bar, e la scelta vale per tutti i dispositivi:

- **Scarico al Banco** (di partenza): i prodotti venduti escono dal magazzino con lo scontrino interno, come descritto sopra.
- **Solo scadenze**: il Banco si spegne e sparisce dai menu, ma la funzione resta e si riaccende quando si vuole. Il controllo si ferma alle materie prime in magazzino e al loro scarico con le produzioni:
  - un lotto di produzione resta «in vetrina» con la quantità prodotta fino alla scadenza, con l'avviso in «Oggi» e nelle notifiche nei giorni prima e il giorno stesso; dopo va in archivio, senza «da smaltire» e senza scarichi da registrare;
  - i semilavorati, che si consumano nelle produzioni, restano con giacenza, scadenza e «da smaltire» come le materie prime;
  - la rivendita (bibite, cornetti surgelati…) resta negli acquisti e nei grafici dei prezzi, senza giacenza, scorta minima né avvisi;
  - in Produzione i filtri diventano «Attivi», «In archivio» e «Tutti»; nello scarico rapido restano solo materie prime, imballaggi e semilavorati.

I dati non cambiano: riaccendendo lo scarico al Banco, giacenze e movimenti tornano come prima.

## Scheda di produzione in PDF

Ogni lotto prodotto ha, in alto nella sua scheda, il pulsante **«Scheda di produzione PDF»**. Il PDF si crea solo quando lo premi e solo per quel lotto: niente viene preparato o salvato prima, e il file non entra nei dati dell'app. Contiene:

- nome, indirizzo e partita IVA del bar;
- prodotto e codice del lotto;
- data di produzione, scadenza («da consumarsi entro» o «preferibilmente entro»), quantità prodotta, operatore, conservazione e categoria della scheda;
- allergeni e tracce;
- ogni ingrediente con quantità usata, lotto, scadenza e provenienza (fornitore e fattura o DDT, più la fattura che ha chiuso il DDT); per i semilavorati c'è il loro lotto e, sotto, i loro ingredienti;
- le note e lo spazio per la firma dell'operatore e la data.

Una produzione lunga continua sulle pagine dopo, con l'intestazione della tabella ripetuta e «Pagina 1 di 2» in fondo. Su claude.ai il file si scarica dopo la conferma; fuori da claude.ai si scarica sul computer e su Android, mentre su iPhone e iPad si apre il foglio di condivisione (Salva su File, Stampa, Mail, WhatsApp). Il PDF è scritto dall'app stessa, senza librerie né servizi esterni: usa i caratteri standard Helvetica, che ogni lettore di PDF ha.

## Registro HACCP

Le schede del registro di autocontrollo che il consulente HACCP lascia al bar, compilate dal telefono. Il manuale, le verifiche e la formazione restano del consulente: l'app tiene le registrazioni di tutti i giorni come le chiede il suo registro (quali attrezzature, ogni quanto, con quali limiti) e a fine mese stampa le stesse pagine.

- **Si imposta una volta**, in Impostazioni → Registro HACCP. Il modo più veloce è **«Importa il registro»**: un file con copertina e intestazione (ditta, indirizzo, edizione e revisione), voci delle schede pulizie (nome, numero, frequenza G, S o DU, scheda) e temperature (valore solito, limite, spenta o accesa), preparato da chi installa l'app ricopiando le schede di carta. Con **«Ricopia a mano le schede»** si parte da un registro vuoto e si aggiungono le colonne come sono sulla carta, nello stesso ordine: niente voci di esempio. Voci, copertina, intestazione e persone si cambiano poi in «Voci e intestazione». Una scheda ha al massimo 10 colonne, come la carta.
- **Registro preparato, senza file**: chi installa l'app ci mette il registro del bar, e sul telefono del bar non si carica niente. Si fa con `python3 registro_pronto.py registro.json "Nome del bar"` e poi `python3 build.py`: il registro entra in `src/registri-pronti.json` cifrato con il nome del bar. Quando nell'app il bar ha quel nome (anche dentro un nome più lungo, senza badare a maiuscole, accenti e spazi), in Oggi compare «Il registro di … è già pronto» con **«Usa questo registro»**: un tocco e c'è. In Impostazioni → Registro HACCP è la prima scelta, e se c'è già un registro diverso c'è «Usa il registro preparato». Un bar con un altro nome non lo vede. Il nome del bar non va scritto nei file del progetto, se no la cifratura non serve: tienilo, con il file del registro, fuori dal progetto.
- **Un altro file sopra il registro** («Sostituisci con un file»): se le voci sono le stesse i giorni registrati restano; se sono diverse (stesso codice, nome diverso, per esempio sopra un registro di prova) l'app avvisa e, con «Imposta e cancella», cancella i giorni già registrati, che sulle voci nuove sarebbero sbagliati.
- **La sezione HACCP**: con il registro impostato compare nella barra delle sezioni, dopo Acquisti. Sul telefono le sezioni diventano cinque e il **+** si sposta in basso a destra, sopra la barra. In cima ci sono i controlli di oggi, sotto il registro del mese. «Nascondi il registro» (Impostazioni → Registro HACCP) toglie la sezione e i controlli in Oggi; le registrazioni restano.
- **In Oggi**, in cima, e nella sezione HACCP ci sono le **temperature** e le **pulizie** del giorno:
  - nelle temperature i valori soliti sono già scritti: si guardano i display, si corregge quello diverso con − e + e si tocca **Confermo**;
  - nelle pulizie ogni voce è già C: si tocca **Confermo** e le prende tutte;
  - un valore oltre il limite (il massimo per il freddo, il minimo per il caldo) o una voce toccata diventa **NC**, e senza scrivere cosa si è fatto non si conferma;
  - un'attrezzatura spenta si segna una volta («È spento», poi «Riacceso») e resta spenta anche i giorni dopo.
- **La firma**: chi conferma sceglie il suo nome (la prima volta lo scrive) e la riga porta nome e ora, per esempio «Sandro 08:12». Il nome usato resta proposto su quel telefono.
- **Correzioni e ritardi**: una conferma si può correggere, e resta traccia della prima. Se ieri qualcosa non è stato confermato, in Oggi compare in cima; i giorni dell'ultimo mese si confermano dal registro, e la firma porta anche la data vera, per esempio «Sandro 26/11 08:30».
- **Giorni di chiusura**: «Oggi siamo chiusi» mette «chiuso» su tutte le schede del giorno; «Riapri» lo toglie.
- **Il registro del mese** (nella sezione HACCP, o da Oggi con «Registro del mese») mostra quanti giorni sono a posto, i giorni chiusi, le non conformità e cosa manca, giorno per giorno.
- **Il PDF del mese** ha le stesse pagine della carta. Prima la copertina: intestazione, «REGISTRO AUTOCONTROLLO ALIMENTARE», i regolamenti (CE) 178/2002 e 852/2004, ditta e indirizzo, e il mese delle schede. Poi le schede: l'intestazione con ditta, edizione e revisione del registro, il titolo «Scheda Pulizie dal … al … (Allegato 2) Scheda n° 1/5», le colonne con le intestazioni in verticale, una riga per giorno con le C, le NC e le temperature, la colonna barrata per le attrezzature spente, «chiuso» e la firma di ogni riga. Sotto la tabella le non conformità con cosa si è fatto; in fondo data e firma del responsabile dell'autocontrollo restano vuote, da firmare a mano. Il PDF usa le voci come sono al momento in cui lo si scarica.

Con l'abbonamento sospeso il registro resta visibile e il PDF si scarica, ma non si registra.

### Documenti HACCP

Nella sezione HACCP, accanto al registro («Registro | Documenti»); senza registro si aprono da Impostazioni → Registro HACCP.

- **Cosa si tiene**: attestati del personale (con il nome di chi), analisi e tamponi, disinfestazione, manutenzioni, autorizzazioni e manuale, con ente o ditta, data e note. I titoli più comuni sono proposti mentre si scrive; i nomi delle persone vengono dal registro HACCP e dagli attestati già inseriti.
- **La scadenza**: nessuna, un giorno preciso (il «valido fino al» dell'attestato) oppure ogni quanto si rifà (ogni mese, due, tre, quattro o sei mesi, ogni anno, due, tre o cinque anni): la prossima volta si conta dalla data. Il tipo propone la sua (la disinfestazione ogni mese, l'analisi e la manutenzione ogni anno), che si può cambiare.
- **Foto e PDF**: le foto si rimpiccioliscono (lato lungo 2000 punti, JPEG) e stanno, con i PDF fino a 10 MB, nella tabella `file` dell'archivio del dispositivo (IndexedDB), fuori dalla memoria e dalla sincronizzazione dei dati, e vanno nel backup completo, che li rimette al ripristino. Con i dispositivi del bar e lo script dalla versione 5 passano dal Drive del bar: gli altri dispositivi li scaricano quando si apre il documento (vedi «Dispositivi del bar»); senza, si vedono sul dispositivo dove si aggiungono e sugli altri la miniatura dice che non c'è. I file che nessun documento usa più si tolgono il giorno dopo. Su claude.ai sono allegati della pagina.
- **Avvisi**: in Oggi, «Documenti HACCP da rinnovare» con quelli scaduti e in scadenza (30 giorni prima per attestati, analisi, autorizzazioni e manuale, 14 per le manutenzioni, 7 per la disinfestazione), ognuno con «Rinnova».
- **Rinnovo**: il modulo nuovo parte dal documento vecchio (tipo, titolo, persona, ente, ogni quanto) con la data di oggi; salvato, il vecchio resta nello storico (in fondo alla pagina) e non avvisa più. Eliminando il nuovo, il vecchio torna a contare.
- **Per i controlli**: «Elenco in PDF» con i documenti in uso divisi per tipo, data, scadenza e stato; la scheda di ogni documento mostra le foto grandi e apre i PDF.
- **L'assistente** legge i documenti e le scadenze (`documenti_haccp`) e apre la pagina.

## Codice dei lotti

In Impostazioni → Codice dei lotti si sceglie come si chiamano i lotti di produzione. Di partenza è il codice di sempre: sigla del prodotto, giorno-mese-anno e numero del giorno (`BIS-241126-1`). Si può scegliere:

- **Lettere all'inizio**: fisse per tutti i lotti, per esempio `L` (fino a 6 lettere o cifre).
- **Sigla del prodotto**: sì o no. La sigla si sceglie nella scheda tecnica (di partenza sono le prime tre lettere del nome). Con la sigla ogni prodotto ha la sua numerazione; senza, i lotti di tutti i prodotti si contano insieme.
- **Numerazione**:
  - data e numero del giorno: `241126-1`;
  - giorno dell'anno (data giuliana) e numero del giorno: `26328-1`;
  - anno e numero, che riparte ogni anno: `26-1`;
  - numero progressivo, che non riparte mai: `1`, `2`, `3`…
- **Cifre del numero**: senza zeri davanti o da 2 a 5 cifre (`0001`).
- **Separatore**: trattino, barra, punto o niente.
- **Parti da**, con anno e numero o con il progressivo: per continuare una numerazione tenuta prima a mano. Con l'anno vale solo per l'anno in cui si scrive; dall'anno dopo si riparte da 1.

Un riquadro mostra il prossimo codice dell'ultimo prodotto fatto e cambia mentre si sceglie, prima di salvare. Le scelte valgono per i lotti nuovi: quelli già registrati tengono il loro codice. Il numero va avanti dal più alto già usato con lo stesso inizio, quindi non si ripete e non riprende i numeri dei lotti eliminati.

## Pensata per l'uso al banco

- Il pulsante **+** in basso a destra, accanto alla barra sospesa delle sezioni, apre le registrazioni rapide: produzione, acquisto, scarico, scheda, articolo e fornitore. Con il registro HACCP attivo le sezioni sono cinque: la barra prende tutta la larghezza e il + sale sopra, a destra.
- **Una ricerca sola, nella lente in alto** (o con il tasto `/` sul computer). Le pagine non hanno più campi di ricerca propri, così si cerca sempre nello stesso posto; il Banco tiene la sua, perché fa parte dello scontrino. La lente si apre a tutta altezza con il campo in cima, così sul telefono la tastiera non lo copre. Dentro:
  - si sceglie **cosa cercare**: Tutto, Lotti prodotti, Lotti acquistati, Documenti (e il tipo: fatture, DDT, scontrini, ordini, inventario), Articoli (e la categoria), Schede, Fornitori; per i lotti anche se hanno ancora giacenza o sono finiti;
  - il **Periodo** («dal» e «al», o una scelta rapida: ultimi 7 giorni, questo mese, mese scorso, quest'anno) vale per i lotti, con la data di produzione o del documento, e per i documenti; basta anche una data sola, e le date invertite si raddrizzano;
  - si può **cercare senza scrivere**: scelto «Lotti prodotti» e il periodo dal 10 al 25 agosto, esce l'elenco intero, estremi compresi;
  - si cerca per più parole insieme («burro latteria»), senza badare agli accenti, anche per data («21/11») o per mese («agosto»); i lotti acquistati si trovano anche per articolo e fornitore, i documenti anche per articolo e lotto, i lotti prodotti anche per operatore;
  - con «Tutto» i risultati sono divisi per tipo, con quanti sono e «Vedi tutti»; con un tipo solo c'è l'elenco intero, a gruppi di 40, con il conto sopra e per i documenti il totale senza IVA;
  - aperto un risultato, chiudendolo si torna alla ricerca; le scelte restano finché l'app è aperta e riaprendo la lente il testo è già selezionato, pronto da riscrivere.
- **Modificare ed eliminare dalle righe.** Negli elenchi di articoli, schede tecniche, documenti d'acquisto, lotti prodotti e fornitori (e nei risultati della lente) ogni riga ha **⋮** a sinistra: apre le azioni di quella cosa, cioè Modifica, Archivia o Ripristina, Duplica per le schede ed Elimina. Le schede tecniche, che sono riquadri, hanno ⋮ in alto a destra. Sul telefono una riga **trascinata a sinistra** mostra **Modifica** ed **Elimina**; un tocco sulla riga, o altrove, la richiude. Sul computer il tasto destro su una riga apre lo stesso menu. In sola lettura le righe non hanno azioni.
- **Eliminare** chiede sempre conferma. Quello che resta nello storico non si elimina, e l'app dice perché: un articolo che è ingrediente di una scheda o la cui merce è già stata usata o scaricata, una scheda con lotti prodotti o che è ingrediente di un'altra, un documento con lotti usati, un lotto che è ingrediente di altri, un fornitore con documenti. Per articoli e schede propone **Archivia**: spariscono dagli elenchi e restano nello storico; l'avviso ha «Annulla». Un articolo i cui acquisti sono **solo suoi** e la cui merce non è stata toccata (per esempio creato con «Crea e continua» per prova) si elimina insieme a quegli acquisti, e la conferma li nomina.
- Le azioni si fanno direttamente dalle righe: **Smaltisci** su un lotto scaduto (o **Smaltisci tutti** quando sono più di uno), **Riordina** su un articolo sotto scorta (apre l'acquisto già compilato con fornitore e articolo). Quando i prodotti in scadenza sono tanti, «Oggi» ne mostra quattro e raccoglie gli altri in una riga.
- Le operazioni veloci, come segnare un lotto esaurito o smaltire, partono subito e si possono **annullare** dall'avviso in basso. La riga smaltita scivola via e l'elenco si richiude senza salti; sul telefono una vibrazione breve conferma (dove il browser lo permette).
- Le schede si aprono dal basso e si chiudono trascinandole giù, con la X o con il tasto **Indietro** del telefono o del browser. Se un modulo ha modifiche non salvate, Indietro chiede prima conferma.
- Ogni sezione ricorda il punto in cui eri; toccando di nuovo la sezione in cui sei torni in cima. Il passaggio tra le pagine è una dissolvenza breve dello schermo visibile, veloce anche con le pagine lunghe (disattivata se nel telefono è attivo «riduci movimento»).
- Gli elenchi che crescono col tempo, cioè i documenti d'acquisto e i lotti esauriti, mostrano i 40 più recenti e gli altri a gruppi con «Mostra altri». La lente in alto guarda sempre in tutti: così la sezione resta veloce anche dopo anni di fatture.
- Nel pulsante **+**, «Produci di nuovo» propone le produzioni più frequenti delle ultime sei settimane: un tocco apre il modulo già compilato con la quantità fatta più spesso. Nella produzione c'è il contapezzi e l'anteprima del codice lotto.
- Nel modulo dell'**articolo** c'è **Una confezione contiene**: quanto e in che unità (kg, g, litri, ml o pezzi), per esempio 3 kg, 500 g o 750 ml. Il magazzino conta in kg, litri o pezzi: una confezione in grammi tiene il magazzino in kg, una in ml lo tiene in litri. Si legge dall'etichetta con Claude; dalla fattura, se la descrizione dice il formato («RICOTTA 1,5KG»), l'articolo nuovo nasce con la confezione da 1,5 kg. Nella scheda dell'articolo si vede «confezione da 3 kg».
- Creando un **articolo nuovo** (dal Magazzino, dal + o dal Banco) si scrivono subito le **Confezioni comprate**, e accanto c'è il totale (4 da 500 g = 2 kg): con «Crea e continua» si apre l'acquisto già compilato con articolo, quantità e fornitore abituale, e restano da aggiungere prezzo, lotto e scadenza. Dentro un acquisto o una fattura la quantità si scrive nella riga.
- Le date dei moduli hanno le scelte rapide **Oggi** e **Ieri**. Nei documenti d'acquisto i fornitori usati di recente stanno in cima, il tipo di documento segue l'ultima volta (chi manda il DDT, chi la fattura) e nelle righe compaiono per primi gli articoli che compri di solito da quel fornitore.
- Stile: quello di **Atlas** e della linea Cosmos. Superfici morbide e arrotondate su un fondo con un alone in alto, la barra delle sezioni sospesa in vetro con il + a parte, numeri grandi e leggeri, anelli e piccoli grafici; rosso solo per quello che non va, verde per quello che va. In Impostazioni → Aspetto si scelgono i **colori della linea Cosmos**, ognuno con la sua anteprima: **Caffè** (di serie: fondo espresso e accento crema), **Grafite** (grafite e ambra, come Atlas e la console Cosmos), **Chiaro** (per il banco con tanta luce) e **Automatico** (Caffè o Chiaro come il telefono). La scelta vale per quel dispositivo e si applica prima che la pagina si disegni, quindi aprendo l'app non c'è nessun lampo di un altro colore. Un solo carattere, Geist (lo stesso di Atlas), incluso nell'app: niente caratteri scaricati da Google, funziona anche senza rete. Layout per telefono e barra laterale da computer.

## Installarla sul telefono

Quando l'app è pubblicata su un sito, per esempio con GitHub Pages, si può installare:

- **iPhone (Safari)**: Condividi → Aggiungi alla schermata Home.
- **Android (Chrome)**: menu ⋮ → Installa app.

Si apre a tutto schermo con la sua icona e funziona anche senza rete, grazie a `sw.js`. All'apertura chiede al sito se l'app è cambiata, invece di fidarsi della copia del browser, ma aspetta la rete al massimo 2,5 secondi: con la rete buona un aggiornamento arriva alla prima apertura; con la rete lenta, il Wi-Fi del locale che non porta a Internet o il sito che non risponde, si apre subito la copia salvata e la nuova finisce di scaricarsi intanto. Prima la pagina aspettava la rete senza limite: era la schermata nera all'apertura. Se c'è una versione nuova (scaricata così, o uscita con l'app rimasta in sottofondo sul telefono) compare l'avviso «Aggiorna», che la apre subito anche se intanto la rete si è fermata. `build.py` scrive in `index.html` un'impronta della versione, che l'app confronta con quella del sito.

La copia salvata dell'app è sempre una pagina buona: una risposta sbagliata del sito (un errore, una pagina d'errore che risponde «tutto bene») non la sostituisce, e nemmeno una risposta vecchia arrivata tardi. `/` e `index.html` sono la stessa pagina, salvata una volta sola. Icone, caratteri e librerie si prendono dalla copia salvata e intanto si chiede al sito se sono cambiati. Prima che lo script parta la pagina mostra già lo scheletro dell'app; se l'archivio deve aggiornarsi ma un'altra finestra dell'app lo tiene aperto, l'app lo dice («Aspetto che si chiuda Hestia aperto in un'altra scheda o finestra») invece di restare ferma.

## Dove salva i dati

- **Pagina aperta da claude.ai** (artifact): i dati stanno nell'archivio della pagina e si vedono da ogni dispositivo. Chi ha il permesso di modifica può registrare produzioni e scarichi.
- **File `index.html` aperto da browser o pubblicato** (per esempio con GitHub Pages): i dati stanno sul dispositivo, nel database del browser (IndexedDB, archivio `barista-flow`). Ogni modifica si salva subito, un documento alla volta, anche senza rete. Ogni telefono o computer ha il suo archivio: gli stessi dati su più dispositivi li tiene insieme lo script del bar (vedi «Dispositivi del bar»), altrimenti si portano con il backup.

Fuori da claude.ai:

- **Dal localStorage a IndexedDB.** Le versioni precedenti tenevano tutto nel localStorage (al massimo 5 MB, riscritto per intero a ogni modifica). Alla prima apertura l'app copia i dati in IndexedDB in un colpo solo, li rilegge per controllare che ci siano tutti e solo allora libera il localStorage. Se qualcosa non torna, o il browser non ha IndexedDB, resta sul localStorage come prima.
- **Archivio protetto.** L'app chiede al browser di non cancellare l'archivio quando gli serve spazio (`navigator.storage.persist()`): da sola una volta al mese, a bar registrato, e da Impostazioni → «Archivio su questo dispositivo», dove si vede anche quanti elementi contiene e quanto pesa. Chrome di solito lo concede all'app installata, Firefox lo chiede all'utente.
- **iPhone e iPad.** L'app va usata dalla schermata Home: nel browser i dati di un sito che non si apre per 7 giorni si possono cancellare, l'app sulla schermata Home invece è esclusa da questa regola. L'app sulla schermata Home ha però un archivio separato da quello del browser: quello che si è inserito prima nel browser si porta con il backup. Aperta nel browser, l'app lo dice in Oggi e in Impostazioni. Anche Safari sul Mac cancella dopo 7 giorni: lì l'app consiglia Chrome o Edge, oppure di aprirla almeno una volta alla settimana.
- **Quando qualcosa va storto.** Se lo spazio sul dispositivo finisce, la modifica che non si è potuta salvare non resta a video e in alto compare «Spazio finito». Se l'archivio non si apre, l'app lo dice, non lascia inserire dati che andrebbero persi e propone «Riprova». Due schede aperte nello stesso browser si passano le modifiche.

Il backup JSON contiene tutto e si reimporta da Impostazioni. È anche il formato con cui spostare i dati su un database condiviso.

## Struttura

```
index.html            l'app completa in un solo file (generato da build.py)
build.py              unisce src/ e il carattere in index.html, con dentro lo script del bar da copiare
registro_pronto.py    mette nell'app il registro HACCP preparato per un bar, cifrato con il nome del bar
src/
  shell.html          struttura della pagina
  style.css           stile di Atlas, con i colori della linea Cosmos
  core.js             dati e archivio sul dispositivo (IndexedDB), calcolo di lotti, giacenze, costi, allergeni, prezzi
  views.js            pagine: Oggi, Produzione, Schede, Magazzino, Acquisti, Prezzi, Impostazioni (indice e sezioni)
  details.js          dettagli: lotto, lotto del fornitore, articolo, scheda, documento, storico prezzi con grafico
  forms.js            moduli: articolo, fornitore, documento d'acquisto, scheda tecnica, produzione, scarichi
  quick.js            pulsante +, scarico rapido, ricerca unica della lente (tipi, filtri, periodo), installazione sul telefono
  banco.js            Banco: tasti dei prodotti in vendita, scontrino interno, Invio, scontrini di oggi
  fatture.js          lettura delle fatture XML (anche .p7m e .zip) e PDF, abbinamento agli articoli
  posta.js            script del bar: collegamento allo script di Google, fatture dalla posta, altri dispositivi
  qr.js               codice QR in SVG (per «Collega un altro dispositivo»)
  notifiche.js        notifiche sul telefono: iscrizione, ora e temi, riepilogo di scadenze e scorte per lo script
  sincro.js           dispositivi del bar: modifiche mandate e ricevute attraverso lo script, primo collegamento, codici di lotto doppi
  claude.js           attivazione del servizio e lettura con Claude: foto rimpicciolite, lotto e scadenza nelle righe d'acquisto, articolo nuovo dalla foto
  servizio.js         attivazione obbligatoria dopo la prova e abbonamento: stato chiesto al ponte, promemoria e avvisi, limiti e sola lettura
  haccp.js            registro HACCP: temperature e pulizie di ogni giorno, registro del mese, PDF come le schede di carta
  dochaccp.js         documenti HACCP: attestati, analisi, disinfestazione, manutenzioni con le scadenze, foto e PDF sul dispositivo e nel Drive del bar, elenco in PDF
  primanota.js        Prima nota: incassi del giorno (a mano o dalla foto della chiusura), spese, il mese senza IVA, l'Excel per il commercialista
  excel.js            file Excel (.xlsx) senza librerie: fogli con date, euro, filtri, formule e intestazione ferma
  registri-pronti.json  i registri HACCP preparati per i bar, cifrati (li scrive registro_pronto.py)
  pdf.js              PDF senza librerie (A4, Helvetica, tabelle su più pagine) e scheda di produzione del lotto
  esempi.js           bar di esempio (simulazione con date riferite a oggi), prova e registrazione del bar
  main.js             azioni, esportazioni, avvio e collegamento all'archivio
manifest.webmanifest  nome, colori e icone per installare l'app
sw.js                 funzionamento senza rete e notifiche
icone/                icona dell'app (SVG e PNG)
fonts/                Geist (WOFF2 variabile, lo stesso di Atlas) e la sua licenza OFL
vendor/pdfjs/         pdf.js di Mozilla, per estrarre il testo dai PDF (licenza Apache 2.0)
vendor/espeak/        espeak-ng in WebAssembly con i dati dell'italiano, per i fonemi delle voci (GPL-3.0; LEGGIMI.md dice
                      da quali sorgenti e come si rifà)
tools/espeak-wasm/    come si costruisce: costruisci.sh, il ponte ponte.c, riferimento.py per i fonemi di riferimento dei test
apps-script/          lo script del bar (fatture-dalla-posta.gs): allegati delle mail con le fatture, notifiche sul telefono,
                      dispositivi del bar e copia di ogni notte nel Drive. Il ponte del servizio e la sua console stanno in
                      console Cosmos (repository Barista-administration-)
test/                 prove automatiche nel browser
  dati-test.json      dati fissi su cui girano le prove (creati da genera_dati_test.py)
  archivio.py         legge e scrive l'archivio dell'app (IndexedDB) per le prove fuori da claude.ai, e semina il servizio attivo con un ponte finto
  test_archivio.py    prova l'archivio sul dispositivo: passaggio dal localStorage, schede, spazio finito, protezione, iPhone
  check_sincro_gs.js  prova la sincronizzazione nello script: registro a pezzi, l'ultima modifica che vince, notte, copie, Drive
  test_sincro.py      prova i dispositivi del bar nel browser: telefono, computer e tablet sullo script vero
  check_qr.py         prova il codice QR dell'app: si legge con due lettori di OpenCV, versioni, maschere, livelli
  test_collega.py     prova «Collega un altro dispositivo»: QR letto davvero, link, telefono, iPhone, link sbagliati
  check_esempi.js     controlla la coerenza dei dati di esempio
  check_posta_gs.js   prova lo script di Google: casella Gmail finta, crittografia contro Node e le RFC
  test_servizio.py    prova attivazione e abbonamento nell'app del bar: da attivare, promemoria, avvisi, limitato, sola lettura, senza rete
  test_haccp.py       prova il registro HACCP: registro preparato, import e sostituzione, a mano, sezione nella barra, conferme, NC, correzioni, PDF con copertina
  test_dochaccp.py    prova i documenti HACCP: Oggi, rinnovo, foto e PDF sul dispositivo, storico, elenco in PDF, backup con i file, assistente
  test_dochaccp_drive.py  prova le foto dei documenti fra due dispositivi, dal Drive del bar, e lo spazio di Google
  test_ordini_pdf.py  prova i PDF che non sono fatture: ordini, conferme d'ordine e preventivi riconosciuti dall'app e da Claude, «È una fattura», dalla posta, l'ordine importato come ordine
  test_script_agg.py  prova lo script del bar che si aggiorna da solo: l'app che lo chiede, lo script che scarica la nuova, i permessi nuovi (a mano); copiato a mano ma non pubblicato, il controllo che lo vede, copiato da GitHub
  test_zip.py         prova gli zip: zip dentro zip, cartelle, .p7m, PDF, DDT in XML, ricevute dello SDI, protetti, compressi in modo raro, ZIP64, autoestraenti, «a flusso», rovinati, dalla posta
  fatture_prova.py    fatture elettroniche e buste firmate di prova, per le prove che leggono le fatture
  test_anagrafica.py  prova l'anagrafica del bar al ponte: campi nuovi nella registrazione e in Impostazioni, invio, rinvio solo se cambia, ponte vecchio
  test_avvio.py       prova l'apertura con la rete che non va: rete ferma, lenta, sito in errore o con una pagina d'errore, senza rete, «Aggiorna», archivio aperto altrove
  test_primanota.py   prova la Prima nota: incasso di ieri, foto della chiusura, a mano, chiusura, conti del mese, spese, fattura come spesa, Excel, assistente
  registro-haccp-prova.json  un registro di prova con la struttura di quello vero di un bar (5 schede pulizie, 10 temperature)
  gs_sandbox.js       ambiente Google finto in cui gira lo script
  fake_google.js      Google finto per le prove nel browser: esegue lo script vero e fa da servizio push
```

## Modello dei dati

| Raccolta | Contenuto |
|---|---|
| `fornitori` | ragione sociale, P. IVA, contatti, abbinamenti fra le righe delle sue fatture e gli articoli |
| `articoli` | materie prime, prodotti da rivendere, imballaggi: unità (kg, l, pz), allergeni, tracce («può contenere» dell'etichetta), nome in etichetta, scorta minima; per la rivendita il prezzo di vendita |
| `documenti` | fatture, DDT, scontrini, ordini, inventario iniziale. Ogni riga è un lotto: quantità, importo, lotto del fornitore, scadenza. Con `soloPrezzi` alimenta solo lo storico prezzi. Un ordine (`tipo: 'ordine'`) resta segnato: niente lotti, magazzino né storico prezzi. |
| `ricette` | schede tecniche: ingredienti (articoli o semilavorati), resa, durata, tracce del laboratorio (quelle degli ingredienti si sommano da sole), prezzo |
| `produzioni` | lotti prodotti con i consumi: quale lotto di ogni ingrediente e quanto |
| `movimenti` | vendite, scarti, uso interno, rettifiche (variazione con segno su un lotto); quelle del Banco hanno anche `banco` (lo scontrino) e `prezzo` |
| `haccp` | un giorno del registro di autocontrollo, con la data come codice: `temp` (chi, quando, valori, attrezzature spente, non conformità con cosa si è fatto), `pul` (chi, quando, non conformità), `chiuso`; dopo una correzione `prima` tiene la prima conferma |
| `incassi` | l'incasso di un giorno, con la data come codice: `totale` IVA compresa, `contanti`, `elettronico`, `nonRiscosso`, `reparti` (nome e importo), `aliquote` (aliquota, imponibile, imposta: dalla foto della chiusura), `documenti` (scontrini), `fonte` (`foto`, `mano`, `assistente`), `note`; oppure `chiuso: true` per un giorno di chiusura |
| `spese` | spese generali e altre entrate della Prima nota: `data`, `verso` (`uscita` o `entrata`), `descrizione`, `categoria` (utenze, telefono, affitto, personale, servizi, manutenzione, attrezzature, banca, tasse, altro), `importo` pagato IVA compresa, `aliquota` oppure, da una fattura elettronica, `imponibile` e `iva`; `pagamento`, `fornitore`, `numero`, `fe` (la chiave della fattura, per non registrarla due volte) |
| `dochaccp` | i documenti HACCP: `categoria` (attestato, analisi, disinfestazione, manutenzione, autorizzazione, manuale, altro), `titolo`, `persona` (per gli attestati), `ente`, `data`, `scadenza` oppure `mesi` (ogni quanto si rifà), `file` (id, nome, tipo, byte dei file nella tabella `file` del dispositivo; `pagina` per gli allegati di claude.ai), `note`, `sostituito` (il documento che lo ha rinnovato) |
| `impostazioni` | nome, ragione sociale, indirizzo, partita IVA, referente, telefono ed email del bar, data di registrazione, giorni di preavviso, IVA, soglia dei rincari, scarico delle vendite (`scaricoVendite`: falso con «Solo scadenze»), codice dei lotti (`lotti`: lettere, sigla, numerazione, cifre, separatore, «Parti da» e il suo anno); nel documento `posta` il collegamento alla casella (URL dello script, chiave, mail già viste, fatture arrivate da importare) e le notifiche di questo dispositivo (ora, temi, ultimo riepilogo mandato); nel documento `claude` il collegamento al ponte (indirizzo, codice del bar, foto rimaste nel mese); nel documento `haccp` il registro di autocontrollo (intestazione, voci delle pulizie e delle temperature, persone, giorno da cui parte) |

Gli elementi dei dati di esempio, e quelli inseriti durante la prova, hanno `esempio: true`.

Nell'archivio del dispositivo (IndexedDB) ci sono due tabelle: `dati`, con gli elementi qui sopra (chiave `[raccolta, id]`) e in `_meta` il segno del passaggio dal localStorage e lo stato della sincronizzazione di questo dispositivo; `sinc`, che per ogni elemento dice quando è cambiato (con l'ora dello script), su quale dispositivo, e se è ancora da mandare.

Fuori dall'archivio, nel localStorage: l'ultima risposta del ponte sull'abbonamento (`bf-servizio`), gli avvisi già chiusi (`bf-avvisi-letti`), il segno che l'archivio è passato in IndexedDB (`bf-archivio`) e il mese in cui l'app ha chiesto l'ultima volta di proteggerlo (`bf-protezione`).

Le giacenze non vengono salvate ma calcolate: quantità caricata, meno i consumi delle produzioni, più i movimenti.

## Sviluppo

Si modifica `src/` e poi si rigenera l'app:

```
python3 build.py
```

Le prove usano Python con Playwright e Google Chrome:

```
node test/check_esempi.js
python3 test/genera_dati_test.py
python3 test/test_app.py
python3 test/test_modes.py
python3 test/test_archivio.py
python3 test/test_prezzi.py
python3 test/test_comodita.py
python3 test/test_uso.py
python3 test/test_banco.py
python3 test/test_anno.py
python3 test/test_tema.py
python3 test/test_scadenze.py
python3 test/test_lotti.py
python3 test/test_pdf.py
python3 test/test_cerca.py
python3 test/test_esempi.py
python3 test/test_fatture.py
python3 test/test_incrocio.py
python3 test/test_fatture_pdf.py
node test/check_posta_gs.js
python3 test/test_posta.py
python3 test/test_notifiche.py
node test/check_sincro_gs.js
python3 test/test_sincro.py
python3 test/check_qr.py
python3 test/test_collega.py
python3 test/test_claude.py
python3 test/test_servizio.py
python3 test/test_haccp.py
python3 test/test_primanota.py
python3 test/test_dochaccp.py
python3 test/test_dochaccp_drive.py
python3 test/test_ordini_pdf.py
python3 test/test_script_agg.py
python3 test/test_zip.py
python3 test/test_avvio.py
python3 test/test_anagrafica.py
```

Fuori da claude.ai un bar registrato senza attivazione va in sola lettura: le prove che non parlano del servizio lo seminano già attivo (`ATTIVO` in `test/archivio.py`) e rispondono al posto del ponte con `ponte_attivo()`, che dice «attivo» (o quello che la prova sceglie, come la sospensione in `test_haccp.py`).

`check_sincro_gs.js` prova la sincronizzazione nello script, con un Drive in memoria: il registro delle modifiche a pezzi contigui, le proprie modifiche che non tornano indietro, le risposte a blocchi, l'ultima modifica che vince anche se arriva prima, archivio.json rifatto alle 3 con la copia del giorno nel formato del backup, il registro vecchio e le copie vecchie nel cestino, un dispositivo fermo da troppo, i cancellati tenuti più di un anno, i file spariti dal Drive (epoca nuova) e il Drive pieno; poi le foto e i PDF dei documenti (caricati e scaricati, i doppioni, i tipi e le misure sbagliate, il tetto dei 2 GB, lo spazio di tutto l'account oltre il 90% e, se Google non lo dice, quello del solo Drive, quelli non più usati nel cestino la notte dopo).

`check_aggiorna_gs.js` prova l'aggiornamento a distanza nello script, con GitHub e il Drive finti: la versione nuova scaricata, controllata, tenuta nel Drive con la chiave del bar e da lì eseguita (richieste e controllo ogni 15 minuti) in una funzione a parte; la cache che scade, il file cambiato o nel cestino (risponde la copiata), le versioni non più nuove, con permessi nuovi, che non si compilano o non partono, la pagina che non è lo script, GitHub che non risponde (si scarica dal sito), quella che si rompe rispondendo (tre volte in dieci minuti, poi non si reinstalla) e una copiata a mano più nuova.

`test_sincro.py` prova i dispositivi del bar con lo script vero nel Google finto: il telefono che manda i suoi dati, il computer che si collega con il link e li riceve, le modifiche nei due versi, la stessa cosa cambiata su due dispositivi (vince la più recente, anche fatta senza rete), le cancellazioni, due lotti con lo stesso codice e il codice nuovo all'ultimo, la copia di oggi e quella della notte (che si importa come un backup), i file spariti dal Drive, un dispositivo fermato e ripreso, un tablet con dati suoi che si unisce, lo script di prima.

`check_qr.py` prova il codice QR disegnato dall'app: i QR si leggono con i due lettori di OpenCV per testi da 1 a 520 byte (versioni dalla 1 alla 18, anche con il blocco della versione), con ciascuna delle otto maschere, con i quattro livelli di correzione, con le lettere accentate e anche con 12 moduli rovinati; il link per collegare un dispositivo sta in un QR piccolo.

`test_collega.py` prova «Collega un altro dispositivo» con lo script vero nel Google finto: il computer mostra il QR (letto davvero dallo screenshot) e il link, uguali; il telefono vuoto apre il link, si collega e riceve i dati del bar, e la chiave esce dall'indirizzo; iPhone in Safari copia il link e l'app sulla schermata Home lo incolla in «Collega a un bar già avviato»; il link aperto su un dispositivo già collegato, uno rotto, uno con la chiave sbagliata, uno solo per la posta e il link delle versioni di prima.

`test_archivio.py` prova l'archivio sul dispositivo: il passaggio dal localStorage a IndexedDB (copia ricontrollata, localStorage liberato, un vecchio archivio ricomparso che non si rilegge), due schede aperte insieme, il localStorage quando IndexedDB manca, l'archivio che non si apre (avviso, niente inserimenti, «Riprova»), lo spazio finito (la modifica non salvata non resta a video), la protezione chiesta al browser, gli avvisi per iPhone e per Safari sul Mac.

`test_assistente.py` prova l'assistente con un ponte finto (stesso rinvio di script.google.com, stessi controlli sulla conversazione): dove si apre e quando no (ponte vecchio); le richieste (istruzioni con la data e la guida, strumenti, domanda contata solo al primo giro); gli strumenti che girano nell'app e i risultati che tornano a Claude (fatture di agosto, lotti di un periodo, giacenze, scadenze, prezzi, scheda); il ragionamento di Claude che torna al ponte com'era nei giri di una risposta, non si vede e poi si toglie; i riepiloghi (1,5 kg di biscotti in 94 pezzi con «Apri il modulo» che apre il modulo compilato, acquisto con fornitore e due righe, scarico, articolo con confezione); nomi ambigui o sconosciuti; le righe vere sotto la risposta e «Vedi tutti» nella lente; errori con «Riprova»; troppi giri; Invio e Maiuscolo+Invio; «Nuova conversazione»; il microfono su un telefono che non legge ad alta voce (dettatura nel campo) e senza dettatura del browser (si apre la tastiera).

`test_voce_neurale.py` prova la scelta della voce con file e motore finti: le voci femminili e maschili con peso e crediti, lo scaricamento con l'avanzamento, la voce in uso e la frase di prova, la cache (riaprendo non si riscarica), la risposta a mani libere letta a pezzi con unità, euro, date e sigle a parole, il tocco che la interrompe, la voce del telefono quando quella neurale non parte, la velocità, «Togli». Il suono vero delle voci si prova sul telefono.

`test_espeak.py` prova espeak-ng in WebAssembly (`vendor/espeak`) con la preparazione dei fonemi di `src/neurale.js` e un modello finto: su 145 testi italiani (guida, prodotti del bar, risposte dell'assistente) le frasi di fonemi delle due versioni sono uguali a quelle di espeak compilato sul computer con la procedura di Piper 1.5 (`test/espeak-riferimento.json`), i dittonghi di Paola si uniscono, al modello arrivano gli id giusti (mappa, ^ _ $, una frase per volta) con i parametri della voce e la velocità, ogni voce usa la sua versione, espeak resta nella cache delle voci e parte anche senza rete, e i file del motore di prima si tolgono.

`test_assistente_fatture.py` prova le fatture dalla posta con l'assistente, con il ponte e lo script della posta finti: all'avvio tre fatture scaricate una volta sola e controllate da Claude senza aprirle, Oggi con quelle pronte; `fatture_da_importare` (cosa entrerebbe in magazzino, perché una va aperta), le fatture nella chat da toccare; `importa_fattura` per due fatture con una «Conferma» (fornitori e articoli nuovi, le mail fuori dalla coda), «annulla» che riporta tutto e rimette le mail in coda, una fattura che non si importa da qui e si apre, una che non c'è; `cerca` con i documenti registrati oggi.

`test_assistente_azioni.py` prova l'assistente che gestisce l'app: produzione con i lotti scelti dall'app, «Conferma» che scrive e «Annulla» che riporta com'era; «sì», «no» e «annulla» senza Claude e la nota [App] nella richiesta dopo; un riepilogo superato da una domanda nuova; più proposte nella stessa risposta, anche dipendenti (articolo nuovo e acquisto, due produzioni con la stessa merce, due vendite oltre la giacenza); i dati cambiati nel frattempo; eliminare solo con il tasto rosso, e l'archivio quando non si può; modifiche di articolo, scheda, lotti, documento, fornitore, dati del bar; rettifica, archivio, unione, scheda nuova, inventario; registro HACCP (pulizie, temperature fuori limite con la nota, chi firma, giorno chiuso); apri e scarica; i pulsanti del riepilogo spenti finché Claude non ha finito di rispondere; a mani libere (ascolta, manda da solo, legge, «sì», un tocco su Conferma o Lascia stare mentre legge o ascolta, interrompere, riascolto a tocco, «basta», «Fine»); la chat Aiuto dei bar senza l'assistente nel piano.

`test_azioni.py` prova le azioni delle righe: ⋮ su ogni riga di Magazzino, Acquisti, Fornitori, Produzione, delle schede e dei risultati della lente; i menu di ogni tipo; eliminare quello che resta nello storico (si dice perché, si propone l'archivio, «Annulla» lo riporta); un articolo eliminato con il suo acquisto; la riga trascinata col dito (corto torna a posto, a destra e in verticale niente, aperta mostra Modifica ed Elimina, un tocco la richiude senza aprirla); eliminare da un dettaglio lo chiude, eliminare un lotto dalla sua scheda la lascia aperta; dalla lente il risultato sparisce e il campo resta; tasto destro e tastiera sul computer; Aiuto nelle Impostazioni con il contatto della console; niente azioni in sola lettura.

`test_cerca.py` prova la ricerca unica nella lente: nessuna ricerca rimasta nelle pagine (tranne il Banco), il foglio a tutta altezza con il campo in cima e già attivo, i gruppi di «Tutto» con i conteggi e «Vedi tutti», più parole insieme, accenti, date e mesi, un tipo solo senza scrivere, il periodo dal 10 al 25 agosto con gli estremi compresi, lo stato dei lotti, il tipo di documento con il totale, le categorie degli articoli, schede e fornitori, le scelte rapide, una data sola, le date invertite, il ritorno dal dettaglio, le scelte che restano con il testo selezionato, Invio che chiude la tastiera e il tasto `/` sul computer. `test_pdf.py` prova la scheda di produzione in PDF: si crea solo quando la si chiede e non entra nei dati, è un PDF valido (con `qpdf` e `pypdf`) con intestazione, date, quantità, operatore, allergeni e ingredienti con i lotti anche dei semilavorati; una produzione lunga va su più pagine con l'intestazione ripetuta; parentesi, virgolette, accenti e barre rovesciate escono giusti; funziona in sola lettura; fuori da claude.ai si scarica sul computer e su iPhone passa dal foglio di condivisione. `test_lotti.py` prova il codice dei lotti: di partenza quello di sempre, l'anteprima che segue le scelte prima di salvare, lettere fisse e progressivo con «Parti da», separatori e cifre, la numerazione per prodotto con la sigla e per tutti senza, l'anno nuovo che riparte da 1, la data giuliana e la sola lettura. `test_scadenze.py` prova «Solo scadenze»: Banco spento, lotti di produzione in vetrina e poi in archivio, semilavorati e materie prime da smaltire come sempre, rivendita solo negli acquisti, e il ritorno allo scarico al Banco. `test_tema.py` prova il tema in Impostazioni: automatico, chiaro e scuro, la barra del browser e il ritorno senza lampi. `test_anno.py` carica un anno di lavoro (più di 500 documenti) e controlla che Acquisti e Produzione restino leggere, che la ricerca trovi anche i documenti più vecchi e che il passaggio tra le pagine fotografi solo lo schermo. `test_banco.py` prova il Banco: tasti, quantità, Invio per lotti (prima quelli che scadono prima), annullare, scontrini di oggi, tastiera, prezzo della rivendita, sola lettura e riapertura sul Banco. `test_uso.py` prova «Oggi» per urgenza con i filtri, Smaltisci tutti con un solo Annulla, il tasto Indietro sui fogli e sui moduli modificati, «Produci di nuovo», Oggi e Ieri, le abitudini dei fornitori, la memoria dello scorrimento e il movimento ridotto. `test_incrocio.py` segue la farina dai DDT alle fatture: un DDT registrato a mano con lotto e scadenza, la fattura differita che lo cita (sacchi convertiti in kg, prezzi completati, niente doppio carico, abbinamento ricordato), la fattura successiva già pronta, la fattura nel dettaglio del lotto, nella produzione e nel PDF; poi le fatture con un DDT mancante: merce di un altro articolo, stesso articolo diviso fra due DDT con la riga che si aggiorna mentre si scrive, e la scelta di lasciare la merce solo nello storico prezzi. `test_fatture_pdf.py` crea fatture PDF di prova con impaginazioni diverse (foglio di stile dell'Agenzia, gestionali dei fornitori, testo a larghezza fissa, due pagine, tabelle fitte, scansioni, PDF protetti) e serve l'app da un piccolo server locale. Servono anche `reportlab` e `pypdf`. `test_posta.py` sostituisce lo script di Google con un piccolo server che dà le stesse risposte, da un indirizzo diverso da quello dell'app. `test_notifiche.py` fa girare lo script vero in `fake_google.js`: il browser si iscrive, lo script firma e cifra le notifiche, il «telefono» le decifra e il service worker dell'app le mostra. `test_servizio.py` sostituisce il ponte con un piccolo server e prova l'abbonamento nell'app del bar: la domanda all'avvio con la versione, gli avvisi chiusi con la X che non tornano, promemoria e prova gratuita, ritardo con le date, una lettura che risponde «limitato» e l'app che si aggiorna, limitato (niente lettura né posta, il resto sì), niente «Scollega» e il codice rimesso che non toglie il limite, «Controlla di nuovo», un modulo aperto prima della sospensione, sola lettura con backup, Banco e notifiche che continuano, ponte che non risponde, scelte a mano, codice cambiato e bar eliminato. `test_haccp.py` importa il registro di prova e prova, a misura di telefono, le temperature con i valori soliti e le attrezzature spente, le 49 voci delle pulizie tutte C con una NC, il nome di chi conferma che diventa la firma, le note obbligatorie fuori limite, la correzione che tiene la prima conferma, il giorno dimenticato confermato il giorno dopo, il giorno chiuso, il registro del mese, il PDF (pagine, intestazione, titoli, C e NC, temperature, firme, non conformità, colonne nuove), voci, intestazione e persone, e la sola lettura con l'abbonamento sospeso. `test_claude.py` sostituisce il ponte con un piccolo server che risponde e rinvia come script.google.com: il bar registrato e non attivo in sola lettura («Da attivare», l'invito in Oggi, niente + e il messaggio che dice dove attivare, il servizio in rosso nell'indice delle Impostazioni), l'attivazione in Servizio e collegamenti con gli errori e la sola lettura che finisce subito, foto da 4000×3000 mandata a 2000×1500 in JPEG, lotto e scadenza nella riga con la nota, prodotto diverso, dubbi, foto illeggibile, tetto, due foto, righe della fattura importata, «Cambia codice» senza «Scollega» e pagina su claude.ai senza lettura né attivazione.

`test_primanota.py` prova la Prima nota sui dati di esempio al 2 dicembre (come un bar che li usa da un mese), con un ponte finto: «Incasso di ieri» in Oggi; la foto della chiusura (illeggibile, tetto finito, poi letta con i reparti che il bar usa già e le aliquote); l'incasso a mano con il resto, i reparti proposti e i controlli; il giorno che c'è già, il giorno di chiusura dai giorni che mancano; i numeri del mese ricontati nella prova, il grafico, i filtri; spesa, modifica, elimina con Annulla, altra entrata; la fattura di una bolletta registrata come spesa e poi «Già registrata»; il file Excel letto con openpyxl (fogli, formati, filtri, formule) e, se c'è, ricalcolato da LibreOffice; la barra laterale sul computer; il ponte di prima senza foto; l'assistente (`prima_nota`, `registra_incasso`, `registra_spesa`, `elimina`, `apri`).

## Nota sulle etichette

L'elenco ingredienti e gli allergeni vengono costruiti dai dati inseriti negli articoli e nelle schede. Prima di esporli al pubblico vanno sempre controllati.
