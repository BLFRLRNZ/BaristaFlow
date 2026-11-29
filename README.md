# Barista Flow

Web app per gestire banco e laboratorio di un bar: schede tecniche dei prodotti, lotti di produzione con scadenze e fatture degli ingredienti, giacenze di magazzino e analisi dei prezzi d'acquisto. Funziona dal browser, sul telefono come sul computer.

## Cosa fa

- **Schede tecniche**: ricetta e grammature, resa, durata, conservazione, procedimento e prezzo di vendita. I 14 allergeni si calcolano dagli ingredienti. L'elenco ingredienti per il cartello è in ordine di peso, con gli allergeni in maiuscolo. Costo e food cost si calcolano dalle fatture. Un semilavorato (per esempio la crema pasticcera) si può usare come ingrediente di altre schede.
- **Produzione a lotti**: da ogni scheda si registra un lotto, con codice tipo `BIS-241126-1` (come si scrive il codice si sceglie in Impostazioni). L'app propone per primi i lotti di ingredienti che scadono prima e scarta quelli scaduti. La scadenza del lotto si calcola dalla durata della scheda.
- **Tracciabilità nei due sensi**: dal lotto prodotto risali a ogni ingrediente, con lotto del fornitore, scadenza e fattura o DDT (anche la foto o il PDF allegato). Da un lotto del fornitore vedi in quali prodotti è finito, utile in caso di richiamo.
- **Banco, lo scontrino interno**: i prodotti in vendita a tasti grandi. Si toccano quelli venduti, si preme Invio e il magazzino si aggiorna subito (dettagli più sotto).
- **Magazzino**: giacenze lotto per lotto di materie prime, prodotti da rivendere, imballaggi e prodotti propri. Si registrano vendite, scarti, uso interno e rettifiche d'inventario, e si impostano le scorte minime.
- **Prezzi d'acquisto**: storico del prezzo al kg, al litro o al pezzo per ogni prodotto, con grafico e confronto fra fornitori. Mostra quanto si è speso in più nel periodo, quali prodotti sono rincarati o calati e quanto è cambiato il costo delle schede. In «Oggi» compare un avviso per i rincari recenti.
- **Pagina «Oggi»**: le cose da fare divise per urgenza (da smaltire, scade oggi, fatture da importare, prossimi giorni, da ordinare, prezzi in aumento). I riquadri in alto filtrano l'elenco.
- **Esportazioni**: scheda tecnica stampabile, scheda di produzione di un lotto in PDF (quando la chiedi), libro ingredienti, giacenze e storico prezzi in CSV, backup completo in JSON.

## Primo avvio: dati di esempio e registrazione del bar

Al primo avvio l'app propone due strade:

- **Esplora con i dati di esempio**: riempie tutte le sezioni con un bar già avviato. Ci sono 9 fornitori, 34 articoli e 10 schede tecniche, comprese crema pasticcera e pasta frolla usate come semilavorati. Poi quattro settimane di consegne, produzioni, vendite, scarti e inventari, e diciotto mesi di fatture per i grafici dei prezzi, con burro, caffè e nocciole che rincarano, e zucchero e cacao che negli ultimi mesi calano. Le date sono sempre riferite al giorno in cui si caricano: in «Oggi» ci sono un lotto scaduto da smaltire, prodotti in scadenza, due articoli da riordinare e tre rincari recenti.
- **Registra il tuo bar**: nome, indirizzo e partita IVA, che compaiono in alto nell'app e sulle schede tecniche e sui documenti dei lotti scaricati o stampati.

Durante la prova si può fare tutto liberamente. Anche quello che si inserisce viene segnato come prova. Quando si registra il bar, i dati di esempio e le prove vengono cancellati e si parte da zero, con una lista di **primi passi**: fornitori, inventario iniziale, prima scheda, prima produzione. Da Impostazioni si possono anche riportare gli esempi alla data di oggi.

Gli esempi si generano in `src/esempi.js` con una simulazione giorno per giorno. Gli acquisti seguono i consumi, si usano prima i lotti che scadono prima e quello che scade si smaltisce: così giacenze, lotti e fatture tornano sempre. `test/check_esempi.js` lo verifica su date diverse.

## Fatture dei fornitori: XML e PDF

In Acquisti, o dal pulsante **+**, «Importa fatture» legge le fatture dei fornitori. Accetta l'XML della fattura elettronica (`.xml`, firmato `.p7m` o tanti insieme in uno `.zip`) oppure il PDF. Gli XML si scaricano dal portale Fatture e Corrispettivi dell'Agenzia delle Entrate o dal gestionale del commercialista; i PDF sono quelli che i fornitori mandano per mail. Tutto si legge nel browser, sul telefono: i file non vengono mandati da nessuna parte.

- Il fornitore si riconosce dalla partita IVA o dal nome; se manca, si crea con partita IVA, sede ed email.
- La prima volta si abbina ogni riga a un articolo, con la conversione proposta dalla descrizione (per esempio «CT 24» diventa 24 pezzi, «6X0,5LT» 3 litri). Le righe che non sono merce, come trasporto e cauzioni, si saltano. Da quel momento le fatture di quel fornitore risultano «Pronte» e si importano con un tocco.
- Se la fattura riporta lotto e scadenza, vengono letti; altrimenti si aggiungono a mano.
- Una fattura differita sui DDT già registrati non carica di nuovo la merce: completa i prezzi dei DDT e li collega alla fattura. Da quel momento la fattura compare accanto al DDT nel dettaglio del lotto e nella scheda di produzione in PDF.
- Se la fattura cita più DDT e nell'app ne manca qualcuno, resta «Da controllare» e dice quale manca. All'importazione completa i prezzi dei DDT registrati e carica solo la merce che quei DDT non coprono, articolo per articolo: riga per riga si vede cosa è «Già in magazzino con i DDT» e cosa è «Da caricare», con lotto e scadenza. Chi quella merce l'ha già caricata in un altro modo toglie la spunta e la lascia solo nello storico prezzi.
- Le note di credito, i file di ricevute e i metadati del Sistema di Interscambio vengono saltati, e le fatture già importate vengono riconosciute.

### Fatture in PDF

L'XML contiene i dati esatti della fattura; il PDF è un'impaginazione da cui i dati vanno ricostruiti. Il testo si estrae con [pdf.js](https://mozilla.github.io/pdf.js/) di Mozilla (in `vendor/pdfjs/`, licenza Apache 2.0), che si carica solo quando serve. Poi `src/fatture.js` ricompone righe e colonne dalla posizione delle parole:

- fornitore e partita IVA dalla carta intestata, numero e data, imponibile e totale, i DDT citati;
- le righe dalle intestazioni di colonna (Descrizione, Quantità, Prezzo, Importo, anche scritte attaccate) oppure, se non ci sono, dalle righe in cui quantità × prezzo = importo;
- fatture su più pagine, con o senza intestazioni ripetute e righe di riporto, lotto e scadenza scritti sotto la riga, sconti, righe che non sono merce come il trasporto.

Ogni riga si verifica con quantità × prezzo, e la somma delle righe con l'imponibile. Quando i conti tornano e fornitore e articoli sono già abbinati, anche il PDF risulta «Pronto» e si importa con un tocco; altrimenti resta «Da controllare», con numero, data, quantità e importi modificabili e il testo letto dal PDF consultabile. Le scansioni e le foto non contengono testo e non si leggono; i PDF protetti da password, le note di credito e i DDT vengono riconosciuti e non si caricano.

Il lettore di PDF è un modulo JavaScript: funziona se l'app è servita da un indirizzo web (GitHub Pages, o `python3 -m http.server` in locale), non aprendo `index.html` come file.

### Fatture dalla posta

Le fatture che arrivano per mail possono comparire da sole in «Importa fatture», senza scaricarle e caricarle a mano. Serve una casella Gmail, meglio se usata solo per le fatture, in cui arrivino le copie con il file allegato (XML, P7M, ZIP o PDF): dal servizio dove il bar riceve le fatture si attiva l'invio di una copia a quell'indirizzo.

Fa da ponte `apps-script/fatture-dalla-posta.gs`, un piccolo script di Google Apps Script, gratuito, che gira nell'account Google della casella. Legge solo gli allegati delle mail che corrispondono alla ricerca impostata nello script (di base tutte quelle con allegati) e li passa all'app. Si installa da Impostazioni → Fatture dalla posta, che guida passo per passo e copia lo script con la chiave del collegamento già scritta:

1. con l'account della casella si crea un progetto su script.google.com e si incolla lo script;
2. si esegue la funzione `prova`, che chiede i permessi (leggere Gmail; usare Google Drive, per i dispositivi del bar e la copia di ogni notte; mandare le notifiche; il controllo ogni 15 minuti);
3. si pubblica come app web (Esegui il deployment → Nuovo deployment → App web; Esegui come: Io; Chi ha accesso: Chiunque) e si incolla nell'app l'URL che finisce con `/exec`.

L'app salva il collegamento sul dispositivo in cui lo fai. Per un secondo dispositivo non si rifà lo script: si collega con il QR o con il link (vedi «Collegare un altro dispositivo» qui sotto). Il collegamento e le fatture arrivate restano di ogni dispositivo, anche con i dispositivi del bar sincronizzati: una fattura importata su uno, sugli altri risulta «Già importata».

### Collegare un altro dispositivo: con il QR o con il link

In Impostazioni → Fatture dalla posta (e in Dispositivi del bar) c'è «Collega un altro dispositivo», che fa scegliere:

- **Con il QR**: l'altro dispositivo lo inquadra con la fotocamera e apre il link. Dal computer si parte dal QR, che il telefono inquadra dallo schermo.
- **Con il link**: si copia o si condivide (WhatsApp, mail), e sull'altro dispositivo si apre, oppure si incolla in «Collega a un bar già avviato» (nel benvenuto) o in «Collega la posta». Dal telefono si parte dal link.

Il link apre Barista Flow con `#collega=` seguito dall'indirizzo dello script e dalla chiave: stanno dopo il `#`, che il browser non manda a nessun sito, e l'app li toglie subito dall'indirizzo e dalla cronologia. Aperto il link, l'app prova lo script, mostra la casella del bar e chiede «Collega»; se il dispositivo che l'ha dato sincronizza i dati, il nuovo riceve anche i dati del bar (vuoto: li prende; con dati suoi: chiede se unirli). Un dispositivo già collegato allo stesso script lo dice e basta.

Su iPhone il QR e i link si aprono in Safari, che ha un archivio diverso da quello dell'app sulla schermata Home: lì Barista Flow propone «Copia il link», da incollare nell'app sulla schermata Home in «Collega a un bar già avviato» (o «Collega qui in Safari», sconsigliato). Il link contiene la chiave: apre le fatture e, con la sincronizzazione, tutti i dati del bar, quindi va mandato solo a sé stessi. Il link delle versioni di prima (l'URL dello script con `?k=`) si può ancora incollare in «Collega la posta».

L'app controlla la casella quando si apre, quando si torna su di essa e ogni 15 minuti mentre è aperta. Le fatture arrivate compaiono in «Oggi» e in Acquisti; «Importa fatture» le scarica e le legge come i file scelti a mano, quindi quelle dei fornitori già abbinati risultano pronte. Se una mail contiene la stessa fattura in XML e in PDF vale l'XML; le fatture che non sono merce, come luce e telefono, si tolgono con «Non importare». Lo script risponde solo a chi conosce l'URL e la chiave.

Il collegamento funziona dall'app pubblicata su un sito, come GitHub Pages; la versione su claude.ai non può chiamare siti esterni.

Per aggiornare uno script già pubblicato: si sostituisce il testo con quello copiato dall'app, poi Esegui il deployment → Gestisci deployment → modifica → Versione: Nuova versione. L'URL resta lo stesso; se Google chiede nuovi permessi si esegue di nuovo `prova`. La versione 4 chiede anche Google Drive, per i dispositivi del bar.

### Notifiche sul telefono

Ogni giorno, all'ora scelta, il telefono riceve una notifica di Barista Flow con i lotti scaduti da smaltire, quelli che scadono oggi o nei prossimi giorni e gli articoli da riordinare, anche con l'app chiusa. Se si vuole, arriva una notifica anche per ogni fattura nella casella. Funzionano con Chrome su Android e, su iPhone e iPad (iOS 16.4 o successivo), con l'app aggiunta alla schermata Home e aperta da lì. Si attivano da Impostazioni → Notifiche sul telefono, dove si sceglie l'ora e si può mandare una notifica di prova.

Le manda lo stesso script di Google, senza servizi di terze parti:

- l'app gli passa un riepilogo (lotti con scadenza nei prossimi 30 giorni o già scaduti, articoli sotto la scorta minima) ogni volta che i dati cambiano;
- lo script controlla ogni 15 minuti e, dall'ora scelta, manda la notifica del giorno una volta sola;
- le notifiche seguono lo standard Web Push: firma VAPID (ES256, con il numero della firma ricavato come nella RFC 6979) e messaggio cifrato per il dispositivo (RFC 8291: ECDH P-256, HKDF, AES-128-GCM), scritti nello script perché Apps Script non li offre. La chiave privata resta nelle proprietà dello script.

Lo script conosce i dati dell'ultima volta che l'app è stata usata: per le scadenze va bene, perché le date si sanno in anticipo; per le scorte vale l'ultimo aggiornamento.

Con «Solo scadenze» (vedi sotto) l'app manda i lotti di produzione a parte: lo script li avvisa il giorno della scadenza e nei giorni prima, poi li lascia stare perché sono in archivio. Serve lo script dalla versione 3; con uno più vecchio l'app chiede di aggiornarlo, e intanto le notifiche non parlano di quei lotti.

### Dispositivi del bar: gli stessi dati su telefono, computer e tablet

Lo stesso script del bar tiene insieme i suoi dispositivi: quello che si registra su uno compare sugli altri, e ogni notte una copia di tutti i dati va nel Google Drive del bar. Non c'è un server di Barista Flow: tutto passa dall'account Google del bar. Serve lo script dalla versione 4, con il permesso di usare Google Drive.

- **Il primo dispositivo** (quello con i dati del bar): Impostazioni → Dispositivi del bar → «Sincronizza questo dispositivo». Manda tutto allo script.
- **Gli altri**: dal primo, «Collega un altro dispositivo» con il QR o con il link; aperto il link, il nuovo si collega allo script e riceve i dati del bar. Un dispositivo vuoto (o con i dati di esempio) li prende; uno che ha già dati suoi chiede se unirli a quelli del bar o usare solo quelli del bar.
- **Come passano le modifiche.** Ogni dispositivo tiene tutti i dati nel suo archivio e lavora anche senza rete. Le modifiche fatte lì si segnano da mandare e partono un attimo dopo il salvataggio; intanto arrivano quelle degli altri. L'app sincronizza all'apertura, tornandoci, quando torna la rete, ogni minuto mentre è aperta e cambiando pagina. Per ogni elemento (un fornitore, un documento, un lotto, un movimento) vince la modifica più recente, con l'ora dello script, anche se arriva dopo perché fatta senza rete; le giacenze si calcolano dai documenti, quindi non si contano mai due volte.
- **Restano sul dispositivo** il collegamento allo script con la sua posta e le notifiche, e i dati di esempio.
- **Codici di lotto doppi.** Due dispositivi che registrano lo stesso prodotto quasi insieme, prima di sentirsi, possono dare lo stesso codice. Oggi lo segnala con «Dai un codice nuovo all'ultimo»: se se ne era già stampata l'etichetta, va ristampata. Per evitarlo, aprendo «Nuova produzione» l'app chiede subito le ultime modifiche.
- **Nel Drive**, nella cartella «Barista Flow»: in «Sincronizzazione» il registro delle modifiche degli ultimi 30 giorni, a pezzi, e `archivio.json` con tutti i dati, rifatto ogni notte; in «Copie» una copia al giorno nel formato del backup dell'app, che si importa da Impostazioni → Importa backup. Restano le copie degli ultimi 30 giorni e la prima di ogni mese per un anno. «Fai una copia adesso» la fa subito.
- **Un dispositivo fermo da più di 30 giorni** riprende tutti i dati da `archivio.json`. Dei cancellati resta il segno per più di un anno, perché un dispositivo fermo a lungo non li faccia ricomparire.
- **Se i file nel Drive spariscono** (per esempio la cartella cancellata), lo script se ne accorge alla prima modifica e riparte da capo: i dispositivi, che hanno tutti i dati, glieli rimandano.
- «Smetti su questo dispositivo» ferma la sincronizzazione lì; riattivandola, partono le modifiche fatte nel frattempo e arrivano quelle degli altri.

## Lettura con Claude: lotto e scadenza dall'etichetta

Nelle righe di un acquisto, sotto «Lotto del fornitore» e «Scadenza», c'è **Leggi l'etichetta**: si fotografa la confezione (fino a tre foto, per esempio fronte e timbro) e Claude scrive lotto e scadenza nella riga. Si controlla e si salva come sempre. C'è anche nelle righe delle fatture importate, dove lotto e scadenza servono.

- Sotto la riga resta una nota con quello che è stato letto, e se la scadenza è «entro» o «preferibilmente entro».
- La nota avvisa quando qualcosa non torna: lotto o scadenza letti con dubbio, foto senza un'etichetta leggibile, etichetta senza timbro, etichetta che sembra di un altro prodotto rispetto all'articolo della riga, poche foto rimaste nel mese.
- Le foto si rimpiccioliscono sul telefono (lato lungo 2000 pixel, JPEG) prima di partire; né l'app né il ponte le conservano.
- Funziona dall'app pubblicata sul sito (GitHub Pages); su claude.ai la pagina non può chiamare servizi esterni.

Si collega da Impostazioni → Lettura con Claude, con due dati che dà chi gestisce il servizio: l'indirizzo del ponte e il codice del bar.

### Il ponte (per chi gestisce il servizio)

Le foto non vanno a Claude direttamente: passano da `apps-script/claude-ponte.gs`, uno script di Google nell'account di chi gestisce il servizio, dentro un foglio Google. Il ponte custodisce la chiave API (i bar non la vedono mai), riconosce ogni bar dal codice, gli conta le foto del mese e chiama Claude (di partenza Haiku 5.5) con una risposta strutturata (JSON Schema): prodotto, marca, codice a barre (con la cifra di controllo verificata), lotto, scadenza e tipo, data di confezionamento, contenuto netto, e per i nuovi articoli ingredienti, allergeni, tracce e conservazione. Date impossibili e codici a barre sbagliati vengono scartati e segnati fra i dubbi.

Si installa una volta dal computer; tutto il resto si fa dalla console:

1. Crea un foglio Google, per esempio «Barista Flow – Claude». Da Estensioni → Apps Script incolla il testo di `apps-script/claude-ponte.gs` al posto di quello che c'è e salva. È un file solo: la pagina della console è già dentro.
2. Nell'editor: Esegui il deployment → Nuovo deployment → App web, Esegui come: Io, Chi ha accesso: Chiunque. La prima volta Google chiede i permessi; se avvisa che l'app non è verificata: Avanzate → Vai a … (è il tuo script). Copia l'URL dell'app web.
3. Apri quell'URL con il tuo account Google, sul telefono o sul computer: è la console del servizio. Ti guida in tre passi: la chiave API, l'indirizzo per i bar (è lo stesso URL) e il primo bar.

La chiave API si crea su platform.claude.com. Se usi i crediti mensili di un piano Max, Ultra o Team, creala nell'organizzazione collegata al piano; conviene metterla in un workspace con un tetto di spesa mensile.

### La console (per chi gestisce il servizio)

Lo stesso indirizzo fa due cose: ai Barista Flow dei bar risponde il ponte, e aperto nel browser con l'account Google che ha pubblicato lo script mostra la console del servizio, fatta per il telefono. Con «Esegui come: Io» Google dice allo script chi apre la pagina solo quando è il proprietario: a chiunque altro l'indirizzo risponde soltanto che il ponte c'è, senza pagina e senza azioni. Sul computer la console si apre anche dal foglio, dal menu **Barista Flow → Apri il pannello**.

- **Clienti**: quanti sono, quanti da seguire e i canoni al mese, poi una riga per bar con lo stato dell'abbonamento; i filtri «Da seguire» e «In regola», e la ricerca con più di sei clienti. Il numero rosso sulla linguetta conta i clienti da seguire. La scheda del cliente ha quattro parti:
  - *Abbonamento*: a che punto è e cosa succede dopo («Dal 12 dicembre si limita da solo»); «Registra un pagamento» con importo, metodo (bonifico, contanti, carta, altro), data e fin dove copre, già proposti per il periodo successivo; il servizio, automatico oppure attivo, limitato o sospeso a mano; piano (mensile, trimestrale, semestrale, annuale), canone, inizio e prova gratuita; i pagamenti registrati, che si possono togliere.
  - *Interventi*: lavori da fatturare a parte (installazione, formazione, assistenza), da «da fatturare» a «fatturato» e «pagato».
  - *Cliente*: codice e indirizzo del servizio da copiare, o il messaggio pronto per WhatsApp; quando l'app del bar si è fatta viva l'ultima volta e con quale versione; i dati per le fatture (ragione sociale, partita IVA, referente, telefono, email, indirizzo) e le note; un nuovo codice se il vecchio è finito in giro (smette subito di valere; foto del mese, letture, pagamenti e interventi passano al nuovo); l'eliminazione.
  - *Claude*: foto del mese rispetto al tetto (la barra diventa ocra oltre l'80% e rossa al tetto), costo stimato, tetto del bar (vuoto = il predefinito) e ultime letture.
- **Incassi**: incassato nel mese e nell'anno, canoni al mese (ogni piano riportato a un mese), margine al mese (i canoni meno il costo di Claude in euro), chi è in ritardo e di quanto, i rinnovi dei prossimi 30 giorni, gli interventi da fatturare, gli incassi mese per mese e gli ultimi pagamenti.
- **Letture**: le ultime 30, oppure solo gli errori con il motivo, e i totali mese per mese (foto, letture, costo). Se i crediti sono finiti o Claude rifiuta la chiave, in alto compare un avviso: in quei casi la lettura si ferma per tutti i bar.
- **Avvisi**: messaggi per l'app dei bar (manutenzione, novità, chiusure), a tutti o a un bar solo, da una data e, se serve, fino a un'altra; quelli importanti si vedono in rosso. Compaiono in cima a Oggi e il bar li chiude con la X. Divisi in corso, programmati e finiti.
- **Impostazioni**: le regole dell'abbonamento (promemoria quanti giorni prima, limitato dopo quanti giorni di ritardo, sola lettura dopo quanti; 0 vuol dire mai) e il tuo contatto, che i bar vedono nei promemoria; l'email di riepilogo; la chiave API, che il ponte prova con Claude prima di salvarla e di cui poi mostra solo le ultime quattro cifre; l'indirizzo per i bar, ripulito da `/u/1/` e dai parametri (quello di prova `/dev` è rifiutato); modello (uno nuovo si prova prima di salvarlo), impegno, foto al mese predefinite, prezzi e cambio euro/dollaro per il costo stimato.

**Email di riepilogo**: se la attivi, ogni mattina all'ora scelta il ponte ti scrive chi è in ritardo, limitato o sospeso, chi lo è diventato oggi, i rinnovi in arrivo, gli interventi da fatturare e se Claude ha smesso di leggere (crediti finiti o chiave rifiutata), con il telefono di ogni bar. Se è tutto in regola non scrive, a meno di chiederlo. Parte dall'account del ponte e arriva all'indirizzo scelto (di partenza il tuo); «Mandami una prova» la manda subito.

### Come va l'abbonamento

È anticipato: ogni pagamento copre fino a una data, e il bar è in regola finché quella data, o la fine della prova gratuita, non è passata. Un cliente nuovo senza pagamenti né prova paga il primo canone il giorno d'inizio. Con le regole di partenza:

| Fase | Quando | Nell'app del bar |
|---|---|---|
| In regola | coperto per più di 7 giorni | niente |
| In scadenza | dai 7 giorni prima fino al giorno in cui va pagato (il primo non coperto) | promemoria giallo in Oggi |
| In ritardo | dal giorno dopo, per 10 giorni | avviso giallo con la data da cui si limita; tutto funziona |
| Limitato | dall'11° giorno di ritardo | avviso rosso; ferme la lettura con Claude e le fatture dalla posta |
| Sospeso | dal 31° giorno di ritardo | sola lettura, con i dati visibili ed esportabili |

Le soglie si cambiano in Impostazioni. Dalla scheda del cliente si sceglie a mano attivo (vale anche in ritardo), limitato o sospeso, e la scelta resta finché non si torna ad automatico. Registrato il pagamento, il bar torna in regola alla prima risposta del ponte: l'app chiede ogni ora, o subito con «Controlla di nuovo».

### L'abbonamento nell'app del bar

All'avvio, ogni ora mentre resta aperta e quando torna in primo piano, il Barista Flow del bar chiede al ponte lo stato dell'abbonamento e gli avvisi, con lo stesso indirizzo e lo stesso codice della lettura con Claude, e manda la sua versione (la console la mostra nella scheda del cliente). Un bar senza lettura con Claude collegata non viene controllato.

- In cima a Oggi: il promemoria o l'avviso con le date, il tuo contatto («Per rinnovare: …») e, se serve, «Controlla di nuovo»; sotto, i tuoi avvisi. In Impostazioni → Lettura con Claude c'è anche quando è stato controllato l'ultima volta.
- **Limitato**: negli acquisti non c'è più «Leggi l'etichetta»; la posta non si controlla e le fatture già arrivate aspettano; il resto funziona.
- **Sospeso**: l'app è in sola lettura, con «Sola lettura» in alto su ogni pagina. Si vede tutto e si esportano backup, giacenze e PDF; non si registra niente, nemmeno al Banco, e un modulo aperto prima non si salva. Le notifiche delle scadenze dei prodotti continuano ad arrivare. Da Impostazioni → Lettura con Claude si ricontrolla o si mette un codice nuovo.
- L'ultima risposta resta nel browser: senza rete, o se il ponte non risponde, vale quella. Scollegare la lettura con Claude non toglie un limite. Con un codice cambiato o un bar eliminato i promemoria spariscono, ma un limite o una sospensione restano finché il bar non mette un codice valido.

È un blocco di cortesia: l'app è una pagina statica e chi sa mettere le mani nel browser può aggirarlo. La lettura con Claude invece la rifiuta il ponte, ai bar limitati e sospesi.

### Il foglio

Il foglio resta l'archivio e si può ancora usare: «Bar» ha una riga per cliente (codice, servizio, foto, dati per le fatture, piano, canone, inizio, prova); «Pagamenti», «Interventi» e «Avvisi» quello che registri dalla console; «Letture» ogni lettura con bar, foto, token e costo stimato, compresi gli errori (chiave, crediti finiti, servizio occupato) con il motivo. Nella colonna «Servizio» si scrive automatico, attivo, limitato o sospeso; «Foto nel mese» e «Ultima lettura» si aggiornano da sole e il conteggio riparte ogni mese. Un foglio «Bar» della versione di prima si aggiorna da solo alla prima apertura della console: il «sì» di «Attivo» diventa automatico, il «no» sospeso. Chiave, impostazioni, foto e costi del mese stanno nelle proprietà dello script. Gli errori dell'API non consumano foto; una risposta di Claude inutilizzabile sì, perché i token sono spesi. Il costo è una stima fatta con i prezzi delle Impostazioni: il saldo dei crediti si vede nella Console di Claude.

Se nel browser usi più account Google, apri la console con quello del ponte, per esempio da una finestra in incognito entrando solo con quell'account. Sul telefono conviene salvarla fra i preferiti del browser.

Per aggiornare il ponte: si sostituisce il testo, poi Esegui il deployment → Gestisci deployment → modifica → Versione: Nuova versione. L'URL resta lo stesso. Google chiede i permessi nuovi quando servono: sapere chi apre la pagina (per la console), mandare email ed eseguire lo script ogni mattina (per il riepilogo). Si concedono come la prima volta.

## Banco: lo scontrino interno

Alla cassa il bar batte solo il reparto, quindi l'app non può sapere cosa è stato venduto. Il Banco serve a questo: dopo lo scontrino fiscale si batte lo scontrino interno in Barista Flow e i prodotti venduti escono dal magazzino, senza dover contare la vetrina a fine giornata.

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

- Il pulsante **+** al centro della barra in basso apre le registrazioni rapide: produzione, acquisto, scarico, scheda, articolo e fornitore. Con il registro HACCP attivo le sezioni sono cinque e il + sta in basso a destra, sopra la barra.
- **Una ricerca sola, nella lente in alto** (o con il tasto `/` sul computer). Le pagine non hanno più campi di ricerca propri, così si cerca sempre nello stesso posto; il Banco tiene la sua, perché fa parte dello scontrino. La lente si apre a tutta altezza con il campo in cima, così sul telefono la tastiera non lo copre. Dentro:
  - si sceglie **cosa cercare**: Tutto, Lotti prodotti, Lotti acquistati, Documenti (e il tipo: fatture, DDT, scontrini, inventario), Articoli (e la categoria), Schede, Fornitori; per i lotti anche se hanno ancora giacenza o sono finiti;
  - il **Periodo** («dal» e «al», o una scelta rapida: ultimi 7 giorni, questo mese, mese scorso, quest'anno) vale per i lotti, con la data di produzione o del documento, e per i documenti; basta anche una data sola, e le date invertite si raddrizzano;
  - si può **cercare senza scrivere**: scelto «Lotti prodotti» e il periodo dal 10 al 25 agosto, esce l'elenco intero, estremi compresi;
  - si cerca per più parole insieme («burro latteria»), senza badare agli accenti, anche per data («21/11») o per mese («agosto»); i lotti acquistati si trovano anche per articolo e fornitore, i documenti anche per articolo e lotto, i lotti prodotti anche per operatore;
  - con «Tutto» i risultati sono divisi per tipo, con quanti sono e «Vedi tutti»; con un tipo solo c'è l'elenco intero, a gruppi di 40, con il conto sopra e per i documenti il totale senza IVA;
  - aperto un risultato, chiudendolo si torna alla ricerca; le scelte restano finché l'app è aperta e riaprendo la lente il testo è già selezionato, pronto da riscrivere.
- Le azioni si fanno direttamente dalle righe: **Smaltisci** su un lotto scaduto (o **Smaltisci tutti** quando sono più di uno), **Riordina** su un articolo sotto scorta (apre l'acquisto già compilato con fornitore e articolo). Quando i prodotti in scadenza sono tanti, «Oggi» ne mostra quattro e raccoglie gli altri in una riga.
- Le operazioni veloci, come segnare un lotto esaurito o smaltire, partono subito e si possono **annullare** dall'avviso in basso. La riga smaltita scivola via e l'elenco si richiude senza salti; sul telefono una vibrazione breve conferma (dove il browser lo permette).
- Le schede si aprono dal basso e si chiudono trascinandole giù, con la X o con il tasto **Indietro** del telefono o del browser. Se un modulo ha modifiche non salvate, Indietro chiede prima conferma.
- Ogni sezione ricorda il punto in cui eri; toccando di nuovo la sezione in cui sei torni in cima. Il passaggio tra le pagine è una dissolvenza breve dello schermo visibile, veloce anche con le pagine lunghe (disattivata se nel telefono è attivo «riduci movimento»).
- Gli elenchi che crescono col tempo, cioè i documenti d'acquisto e i lotti esauriti, mostrano i 40 più recenti e gli altri a gruppi con «Mostra altri». La lente in alto guarda sempre in tutti: così la sezione resta veloce anche dopo anni di fatture.
- Nel pulsante **+**, «Produci di nuovo» propone le produzioni più frequenti delle ultime sei settimane: un tocco apre il modulo già compilato con la quantità fatta più spesso. Nella produzione c'è il contapezzi e l'anteprima del codice lotto.
- Creando un **articolo nuovo** (dal Magazzino, dal + o dal Banco) si può scrivere subito la quantità comprata, per esempio 12,5 kg o 250 g: con «Crea e continua» si apre l'acquisto già compilato con articolo, quantità e fornitore abituale, e restano da aggiungere prezzo, lotto e scadenza. Dentro un acquisto o una fattura la quantità si scrive nella riga.
- Le date dei moduli hanno le scelte rapide **Oggi** e **Ieri**. Nei documenti d'acquisto i fornitori usati di recente stanno in cima, il tipo di documento segue l'ultima volta (chi manda il DDT, chi la fattura) e nelle righe compaiono per primi gli articoli che compri di solito da quel fornitore.
- Stile: verde Alpi (il marmo dei banconi) per azioni e struttura, ottone come filo sottile, superfici di porcellana; la sera diventa verde quasi nero con dettagli champagne, in automatico come il telefono. In Impostazioni → Aspetto si sceglie anche «Chiaro» o «Scuro» fisso: vale per quel dispositivo e si applica prima che la pagina si disegni, quindi aprendo in scuro non c'è nessun lampo chiaro. Un solo carattere, Instrument Sans, incluso nell'app: niente caratteri scaricati da Google, funziona anche senza rete. Layout per telefono e barra laterale da computer.

## Installarla sul telefono

Quando l'app è pubblicata su un sito, per esempio con GitHub Pages, si può installare:

- **iPhone (Safari)**: Condividi → Aggiungi alla schermata Home.
- **Android (Chrome)**: menu ⋮ → Installa app.

Si apre a tutto schermo con la sua icona e funziona anche senza rete, grazie a `sw.js`. Prima prova la rete e chiede sempre al sito se i file sono cambiati, invece di fidarsi della copia del browser: un aggiornamento arriva alla prima apertura. Se l'app è già aperta quando esce una versione nuova (per esempio è rimasta in sottofondo sul telefono), tornandoci compare l'avviso «Aggiorna». `build.py` scrive in `index.html` un'impronta della versione, che l'app confronta con quella del sito.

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
build.py              unisce src/ e il carattere in index.html, e mette la pagina della console dentro claude-ponte.gs
registro_pronto.py    mette nell'app il registro HACCP preparato per un bar, cifrato con il nome del bar
src/
  shell.html          struttura della pagina
  style.css           stile (tema chiaro e scuro)
  core.js             dati e archivio sul dispositivo (IndexedDB), calcolo di lotti, giacenze, costi, allergeni, prezzi
  views.js            pagine: Oggi, Produzione, Schede, Magazzino, Acquisti, Prezzi, Impostazioni
  details.js          dettagli: lotto, lotto del fornitore, articolo, scheda, documento, storico prezzi con grafico
  forms.js            moduli: articolo, fornitore, documento d'acquisto, scheda tecnica, produzione, scarichi
  quick.js            pulsante +, scarico rapido, ricerca unica della lente (tipi, filtri, periodo), installazione sul telefono
  banco.js            Banco: tasti dei prodotti in vendita, scontrino interno, Invio, scontrini di oggi
  fatture.js          lettura delle fatture XML (anche .p7m e .zip) e PDF, abbinamento agli articoli
  posta.js            fatture dalla posta: collegamento allo script di Google, controllo della casella, fatture arrivate
  qr.js               codice QR in SVG (per «Collega un altro dispositivo»)
  notifiche.js        notifiche sul telefono: iscrizione, ora e temi, riepilogo di scadenze e scorte per lo script
  sincro.js           dispositivi del bar: modifiche mandate e ricevute attraverso lo script, primo collegamento, codici di lotto doppi
  claude.js           lettura con Claude: collegamento al ponte, foto rimpicciolite, lotto e scadenza nelle righe d'acquisto
  servizio.js         abbonamento: stato chiesto al ponte, promemoria e avvisi in Oggi, limiti e sola lettura
  haccp.js            registro HACCP: temperature e pulizie di ogni giorno, registro del mese, PDF come le schede di carta
  registri-pronti.json  i registri HACCP preparati per i bar, cifrati (li scrive registro_pronto.py)
  pdf.js              PDF senza librerie (A4, Helvetica, tabelle su più pagine) e scheda di produzione del lotto
  esempi.js           bar di esempio (simulazione con date riferite a oggi), prova e registrazione del bar
  main.js             azioni, esportazioni, avvio e collegamento all'archivio
manifest.webmanifest  nome, colori e icone per installare l'app
sw.js                 funzionamento senza rete e notifiche
icone/                icona dell'app (SVG e PNG)
fonts/                Instrument Sans (WOFF2, solo caratteri latini) e la sua licenza OFL
vendor/pdfjs/         pdf.js di Mozilla, per estrarre il testo dai PDF (licenza Apache 2.0)
apps-script/          script di Google Apps Script: allegati delle mail con le fatture, notifiche sul telefono,
                      dispositivi del bar e copia di ogni notte nel Drive (fatture-dalla-posta.gs), ponte per la lettura con Claude e gli abbonamenti, con la sua console
                      (claude-ponte.gs); pannello.html è la pagina della console, che build.py incorpora nel ponte
test/                 prove automatiche nel browser
  dati-test.json      dati fissi su cui girano le prove (creati da genera_dati_test.py)
  archivio.py         legge e scrive l'archivio dell'app (IndexedDB) per le prove fuori da claude.ai
  test_archivio.py    prova l'archivio sul dispositivo: passaggio dal localStorage, schede, spazio finito, protezione, iPhone
  check_sincro_gs.js  prova la sincronizzazione nello script: registro a pezzi, l'ultima modifica che vince, notte, copie, Drive
  test_sincro.py      prova i dispositivi del bar nel browser: telefono, computer e tablet sullo script vero
  check_qr.py         prova il codice QR dell'app: si legge con due lettori di OpenCV, versioni, maschere, livelli
  test_collega.py     prova «Collega un altro dispositivo»: QR letto davvero, link, telefono, iPhone, link sbagliati
  check_esempi.js     controlla la coerenza dei dati di esempio
  check_posta_gs.js   prova lo script di Google: casella Gmail finta, crittografia contro Node e le RFC
  check_claude_gs.js  prova il ponte di Claude: foglio e API di Claude finti, codici, tetto, pulizia dei dati, errori, console
  check_abbonamenti_gs.js  prova gli abbonamenti nel ponte: fasi nel tempo, pagamenti, interventi, avvisi, riepilogo per email
  test_pannello.py    prova la console del ponte nel browser, a misura di telefono
  test_servizio.py    prova l'abbonamento nell'app del bar: promemoria, avvisi, limitato, sola lettura, senza rete
  test_haccp.py       prova il registro HACCP: registro preparato, import e sostituzione, a mano, sezione nella barra, conferme, NC, correzioni, PDF con copertina
  registro-haccp-prova.json  un registro di prova con la struttura di quello vero di un bar (5 schede pulizie, 10 temperature)
  gs_sandbox.js       ambiente Google finto in cui gira lo script
  fake_google.js      Google finto per le prove nel browser: esegue lo script vero e fa da servizio push
  fake_pannello.js    Google finto per il pannello: esegue il ponte vero e serve la pagina con google.script.run
```

## Modello dei dati

| Raccolta | Contenuto |
|---|---|
| `fornitori` | ragione sociale, P. IVA, contatti, abbinamenti fra le righe delle sue fatture e gli articoli |
| `articoli` | materie prime, prodotti da rivendere, imballaggi: unità (kg, l, pz), allergeni, nome in etichetta, scorta minima; per la rivendita il prezzo di vendita |
| `documenti` | fatture, DDT, scontrini, inventario iniziale. Ogni riga è un lotto: quantità, importo, lotto del fornitore, scadenza. Con `soloPrezzi` alimenta solo lo storico prezzi. |
| `ricette` | schede tecniche: ingredienti (articoli o semilavorati), resa, durata, tracce, prezzo |
| `produzioni` | lotti prodotti con i consumi: quale lotto di ogni ingrediente e quanto |
| `movimenti` | vendite, scarti, uso interno, rettifiche (variazione con segno su un lotto); quelle del Banco hanno anche `banco` (lo scontrino) e `prezzo` |
| `haccp` | un giorno del registro di autocontrollo, con la data come codice: `temp` (chi, quando, valori, attrezzature spente, non conformità con cosa si è fatto), `pul` (chi, quando, non conformità), `chiuso`; dopo una correzione `prima` tiene la prima conferma |
| `impostazioni` | nome, indirizzo e partita IVA del bar, data di registrazione, giorni di preavviso, IVA, soglia dei rincari, scarico delle vendite (`scaricoVendite`: falso con «Solo scadenze»), codice dei lotti (`lotti`: lettere, sigla, numerazione, cifre, separatore, «Parti da» e il suo anno); nel documento `posta` il collegamento alla casella (URL dello script, chiave, mail già viste, fatture arrivate da importare) e le notifiche di questo dispositivo (ora, temi, ultimo riepilogo mandato); nel documento `claude` il collegamento al ponte (indirizzo, codice del bar, foto rimaste nel mese); nel documento `haccp` il registro di autocontrollo (intestazione, voci delle pulizie e delle temperature, persone, giorno da cui parte) |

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
node test/check_claude_gs.js
node test/check_abbonamenti_gs.js
python3 test/test_pannello.py
python3 test/test_claude.py
python3 test/test_servizio.py
python3 test/test_haccp.py
```

La pagina della console si modifica in `apps-script/pannello.html`; `build.py` la incorpora in `apps-script/claude-ponte.gs`, così su Google si incolla un file solo (`check_claude_gs.js` controlla che sia aggiornata).

`check_sincro_gs.js` prova la sincronizzazione nello script, con un Drive in memoria: il registro delle modifiche a pezzi contigui, le proprie modifiche che non tornano indietro, le risposte a blocchi, l'ultima modifica che vince anche se arriva prima, archivio.json rifatto alle 3 con la copia del giorno nel formato del backup, il registro vecchio e le copie vecchie nel cestino, un dispositivo fermo da troppo, i cancellati tenuti più di un anno, i file spariti dal Drive (epoca nuova) e il Drive pieno.

`test_sincro.py` prova i dispositivi del bar con lo script vero nel Google finto: il telefono che manda i suoi dati, il computer che si collega con il link e li riceve, le modifiche nei due versi, la stessa cosa cambiata su due dispositivi (vince la più recente, anche fatta senza rete), le cancellazioni, due lotti con lo stesso codice e il codice nuovo all'ultimo, la copia di oggi e quella della notte (che si importa come un backup), i file spariti dal Drive, un dispositivo fermato e ripreso, un tablet con dati suoi che si unisce, lo script di prima.

`check_qr.py` prova il codice QR disegnato dall'app: i QR si leggono con i due lettori di OpenCV per testi da 1 a 520 byte (versioni dalla 1 alla 18, anche con il blocco della versione), con ciascuna delle otto maschere, con i quattro livelli di correzione, con le lettere accentate e anche con 12 moduli rovinati; il link per collegare un dispositivo sta in un QR piccolo.

`test_collega.py` prova «Collega un altro dispositivo» con lo script vero nel Google finto: il computer mostra il QR (letto davvero dallo screenshot) e il link, uguali; il telefono vuoto apre il link, si collega e riceve i dati del bar, e la chiave esce dall'indirizzo; iPhone in Safari copia il link e l'app sulla schermata Home lo incolla in «Collega a un bar già avviato»; il link aperto su un dispositivo già collegato, uno rotto, uno con la chiave sbagliata, uno solo per la posta e il link delle versioni di prima.

`test_archivio.py` prova l'archivio sul dispositivo: il passaggio dal localStorage a IndexedDB (copia ricontrollata, localStorage liberato, un vecchio archivio ricomparso che non si rilegge), due schede aperte insieme, il localStorage quando IndexedDB manca, l'archivio che non si apre (avviso, niente inserimenti, «Riprova»), lo spazio finito (la modifica non salvata non resta a video), la protezione chiesta al browser, gli avvisi per iPhone e per Safari sul Mac.

`test_cerca.py` prova la ricerca unica nella lente: nessuna ricerca rimasta nelle pagine (tranne il Banco), il foglio a tutta altezza con il campo in cima e già attivo, i gruppi di «Tutto» con i conteggi e «Vedi tutti», più parole insieme, accenti, date e mesi, un tipo solo senza scrivere, il periodo dal 10 al 25 agosto con gli estremi compresi, lo stato dei lotti, il tipo di documento con il totale, le categorie degli articoli, schede e fornitori, le scelte rapide, una data sola, le date invertite, il ritorno dal dettaglio, le scelte che restano con il testo selezionato, Invio che chiude la tastiera e il tasto `/` sul computer. `test_pdf.py` prova la scheda di produzione in PDF: si crea solo quando la si chiede e non entra nei dati, è un PDF valido (con `qpdf` e `pypdf`) con intestazione, date, quantità, operatore, allergeni e ingredienti con i lotti anche dei semilavorati; una produzione lunga va su più pagine con l'intestazione ripetuta; parentesi, virgolette, accenti e barre rovesciate escono giusti; funziona in sola lettura; fuori da claude.ai si scarica sul computer e su iPhone passa dal foglio di condivisione. `test_lotti.py` prova il codice dei lotti: di partenza quello di sempre, l'anteprima che segue le scelte prima di salvare, lettere fisse e progressivo con «Parti da», separatori e cifre, la numerazione per prodotto con la sigla e per tutti senza, l'anno nuovo che riparte da 1, la data giuliana e la sola lettura. `test_scadenze.py` prova «Solo scadenze»: Banco spento, lotti di produzione in vetrina e poi in archivio, semilavorati e materie prime da smaltire come sempre, rivendita solo negli acquisti, e il ritorno allo scarico al Banco. `test_tema.py` prova il tema in Impostazioni: automatico, chiaro e scuro, la barra del browser e il ritorno senza lampi. `test_anno.py` carica un anno di lavoro (più di 500 documenti) e controlla che Acquisti e Produzione restino leggere, che la ricerca trovi anche i documenti più vecchi e che il passaggio tra le pagine fotografi solo lo schermo. `test_banco.py` prova il Banco: tasti, quantità, Invio per lotti (prima quelli che scadono prima), annullare, scontrini di oggi, tastiera, prezzo della rivendita, sola lettura e riapertura sul Banco. `test_uso.py` prova «Oggi» per urgenza con i filtri, Smaltisci tutti con un solo Annulla, il tasto Indietro sui fogli e sui moduli modificati, «Produci di nuovo», Oggi e Ieri, le abitudini dei fornitori, la memoria dello scorrimento e il movimento ridotto. `test_incrocio.py` segue la farina dai DDT alle fatture: un DDT registrato a mano con lotto e scadenza, la fattura differita che lo cita (sacchi convertiti in kg, prezzi completati, niente doppio carico, abbinamento ricordato), la fattura successiva già pronta, la fattura nel dettaglio del lotto, nella produzione e nel PDF; poi le fatture con un DDT mancante: merce di un altro articolo, stesso articolo diviso fra due DDT con la riga che si aggiorna mentre si scrive, e la scelta di lasciare la merce solo nello storico prezzi. `test_fatture_pdf.py` crea fatture PDF di prova con impaginazioni diverse (foglio di stile dell'Agenzia, gestionali dei fornitori, testo a larghezza fissa, due pagine, tabelle fitte, scansioni, PDF protetti) e serve l'app da un piccolo server locale. Servono anche `reportlab` e `pypdf`. `test_posta.py` sostituisce lo script di Google con un piccolo server che dà le stesse risposte, da un indirizzo diverso da quello dell'app. `test_notifiche.py` fa girare lo script vero in `fake_google.js`: il browser si iscrive, lo script firma e cifra le notifiche, il «telefono» le decifra e il service worker dell'app le mostra. `check_claude_gs.js` fa girare il ponte vero con un foglio e un'API di Claude finti: codici e bar sospesi, tetto del mese che riparte, richiesta (modello, impegno, schema chiuso, foto prima del testo), pulizia di lotto, date e codici a barre, errori dell'API che non consumano foto, registro delle letture; poi il pannello: pagina e azioni solo per il proprietario, stato senza date (google.script.run non le passa) e senza la chiave, chiave provata prima di salvarla, impostazioni usate dalle letture, indirizzo ripulito, bar aggiunti, modificati, sospesi, con un nuovo codice (le letture di prima restano sue) ed eliminati, riga ritrovata dal codice se nel frattempo un bar sparisce, nomi che non diventano formule né rompono la pagina, menu del foglio. `check_abbonamenti_gs.js` fa girare il ponte con foglio, email e attivatori finti e sposta la data: le fasi dell'abbonamento giorno per giorno, le scelte a mano, la prova gratuita, il piano annuale e i fine mese, pagamenti e interventi controllati, avvisi per tutti o per un bar con le date, la risposta all'app (stato, avvisi, contatto) e l'ultimo contatto con la versione, il nuovo codice che si porta dietro pagamenti e avvisi, le regole, il riepilogo per email con il suo attivatore e il foglio «Bar» dei primi ponti che si aggiorna da solo. `test_pannello.py` fa girare il ponte vero in `fake_pannello.js` e prova la console a misura di telefono: primo avvio guidato, abbonamento (primo canone, pagamento proposto e registrato, modifica e rimozione), servizio scelto a mano, piano, interventi da fatturare, anagrafica, nuovo codice, Claude con il tetto e le letture, testo che resta mentre il ponte risponde, clienti da seguire, incassi e margini, avvisi ai bar, regole, riepilogo per email, impostazioni di Claude, avviso dei crediti finiti, ricerca fra molti clienti, eliminazione, tema scuro, computer e pagina chiusa a chi non è il proprietario. `test_servizio.py` sostituisce il ponte con un piccolo server e prova l'abbonamento nell'app del bar: la domanda all'avvio con la versione, gli avvisi chiusi con la X che non tornano, promemoria e prova gratuita, ritardo con le date, una lettura che risponde «limitato» e l'app che si aggiorna, limitato (niente lettura né posta, il resto sì), scollegare e ricollegare, «Controlla di nuovo», un modulo aperto prima della sospensione, sola lettura con backup, Banco e notifiche che continuano, ponte che non risponde, scelte a mano, codice cambiato e bar eliminato. `test_haccp.py` importa il registro di prova e prova, a misura di telefono, le temperature con i valori soliti e le attrezzature spente, le 49 voci delle pulizie tutte C con una NC, il nome di chi conferma che diventa la firma, le note obbligatorie fuori limite, la correzione che tiene la prima conferma, il giorno dimenticato confermato il giorno dopo, il giorno chiuso, il registro del mese, il PDF (pagine, intestazione, titoli, C e NC, temperature, firme, non conformità, colonne nuove), voci, intestazione e persone, e la sola lettura con l'abbonamento sospeso. `test_claude.py` sostituisce il ponte con un piccolo server che risponde e rinvia come script.google.com: collegamento in Impostazioni con gli errori, foto da 4000×3000 mandata a 2000×1500 in JPEG, lotto e scadenza nella riga con la nota, prodotto diverso, dubbi, foto illeggibile, tetto, due foto, righe della fattura importata, scollegamento e pagina su claude.ai senza lettura.

## Nota sulle etichette

L'elenco ingredienti e gli allergeni vengono costruiti dai dati inseriti negli articoli e nelle schede. Prima di esporli al pubblico vanno sempre controllati.
