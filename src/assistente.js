/* ---------- l'assistente: chiedi, cerca, fai fare ----------
   Una chat con Claude che passa dal ponte, come la lettura delle etichette (servizio attivo, un tetto di richieste al
   mese). Risponde su come si usa l'app, con la guida dell'app (src/guida.md), e sul lavoro del bar. I dati li legge
   con gli strumenti qui sotto, che girano sul telefono: Claude chiede, per esempio, «lotti prodotti dal 1° al 31
   agosto», l'app cerca nei suoi dati e gli manda solo quello che serve alla risposta; sotto la risposta si vedono
   le righe vere, da toccare. Per cambiare i dati usa gli strumenti di azioni.js: registrare, modificare, archiviare,
   eliminare, il registro HACCP, i dati del bar. Ognuno prepara un riepilogo che la persona conferma con un tocco (o
   dicendo «sì», a mani libere: voce.js) e poi può annullare. L'assistente non scrive mai nei dati da solo.
   I bar che non hanno l'assistente nel piano hanno la chat Aiuto: risponde solo su come si usa l'app, senza strumenti. */
const AS = {msg: [], vista: [], busy: false, rimaste: null, prop: [], note: [], modo: ''};
const AS_GIRI = 8;   // giri di strumenti per richiesta, al massimo
const GUIDA = /*GUIDA*/'';
const assOn = () => claudeOn() && servCache()?.assistente === true;
const aiutoOn = () => claudeOn() && !assOn() && servCache()?.aiuto === true;   // la chat Aiuto, dal ponte versione 11
const assStrumenti = () => [...ASS_STRUMENTI, ...AZI_STRUMENTI];
function assModo() {   // se cambia il piano, la conversazione riparte
  const m = assOn() ? 'assistente' : 'aiuto';
  if (AS.modo !== m) Object.assign(AS, {msg: [], vista: [], prop: [], note: [], rimaste: null, modo: m});
}

/* --- le istruzioni dell'app: oggi, il bar, come usare gli strumenti, la guida --- */
function assSistema() {
  const c = cfg(), t = today(), d = parseIso(t), h = hcfg();
  const giorno = d.toLocaleDateString('it-IT', {weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC'});
  const reg = h && hcOn() ? ` Il registro HACCP è attivo${h.persone.length ? ` (persone: ${h.persone.join(', ')})` : ''}.` : ' Il registro HACCP non è impostato.';
  const posta = postaMail(postaCoda());
  return `Oggi è ${giorno} (${t}).${c.nome ? ` Il bar si chiama ${c.nome}.` : ''} ${vendite() ? 'Le vendite si scaricano al Banco.' : 'Le vendite non si scaricano: dei prodotti fatti si seguono solo le scadenze.'}${reg}${posta ? ` Dalla posta ${posta === 1 ? 'è arrivata una fattura' : `sono arrivate ${posta} fatture`} da importare.` : ''}${S.ro ? ' Ora l’app è in sola lettura: si può guardare, non cambiare.' : ''}
Come lavori dentro l'app:
- Per i dati del bar usa gli strumenti di lettura. Nelle date scrivi AAAA-MM-GG; un mese intero va dal primo all'ultimo giorno; «la settimana scorsa», «quest'anno» e simili calcolali da oggi.
- Sotto la tua risposta l'app mostra le righe trovate, che si possono toccare: tu riassumi (quanti sono, i totali, cosa spicca) senza ricopiarle tutte.
- Per cambiare i dati usa gli strumenti che preparano un riepilogo (registra_…, nuovo_…, modifica_…, rettifica_giacenza, archivia, unisci_articoli, elimina, haccp_…, modifica_bar). L'app lo mostra con «Conferma»: la persona lo applica con un tocco o dicendo «sì», e dopo può annullarlo. Quando il riepilogo è pronto di' in una frase cosa farai e chiedi «Confermi?». Non dire mai che è già fatto.
- Più cose nella stessa richiesta: chiama più strumenti nella stessa risposta, si confermano insieme. Un articolo che ancora non c'è, dentro un acquisto: nella sua riga con nuovo_articolo. Se una cosa dipende da un'altra che non è ancora confermata, prepara la prima e la seconda dopo la conferma.
- Se un nome è ambiguo o manca qualcosa che serve (la quantità, chi ha fatto le pulizie), chiedilo prima. Se uno strumento risponde con un errore, spiegalo con parole semplici o chiedi quello che manca.
- Le fatture arrivate dalla posta (o caricate in «Importa fatture») non sono negli acquisti finché non si importano: cerca non le trova. Se la persona parla di fatture appena arrivate, mandate per mail o da importare, guarda fatture_da_importare; per importarle importa_fattura, una chiamata per fattura (si confermano insieme). Quelle che non si importano da qui (righe da abbinare, importi da controllare) aprile con apri, cosa fattura_da_importare. Dei documenti, data è la data della fattura; registrato_il è il giorno in cui è entrato nell'app.
- Eliminare per sempre solo se la persona lo chiede, con lo strumento elimina: si conferma soltanto con il tasto rosso «Elimina per sempre», non a voce, e va detto. Se si può archiviare, proponi prima l'archivio.
- Non puoi attivare il servizio, collegare dispositivi, impostare lo script della posta, la sincronizzazione, i backup e il codice dei lotti: spiega dove si fa (Impostazioni).
- Le righe che cominciano con [App] sono note dell'app (cosa è stato confermato, annullato o lasciato stare), non parole della persona. Quello che le note danno per confermato è già scritto nei dati: non chiederne di nuovo la conferma e non riproporlo.
- Le risposte a volte si ascoltano: frasi brevi, niente tabelle né simboli, niente titoli; elenchi solo se servono.
- Unità: kg, g, l, ml, pz. Importi e prezzi sono in euro senza IVA, tranne l'incasso del giorno e l'importo di una spesa, che sono IVA compresa (come sulla chiusura di cassa e sulla bolletta).
- I documenti HACCP (attestati del personale, analisi, disinfestazione, manutenzioni, autorizzazioni) con le scadenze si leggono con documenti_haccp; si aggiungono e si rinnovano dall'app, con la foto (apri, sezione dochaccp).
- La Prima nota (incassi del giorno, merce, spese generali e quanto resta) si legge con prima_nota; l'incasso di un giorno si registra con registra_incasso, bollette, affitto, stipendi e servizi con registra_spesa. La merce per il bar non è una spesa: sono gli acquisti.

Guida dell'app:
${GUIDA}`;
}
/* la chat Aiuto: la data e la guida; le regole (solo l'app, niente dati) le mette il ponte */
function aiutoSistema() {
  const d = parseIso(today());
  return `Oggi è ${d.toLocaleDateString('it-IT', {weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC'})}. Rispondi breve, senza titoli; elenchi solo per i passaggi.

Guida dell'app:
${GUIDA}`;
}

/* --- gli strumenti: nomi, cosa fanno, cosa chiedono --- */
const AS_DATA = {type: 'string', description: 'Data AAAA-MM-GG'};
const AS_U = {type: 'string', enum: ['pz', 'kg', 'g', 'l', 'ml']};
const ASS_STRUMENTI = [
  {name: 'cerca', description: 'Cerca nei dati dell’app: lotti prodotti, lotti acquistati (le righe degli acquisti), documenti d’acquisto, articoli, schede tecniche, fornitori. Il periodo vale per lotti e documenti (data di produzione o del documento). Dice quanti sono e i dati principali; per i documenti anche il totale.',
    input_schema: {type: 'object', properties: {
      cosa: {type: 'string', enum: ['lotti_prodotti', 'lotti_acquistati', 'documenti', 'articoli', 'schede', 'fornitori']},
      testo: {type: 'string', description: 'Parole da cercare: nome, lotto, fornitore, numero. Vuoto per tutti.'},
      dal: AS_DATA, al: AS_DATA,
      tipo_documento: {type: 'string', enum: ['fattura', 'ddt', 'scontrino', 'ordine', 'inventario']},
      registrati_dal: {type: 'string', description: 'Solo documenti: entrati nell’app da questo giorno (AAAA-MM-GG), qualunque sia la loro data'},
      stato: {type: 'string', enum: ['con_giacenza', 'finiti'], description: 'Solo per i lotti'},
      categoria: {type: 'string', enum: ['materia', 'rivendita', 'imballaggio'], description: 'Solo per gli articoli'}},
      required: ['cosa']}},
  {name: 'giacenze', description: 'Quanto c’è in magazzino: per ogni articolo o prodotto la giacenza utilizzabile, quanto è scaduto, la prossima scadenza, i lotti e se è sotto la scorta minima.',
    input_schema: {type: 'object', properties: {testo: {type: 'string', description: 'Nome dell’articolo o del prodotto; vuoto per tutti'}, cosa: {type: 'string', enum: ['articoli', 'prodotti', 'tutto']}, solo_sotto_scorta: {type: 'boolean'}}}},
  {name: 'scadenze', description: 'I lotti con giacenza che scadono entro un certo numero di giorni da oggi, e quelli già scaduti da smaltire.',
    input_schema: {type: 'object', properties: {entro_giorni: {type: 'integer', description: 'Giorni da oggi; 0 solo oggi'}, anche_scaduti: {type: 'boolean'}}}},
  {name: 'prezzi', description: 'Lo storico dei prezzi d’acquisto di un articolo (prezzo per kg, litro o pezzo, senza IVA), dal più recente, con fornitore e documento.',
    input_schema: {type: 'object', properties: {articolo: {type: 'string'}, dal: AS_DATA, al: AS_DATA}, required: ['articolo']}},
  {name: 'scheda', description: 'I dettagli di una scheda tecnica: resa, durata, ingredienti con le quantità, allergeni, tracce, costo e prezzo di vendita.',
    input_schema: {type: 'object', properties: {nome: {type: 'string'}}, required: ['nome']}},
  {name: 'fatture_da_importare', description: 'Le fatture dei fornitori arrivate dalla posta (o caricate in «Importa fatture») e non ancora importate negli acquisti: prima di rispondere l’app le scarica e Claude ne controlla le righe. Per ognuna: fornitore, numero, data, totali, da dove è arrivata, a che punto è, se si può importare subito (con quello che entrerebbe in magazzino) o perché va aperta.',
    input_schema: {type: 'object', properties: {testo: {type: 'string', description: 'Fornitore o numero; vuoto per tutte'}}}},
  {name: 'documento', description: 'Un documento d’acquisto per intero: intestazione e righe con articolo, quantità, importo, lotto, scadenza e quanto è già stato usato. Si riconosce da numero, fornitore e data.',
    input_schema: {type: 'object', properties: {documento: {type: 'string', description: 'Numero del documento'}, fornitore: {type: 'string'}, data: AS_DATA}}},
  {name: 'registro_haccp', description: 'Il registro HACCP di un mese (questo, se non c’è): voci, persone e, giorno per giorno, temperature e pulizie confermate (da chi e a che ora), non conformità, giorni chiusi e quelli che mancano.',
    input_schema: {type: 'object', properties: {mese: {type: 'string', description: 'AAAA-MM'}}}},
  {name: 'prima_nota', description: 'La Prima nota di un periodo (questo mese, se non c’è): incassi con IVA e senza, contanti ed elettronico, reparti, merce comprata (acquisti, senza IVA), spese generali per voce, altre entrate e quanto resta, tutto senza IVA; i giorni senza incasso. Con dettaglio anche i movimenti uno per uno, dal più recente.',
    input_schema: {type: 'object', properties: {dal: AS_DATA, al: AS_DATA, dettaglio: {type: 'boolean', description: 'true per avere anche i movimenti (al massimo 60)'}}}},
  {name: 'documenti_haccp', description: 'I documenti HACCP del bar: attestati del personale, analisi, disinfestazione, manutenzioni, autorizzazioni e manuale. Per ognuno tipo, titolo, di chi è, ente o ditta, data, scadenza (o quando va rifatto), stato e quanti file ha. Di partenza quelli in uso; con da_rinnovare solo i scaduti e in scadenza.',
    input_schema: {type: 'object', properties: {da_rinnovare: {type: 'boolean'}, testo: {type: 'string', description: 'Parole del titolo o il nome della persona; vuoto per tutti'}, storico: {type: 'boolean', description: 'true per avere anche quelli già rinnovati'}}}},
];

/* --- un nome detto a voce → la cosa giusta: uguale, poi che comincia così, poi con tutte le parole; se sono più
   d'una si chiede quale. Singolare e plurale si somigliano: «biscotto» trova «Biscotti al burro». --- */
function assTrova(xs, testo, nome = x => x.nome) {
  const q = norm(testo).replace(/\s+/g, ' ').trim(); if (!q) return {no: 'manca il nome'};
  const radice = w => w.length > 4 ? w.slice(0, -1) : w, pw = q.split(' ').map(radice);
  const n = x => norm(nome(x)).replace(/\s+/g, ' ').trim();
  for (const f of [x => n(x) === q, x => n(x).startsWith(q), x => pw.every(w => n(x).includes(w))]) {
    const ys = xs.filter(f);
    if (ys.length === 1) return {x: ys[0]};
    if (ys.length > 1) { const pre = ys.filter(x => n(x).startsWith(pw[0])); if (pre.length === 1) return {x: pre[0]}; return {no: 'ambiguo', candidati: ys.slice(0, 8).map(nome)}; }
  }
  const qualche = xs.filter(x => pw.some(w => w.length > 2 && n(x).includes(w)));
  return {no: 'non trovato', candidati: qualche.slice(0, 8).map(nome)};
}
const assNo = (t, cosa) => ({dati: {errore: t.no === 'ambiguo' ? `Più ${cosa} con questo nome: chiedi quale.` : t.no === 'manca il nome' ? `Manca il nome: chiedilo.` : `Nessun${cosa === 'schede' ? 'a scheda' : cosa === 'fornitori' ? ' fornitore' : ' articolo o prodotto'} con questo nome.`, candidati: t.candidati || []}});
const isoOk = v => validIso(v) ? v : '';
const qNum = x => r6(+x || 0);

/* --- un elemento per Claude: quello che serve, senza id --- */
function assRec(k, x) {
  if (k === 'prod') return {lotto: x.p.lotto, prodotto: lotName(x), data: x.data, quantita: qNum(x.qta), giacenza: qNum(x.res), unita: lotUnit(x), scadenza: x.scad || null, stato: st(x).t, operatore: x.p.operatore || undefined};
  if (k === 'acq') return {articolo: lotName(x), lotto_fornitore: x.lottoF || null, documento: docName(x.doc), fornitore: fornName(x.doc.fornitoreId) || null, data: x.data, quantita: qNum(x.qta), giacenza: qNum(x.res), unita: lotUnit(x), scadenza: x.scad || null, stato: st(x).t};
  if (k === 'doc') return {documento: docName(x), tipo: TIPI[x.tipo] || x.tipo, data: x.data || null, registrato_il: +x.creato ? isoOf(new Date(+x.creato)) : undefined, fornitore: fornName(x.fornitoreId) || null, righe: (x.righe || []).length, totale_senza_iva: r6(docTot(x)),
    articoli: [...new Set((x.righe || []).map(r => S.data.articoli.get(r.articoloId)?.nome).filter(Boolean))].slice(0, 8), solo_storico_prezzi: x.soloPrezzi || undefined};
  if (k === 'art') { const s = artStock(x.id); return {nome: x.nome, tipo: CAT[x.categoria] || CAT.materia, giacenza: s.usable, unita: unitOk(x.unita), scaduto: s.expired || undefined, prossima_scadenza: s.next || undefined, confezione: confTesto(x.confezione) || undefined, fornitore_abituale: fornName(x.fornitoreId) || undefined,
    scorta_minima: +x.scortaMin || undefined, allergeni: (x.allergeni || []).length ? x.allergeni.map(k => ALGN[k]) : undefined, conservazione: CONS[x.conservazione] || undefined, prezzo_vendita: +x.prezzoVendita || undefined, archiviato: x.archiviato || undefined}; }
  if (k === 'ric') return {nome: x.nome, sigla: x.sigla || autoSigla(x.nome), categoria: x.categoria || null, semilavorato: x.semilavorato || undefined, resa: `${fmtIn(+x.resaQta)} ${unitOk(x.resaUnita) || 'pz'}`, archiviata: x.archiviato || undefined};
  const mine = [...S.data.documenti.values()].filter(d => d.fornitoreId === x.id);
  return {nome: x.nome, documenti: mine.length, ultimo_documento: mine.map(d => d.data).sort().pop() || null, totale_senza_iva: r6(mine.reduce((t, d) => t + docTot(d), 0)), telefono: x.telefono || undefined, email: x.email || undefined};
}
const AS_K = {lotti_prodotti: 'prod', lotti_acquistati: 'acq', documenti: 'doc', articoli: 'art', schede: 'ric', fornitori: 'forn'};
const AS_ID = (k, x) => k === 'prod' || k === 'acq' ? x.key : x.id;

/* --- che cosa fa ogni strumento: {dati} per Claude, {righe} da mostrare, {modulo} da aprire --- */
const ASS_FARE = {
  cerca: i => {
    const k = AS_K[i.cosa]; if (!k) return {dati: {errore: 'Cosa cercare: lotti_prodotti, lotti_acquistati, documenti, articoli, schede o fornitori.'}};
    const da = isoOk(i.dal), a = isoOk(i.al);
    const f = {q: String(i.testo || '').slice(0, 120), doc: TIPI[i.tipo_documento] ? i.tipo_documento : '', stato: i.stato === 'con_giacenza' ? 'giac' : i.stato === 'finiti' ? 'fin' : '', cat: CAT[i.categoria] ? i.categoria : '', per: da || a ? {da, a} : null};
    const reg = k === 'doc' ? isoOk(i.registrati_dal) : '';
    const xs = cercaTipo(k, f).filter(x => !reg || (+x.creato && isoOf(new Date(+x.creato)) >= reg)), dati = {totale: xs.length, elementi: xs.slice(0, 40).map(x => assRec(k, x))};
    if (xs.length > 40) dati.nota = `Ne mostro 40 su ${xs.length}: per gli altri restringi il periodo o le parole.`;
    if (k === 'doc') dati.totale_senza_iva = r6(xs.reduce((t, d) => t + docTot(d), 0));
    return {dati, righe: {k, ids: xs.map(x => AS_ID(k, x)), f}};
  },
  giacenze: i => {
    const cosa = ['articoli', 'prodotti'].includes(i.cosa) ? i.cosa : 'tutto', parole = norm(i.testo || '').split(/\s+/).filter(Boolean).map(w => w.length > 4 ? w.slice(0, -1) : w);
    const ok = nome => parole.every(w => norm(nome).includes(w)), el = [], ids = [];
    if (cosa !== 'prodotti') for (const a of [...S.data.articoli.values()].filter(a => !a.archiviato && ok(a.nome)).sort(byName)) {
      const s = artStock(a.id), sotto = +a.scortaMin > 0 && s.usable < +a.scortaMin;
      if (i.solo_sotto_scorta && !sotto) continue;
      el.push({nome: a.nome, tipo: 'articolo', giacenza: s.usable, unita: unitOk(a.unita), scaduto: s.expired || undefined, prossima_scadenza: s.next || undefined, lotti: s.n, sotto_scorta: sotto || undefined, scorta_minima: +a.scortaMin || undefined});
      ids.push(['art', a.id]);
    }
    if (cosa !== 'articoli' && !i.solo_sotto_scorta) for (const r of [...S.data.ricette.values()].filter(r => !r.archiviato && ok(r.nome)).sort(byName)) {
      const s = ricStock(r.id); if (!s.n && !parole.length) continue;
      el.push({nome: r.nome, tipo: 'prodotto', giacenza: s.usable, unita: unitOk(r.resaUnita) || 'pz', scaduto: s.expired || undefined, prossima_scadenza: s.next || undefined, lotti: s.n});
      ids.push(['ric', r.id]);
    }
    return {dati: {totale: el.length, elementi: el.slice(0, 60)}, righe: {lista: ids}};
  },
  scadenze: i => {
    const t = today(), n = Math.max(0, Math.min(365, Number.isInteger(i.entro_giorni) ? i.entro_giorni : cfg().giorniAvviso)), lim = addDays(t, n), Dd = drv();
    const lots = [...Dd.acq.values(), ...Dd.prod.values()].filter(l => l.res > EPS && l.scad && (l.scad < t ? i.anche_scaduti !== false : l.scad <= lim)).sort(byScad);
    const rec = l => ({nome: lotName(l), lotto: l.kind === 'prod' ? l.p.lotto : l.lottoF || null, scadenza: l.scad, giorni: daysBetween(t, l.scad), giacenza: qNum(l.res), unita: lotUnit(l), tipo: l.kind === 'prod' ? 'prodotto' : 'acquistato'});
    return {dati: {entro: lim, scaduti: lots.filter(l => l.scad < t).map(rec), in_scadenza: lots.filter(l => l.scad >= t).map(rec)}, righe: {lotti: lots.map(l => [l.kind, l.key])}};
  },
  prezzi: i => {
    const t = assTrova([...S.data.articoli.values()], i.articolo); if (!t.x) return assNo(t, 'articoli');
    const a = t.x, u = unitOk(a.unita), da = isoOk(i.dal), al = isoOk(i.al);
    const ps = (drv().prices.get(a.id) || []).filter(p => (!da || p.date >= da) && (!al || p.date <= al)).reverse();
    const el = ps.slice(0, 30).map(p => ({data: p.date, fornitore: fornName(p.forn) || null, prezzo: r6(p.p), quantita: qNum(p.q), importo: r6(p.imp), documento: docName(S.data.documenti.get(p.docId))}));
    const pp = ps.map(p => p.p);
    return {dati: {articolo: a.nome, prezzo_per: u === 'pz' ? 'pezzo' : u === 'l' ? 'litro' : 'kg', acquisti: ps.length, ultimo: el[0]?.prezzo ?? null, minimo: pp.length ? r6(Math.min(...pp)) : null, massimo: pp.length ? r6(Math.max(...pp)) : null, elementi: el}, righe: {prezzi: a.id}};
  },
  scheda: i => {
    const t = assTrova([...S.data.ricette.values()], i.nome); if (!t.x) return assNo(t, 'schede');
    const r = t.x, u = unitOk(r.resaUnita) || 'pz', rq = +r.resaQta, c = recCostOf(r, [r.id]);
    return {dati: {nome: r.nome, categoria: r.categoria || null, semilavorato: !!r.semilavorato, resa: {quantita: rq, unita: u, peso_pezzo_g: +r.pesoPz || undefined}, durata: shelfTxt(r), scadenza: scadLabel(r.tipoScadenza), conservazione: r.conservazione || null,
      ingredienti: (r.ingredienti || []).map(g => ({nome: itemOf(g.tipo, g.refId)?.nome || 'ingrediente eliminato', quantita: +g.qta, unita: g.unita})),
      allergeni: algSort([...recAllergensOf(r, [r.id])]).map(k => ALGN[k]), tracce: algSort([...recTracceOf(r, [r.id])]).map(k => ALGN[k]),
      costo_per_unita: rq > 0 && !c.miss.length ? r6(c.tot / rq) : null, prezzo_vendita: +r.prezzoVendita > 0 ? +r.prezzoVendita : null, archiviata: r.archiviato || undefined}, righe: {lista: [['ric', r.id]]}};
  },
  documento: i => {
    let d; try { d = aziDoc(i); } catch (e) { if (e?.dati) return e; throw e; }
    const Dd = drv();
    return {dati: {documento: docName(d), tipo: TIPI[d.tipo] || d.tipo, numero: d.numero || null, data: d.data || null, fornitore: fornName(d.fornitoreId) || null, fattura_collegata: d.fatturaRif || undefined, solo_storico_prezzi: d.soloPrezzi || undefined, note: d.note || undefined,
      righe: (d.righe || []).map(r => { const a = S.data.articoli.get(r.articoloId), l = Dd.acq.get(`${d.id}:${r.id}`), usato = l ? r6(l.usedQ - l.movQ) : 0; return {articolo: a?.nome || 'articolo eliminato', quantita: qNum(r.qta), unita: unitOk(a?.unita) || 'kg', importo: r.importo ?? null, lotto: r.lotto || null, scadenza: r.scadenza || null, gia_usato: usato > EPS ? usato : undefined}; }),
      totale_senza_iva: r6(docTot(d))}, righe: {lista: [['doc', d.id]]}};
  },
  fatture_da_importare: i => {
    const pw = feParole(i.testo || '');
    const xs = feDaImportare().filter(e => pw.every(w => norm(`${e.f.forn.nome || ''} ${e.f.numero || ''}`).includes(w)));
    const dati = {totale: xs.length, fatture: xs.slice(0, 15).map(feAssRec)};
    if (xs.length > 15) dati.nota = `Ne mostro 15 su ${xs.length}: le altre sono in Acquisti → Importa fatture.`;
    const ferme = postaCoda().filter(x => !FE.posta.has(x.id)).length;
    if (ferme) dati.non_scaricate = `${ferme === 1 ? 'Un allegato' : ferme + ' allegati'} della posta non si ${ferme === 1 ? 'è' : 'sono'} ancora scaricat${ferme === 1 ? 'o' : 'i'}${postaCfg()?.errore ? ': ' + postaCfg().errore : ': riprova tra poco'}.`;
    if (!postaOn()) dati.posta = 'La posta non è collegata: le fatture si caricano da Acquisti → Importa fatture, o si collega lo script del bar.';
    if (xs.length && !feAiOn()) dati.claude = 'Claude non controlla le fatture di questo bar: le righe nuove si abbinano a mano, aprendo la fattura.';
    return {dati, righe: xs.length ? {fatture: xs.map(e => e.key)} : null};
  },
  prima_nota: i => {
    const t = today(), da = isoOk(i.dal) || t.slice(0, 8) + '01', a0 = isoOk(i.al) || (da.slice(0, 7) < t.slice(0, 7) ? pnFine(da.slice(0, 7)) : t), a = a0 < da ? da : a0;   // solo il dal: fino alla fine di quel mese
    if (daysBetween(da, a) > 800) return {dati: {errore: 'Al massimo due anni alla volta: dividi il periodo.'}};
    const movs = pnMovimenti(da, a), c = pnConti(movs), manca = pnMancanti(da, a), rr = x => r2(x) || undefined;
    const dati = {dal: da, al: a, incassi_con_iva: c.incLordo, incassi_senza_iva: c.incNetto, giorni_con_incasso: c.giorni, contanti: rr(c.contanti), elettronico: rr(c.elettronico),
      reparti_con_iva: Object.keys(c.reparti).length ? Object.entries(c.reparti).sort((x, y) => y[1] - x[1]).map(([reparto, v]) => ({reparto, incasso: r2(v)})) : undefined,
      merce_senza_iva: c.merce, documenti_senza_prezzi: c.daPrezzare || undefined, spese_generali_senza_iva: c.spese,
      spese_per_voce: Object.entries(c.voci).sort((x, y) => y[1] - x[1]).map(([v, n]) => ({voce: PN_CATN[v], senza_iva: r2(n)})), altre_entrate_senza_iva: rr(c.entrate),
      resta_senza_iva: c.resta, giorni_senza_incasso: manca.length ? manca : undefined, iva_sulle_vendite: cfg().iva};
    if (!S.data.incassi.size) dati.nota = 'Nessun incasso registrato finora: la Prima nota comincia con l’incasso del giorno.';
    if (i.dettaglio) {
      dati.movimenti = movs.slice(0, 60).map(m => ({data: m.data, tipo: m.k === 'inc' ? 'incasso' : m.k === 'doc' ? 'merce' : m.entrata ? 'altra entrata' : 'spesa',
        cosa: m.k === 'inc' ? 'Incasso del giorno' : m.k === 'doc' ? `${fornName(m.d.fornitoreId) || 'Fornitore'}, ${docName(m.d)}` : `${pnSpTitolo(m.s)}${m.entrata ? '' : ' (' + (PN_CATN[m.s.categoria] || 'Altro') + ')'}`,
        senza_iva: m.netto, con_iva: m.k === 'doc' ? undefined : m.lordo}));
      if (movs.length > 60) dati.nota_movimenti = `Ne mostro 60 su ${movs.length}, dal più recente: per gli altri restringi il periodo.`;
    }
    return {dati};
  },
  documenti_haccp: i => {
    const parole = norm(i.testo || '').split(/\s+/).filter(Boolean), t = today();
    let xs = [...S.data.dochaccp.values()].filter(x => (i.storico || !x.sostituito) && parole.every(w => norm(`${x.titolo || ''} ${x.persona || ''} ${x.ente || ''} ${dhCat(x).t}`).includes(w)));
    if (i.da_rinnovare) { const u = new Set(dhDaRinnovare().map(({x}) => x.id)); xs = xs.filter(x => u.has(x.id)); }
    xs.sort((a, b) => (dhScad(a) || '9999').localeCompare(dhScad(b) || '9999'));
    const el = xs.slice(0, 60).map(x => { const s = dhStato(x, t), sc = dhScad(x); return {tipo: dhCat(x).uno, titolo: x.titolo, persona: x.persona || undefined, ente: x.ente || undefined, data: x.data || undefined,
      [dhRipete(x) ? 'da_rifare_entro' : 'scadenza']: sc || undefined, ogni_mesi: dhRipete(x) ? +x.mesi : undefined, stato: s.t, file: (x.file || []).length || undefined, rinnovato: x.sostituito ? true : undefined}; });
    return {dati: {totale: xs.length, da_rinnovare: dhDaRinnovare().length, documenti: el, ...(S.data.dochaccp.size ? {} : {nota: 'Nessun documento HACCP registrato: si aggiungono da HACCP → Documenti (o da Impostazioni → Registro HACCP).'})}};
  },
  registro_haccp: i => {
    const c = hcfg(); if (!c) return {dati: {errore: 'Il registro HACCP non è impostato: si imposta in Impostazioni → Registro HACCP.'}};
    const t = today(), mese = /^\d{4}-\d{2}$/.test(i.mese || '') ? i.mese : t.slice(0, 7);
    const giro = (x, tot) => x ? `${x.chi} alle ${hcOra(x.t)}${hcNnc(x) ? `, ${hcNnc(x)} NC: ${Object.values(x.nc).join('; ')}` : ''}` : tot ? 'mancano' : undefined;
    const giorni = hcGiorni(mese).filter(d => d <= t && (!c.dal || d >= c.dal)).map(d => { const x = hcRec(d); return x?.chiuso ? {data: d, chiuso: true} : {data: d, temperature: giro(x?.temp, c.temperature.length), pulizie: giro(x?.pul, c.pulizie.length)}; });
    return {dati: {mese, attivo: hcOn(), temperature: c.temperature.map(x => `${hcNome(x)} (${hcLimTxt(x)}, di solito ${hcDeg(x.solito)}${x.spento ? ', spento' : ''})`), pulizie: c.pulizie.map(hcNome), persone: c.persone, giorni}};
  },
};

/* --- prima di certi strumenti, quello che va aspettato: le fatture della posta scaricate e controllate da Claude --- */
const ASS_PRIMA = {
  fatture_da_importare: () => feAttendi(),
  importa_fattura: async i => { await feAttendi(); const t = feTrova(i); if (t.e) await feAttendi(45000, feAiAspetta(t.e)); },
  apri: i => ['fattura_da_importare', 'fatture_da_importare'].includes(i.cosa) ? feAttendi(20000) : null,
};

/* --- la conversazione mandata al ponte: dall'ultima domanda che ci sta (non si taglia fra uno strumento e il suo risultato) --- */
function assStoria() {
  const m = AS.msg, domanda = x => x.role === 'user' && (typeof x.content === 'string' || !x.content.some(b => b.type === 'tool_result'));
  let da = Math.max(0, m.length - 30);
  while (da < m.length - 1 && !domanda(m[da])) da++;
  while (da < m.length - 1 && JSON.stringify(m.slice(da)).length > 150000) { da++; while (da < m.length - 1 && !domanda(m[da])) da++; }
  return m.slice(da);
}
/* sì, no, annulla: con un riepilogo in attesa (o appena fatto) li fa l'app, senza chiedere a Claude. Le stesse frasi si
   dicono a mani libere quando il riepilogo si conferma, si lascia o si annulla con un tocco (vcEsito) */
/* il ragionamento di Claude (dal ponte 15): nei giri di una risposta torna al ponte così com'è, perché porta il piano
   (una produzione a voce: ricetta, lotti, quantità); non si mostra, e finita la risposta si toglie: la conversazione resta
   leggera, e non va a un modello diverso se intanto nella console lo si cambia */
const AS_PENSIERI = new Set(['thinking', 'redacted_thinking']);
function assSenzaPensieri(da) {
  for (const x of AS.msg.slice(da)) if (x.role === 'assistant' && Array.isArray(x.content) && x.content.some(b => AS_PENSIERI.has(b.type))) x.content = x.content.filter(b => !AS_PENSIERI.has(b.type));
}
const AS_ESITO = {fatto: 'Fatto.', cambiata: 'Nel frattempo i dati sono cambiati: controlla il riepilogo e conferma di nuovo.', errore: 'Non è riuscito: guarda il riepilogo.',
  lascia: 'Va bene, lascio stare.', annullato: 'Annullato: i dati sono tornati com’erano.', eliminato: 'Eliminato.'};
const AS_SI = /^(si|conferma|confermo|confermato|ok|okay|va bene|vai|procedi|fallo|fai pure|d'accordo|esatto|certo|perfetto)$/;
const AS_NO = /^(no|no grazie|lascia stare|lascia perdere|annulla|niente|non confermare|aspetta)$/;
const AS_ANNULLA = /^(annulla|annullalo|annullala|annulla tutto|annulla l'ultima( cosa)?|torna indietro)$/;
function assComando(testo) {
  const t = norm(testo).replace(/[’`]/g, "'").replace(/[.!?,;\s]+$/g, '').replace(/\s+/g, ' ').trim(), p = aziInAttesa();
  if (p && AS_SI.test(t)) return async () => {
    if (!p.norm.length) return 'Per eliminarlo per sempre tocca il tasto rosso.';
    const r = await aziConferma(p.vi);
    return AS_ESITO[r] || AS_ESITO.errore;
  };
  if (p && AS_NO.test(t)) return async () => { aziLascia(p.vi); return AS_ESITO.lascia; };
  const vi = !p && AS_ANNULLA.test(t) ? aziUltimaFatta() : -1;
  if (vi >= 0) return async () => (await aziAnnulla(vi)) ? AS_ESITO.annullato : 'Non si può annullare: correggi a mano.';
  return null;
}
async function assChiedi(testo) {
  testo = String(testo || '').trim().slice(0, 2000);
  if (!testo || AS.busy || AZI.lavora) { if (VC.on && !AS.busy) vcDopo(); return; }   // a mani libere non si resta in attesa
  const aiuto = !assOn();
  if (aiuto && !aiutoOn()) { toast('La chat non è disponibile: serve il servizio attivo.', true); return; }
  assModo();
  if (!aiuto) {
    const cmd = assComando(testo);
    if (cmd) {
      AS.vista.push({tu: testo}); assDipingi(true);
      const r = await cmd();
      AS.vista.push({ai: r, righe: [], prop: [], azioni: []}); assDipingi(true); vcRisposta(r);
      return;
    }
    const p = aziInAttesa(); if (p) aziLascia(p.vi);   // si parla d'altro: il riepilogo in attesa resta non confermato
  }
  const c = claudeCfg(), prima = AS.msg.length, ultimo = AS.msg[prima - 1], note = AS.note.splice(0);
  const parole = note.length ? `[App] ${note.join('. ')}.\n\n${testo}` : testo;
  // dopo una domanda finita senza risposta (troppi giri) l'ultimo messaggio è della persona: la domanda nuova si aggiunge lì
  if (ultimo?.role === 'user') ultimo.content = [...(typeof ultimo.content === 'string' ? [{type: 'text', text: ultimo.content}] : ultimo.content), {type: 'text', text: parole}];
  else AS.msg.push({role: 'user', content: parole});
  AS.vista.push({tu: testo}); AS.busy = true; assDipingi(true);
  if (VC.on) { VC.stato = 'penso'; vcMostra(); }
  // una risposta per richiesta: i testi dei giri uno dopo l'altro, poi le righe trovate, i riepiloghi da confermare e le azioni
  const voce = {ai: '', righe: [], prop: [], azioni: []}, aperture = [];
  let errore = '';
  try {
    for (let giro = 0; giro < (aiuto ? 1 : AS_GIRI); giro++) {
      const j = await claudeReq(c, aiuto ? {cosa: 'assistente', modo: 'aiuto', sistema: aiutoSistema(), strumenti: [], messaggi: assStoria(), domanda: true}
        : {cosa: 'assistente', sistema: assSistema(), strumenti: assStrumenti(), messaggi: assStoria(), domanda: giro === 0});
      if (typeof j.rimaste === 'number') AS.rimaste = j.rimaste;
      const cont = (Array.isArray(j.contenuto) ? j.contenuto : []).filter(b => b && (b.type === 'text' ? b.text : !aiuto && (b.type === 'tool_use' || AS_PENSIERI.has(b.type))));
      const vede = cont.filter(b => !AS_PENSIERI.has(b.type));
      AS.msg.push({role: 'assistant', content: vede.length ? cont : [{type: 'text', text: '…'}]});
      const usi = vede.filter(b => b.type === 'tool_use'), t = vede.filter(b => b.type === 'text').map(b => b.text).join('\n\n').trim();
      if (t) voce.ai = voce.ai ? `${voce.ai}\n\n${t}` : t;
      if ((t || usi.length) && !AS.vista.includes(voce)) AS.vista.push(voce);
      if (!usi.length) break;
      await Promise.all(usi.map(u => { try { return Promise.resolve(ASS_PRIMA[u.name]?.(u.input || {})).catch(() => {}); } catch { return null; } }));
      const ris = usi.map(u => {
        let r = null;
        // le azioni si preparano sui dati come se le proposte precedenti di questa risposta fossero già scritte
        try { r = ASS_FARE[u.name] ? ASS_FARE[u.name](u.input || {}) : aziSimula(aziInSospeso(voce), () => aziFai(u.name, u.input)); } catch { r = null; }
        r ||= {dati: {errore: AZI_FARE[u.name] || ASS_FARE[u.name] ? 'Non è riuscito: riprova o chiedi in un altro modo.' : 'Questo strumento non c’è.'}};
        if (r.righe) {   // le stesse righe chieste due volte si mostrano una volta
          const k = JSON.stringify(r.righe.k ? [r.righe.k, r.righe.ids] : r.righe.lista || r.righe.lotti || r.righe.prezzi || ['fatture', r.righe.fatture]);
          if (!voce.righe.some(x => x.chiave === k)) voce.righe.push({...r.righe, chiave: k});
        }
        if (r.proposta) voce.prop.push(AS.prop.push({...r.proposta, strumento: u.name, input: clone(u.input || {}), stato: 'attesa'}) - 1);
        if (r.azione) { voce.azioni.push(r.azione); if (r.azione.apri) aperture.push(r.azione.apri); }
        return {type: 'tool_result', tool_use_id: u.id, content: JSON.stringify(r.dati ?? {}).replace(/\u00a0/g, ' ')};   // per Claude, spazi normali
      });
      AS.msg.push({role: 'user', content: ris});
      assDipingi(true);
    }
  } catch (e) {
    AS.msg.length = prima; if (ultimo?.role === 'user') ultimo.content.pop();   // la richiesta non c'è stata: si può riprovare
    AS.note.unshift(...note);
    for (const k of voce.prop) AS.prop[k].stato = 'scartata';
    errore = assErr(e, aiuto);
    AS.vista.push({err: errore, riprova: testo});
  } finally { assSenzaPensieri(prima); AS.busy = false; assDipingi(true); }
  if (aperture.length) { const a = aperture[aperture.length - 1]; if (a.k === 'sez') vcSpegni(); aziApriEsegui(a); }
  vcRisposta(errore || assDaLeggere(voce));
}
/* quello che si legge a voce: la risposta, e cosa fare con il riepilogo se Claude non l'ha detto */
function assDaLeggere(v) {
  let t = String(v.ai || '').trim();
  const ps = (v.prop || []).map(i => AS.prop[i]).filter(Boolean);
  if (ps.some(p => !p.elimina && p.stato === 'attesa') && !/\?\s*$/.test(t)) t += (t ? ' ' : '') + 'Confermi?';
  if (ps.some(p => p.elimina && p.stato === 'attesa') && !/tasto rosso/i.test(t)) t += (t ? ' ' : '') + 'Per eliminarlo per sempre tocca il tasto rosso.';
  return t;
}
function assErr(e, aiuto) {
  const c = e?.code, j = e?.j || {};
  if (c === 'tetto') return aiuto ? `Le domande alla chat Aiuto di questo mese sono finite${j.tetto ? ` (${j.tetto})` : ''}: ripartono il primo del mese. Per l’assistenza: Impostazioni → Aiuto.`
    : `Le richieste all’assistente di questo mese sono finite${j.tetto ? ` (${j.tetto})` : ''}: ripartono il primo del mese. Intanto trovi tutto con la lente; per l’assistenza: Impostazioni → Aiuto.`;
  if (c === 'piano') return 'L’assistente non è nel piano di questo bar: c’è la chat Aiuto, in Impostazioni → Aiuto. Per averlo, chiedi a chi ti ha installato Barista Flow.';
  if (c === 'limitato' || c === 'sospeso') return `${aiuto ? 'La chat Aiuto è ferma' : 'L’assistente è fermo'} per questo bar: trovi i dettagli in Oggi.`;
  if (c === 'foto') return 'Il servizio va aggiornato per usare l’assistente: avvisa chi ti ha installato Barista Flow.';
  if (c === 'richiesta') return 'La conversazione è diventata troppo lunga: tocca «Nuova conversazione» e chiedi di nuovo.';
  if (c === 'rifiuto') return 'A questa domanda l’assistente non risponde: prova a chiederla in un altro modo.';
  if (c === 'chiave_api' || c === 'crediti') return 'L’assistente non è disponibile in questo momento: avvisa chi ti ha installato Barista Flow.';
  if (c === 'occupato') return 'Claude è molto occupato: riprova tra un minuto.';
  if (c === 'codice') return claudeErr(e);
  if (e?.name === 'AbortError') return 'La risposta ci ha messo troppo: riprova.';
  if (!navigator.onLine) return 'Sei senza connessione: l’assistente ha bisogno della rete.';
  return 'L’assistente non ha risposto: riprova.';
}
function assApriModulo(m) {
  if (!m || !guard()) return;
  if (m.t === 'produzione') { if (S.data.ricette.has(m.ricId)) { sincroFresco(); formProduzione(m.ricId, {qta: m.qta, data: m.data}); } }
  else if (m.t === 'acquisto') formDocumento(null, m.pre);
  else if (m.t === 'scarico') { if (itemOf(m.mov.tipo, m.mov.id)) formMov(m.mov); }
  else if (m.t === 'articolo') formArticolo(null, null, m.pre);
}

/* --- la chat --- */
async function sheetAssistente() {
  // cosa sa fare il ponte (il piano del bar, un aggiornamento appena fatto): se non si sa da poco, si richiede
  if (!assOn() && !aiutoOn()) await servFresco(15e3); else servFresco();
  const ass = assOn();
  if (!ass && !aiutoOn()) { toast('La chat si usa con il servizio attivo: Impostazioni → Servizio e collegamenti.', true); return; }
  if (top()?.isAss) return;
  assModo();
  const sc = servCache(), rim = ass ? sc?.assistenteRimaste : sc?.aiutoRimaste;
  if (AS.rimaste == null && typeof rim === 'number') AS.rimaste = rim;
  const o = openSheet({title: ass ? 'Assistente' : 'Aiuto', isAss: true, live: true, tall: true, body: assCorpo,
    onClose: () => { assMicStop(); vcSpegni(); },
    foot: () => `${assOn() ? `<div class="ass-voce" id="ass-voce" role="status" data-stato="${VC.stato}"${VC.on ? '' : ' hidden'}><span class="ass-onda" aria-hidden="true"><i></i><i></i><i></i><i></i></span><span class="t">${esc(VC_TESTI[VC.stato] || 'A mani libere')}</span><button type="button" class="btn sm" data-act="ass-voce-fine">Fine</button></div>` : ''}
      <div class="ass-in"><textarea id="ass-q" rows="1" maxlength="2000" enterkeyhint="send" placeholder="${assOn() ? (VC.on ? 'A mani libere' : 'Chiedi, scrivi o parla…') : 'Chiedi come si usa l’app…'}" aria-label="${assOn() ? 'Scrivi all’assistente' : 'Scrivi alla chat Aiuto'}"></textarea><button type="button" class="btn mic${VC.on ? ' on' : ''}" data-act="ass-mic" aria-label="${assOn() && vcPuo() ? 'Parla a mani libere' : 'Detta'}" aria-pressed="${VC.on}">${IC.mic}</button><button type="button" class="btn pri" data-act="ass-invia" aria-label="Invia">${IC.send}</button></div>`});
  const b = $('.sh-body', o.el); b.scrollTop = b.scrollHeight;
  $('#ass-q', o.el)?.focus({preventScroll: true});
}
const AS_SUGG = ['Registra una produzione di biscotti', 'Ho buttato mezzo chilo di burro scaduto', 'Quali fatture ho ricevuto ad agosto?', 'Cosa scade questa settimana?', 'Conferma le pulizie di oggi'];
const AIUTO_SUGG = ['Come registro una fattura?', 'Come si fa una scheda tecnica?', 'Come collego l’iPad allo stesso bar?', 'Come si elimina un articolo?'];
function assCorpo() {
  const ass = assOn(), cosa = ass ? ['richiesta', 'richieste'] : ['domanda', 'domande'];
  const pochi = AS.rimaste != null && AS.rimaste <= 10 ? `<p class="hint">${AS.rimaste ? `Ti ${AS.rimaste === 1 ? `resta una ${cosa[0]}` : `restano ${AS.rimaste} ${cosa[1]}`} questo mese.` : `Le ${cosa[1]} di questo mese sono finite.`}</p>` : '';
  if (!AS.vista.length) return ass ? `<div class="ass-intro"><p>Chiedimi dei dati del bar, o dimmi cosa registrare, cambiare o eliminare: preparo il riepilogo e confermi tu. Tocca il microfono per parlarmi a mani libere.</p>
    <div class="ass-sugg">${(postaCoda().length ? ['Importa le fatture arrivate dalla posta', ...AS_SUGG.slice(0, 4)] : AS_SUGG).map(s => `<button type="button" class="dchip" data-act="ass-sugg" data-v="${esc(s)}">${esc(s)}</button>`).join('')}</div>
    <p class="hint">Risponde Claude, un’intelligenza artificiale: può sbagliare. Ogni modifica la confermi tu, e si può annullare. Per parlare con una persona: Impostazioni → Aiuto.</p>
    <p class="hint"><button type="button" class="lnk ass-vc" data-act="voce-apri">${IC.voce}<span>La voce che ti risponde: ${esc(voceRiassunto())}</span></button></p>${pochi}</div>`
    : `<div class="ass-intro"><p>Chiedimi come si usa Barista Flow: dove si trova una funzione, come si fa una cosa, passo per passo.</p>
    <div class="ass-sugg">${AIUTO_SUGG.map(s => `<button type="button" class="dchip" data-act="ass-sugg" data-v="${esc(s)}">${esc(s)}</button>`).join('')}</div>
    <p class="hint">Risponde Claude, un’intelligenza artificiale: può sbagliare, e non vede i dati del bar. Per parlare con una persona: Impostazioni → Aiuto.</p>${pochi}</div>`;
  return `<div class="ass-top">${ass ? `<button type="button" class="lnk ass-vc" data-act="voce-apri">${IC.voce}<span>${esc(voceRiassunto())}</span></button>` : ''}<button type="button" class="lnk" data-act="ass-nuova" ${AS.busy ? 'disabled' : ''}>Nuova conversazione</button></div>
    <div class="ass-log" role="log" aria-live="polite">${AS.vista.map(assVoce).join('')}${AS.busy ? '<div class="ass-ai ass-busy" aria-label="Sto pensando"><span class="ass-dots" aria-hidden="true"><i></i><i></i><i></i></span></div>' : ''}</div>${pochi}`;
}
function assVoce(v, n) {
  if (v.tu) return `<div class="ass-tu">${esc(v.tu)}</div>`;
  if (v.err) return `<div class="ass-ai ass-err"><p>${esc(v.err)}</p>${v.riprova && n === AS.vista.length - 1 ? `<p><button type="button" class="btn sm" data-act="ass-riprova" data-v="${esc(v.riprova)}">Riprova</button></p>` : ''}</div>`;
  return `<div class="ass-ai">${v.ai ? assTesto(v.ai) : ''}${(v.righe || []).map((r, m) => assRighe(r, `${n}.${m}`)).join('')}${aziCarte(v, n)}</div>`;
}
/* le righe trovate: le vere righe dell'app (si toccano, hanno ⋮), rilette adesso; le prime 6, poi «Vedi tutti» nella lente */
function assRighe(r, dove) {
  const Dd = drv();
  const di = (k, id) => k === 'prod' ? Dd.prod.get(id) : k === 'acq' ? Dd.acq.get(id) : k === 'doc' ? S.data.documenti.get(id) : k === 'art' ? S.data.articoli.get(id) : k === 'ric' ? S.data.ricette.get(id) : S.data.fornitori.get(id);
  const riga = (k, id) => { const x = di(k, id); return x ? cercaRiga(k, x) : ''; };
  if (r.fatture) {   // le fatture da importare: si toccano e si aprono
    const tutte = feTutte(), xs = r.fatture.map(k => tutte.find(e => e.key === k)).filter(e => e?.f);
    return xs.length ? `<div class="list">${xs.slice(0, 6).map(e => feRiga(e, `data-act="fe-open-k" data-k="${esc(e.key)}"`)).join('')}</div>${xs.length > 6 ? `<button type="button" class="lnk ass-tutti" data-act="fe-import">Vedi tutte le ${xs.length} in «Importa fatture»</button>` : ''}` : '';
  }
  if (r.prezzi) { const a = S.data.articoli.get(r.prezzi); return a ? `<div class="list"><button type="button" class="row" data-act="open-prezzi" data-id="${esc(a.id)}">${av(IC.trend, 'tint')}<span class="m"><b>Prezzi di ${esc(a.nome)}</b><span>Storico, grafico e fornitori</span></span></button></div>` : ''; }
  const coppie = r.k ? r.ids.map(id => [r.k, id]) : r.lista || r.lotti || [];
  const vis = coppie.map(([k, id]) => riga(k, id)).filter(Boolean);
  if (!vis.length) return '';
  let tutti = '';
  if (vis.length > 6) {
    if (r.k) tutti = `<button type="button" class="lnk ass-tutti" data-act="ass-tutti" data-v="${dove}">Vedi tutti i ${vis.length} nella ricerca</button>`;
    else tutti = `<p class="hint">E altri ${vis.length - 6}.</p>`;
  }
  return `<div class="list">${vis.slice(0, 6).join('')}</div>${tutti}`;
}
/* il testo di Claude: paragrafi, elenchi e grassetto, tutto il resto come testo */
function assTesto(t) {
  const out = []; let p = [], ul = null;
  const chiudiP = () => { if (p.length) { out.push(`<p>${p.join('<br>')}</p>`); p = []; } }, chiudiUl = () => { if (ul) { out.push(`<ul>${ul.join('')}</ul>`); ul = null; } };
  for (const riga of esc(String(t || '').trim()).replace(/\*\*(.+?)\*\*/g, '<b>$1</b>').split('\n')) {
    const l = riga.replace(/^#{1,6}\s+/, ''), m = /^\s*(?:[-•*]|\d+[.)])\s+(.*)$/.exec(l);
    if (m) { chiudiP(); (ul ||= []).push(`<li>${m[1]}</li>`); }
    else if (!l.trim()) { chiudiP(); chiudiUl(); }
    else { chiudiUl(); p.push(l); }
  }
  chiudiP(); chiudiUl();
  return out.join('');
}
function assDipingi(giu) {
  const o = stack.find(x => x.isAss); if (!o) return;
  const b = $('.sh-body', o.el), y = b.scrollTop; paintSheet(o);
  b.scrollTop = giu ? b.scrollHeight : y;
}
function assAltezza(t) { t.style.height = 'auto'; t.style.height = Math.min(140, t.scrollHeight + 2) + 'px'; }
function assInvia() {
  const t = $('#ass-q'); if (!t || AS.busy) return;
  if (AS_MIC.attivo) assMicStop();   // si manda quello che si è dettato fin qui
  const v = t.value.trim(); if (!v) { t.focus(); return; }
  t.value = ''; assAltezza(t); assChiedi(v);
}

/* --- il microfono: la dettatura del telefono (Web Speech API, in italiano). Il testo dettato va nel campo, dopo quello
   già scritto: si rilegge e si manda con ↑. Dove la dettatura del browser non c'è, o non parte, il tocco apre la tastiera
   e dice dov'è il suo microfono. --- */
const AS_MIC = {rec: null, base: '', attivo: false, partito: false, errore: ''};
const AS_TASTIERA = 'Per dettare tocca il microfono della tastiera. Se non c’è: Impostazioni del telefono → Generali → Tastiera → Dettatura.';
function assMic() {
  const t = $('#ass-q'); if (!t) return;
  if (AS_MIC.attivo) { assMicStop(); return; }
  const R = window.SpeechRecognition || window.webkitSpeechRecognition;
  let r = null; try { r = R ? new R() : null; } catch { r = null; }
  if (!r) { t.focus(); toast(AS_TASTIERA); return; }
  r.lang = 'it-IT'; r.interimResults = true; r.continuous = false; r.maxAlternatives = 1;
  Object.assign(AS_MIC, {rec: r, base: t.value.trim(), attivo: true, partito: false, errore: ''});
  r.onstart = () => { AS_MIC.partito = true; };
  r.onresult = e => {
    let detto = '';
    for (const x of e.results) detto += x[0]?.transcript || '';
    const q = $('#ass-q'); if (!q) return;
    q.value = [AS_MIC.base, detto.trim()].filter(Boolean).join(' '); assAltezza(q);
  };
  r.onerror = e => { AS_MIC.errore = e?.error || 'errore'; };
  r.onend = () => {
    if (AS_MIC.rec !== r) return;
    const err = AS_MIC.errore; Object.assign(AS_MIC, {rec: null, attivo: false, errore: ''}); assMicStato();
    if (err && err !== 'aborted') toast(assMicErr(err), err !== 'no-speech');
  };
  assMicStato();
  try { r.start(); } catch { Object.assign(AS_MIC, {rec: null, attivo: false}); assMicStato(); t.focus(); toast(AS_TASTIERA); return; }
  setTimeout(() => {   // il permesso chiesto e mai arrivato, o una dettatura che non parte: si torna alla tastiera
    if (AS_MIC.rec === r && !AS_MIC.partito) { AS_MIC.errore = 'non-parte'; try { r.abort(); } catch { r.onend(); } }
  }, 15000);
}
function assMicStop() { const r = AS_MIC.rec; if (!r) return; try { r.stop(); } catch { r.onend?.(); } }
function assMicStato() {
  const b = $('[data-act=ass-mic]'), t = $('#ass-q');
  if (b) { b.classList.toggle('on', AS_MIC.attivo); b.setAttribute('aria-pressed', String(AS_MIC.attivo)); b.setAttribute('aria-label', AS_MIC.attivo ? 'Ferma la dettatura' : 'Detta'); }
  if (t) t.placeholder = AS_MIC.attivo ? 'Ti ascolto…' : assOn() ? 'Chiedi, scrivi o parla…' : 'Chiedi come si usa l’app…';
}
function assMicErr(e) {
  if (e === 'not-allowed' || e === 'service-not-allowed') return 'Per dettare servono il permesso del microfono e la Dettatura accesa (Impostazioni del telefono → Generali → Tastiera). Intanto puoi usare il microfono della tastiera.';
  if (e === 'no-speech') return 'Non ho sentito niente: tocca il microfono e parla.';
  if (e === 'audio-capture') return 'Il microfono non è disponibile.';
  if (e === 'network') return 'Per dettare serve la rete.';
  if (e === 'language-not-supported') return 'La dettatura in italiano non c’è su questo dispositivo: usa il microfono della tastiera.';
  if (e === 'non-parte') return 'La dettatura non è partita. ' + AS_TASTIERA;
  return 'La dettatura non è riuscita: riprova, o usa il microfono della tastiera.';
}
