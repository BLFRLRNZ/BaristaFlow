/* ---------- l'assistente: chiedi, cerca, registra ----------
   Una chat con Claude che passa dal ponte, come la lettura delle etichette (servizio attivo, un tetto di domande al
   mese). Risponde su come si usa l'app, con la guida dell'app (src/guida.md), e sul lavoro del bar. I dati li legge
   con gli strumenti qui sotto, che girano sul telefono: Claude chiede, per esempio, «lotti prodotti dal 1° al 31
   agosto», l'app cerca nei suoi dati e gli manda solo quello che serve alla risposta; sotto la risposta si vedono
   le righe vere, da toccare. Per registrare prepara il modulo compilato (produzione, acquisto, scarico, articolo):
   la persona controlla e salva. L'assistente non scrive mai nei dati da solo. */
const AS = {msg: [], vista: [], busy: false, moduli: [], rimaste: null};
const AS_GIRI = 5;   // giri di strumenti per domanda, al massimo
const GUIDA = /*GUIDA*/'';
const assOn = () => claudeOn() && servCache()?.assistente === true;

/* --- le istruzioni dell'app: oggi, il bar, come usare gli strumenti, la guida --- */
function assSistema() {
  const c = cfg(), t = today(), d = parseIso(t);
  const giorno = d.toLocaleDateString('it-IT', {weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC'});
  return `Oggi è ${giorno} (${t}).${c.nome ? ` Il bar si chiama ${c.nome}.` : ''} ${vendite() ? 'Le vendite si scaricano al Banco.' : 'Le vendite non si scaricano: dei prodotti fatti si seguono solo le scadenze.'}
Come lavori dentro l'app:
- Per i dati del bar usa gli strumenti. Nelle date scrivi AAAA-MM-GG; un mese intero va dal primo all'ultimo giorno; «la settimana scorsa», «quest'anno» e simili calcolali da oggi.
- Sotto la tua risposta l'app mostra le righe trovate dagli strumenti, che si possono toccare: tu riassumi (quanti sono, i totali, cosa spicca) senza ricopiarle tutte.
- Per registrare usa gli strumenti prepara_…: l'app apre il modulo compilato; poi di' in una frase che il modulo è pronto da controllare e salvare. Se un nome è ambiguo o manca qualcosa che serve (per esempio la quantità), chiedilo prima.
- Unità: kg, g, l, ml, pz. Importi e prezzi sono in euro senza IVA.
- Rispondi breve, senza titoli; elenchi solo se servono.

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
      tipo_documento: {type: 'string', enum: ['fattura', 'ddt', 'scontrino', 'inventario']},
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
  {name: 'prepara_produzione', description: 'Prepara il modulo «Nuova produzione» con scheda, quantità e data. La persona controlla e salva.',
    input_schema: {type: 'object', properties: {scheda: {type: 'string'}, quantita: {type: 'number'}, unita: AS_U, data: AS_DATA}, required: ['scheda', 'quantita']}},
  {name: 'prepara_acquisto', description: 'Prepara il modulo «Registra acquisto» con fornitore, tipo, numero, data e righe. Una riga in pezzi di un articolo che si compra a peso o a volume vale come numero di confezioni. La persona controlla e salva.',
    input_schema: {type: 'object', properties: {fornitore: {type: 'string'}, tipo: {type: 'string', enum: ['fattura', 'ddt', 'scontrino']}, numero: {type: 'string'}, data: AS_DATA,
      righe: {type: 'array', items: {type: 'object', properties: {articolo: {type: 'string'}, quantita: {type: 'number'}, unita: AS_U, importo: {type: 'number', description: 'Euro senza IVA della riga'}, lotto: {type: 'string'}, scadenza: AS_DATA}, required: ['articolo', 'quantita']}}},
      required: ['righe']}},
  {name: 'prepara_scarico', description: 'Prepara il modulo di scarico (vendita, scarto o uso interno) di un articolo o di un prodotto. La persona controlla e salva.',
    input_schema: {type: 'object', properties: {cosa: {type: 'string', description: 'Nome dell’articolo o del prodotto'}, quantita: {type: 'number'}, unita: AS_U, motivo: {type: 'string', enum: ['vendita', 'scarto', 'uso']}}, required: ['cosa']}},
  {name: 'prepara_articolo', description: 'Prepara il modulo «Nuovo articolo» con nome, tipo e confezione. La persona completa e salva.',
    input_schema: {type: 'object', properties: {nome: {type: 'string'}, tipo: {type: 'string', enum: ['materia', 'rivendita', 'imballaggio']}, confezione_quantita: {type: 'number'}, confezione_unita: {type: 'string', enum: ['kg', 'g', 'l', 'ml', 'pz']}}, required: ['nome']}},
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
  if (k === 'doc') return {documento: docName(x), tipo: TIPI[x.tipo] || x.tipo, data: x.data || null, fornitore: fornName(x.fornitoreId) || null, righe: (x.righe || []).length, totale_senza_iva: r6(docTot(x)),
    articoli: [...new Set((x.righe || []).map(r => S.data.articoli.get(r.articoloId)?.nome).filter(Boolean))].slice(0, 8), solo_storico_prezzi: x.soloPrezzi || undefined};
  if (k === 'art') { const s = artStock(x.id); return {nome: x.nome, tipo: CAT[x.categoria] || CAT.materia, giacenza: s.usable, unita: unitOk(x.unita), scaduto: s.expired || undefined, prossima_scadenza: s.next || undefined, confezione: confTesto(x.confezione) || undefined, fornitore_abituale: fornName(x.fornitoreId) || undefined, archiviato: x.archiviato || undefined}; }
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
    const xs = cercaTipo(k, f), dati = {totale: xs.length, elementi: xs.slice(0, 40).map(x => assRec(k, x))};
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
  prepara_produzione: i => {
    const t = assTrova([...S.data.ricette.values()].filter(r => !r.archiviato), i.scheda); if (!t.x) return assNo(t, 'schede');
    const r = t.x, u = unitOk(r.resaUnita) || 'pz', q = +i.quantita;
    if (!(q > 0)) return {dati: {errore: 'Manca la quantità: chiedila.'}};
    let qb = conv(q, U[i.unita] ? i.unita : u, u, +r.pesoPz || 0);
    if (!(qb > 0)) return {dati: {errore: `«${r.nome}» si produce in ${u === 'pz' ? 'pezzi' : u}${u === 'pz' ? ' e la scheda non ha il peso di un pezzo' : ''}: chiedi la quantità in ${u === 'pz' ? 'pezzi' : u}.`}};
    if (u === 'pz') qb = Math.max(1, Math.round(qb));
    const data = isoOk(i.data) && i.data <= today() ? i.data : today();
    return {dati: {pronto: true, scheda: r.nome, quantita: r6(qb), unita: u, data}, modulo: {t: 'produzione', ricId: r.id, qta: fmtIn(r6(qb)), data, desc: `Nuova produzione: ${r.nome}, ${fmtQ(r6(qb), u)}`}};
  },
  prepara_acquisto: i => {
    const ft = i.fornitore ? assTrova([...S.data.fornitori.values()], i.fornitore) : null;
    if (ft && !ft.x) return {dati: {errore: ft.no === 'ambiguo' ? 'Più fornitori con questo nome: chiedi quale.' : 'Fornitore non trovato: chiedi il nome giusto, oppure prepara il modulo senza fornitore.', candidati: ft.candidati || []}};
    const arts = [...S.data.articoli.values()].filter(a => !a.archiviato), righe = [], problemi = [];
    for (const g of (Array.isArray(i.righe) ? i.righe : []).slice(0, 30)) {
      const t = assTrova(arts, g.articolo);
      if (!t.x) { problemi.push({articolo: String(g.articolo || ''), problema: t.no === 'ambiguo' ? 'più articoli con questo nome' : 'articolo non trovato: si crea con prepara_articolo', candidati: t.candidati || []}); continue; }
      const a = t.x, base = unitOk(a.unita) || 'kg', ok = buyUnits(base);
      let q = +g.quantita, u = U[g.unita] ? g.unita : base;
      if (!(q > 0)) { problemi.push({articolo: a.nome, problema: 'manca la quantità'}); continue; }
      if (!ok.includes(u)) {   // «2 confezioni» di un articolo a peso: con la sua confezione
        const c = a.confezione, x = u === 'pz' && +c?.qta > 0 ? conv(q * +c.qta, c.unita, base) : NaN;
        if (!(x > 0)) { problemi.push({articolo: a.nome, problema: `si compra in ${ok.join(' o ')}`}); continue; }
        q = r6(x); u = base;
      }
      righe.push({articoloId: a.id, qta: fmtIn(r6(q)), unita: u, importo: +g.importo >= 0 && g.importo !== '' && g.importo != null ? fmtIn(r6(+g.importo)) : '', lotto: String(g.lotto || '').slice(0, 60), scadenza: isoOk(g.scadenza)});
    }
    if (problemi.length) return {dati: {errore: 'Alcune righe non vanno: chiedi o correggi prima di preparare il modulo.', righe: problemi}};
    if (!righe.length) return {dati: {errore: 'Nessuna riga: chiedi cosa è arrivato.'}};
    const tipo = TIPI[i.tipo] && i.tipo !== 'inventario' ? i.tipo : '', f = ft?.x;
    return {dati: {pronto: true, fornitore: f?.nome || null, righe: righe.length},
      modulo: {t: 'acquisto', pre: {fornitoreId: f?.id || '', tipo, numero: String(i.numero || '').slice(0, 40), data: isoOk(i.data), righe}, desc: `Acquisto${f ? ' da ' + f.nome : ''}: ${righe.length === 1 ? '1 riga' : righe.length + ' righe'}`}};
  },
  prepara_scarico: i => {
    const xs = [...[...S.data.articoli.values()].filter(a => !a.archiviato).map(it => ({tipo: 'art', it, nome: it.nome})), ...[...S.data.ricette.values()].filter(r => !r.archiviato).map(it => ({tipo: 'ric', it, nome: it.nome}))];
    const t = assTrova(xs, i.cosa); if (!t.x) return assNo(t, 'cose');
    const {tipo, it} = t.x, base = baseOf(tipo, it);
    let q = '';
    if (+i.quantita > 0) { const x = conv(+i.quantita, U[i.unita] ? i.unita : base, base, +it.pesoPz || 0); if (!(x > 0)) return {dati: {errore: `«${it.nome}» si scarica in ${base}: chiedi la quantità in ${base}.`}}; q = fmtIn(r6(x)); }
    const motivo = ['vendita', 'scarto', 'uso'].includes(i.motivo) ? i.motivo : '';
    return {dati: {pronto: true, cosa: it.nome, quantita: q ? r6(pnum(q)) : null, unita: base, motivo: motivo || null},
      modulo: {t: 'scarico', mov: {item: true, tipo, id: it.id, qta: q, motivo}, desc: `Scarico: ${it.nome}${q ? ', ' + fmtQ(pnum(q), base) : ''}`}};
  },
  prepara_articolo: i => {
    const nome = String(i.nome || '').replace(/\s+/g, ' ').trim().slice(0, 80);
    if (!nome) return {dati: {errore: 'Manca il nome: chiedilo.'}};
    const gia = [...S.data.articoli.values()].find(a => norm(a.nome).trim() === norm(nome));
    if (gia) return {dati: {errore: `«${gia.nome}» c’è già${gia.archiviato ? ', archiviato' : ''}.`}};
    const c = +i.confezione_quantita > 0 ? confComoda(+i.confezione_quantita, i.confezione_unita) : null;
    const pre = {nome: nome[0].toUpperCase() + nome.slice(1), categoria: CAT[i.tipo] ? i.tipo : 'materia', ...(c ? {confQta: fmtIn(c.qta), confUnita: c.unita, unita: confBase(c.unita)} : {})};
    return {dati: {pronto: true, nome: pre.nome}, modulo: {t: 'articolo', pre, desc: `Nuovo articolo: ${pre.nome}`}};
  },
};

/* --- la conversazione mandata al ponte: dall'ultima domanda che ci sta (non si taglia fra uno strumento e il suo risultato) --- */
function assStoria() {
  const m = AS.msg, domanda = x => x.role === 'user' && (typeof x.content === 'string' || !x.content.some(b => b.type === 'tool_result'));
  let da = Math.max(0, m.length - 30);
  while (da < m.length - 1 && !domanda(m[da])) da++;
  while (da < m.length - 1 && JSON.stringify(m.slice(da)).length > 150000) { da++; while (da < m.length - 1 && !domanda(m[da])) da++; }
  return m.slice(da);
}
async function assChiedi(testo) {
  testo = String(testo || '').trim().slice(0, 2000);
  if (!testo || AS.busy) return;
  if (!assOn()) { toast('L’assistente non è disponibile: serve il servizio attivo.', true); return; }
  const c = claudeCfg(), prima = AS.msg.length, ultimo = AS.msg[prima - 1];
  // dopo una domanda finita senza risposta (troppi giri) l'ultimo messaggio è della persona: la domanda nuova si aggiunge lì
  if (ultimo?.role === 'user') ultimo.content = [...(typeof ultimo.content === 'string' ? [{type: 'text', text: ultimo.content}] : ultimo.content), {type: 'text', text: testo}];
  else AS.msg.push({role: 'user', content: testo});
  AS.vista.push({tu: testo}); AS.busy = true; assDipingi(true);
  // una risposta per domanda: i testi dei giri uno dopo l'altro, poi le righe trovate e i moduli preparati
  const moduli = [], voce = {ai: '', righe: [], moduli: []};
  try {
    for (let giro = 0; giro < AS_GIRI; giro++) {
      const j = await claudeReq(c, {cosa: 'assistente', sistema: assSistema(), strumenti: ASS_STRUMENTI, messaggi: assStoria(), domanda: giro === 0});
      if (typeof j.rimaste === 'number') AS.rimaste = j.rimaste;
      const cont = (Array.isArray(j.contenuto) ? j.contenuto : []).filter(b => b && (b.type === 'text' ? b.text : b.type === 'tool_use'));
      AS.msg.push({role: 'assistant', content: cont.length ? cont : [{type: 'text', text: '…'}]});
      const usi = cont.filter(b => b.type === 'tool_use'), t = cont.filter(b => b.type === 'text').map(b => b.text).join('\n\n').trim();
      if (t) voce.ai = voce.ai ? `${voce.ai}\n\n${t}` : t;
      if ((t || usi.length) && !AS.vista.includes(voce)) AS.vista.push(voce);
      if (!usi.length) break;
      const ris = usi.map(u => {
        let r; try { r = (ASS_FARE[u.name] || (() => ({dati: {errore: 'Questo strumento non c’è.'}})))(u.input || {}); } catch { r = {dati: {errore: 'Non è riuscito: riprova o chiedi in un altro modo.'}}; }
        if (r.righe) {   // le stesse righe chieste due volte si mostrano una volta
          const k = JSON.stringify(r.righe.k ? [r.righe.k, r.righe.ids] : r.righe.lista || r.righe.lotti || r.righe.prezzi);
          if (!voce.righe.some(x => x.chiave === k)) voce.righe.push({...r.righe, chiave: k});
        }
        if (r.modulo) { AS.moduli.push(r.modulo); voce.moduli.push(AS.moduli.length - 1); moduli.push(r.modulo); }
        return {type: 'tool_result', tool_use_id: u.id, content: JSON.stringify(r.dati ?? {})};
      });
      AS.msg.push({role: 'user', content: ris});
      assDipingi(true);
    }
  } catch (e) {
    AS.msg.length = prima; if (ultimo?.role === 'user') ultimo.content.pop();   // la domanda non c'è stata: si può riprovare
    AS.vista.push({err: assErr(e), riprova: testo});
  } finally { AS.busy = false; assDipingi(true); }
  if (moduli.length) assApriModulo(moduli[moduli.length - 1]);
}
function assErr(e) {
  const c = e?.code, j = e?.j || {};
  if (c === 'tetto') return `Le domande all’assistente di questo mese sono finite${j.tetto ? ` (${j.tetto})` : ''}: ripartono il primo del mese. Intanto trovi tutto con la lente; per l’assistenza: Impostazioni → Aiuto.`;
  if (c === 'limitato' || c === 'sospeso') return 'L’assistente è fermo per questo bar: trovi i dettagli in Oggi.';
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
function sheetAssistente() {
  if (!assOn()) { toast('L’assistente si usa con il servizio attivo: Impostazioni → Servizio e collegamenti.', true); return; }
  if (top()?.isAss) return;
  if (AS.rimaste == null && typeof servCache()?.assistenteRimaste === 'number') AS.rimaste = servCache().assistenteRimaste;
  const o = openSheet({title: 'Assistente', isAss: true, live: true, tall: true, body: assCorpo,
    onClose: () => assMicStop(),
    foot: () => `<div class="ass-in"><textarea id="ass-q" rows="1" maxlength="2000" enterkeyhint="send" placeholder="Chiedi o detta…" aria-label="Scrivi all’assistente"></textarea><button type="button" class="btn mic" data-act="ass-mic" aria-label="Detta" aria-pressed="false">${IC.mic}</button><button type="button" class="btn pri" data-act="ass-invia" aria-label="Invia">${IC.send}</button></div>`});
  const b = $('.sh-body', o.el); b.scrollTop = b.scrollHeight;
  $('#ass-q', o.el)?.focus({preventScroll: true});
}
const AS_SUGG = ['Registra una produzione di biscotti', 'Quali fatture ho ricevuto ad agosto?', 'Cosa scade questa settimana?', 'Quanta farina ho in magazzino?', 'Come si elimina un articolo?'];
function assCorpo() {
  const pochi = AS.rimaste != null && AS.rimaste <= 10 ? `<p class="hint">${AS.rimaste ? `Ti restano ${AS.rimaste === 1 ? 'una domanda' : AS.rimaste + ' domande'} questo mese.` : 'Le domande di questo mese sono finite.'}</p>` : '';
  if (!AS.vista.length) return `<div class="ass-intro"><p>Chiedimi dei dati del bar, fammi preparare una registrazione o chiedimi come si usa l’app. Per dettare tocca il microfono.</p>
    <div class="ass-sugg">${AS_SUGG.map(s => `<button type="button" class="dchip" data-act="ass-sugg" data-v="${esc(s)}">${esc(s)}</button>`).join('')}</div>
    <p class="hint">Risponde Claude, un’intelligenza artificiale: può sbagliare. Le registrazioni le prepara nel modulo, e salvi tu. Per parlare con una persona: Impostazioni → Aiuto.</p>${pochi}</div>`;
  return `<div class="ass-top"><button type="button" class="lnk" data-act="ass-nuova" ${AS.busy ? 'disabled' : ''}>Nuova conversazione</button></div>
    <div class="ass-log" role="log" aria-live="polite">${AS.vista.map(assVoce).join('')}${AS.busy ? '<div class="ass-ai ass-busy" aria-label="Sto pensando"><span class="ass-dots" aria-hidden="true"><i></i><i></i><i></i></span></div>' : ''}</div>${pochi}`;
}
function assVoce(v, n) {
  if (v.tu) return `<div class="ass-tu">${esc(v.tu)}</div>`;
  if (v.err) return `<div class="ass-ai ass-err"><p>${esc(v.err)}</p>${v.riprova && n === AS.vista.length - 1 ? `<p><button type="button" class="btn sm" data-act="ass-riprova" data-v="${esc(v.riprova)}">Riprova</button></p>` : ''}</div>`;
  return `<div class="ass-ai">${v.ai ? assTesto(v.ai) : ''}${v.righe.map((r, m) => assRighe(r, `${n}.${m}`)).join('')}${v.moduli.map(i => { const m = AS.moduli[i]; return m ? `<div class="ass-mod">${IC.doc}<span>${esc(m.desc)}</span><button type="button" class="btn sm pri" data-act="ass-modulo" data-i="${i}">Apri il modulo</button></div>` : ''; }).join('')}</div>`;
}
/* le righe trovate: le vere righe dell'app (si toccano, hanno ⋮), rilette adesso; le prime 6, poi «Vedi tutti» nella lente */
function assRighe(r, dove) {
  const Dd = drv();
  const di = (k, id) => k === 'prod' ? Dd.prod.get(id) : k === 'acq' ? Dd.acq.get(id) : k === 'doc' ? S.data.documenti.get(id) : k === 'art' ? S.data.articoli.get(id) : k === 'ric' ? S.data.ricette.get(id) : S.data.fornitori.get(id);
  const riga = (k, id) => { const x = di(k, id); return x ? cercaRiga(k, x) : ''; };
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
  if (t) t.placeholder = AS_MIC.attivo ? 'Ti ascolto…' : 'Chiedi o detta…';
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
