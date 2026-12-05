/* ---------- l'assistente che gestisce l'app: le azioni, con il riepilogo da confermare ----------
   Gli strumenti che cambiano i dati non scrivono niente da soli: preparano una proposta, cioè il riepilogo da leggere e
   le operazioni sui dati (documenti delle raccolte da scrivere o da togliere). La chat la mostra con «Conferma»;
   eliminare per sempre ha il suo tasto rosso e non si conferma a voce. Le proposte di una stessa risposta si preparano
   una dopo l'altra, sui dati come se le precedenti fossero già scritte (aziSimula): così una produzione e poi uno scarico
   della stessa merce, o un articolo nuovo e il suo acquisto, tornano come si applicheranno. Al tocco si rifanno sui dati
   di adesso e si scrivono una dopo l'altra: se una è cambiata nel frattempo si torna indietro e si mostra di nuovo;
   altrimenti si tiene la copia di prima di ogni documento toccato, per «Annulla». Servizio, collegamenti e dispositivi
   restano a mano. */
const AZI = {lavora: false};

/* --- piccoli aiuti --- */
const aziNo = (errore, extra) => ({dati: {errore, ...(extra || {})}});
const aziT = (s, n) => String(s ?? '').replace(/\s+/g, ' ').trim().slice(0, n);
const aziArr = x => Array.isArray(x) ? x : [];
const aziAlg = x => aziArr(x).filter(k => ALGN[k]);
const aziNomeOk = s => s ? s.charAt(0).toUpperCase() + s.slice(1) : s;
const aziVuoto = v => v == null || v === '' || (Array.isArray(v) && !v.length);
const aziAlgTxt = v => aziArr(v).map(k => ALGN[k]).join(', ');
const aziGiorno = (iso, t = today()) => iso === t ? 'oggi' : iso === addDays(t, -1) ? 'ieri' : `il ${fmtD(iso)}`;
const AZI_NOMI = {art: ['articolo', 'articoli', 'Nessun articolo', 'dell’articolo'], ric: ['scheda', 'schede', 'Nessuna scheda', 'della scheda'], forn: ['fornitore', 'fornitori', 'Nessun fornitore', 'del fornitore']};
/* un articolo, una scheda o un fornitore detti per nome; se non si trova, l'errore per Claude con i nomi possibili */
function aziTrova(k, nome, anche) {   // anche: anche gli archiviati
  const xs = [...(k === 'art' ? S.data.articoli : k === 'ric' ? S.data.ricette : S.data.fornitori).values()].filter(x => anche || !x.archiviato);
  const t = assTrova(xs, nome); if (t.x) return t.x;
  const [, piu, nessuno, di] = AZI_NOMI[k];
  throw aziNo(t.no === 'ambiguo' ? `Più ${piu} con questo nome: chiedi quale.` : t.no === 'manca il nome' ? `Manca il nome ${di}: chiedilo.` : `${nessuno} «${aziT(nome, 60)}».`, {candidati: t.candidati || []});
}
/* le differenze fra prima e dopo, in parole: «Scorta minima: 5 kg → 10 kg» */
function aziDiff(prima, dopo, campi) {
  const r = [];
  for (const [k, nome, f = v => v] of campi) {
    const a = prima[k], b = dopo[k];
    if ((aziVuoto(a) && aziVuoto(b)) || JSON.stringify(a ?? null) === JSON.stringify(b ?? null)) continue;
    const fa = aziVuoto(a) ? '' : String(f(a, prima) ?? ''), fb = aziVuoto(b) ? '' : String(f(b, dopo) ?? '');
    r.push(`${nome}: ${fa || '—'} → ${fb || '—'}`);
  }
  return r;
}
/* la proposta: per Claude il riepilogo in breve, per la chat tutto il resto */
function aziPronta(p) {
  const proposta = {titolo: p.titolo, righe: p.righe.filter(Boolean), avvisi: (p.avvisi || []).filter(Boolean), ops: p.ops, elimina: !!p.elimina, modulo: p.modulo || null,
    ls: p.ls || [], allegati: p.allegati || [], senzaAnnulla: !!p.senzaAnnulla, dopo: p.dopo || null, annullato: p.annullato || null};   // dopo, annullato: quello che non sta nei dati (una fattura della posta)
  const piano = t => t.replace(/\u00a0/g, ' ');   // per Claude, spazi normali
  return {dati: {pronto: true, ...(proposta.elimina ? {elimina: true} : {}), riepilogo: piano([proposta.titolo, ...proposta.righe].join(' · ')).slice(0, 1500), ...(proposta.avvisi.length ? {avvisi: proposta.avvisi.map(piano)} : {})}, proposta};
}
/* i dati come se le operazioni fossero già scritte, solo in memoria e senza pause: fn li legge, poi tutto torna com'era */
function aziSimula(ops, fn) {
  if (!ops.length) return fn();
  const prima = ops.map(o => [o.col, o.id, S.data[o.col].get(o.id)]), ver = S.ver;
  try {
    for (const o of ops) { if (o.doc) S.data[o.col].set(o.id, {...clone(o.doc), id: o.id}); else S.data[o.col].delete(o.id); }
    S.ver = ver + 0.5;   // drv() rifà i lotti con questi dati, e di nuovo quando si torna indietro
    return fn();
  } finally {
    for (const [c, id, x] of prima.reverse()) { if (x) S.data[c].set(id, x); else S.data[c].delete(id); }
    S.ver = ver;
  }
}
/* un documento d'acquisto detto per numero, fornitore e data */
function aziDoc(i) {
  let xs = [...S.data.documenti.values()];
  const n = norm(aziT(i.documento, 40)).replace(/^n(r|um|umero)?\.?\s*/, '');
  if (!n && !i.fornitore && !validIso(i.data)) throw aziNo('Quale documento? Chiedi il numero, il fornitore o la data.');
  if (i.fornitore) { const f = aziTrova('forn', i.fornitore, true); xs = xs.filter(d => d.fornitoreId === f.id); }
  if (validIso(i.data)) xs = xs.filter(d => d.data === i.data);
  if (n) { const esatti = xs.filter(d => norm(d.numero) === n); xs = esatti.length ? esatti : xs.filter(d => norm(d.numero).includes(n)); }
  if (xs.length === 1) return xs[0];
  const el = xs.sort((a, b) => String(b.data).localeCompare(String(a.data))).slice(0, 8).map(d => `${docName(d)}${d.fornitoreId ? ' · ' + fornName(d.fornitoreId) : ''}`);
  throw aziNo(xs.length ? 'Più documenti corrispondono: chiedi quale (numero, fornitore o data).' : 'Nessun documento corrisponde: controlla con lo strumento cerca.', {candidati: el});
}
/* un lotto detto per codice: prodotto o del fornitore; cosa (il nome del prodotto o dell'articolo) distingue i doppi */
function aziLotto(i, soloProd) {
  const code = norm(aziT(i.lotto, 60)); if (!code) throw aziNo('Quale lotto? Chiedi il codice.');
  const Dd = drv(), nome = norm(aziT(i.cosa || i.nome, 60));
  let xs = [...Dd.prod.values()].filter(l => norm(l.p.lotto) === code);
  if (!soloProd) xs = xs.concat([...Dd.acq.values()].filter(l => norm(l.lottoF) === code));
  if (!xs.length) xs = [...Dd.prod.values()].filter(l => norm(l.p.lotto).includes(code)).concat(soloProd ? [] : [...Dd.acq.values()].filter(l => l.lottoF && norm(l.lottoF).includes(code)));
  if (xs.length > 1 && nome) { const ys = xs.filter(l => norm(lotName(l)).includes(nome)); if (ys.length) xs = ys; }
  if (xs.length === 1) return xs[0];
  throw aziNo(xs.length ? 'Più lotti con questo codice: chiedi di quale prodotto o articolo.' : `Nessun lotto${soloProd ? ' prodotto' : ''} «${aziT(i.lotto, 40)}».`,
    {candidati: xs.slice(0, 8).map(l => `${lotName(l)} · lotto ${l.kind === 'prod' ? l.p.lotto : l.lottoF} · ${fmtD(l.data)}`)});
}
/* un articolo o un prodotto (scheda) detto per nome, per scarichi e rettifiche */
function aziCosa(nome) {
  const xs = [...[...S.data.articoli.values()].filter(a => !a.archiviato).map(it => ({tipo: 'art', it, nome: it.nome})), ...[...S.data.ricette.values()].filter(r => !r.archiviato).map(it => ({tipo: 'ric', it, nome: it.nome}))];
  const t = assTrova(xs, nome); if (t.x) return t.x;
  throw aziNo(t.no === 'ambiguo' ? 'Più articoli o prodotti con questo nome: chiedi quale.' : t.no === 'manca il nome' ? 'Manca il nome: chiedilo.' : `Nessun articolo o prodotto «${aziT(nome, 60)}».`, {candidati: t.candidati || []});
}
/* una quantità detta in una unità qualsiasi, nell'unità del magazzino */
function aziQta(q, u, base, it, cosa) {
  const x = conv(+q, U[u] ? u : base, base, +it?.pesoPz || 0);
  if (!(x >= 0) || isNaN(x)) throw aziNo(`«${it?.nome || cosa}» si conta in ${base === 'pz' ? 'pezzi' : base}: chiedi la quantità in ${base === 'pz' ? 'pezzi' : base}.`);
  return r6(x);
}

/* ---------- le regole per eliminare, le stesse del menu ⋮: {no, arch} se non si può (arch: si può archiviare),
   altrimenti {ops, msg} con quello che sparisce ---------- */
function elDoc(d) {
  const Dd = drv(), busy = (d.righe || []).some(r => { const l = Dd.acq.get(`${d.id}:${r.id}`); return l && (l.used.length || l.mov.length); });
  if (busy) return {no: `Alcuni lotti di ${docName(d)} sono già stati usati o scaricati e restano nello storico: il documento non si può eliminare.`};
  return {ops: [{col: 'documenti', id: d.id, doc: null}], msg: `Elimino ${docName(d)}? Le sue righe escono dal magazzino.`};
}
function elProd(l) {
  if (l.used.length) return {no: `Il lotto ${l.p.lotto} è ingrediente di ${l.used.length === 1 ? 'un altro lotto' : l.used.length + ' lotti'}: per eliminarlo elimina prima ${l.used.length === 1 ? 'quello' : 'quelli'}.`};
  return {ops: [...l.mov.map(m => ({col: 'movimenti', id: m.id, doc: null})), {col: 'produzioni', id: l.key, doc: null}], msg: `Elimino il lotto ${l.p.lotto}? Gli ingredienti usati tornano disponibili in magazzino.`};
}
function elRic(r) {
  const prods = (drv().ricLots.get(r.id) || []).length, users = [...S.data.ricette.values()].filter(x => x.id !== r.id && (x.ingredienti || []).some(g => g.tipo === 'ric' && g.refId === r.id));
  const arch = !r.archiviato, n = `«${r.nome}»`;
  const no = users.length ? `${n} è ingrediente di ${nomiE(users.map(x => `«${x.nome}»`))}: per eliminarla toglila prima da ${users.length === 1 ? 'quella scheda' : 'quelle schede'}${arch ? ', oppure archiviala' : ''}.`
    : prods ? `Con ${n} ${prods === 1 ? 'è stato prodotto un lotto, che resta' : `sono stati prodotti ${prods} lotti, che restano`} nello storico. ${arch ? 'Puoi archiviarla: non compare più tra i prodotti da produrre. ' : ''}Per eliminarla, elimina prima ${prods === 1 ? 'il lotto' : 'i lotti'} dalla Produzione.` : '';
  if (no) return {no, arch};
  return {ops: [{col: 'ricette', id: r.id, doc: null}], msg: `Elimino la scheda ${n}?`};
}
/* un articolo si elimina con i suoi acquisti quando quei documenti sono solo suoi e la merce non è stata toccata */
function elArt(a) {
  const Dd = drv(), id = a.id, n = `«${a.nome}»`, arch = !a.archiviato, alt = arch ? ', oppure archivialo: sparisce dagli elenchi e resta nello storico' : '';
  const schede = [...S.data.ricette.values()].filter(r => (r.ingredienti || []).some(g => g.tipo !== 'ric' && g.refId === id));
  const docs = [...S.data.documenti.values()].filter(d => (d.righe || []).some(r => r.articoloId === id));
  const lots = docs.flatMap(d => (d.righe || []).filter(r => r.articoloId === id).map(r => Dd.acq.get(`${d.id}:${r.id}`)).filter(Boolean));
  const misto = docs.find(d => d.righe.some(r => r.articoloId !== id));
  const no = schede.length ? `${n} è ingrediente di ${nomiE(schede.map(r => `«${r.nome}»`))}: per eliminarlo toglilo prima ${schede.length === 1 ? 'dalla scheda' : 'dalle schede'}${alt}.`
    : lots.some(l => l.used.length || l.mov.length) ? `La merce di ${n} è già stata usata o scaricata e resta nello storico dei lotti, quindi l’articolo non si può eliminare.${arch ? ' Puoi archiviarlo: sparisce dagli elenchi.' : ''}`
    : misto ? `${n} è in ${docName(misto)} insieme ad altri articoli: per eliminarlo togli prima la sua riga dal documento${alt}.` : '';
  if (no) return {no, arch};
  const msg = !docs.length ? `Elimino l'articolo ${n}?` : `Elimino ${n} e ${docs.length === 1 ? `il suo acquisto (${docName(docs[0])})` : `i suoi ${docs.length} acquisti`}? ${lots.length ? 'La merce esce dal magazzino.' : ''}`;
  return {ops: [...docs.map(d => ({col: 'documenti', id: d.id, doc: null})), {col: 'articoli', id, doc: null}], msg: msg.trim(), docs, lots};
}
function elForn(f) {
  const nd = [...S.data.documenti.values()].filter(d => d.fornitoreId === f.id).length;
  if (nd) return {no: `«${f.nome}» ha ${nd === 1 ? 'un documento' : nd + ' documenti'} d’acquisto, che restano nello storico: si elimina solo un fornitore senza documenti.`};
  return {ops: [{col: 'fornitori', id: f.id, doc: null}], msg: `Elimino il fornitore «${f.nome}»?`};
}

/* ---------- gli strumenti che cambiano i dati (o aprono e scaricano), per Claude ---------- */
const AZI_D = {type: 'string', description: 'Data AAAA-MM-GG'};
const AZI_U = {type: 'string', enum: ['pz', 'kg', 'g', 'l', 'ml']};
const AZI_ALG = {type: 'array', items: {type: 'string', enum: ['glutine', 'crostacei', 'uova', 'pesce', 'arachidi', 'soia', 'latte', 'frutta_guscio', 'sedano', 'senape', 'sesamo', 'solfiti', 'lupini', 'molluschi']}};
const AZI_CONS = {type: 'string', enum: ['ambiente', 'frigo', 'freezer']};
const AZI_ART = {tipo: {type: 'string', enum: ['materia', 'rivendita', 'imballaggio']}, confezione_quantita: {type: 'number', description: 'Quanto contiene una confezione'}, confezione_unita: AZI_U,
  unita: {...AZI_U, description: 'Come si conta, se non c’è la confezione'}, allergeni: AZI_ALG, conservazione: AZI_CONS};
const AZI_RIGA = {type: 'object', properties: {articolo: {type: 'string'}, quantita: {type: 'number'}, unita: AZI_U, importo: {type: 'number', description: 'Euro senza IVA della riga'}, lotto: {type: 'string'}, scadenza: AZI_D}, required: ['articolo', 'quantita']};
const AZI_ING = {type: 'object', properties: {nome: {type: 'string'}, quantita: {type: 'number'}, unita: AZI_U}, required: ['nome', 'quantita']};
const AZI_STRUMENTI = [
  {name: 'registra_produzione', description: 'Prepara un lotto prodotto da una scheda tecnica: l’app sceglie i lotti degli ingredienti (prima quelli che scadono prima) e calcola scadenza e codice del lotto.',
    input_schema: {type: 'object', properties: {scheda: {type: 'string'}, quantita: {type: 'number'}, unita: AZI_U, data: AZI_D, scadenza: {...AZI_D, description: 'Solo se la persona la dice; altrimenti la calcola la scheda'}, operatore: {type: 'string'}, note: {type: 'string'},
      registra_comunque: {type: 'boolean', description: 'Solo se la persona lo chiede dopo che mancano ingredienti: le quantità mancanti restano senza lotto'}}, required: ['scheda', 'quantita']}},
  {name: 'registra_acquisto', description: 'Prepara un documento d’acquisto: fattura, DDT, scontrino, o inventario iniziale per la merce che c’è già. Ogni riga diventa un lotto. Una riga in pezzi di un articolo a peso o a volume vale come confezioni. Per un articolo che non esiste ancora metti nella riga nuovo_articolo.',
    input_schema: {type: 'object', properties: {fornitore: {type: 'string'}, tipo: {type: 'string', enum: ['fattura', 'ddt', 'scontrino', 'inventario']}, numero: {type: 'string'}, data: AZI_D,
      fattura_collegata: {type: 'string', description: 'Per un DDT, la fattura che lo chiude'}, solo_prezzi: {type: 'boolean', description: 'Solo storico prezzi: la merce non entra in magazzino'}, note: {type: 'string'},
      righe: {type: 'array', items: {...AZI_RIGA, properties: {...AZI_RIGA.properties, nuovo_articolo: {type: 'object', description: 'Solo per un articolo che non c’è ancora', properties: AZI_ART}}}}}, required: ['righe']}},
  {name: 'registra_scarico', description: 'Prepara lo scarico di un articolo o di un prodotto: vendita, scarto o uso interno. Si scarica prima dai lotti che scadono prima, o dal lotto indicato.',
    input_schema: {type: 'object', properties: {cosa: {type: 'string', description: 'Nome dell’articolo o del prodotto'}, quantita: {type: 'number'}, unita: AZI_U, motivo: {type: 'string', enum: ['vendita', 'scarto', 'uso']}, lotto: {type: 'string', description: 'Codice del lotto, se è uno solo'}, data: AZI_D, nota: {type: 'string'}}, required: ['cosa', 'quantita']}},
  {name: 'rettifica_giacenza', description: 'Prepara la correzione della giacenza con quello che la persona ha contato davvero. Con più lotti la differenza in meno si toglie dai lotti che scadono prima; una quantità in più va su un lotto preciso.',
    input_schema: {type: 'object', properties: {cosa: {type: 'string'}, quantita_contata: {type: 'number'}, unita: AZI_U, lotto: {type: 'string'}, nota: {type: 'string'}}, required: ['cosa', 'quantita_contata']}},
  {name: 'nuovo_articolo', description: 'Prepara un articolo nuovo di magazzino.',
    input_schema: {type: 'object', properties: {nome: {type: 'string'}, ...AZI_ART, peso_pezzo_g: {type: 'number'}, tracce: AZI_ALG, scorta_minima: {type: 'number', description: 'Nell’unità del magazzino: kg, l o pz'},
      fornitore: {type: 'string', description: 'Fornitore abituale'}, prezzo_vendita: {type: 'number', description: 'Solo per la rivendita, euro'}, note: {type: 'string'}}, required: ['nome']}},
  {name: 'modifica_articolo', description: 'Prepara le modifiche a un articolo: scrivi solo i campi da cambiare. L’unità non cambia se l’articolo ha lotti o è in una scheda.',
    input_schema: {type: 'object', properties: {articolo: {type: 'string'}, nuovo_nome: {type: 'string'}, tipo: AZI_ART.tipo, confezione_quantita: {type: 'number'}, confezione_unita: AZI_U, unita: AZI_U, togli_confezione: {type: 'boolean'}, peso_pezzo_g: {type: 'number'},
      allergeni_aggiungi: AZI_ALG, allergeni_togli: AZI_ALG, tracce_aggiungi: AZI_ALG, tracce_togli: AZI_ALG, conservazione: AZI_CONS, scorta_minima: {type: 'number'}, fornitore: {type: 'string', description: 'Fornitore abituale; vuoto per toglierlo'},
      prezzo_vendita: {type: 'number'}, note: {type: 'string'}}, required: ['articolo']}},
  {name: 'nuovo_fornitore', description: 'Prepara un fornitore nuovo.',
    input_schema: {type: 'object', properties: {nome: {type: 'string'}, partita_iva: {type: 'string'}, telefono: {type: 'string'}, email: {type: 'string'}, note: {type: 'string'}}, required: ['nome']}},
  {name: 'modifica_fornitore', description: 'Prepara le modifiche a un fornitore: solo i campi da cambiare.',
    input_schema: {type: 'object', properties: {fornitore: {type: 'string'}, nuovo_nome: {type: 'string'}, partita_iva: {type: 'string'}, telefono: {type: 'string'}, email: {type: 'string'}, note: {type: 'string'}}, required: ['fornitore']}},
  {name: 'nuova_scheda', description: 'Prepara una scheda tecnica nuova. Gli ingredienti sono articoli del magazzino o semilavorati (altre schede); gli allergeni si calcolano da soli.',
    input_schema: {type: 'object', properties: {nome: {type: 'string'}, categoria: {type: 'string'}, semilavorato: {type: 'boolean'}, resa_quantita: {type: 'number'}, resa_unita: {type: 'string', enum: ['pz', 'kg', 'l']}, peso_pezzo_g: {type: 'number'},
      durata_giorni: {type: 'integer'}, tipo_scadenza: {type: 'string', enum: ['entro', 'preferibilmente']}, conservazione: {type: 'string'}, procedimento: {type: 'string'}, tracce: AZI_ALG, prezzo_vendita: {type: 'number'}, note: {type: 'string'},
      ingredienti: {type: 'array', items: AZI_ING}}, required: ['nome', 'resa_quantita', 'resa_unita', 'durata_giorni', 'ingredienti']}},
  {name: 'modifica_scheda', description: 'Prepara le modifiche a una scheda tecnica: solo i campi da cambiare. ingredienti_metti aggiunge un ingrediente o ne cambia la quantità; ingredienti_togli lo toglie.',
    input_schema: {type: 'object', properties: {scheda: {type: 'string'}, nuovo_nome: {type: 'string'}, categoria: {type: 'string'}, semilavorato: {type: 'boolean'}, resa_quantita: {type: 'number'}, resa_unita: {type: 'string', enum: ['pz', 'kg', 'l']},
      peso_pezzo_g: {type: 'number'}, durata_giorni: {type: 'integer'}, tipo_scadenza: {type: 'string', enum: ['entro', 'preferibilmente']}, conservazione: {type: 'string'}, procedimento: {type: 'string'}, tracce_aggiungi: AZI_ALG, tracce_togli: AZI_ALG,
      prezzo_vendita: {type: 'number'}, note: {type: 'string'}, ingredienti_metti: {type: 'array', items: AZI_ING}, ingredienti_togli: {type: 'array', items: {type: 'string'}}}, required: ['scheda']}},
  {name: 'modifica_lotto', description: 'Prepara le modifiche a un lotto: per un lotto prodotto scadenza, quantità prodotta, operatore e note; per un lotto acquistato scadenza, codice e quantità (la riga del suo documento).',
    input_schema: {type: 'object', properties: {lotto: {type: 'string', description: 'Codice del lotto'}, cosa: {type: 'string', description: 'Prodotto o articolo, se servono a distinguere'}, scadenza: AZI_D, quantita: {type: 'number'}, nuovo_codice: {type: 'string'}, operatore: {type: 'string'}, note: {type: 'string'}}, required: ['lotto']}},
  {name: 'modifica_documento', description: 'Prepara le modifiche a un documento d’acquisto già registrato, riconosciuto da numero, fornitore e data: intestazione e righe. Una riga già usata in produzione non si toglie e non scende sotto quanto è stato usato.',
    input_schema: {type: 'object', properties: {documento: {type: 'string', description: 'Numero del documento'}, fornitore: {type: 'string'}, data: AZI_D, nuovo_numero: {type: 'string'}, nuova_data: AZI_D, nuovo_fornitore: {type: 'string'},
      nuovo_tipo: {type: 'string', enum: ['fattura', 'ddt', 'scontrino']}, fattura_collegata: {type: 'string'}, note: {type: 'string'},
      righe_cambia: {type: 'array', items: {type: 'object', properties: {articolo: {type: 'string'}, lotto: {type: 'string', description: 'Il lotto della riga, se l’articolo è su più righe'}, quantita: {type: 'number'}, unita: AZI_U, importo: {type: 'number'}, nuovo_lotto: {type: 'string'}, scadenza: AZI_D}, required: ['articolo']}},
      righe_aggiungi: {type: 'array', items: AZI_RIGA}, righe_togli: {type: 'array', items: {type: 'object', properties: {articolo: {type: 'string'}, lotto: {type: 'string'}}, required: ['articolo']}}}}},
  {name: 'registra_incasso', description: 'Prepara l’incasso di un giorno nella Prima nota (ieri o oggi, come dice la persona): il totale della chiusura di cassa IVA compresa, e se li dice contanti, elettronico (carte e POS), non riscosso e i reparti. Con chiuso vero segna invece che quel giorno il bar era chiuso. Se il giorno ha già un incasso, lo sostituisce.',
    input_schema: {type: 'object', properties: {data: AZI_D, totale: {type: 'number', description: 'Euro, IVA compresa'}, contanti: {type: 'number'}, elettronico: {type: 'number'}, non_riscosso: {type: 'number'},
      reparti: {type: 'array', items: {type: 'object', properties: {nome: {type: 'string'}, importo: {type: 'number'}}, required: ['nome', 'importo']}}, chiuso: {type: 'boolean'}, note: {type: 'string'}}}},
  {name: 'registra_spesa', description: 'Prepara una spesa generale nella Prima nota (bolletta, affitto, stipendi, commercialista, riparazione, commissioni…), o un’altra entrata che non è l’incasso del giorno (entrata vero). Non per la merce: quella è un acquisto (registra_acquisto). L’importo è quello pagato, IVA compresa; iva è l’aliquota compresa (0 se non c’è o non si sa).',
    input_schema: {type: 'object', properties: {data: AZI_D, descrizione: {type: 'string'}, voce: {type: 'string', enum: PN_CAT.map(([v]) => v)}, importo: {type: 'number', description: 'Euro, IVA compresa'}, iva: {type: 'number', enum: PN_IVA},
      pagamento: {type: 'string', enum: PN_PAG.map(([v]) => v)}, entrata: {type: 'boolean', description: 'Vero per un’altra entrata'}, fornitore: {type: 'string', description: 'Chi ha fatto la fattura, se c’è'}, numero: {type: 'string', description: 'Numero della fattura'}, note: {type: 'string'}}, required: ['descrizione', 'importo']}},
  {name: 'archivia', description: 'Prepara l’archiviazione di un articolo o di una scheda (sparisce dagli elenchi e resta nello storico), o il ripristino.',
    input_schema: {type: 'object', properties: {cosa: {type: 'string', enum: ['articolo', 'scheda']}, nome: {type: 'string'}, ripristina: {type: 'boolean'}}, required: ['cosa', 'nome']}},
  {name: 'unisci_articoli', description: 'Prepara l’unione di due articoli doppioni con la stessa unità: acquisti, lotti, ricette e abbinamenti delle fatture passano a quello che resta; l’altro va in archivio.',
    input_schema: {type: 'object', properties: {togli: {type: 'string', description: 'Il doppione da unire'}, tieni: {type: 'string', description: 'L’articolo che resta'}}, required: ['togli', 'tieni']}},
  {name: 'elimina', description: 'Prepara l’eliminazione per sempre, solo se la persona lo chiede: un documento d’acquisto, un lotto prodotto, uno scarico, un articolo, una scheda, un fornitore, l’incasso di un giorno o una spesa della Prima nota (per la spesa: descrizione in nome, e la data se serve). Si conferma solo con il tasto rosso «Elimina per sempre», non a voce. Quello che resta nello storico non si elimina: se si può, proponi l’archivio.',
    input_schema: {type: 'object', properties: {cosa: {type: 'string', enum: ['documento', 'lotto', 'scarico', 'articolo', 'scheda', 'fornitore', 'incasso', 'spesa']}, nome: {type: 'string', description: 'Articolo, scheda o fornitore; per uno scarico, cosa è stato scaricato; per una spesa, la descrizione'},
      documento: {type: 'string', description: 'Numero del documento'}, fornitore: {type: 'string'}, data: AZI_D, lotto: {type: 'string', description: 'Codice del lotto prodotto'}, motivo: {type: 'string', enum: ['vendita', 'scarto', 'uso'], description: 'Per uno scarico'}}, required: ['cosa']}},
  {name: 'haccp_temperature', description: 'Prepara le temperature del registro HACCP di un giorno (oggi se non c’è la data): ogni voce prende il valore solito; scrivi solo quelle diverse, quelle spente o riaccese, e per ogni valore fuori limite cosa è stato fatto.',
    input_schema: {type: 'object', properties: {data: AZI_D, chi: {type: 'string', description: 'Chi ha controllato'}, valori: {type: 'array', items: {type: 'object', properties: {voce: {type: 'string'}, gradi: {type: 'number'}}, required: ['voce', 'gradi']}},
      spente: {type: 'array', items: {type: 'string'}}, riaccese: {type: 'array', items: {type: 'string'}}, non_conformita: {type: 'array', items: {type: 'object', properties: {voce: {type: 'string'}, nota: {type: 'string'}}, required: ['voce', 'nota']}}}}},
  {name: 'haccp_pulizie', description: 'Prepara le pulizie del registro HACCP di un giorno (oggi se non c’è la data): tutte conformi, tranne le non conformità con cosa è stato fatto.',
    input_schema: {type: 'object', properties: {data: AZI_D, chi: {type: 'string', description: 'Chi ha fatto le pulizie'}, non_conformita: {type: 'array', items: {type: 'object', properties: {voce: {type: 'string'}, nota: {type: 'string'}}, required: ['voce', 'nota']}}}}},
  {name: 'haccp_giorno_chiuso', description: 'Prepara il giorno di chiusura nel registro HACCP (sulle schede compare «chiuso»), o lo riapre.',
    input_schema: {type: 'object', properties: {data: AZI_D, chiuso: {type: 'boolean'}}, required: ['chiuso']}},
  {name: 'modifica_bar', description: 'Prepara le modifiche ai dati del bar (Impostazioni → Il tuo bar): solo i campi da cambiare. Ragione sociale, referente, telefono ed email sono del bar (non di un fornitore). Vendite: «banco» scarica le vendite al Banco, «scadenze» segue solo le scadenze dei prodotti.',
    input_schema: {type: 'object', properties: {nome: {type: 'string'}, ragione_sociale: {type: 'string'}, indirizzo: {type: 'string'}, partita_iva: {type: 'string'},
      referente: {type: 'string'}, telefono: {type: 'string'}, email: {type: 'string'}, giorni_avviso: {type: 'integer', description: 'Giorni di preavviso delle scadenze'}, iva: {type: 'number'}, soglia_rincaro: {type: 'number', description: 'Percentuale'},
      vendite: {type: 'string', enum: ['banco', 'scadenze']}}}},
  {name: 'importa_fattura', description: 'Prepara l’importazione negli acquisti di una fattura da importare (vedi fatture_da_importare): ogni riga con il suo articolo, la conversione, lotto e scadenza come li sa l’app o li ha proposti Claude; nascono il fornitore e gli articoli nuovi. Solo se si_importa è vero: altrimenti la fattura va aperta (apri, cosa fattura_da_importare) e controllata a mano. Una chiamata per fattura.',
    input_schema: {type: 'object', properties: {fattura: {type: 'string', description: 'Numero della fattura'}, fornitore: {type: 'string'}, data: AZI_D}}},
  {name: 'apri', description: 'Apre una sezione dell’app o la scheda di qualcosa: articolo, scheda tecnica, lotto, documento, fornitore, prezzi di un articolo, l’elenco delle fatture da importare o una di loro (per abbinare le righe a mano). Non cambia niente.',
    input_schema: {type: 'object', properties: {cosa: {type: 'string', enum: ['sezione', 'articolo', 'scheda', 'lotto', 'documento', 'fornitore', 'prezzi', 'fatture_da_importare', 'fattura_da_importare']},
      sezione: {type: 'string', enum: ['oggi', 'banco', 'produzione', 'schede', 'magazzino', 'acquisti', 'prezzi', 'fornitori', 'primanota', 'haccp', 'dochaccp', 'impostazioni'], description: 'dochaccp: i documenti HACCP'}, nome: {type: 'string', description: 'Il nome, il codice del lotto o il numero del documento'}, fornitore: {type: 'string'}, data: AZI_D}, required: ['cosa']}},
  {name: 'scarica', description: 'Prepara il pulsante per scaricare: la scheda tecnica di un prodotto, la scheda di produzione di un lotto, il registro HACCP di un mese.',
    input_schema: {type: 'object', properties: {cosa: {type: 'string', enum: ['scheda_tecnica', 'scheda_produzione', 'registro_haccp']}, nome: {type: 'string', description: 'Per la scheda tecnica'}, lotto: {type: 'string', description: 'Codice del lotto prodotto'}, mese: {type: 'string', description: 'AAAA-MM'}}, required: ['cosa']}},
];

/* --- un articolo nuovo, controllato come nel modulo: {doc} o {errore} --- */
function aziArticolo(i) {
  const nome = aziNomeOk(aziT(i.nome, 80));
  if (!nome) return {errore: 'manca il nome'};
  const gia = [...S.data.articoli.values()].find(a => norm(String(a.nome || '').trim()) === norm(nome));
  if (gia) return {errore: `«${gia.nome}» c’è già${gia.archiviato ? ', archiviato' : ''}`};
  const categoria = CAT[i.tipo] ? i.tipo : 'materia';
  let confezione = null;
  if (+i.confezione_quantita > 0) { confezione = confComoda(+i.confezione_quantita, i.confezione_unita || i.unita || 'kg'); if (!confezione) return {errore: 'confezione non valida'}; }
  const unita = confezione ? confBase(confezione.unita) : confBase(unitOk(i.unita) || 'kg');
  let pesoPz = null;
  if (unita === 'pz' && i.peso_pezzo_g != null) { pesoPz = +i.peso_pezzo_g; if (!(pesoPz > 0)) return {errore: 'peso del pezzo non valido'}; }
  let scortaMin = 0;
  if (i.scorta_minima != null) { scortaMin = +i.scorta_minima; if (!(scortaMin >= 0)) return {errore: 'scorta minima non valida'}; }
  let fornitoreId = i.fornitoreId || '';
  if (i.fornitore) { const t = assTrova([...S.data.fornitori.values()], i.fornitore); if (!t.x) return {errore: t.no === 'ambiguo' ? 'più fornitori con questo nome' : 'fornitore abituale non trovato'}; fornitoreId = t.x.id; }
  let prezzoVendita = null;
  if (categoria === 'rivendita' && i.prezzo_vendita != null) { const v = +i.prezzo_vendita; if (!(v >= 0)) return {errore: 'prezzo di vendita non valido'}; prezzoVendita = v > 0 ? r6(v) : null; }
  const allergeni = algSort(aziAlg(i.allergeni)), tracce = algSort(aziAlg(i.tracce).filter(k => !allergeni.includes(k)));
  return {doc: {nome, categoria, unita, confezione, pesoPz, etichetta: '', allergeni, tracce, conservazione: CONS[i.conservazione] ? i.conservazione : 'ambiente', scortaMin: r6(scortaMin), fornitoreId, prezzoVendita,
    note: aziT(i.note, 500), archiviato: false, creato: Date.now()}};
}
const aziArtRighe = a => [`${CAT[a.categoria]}, si conta in ${a.unita === 'pz' ? 'pezzi' : a.unita}${a.pesoPz ? ` (${num(a.pesoPz)} g l’uno)` : ''}`, a.confezione ? `Una confezione: ${confTesto(a.confezione)}` : '',
  `Allergeni: ${aziAlgTxt(a.allergeni) || 'nessuno'}`, a.tracce?.length ? `Può contenere tracce di: ${aziAlgTxt(a.tracce).toLowerCase()}` : '', `Conservazione: ${CONS[a.conservazione] || CONS.ambiente}`,
  a.scortaMin ? `Scorta minima: ${fmtQ(a.scortaMin, a.unita)}` : '', a.fornitoreId ? `Fornitore abituale: ${fornName(a.fornitoreId)}` : '', a.prezzoVendita ? `Prezzo di vendita: ${EUR(a.prezzoVendita)}` : '', a.note ? `Note: ${a.note}` : ''];
const AZI_CAMPI_ART = [['nome', 'Nome'], ['categoria', 'Tipo', v => CAT[v] || v], ['unita', 'Si conta in', v => v === 'pz' ? 'pezzi' : v], ['confezione', 'Confezione', v => confTesto(v)], ['pesoPz', 'Peso del pezzo', v => `${num(v)} g`],
  ['allergeni', 'Allergeni', aziAlgTxt], ['tracce', 'Tracce', aziAlgTxt], ['conservazione', 'Conservazione', v => CONS[v] || v], ['scortaMin', 'Scorta minima', (v, x) => +v ? fmtQ(+v, x.unita) : ''],
  ['fornitoreId', 'Fornitore abituale', v => fornName(v)], ['prezzoVendita', 'Prezzo di vendita', v => +v ? EUR(+v) : ''], ['note', 'Note'], ['archiviato', 'Archiviato', v => v ? 'sì' : 'no']];
const AZI_CAMPI_FORN = [['nome', 'Nome'], ['piva', 'Partita IVA'], ['telefono', 'Telefono'], ['email', 'Email'], ['note', 'Note']];

/* --- una scheda tecnica: un ingrediente detto per nome (articolo o semilavorato) e la scheda controllata come nel modulo --- */
function aziIngr(g, idSelf) {
  const xs = [...[...S.data.articoli.values()].filter(a => !a.archiviato).map(it => ({tipo: 'art', it, nome: it.nome})),
    ...[...S.data.ricette.values()].filter(r => r.semilavorato && !r.archiviato && r.id !== idSelf && !(idSelf && usesRec(r.id, idSelf))).map(it => ({tipo: 'ric', it, nome: it.nome}))];
  const t = assTrova(xs, g.nome);
  if (!t.x) throw aziNo(t.no === 'ambiguo' ? `Più ingredienti possibili per «${aziT(g.nome, 60)}»: chiedi quale.` : `Nessun articolo o semilavorato «${aziT(g.nome, 60)}»: se manca, prima va creato (nuovo_articolo).`, {candidati: t.candidati || []});
  const {tipo, it} = t.x, base = baseOf(tipo, it), u = U[g.unita] ? g.unita : base, q = +g.quantita;
  if (!(q > 0)) throw aziNo(`${it.nome}: manca la quantità.`);
  if (isNaN(conv(q, u, base, +it.pesoPz || 0))) throw aziNo(`${it.nome}: in ${u} non si può (si misura in ${base}${base === 'pz' ? ', e senza il peso del pezzo non si converte' : ''}).`);
  return {tipo, refId: it.id, qta: r6(q), unita: u};
}
const aziIngTxt = g => `${itemOf(g.tipo, g.refId)?.nome || 'ingrediente'} ${fmtQ(g.qta, g.unita)}`;
function aziSchedaRighe(r, path) {
  const x = labelInfo(r, path), c = recCostOf(r, path), rq = +r.resaQta, u = unitOk(r.resaUnita) || 'pz';
  return [`Resa: ${fmtQ(rq, u)}${r.pesoPz ? ` (${num(r.pesoPz)} g al pezzo)` : ''}${r.semilavorato ? ', semilavorato' : ''}`, `Durata: ${shelfTxt(r)}, ${scadLabel(r.tipoScadenza).toLowerCase()}`,
    `Ingredienti: ${(r.ingredienti || []).map(aziIngTxt).join(', ')}`, `Allergeni: ${aziAlgTxt(x.al) || 'nessuno'}${x.tr.length ? ` · può contenere tracce di ${aziAlgTxt(x.tr).toLowerCase()}` : ''}`,
    rq > 0 && !c.miss.length ? `Costo: ${EUR(c.tot / rq)} ${u === 'pz' ? 'al pezzo' : 'al ' + u}` : '', r.prezzoVendita ? `Prezzo di vendita: ${EUR(+r.prezzoVendita)}` : '', r.conservazione ? `Conservazione: ${r.conservazione}` : '', r.categoria ? `Categoria: ${r.categoria}` : ''];
}
/* i campi detti, controllati come nel modulo; ex: la scheda di prima (null per una nuova) */
function aziSchedaDoc(ex, i) {
  const d = ex ? strip(ex) : {nome: '', sigla: '', categoria: '', semilavorato: false, resaQta: 0, resaUnita: 'pz', pesoPz: null, ingredienti: [], shelfLife: NaN, tipoScadenza: 'preferibilmente', conservazione: '', procedimento: '', tracce: [], prezzoVendita: null, note: '', archiviato: false, creato: Date.now()};
  const nuovo = i.nuovo_nome ?? (ex ? null : i.nome);
  if (nuovo != null) { d.nome = aziNomeOk(aziT(nuovo, 80)); if (!d.nome) throw aziNo('Manca il nome del prodotto.'); if (!ex || !d.sigla) d.sigla = autoSigla(d.nome); }
  if (i.categoria != null) d.categoria = aziT(i.categoria, 40);
  if (i.semilavorato != null) d.semilavorato = !!i.semilavorato;
  if (i.resa_quantita != null) { const q = +i.resa_quantita; if (!(q > 0)) throw aziNo('La resa è quanti pezzi, chili o litri si ottengono: un numero maggiore di zero.'); d.resaQta = r6(q); }
  if (i.resa_unita != null) {
    const u = ['pz', 'kg', 'l'].includes(i.resa_unita) ? i.resa_unita : '';
    if (!u) throw aziNo('La resa è in pezzi, kg o litri.');
    if (ex && u !== (unitOk(ex.resaUnita) || 'pz') && (drv().ricLots.get(ex.id) || []).length) throw aziNo(`Con «${ex.nome}» sono già stati prodotti dei lotti: l’unità della resa non si cambia.`);
    d.resaUnita = u;
  }
  if (i.peso_pezzo_g != null) { const v = +i.peso_pezzo_g; if (!(v > 0)) throw aziNo('Peso del pezzo non valido.'); d.pesoPz = v; }
  if (d.resaUnita !== 'pz') d.pesoPz = null;
  if (i.durata_giorni != null) { const n = Math.round(+i.durata_giorni); if (!(n >= 0)) throw aziNo('La durata è in giorni (0 se va consumato in giornata).'); d.shelfLife = n; }
  if (i.tipo_scadenza != null) d.tipoScadenza = i.tipo_scadenza === 'entro' ? 'entro' : 'preferibilmente';
  if (i.conservazione != null) d.conservazione = aziT(i.conservazione, 200);
  if (i.procedimento != null) d.procedimento = String(i.procedimento).trim().slice(0, 4000);
  if (i.prezzo_vendita != null) { const v = +i.prezzo_vendita; if (!(v >= 0)) throw aziNo('Prezzo di vendita non valido.'); d.prezzoVendita = v > 0 ? r6(v) : null; }
  if (i.note != null) d.note = String(i.note).trim().slice(0, 1000);
  const tr = new Set(aziArr(d.tracce)); for (const k of aziAlg(i.tracce)) tr.add(k); for (const k of aziAlg(i.tracce_aggiungi)) tr.add(k); for (const k of aziAlg(i.tracce_togli)) tr.delete(k);
  d.tracce = algSort([...tr]);
  if (Array.isArray(i.ingredienti)) d.ingredienti = i.ingredienti.slice(0, 60).map(g => aziIngr(g, ex?.id));
  for (const g of aziArr(i.ingredienti_metti)) {
    const x = aziIngr(g, ex?.id), k = d.ingredienti.findIndex(y => y.tipo === x.tipo && y.refId === x.refId);
    if (k >= 0) d.ingredienti[k] = x; else d.ingredienti.push(x);
  }
  for (const nome of aziArr(i.ingredienti_togli)) {
    const xs = d.ingredienti.map(g => ({g, nome: itemOf(g.tipo, g.refId)?.nome || ''})), t = assTrova(xs, nome);
    if (!t.x) throw aziNo(`Nella scheda non c’è l’ingrediente «${aziT(nome, 60)}».`, {candidati: xs.map(x => x.nome)});
    d.ingredienti = d.ingredienti.filter(g => g !== t.x.g);
  }
  if (!d.ingredienti.length) throw aziNo('La scheda ha bisogno di almeno un ingrediente con la sua quantità.');
  if (!(d.resaQta > 0)) throw aziNo('Manca la resa: quanti pezzi, chili o litri si ottengono. Chiedila.');
  if (!(d.shelfLife >= 0)) throw aziNo('Manca la durata in giorni: chiedila.');
  if (ex && ex.semilavorato && !d.semilavorato) {
    const users = [...S.data.ricette.values()].filter(r => r.id !== ex.id && (r.ingredienti || []).some(g => g.tipo === 'ric' && g.refId === ex.id));
    if (users.length) throw aziNo(`È ingrediente di: ${users.map(r => r.nome).join(', ')}. Va tolto da lì prima di cambiarlo.`);
  }
  return d;
}

/* --- il registro HACCP: il giorno, con le stesse regole delle schede --- */
function aziHcGiorno(i) {
  const c = hcfg(); if (!c || !hcOn()) throw aziNo('Il registro HACCP non è impostato: si imposta in Impostazioni → Registro HACCP.');
  const t = today(), iso = validIso(i.data) ? i.data : t;
  if (iso > t) throw aziNo('Un giorno che deve ancora venire non si registra.');
  if (daysBetween(iso, t) > 31) throw aziNo('Si registra fino a un mese indietro.');
  if (hcRec(iso)?.chiuso) throw aziNo(`${aziNomeOk(aziGiorno(iso))} è segnato come giorno di chiusura: prima va riaperto.`);
  return {c, iso};
}
function aziHcChi(i, c) {
  let chi = hcTxt(i.chi, 40) || lsGet('bf-haccp-chi') || (c.persone.length === 1 ? c.persone[0] : '');
  if (!chi) throw aziNo(`Chi ha ${i.cosa || 'controllato'}? Chiedi il nome${c.persone.length ? ` (nel registro: ${c.persone.join(', ')})` : ''}.`);
  return c.persone.find(p => norm(p) === norm(chi)) || aziNomeOk(chi);
}
function aziHcOps(iso, k, rec, chi, c, spenti) {
  const prev = hcRec(iso), old = prev?.[k];
  if (old) rec.prima = old.prima || {chi: old.chi, t: old.t};
  const ops = [{col: 'haccp', id: iso, doc: {...(prev ? strip(prev) : {}), data: iso, chiuso: false, [k]: rec}}];
  const raw = S.data.impostazioni.get('haccp');
  if (raw) {   // un nome nuovo entra tra le persone; acceso o spento, deciso oggi, vale anche per i giorni dopo
    const nuova = {...strip(raw)}; let cambia = false;
    if (!c.persone.includes(chi)) { nuova.persone = [...c.persone, chi]; cambia = true; }
    if (spenti && iso === today() && c.temperature.some(t => spenti.includes(t.id) !== t.spento)) { nuova.temperature = hcArr(raw.temperature).map(t => ({...t, spento: spenti.includes(t.id)})); cambia = true; }
    if (cambia) ops.push({col: 'impostazioni', id: 'haccp', doc: nuova});
  }
  return ops;
}
const aziHcVoce = (xs, nome, cosa) => { const t = assTrova(xs, nome, hcNome); if (!t.x) throw aziNo(`Nel registro, tra ${cosa}, non c’è «${aziT(nome, 40)}».`, {voci: xs.map(hcNome)}); return t.x; };

/* --- quello che fa ogni strumento: una proposta, o {dati: {errore}} per Claude --- */
const AZI_FARE = {
  registra_produzione: i => {
    const r = aziTrova('ric', i.scheda), u = unitOk(r.resaUnita) || 'pz', q = +i.quantita;
    if (!(q > 0)) throw aziNo('Manca la quantità prodotta: chiedila.');
    let qb = conv(q, U[i.unita] ? i.unita : u, u, +r.pesoPz || 0);
    if (!(qb > 0)) throw aziNo(`«${r.nome}» si produce in ${u === 'pz' ? 'pezzi' : u}${u === 'pz' && !(+r.pesoPz > 0) ? ' e la scheda non ha il peso di un pezzo' : ''}: chiedi la quantità in ${u === 'pz' ? 'pezzi' : u}.`);
    if (u === 'pz') qb = Math.max(1, Math.round(qb));
    qb = r6(qb);
    const t = today(), data = validIso(i.data) ? i.data : t;
    if (data > t) throw aziNo('La data di produzione non può essere nel futuro.');
    const scadenza = validIso(i.scadenza) ? i.scadenza : addDays(data, Math.max(0, Math.round(+r.shelfLife || 0)));
    if (scadenza < data) throw aziNo('La scadenza è prima della data di produzione.');
    const righe = prodRighe(r, qb, data);
    if (!righe.length) throw aziNo(`La scheda «${r.nome}» non ha ingredienti: va completata prima di produrre.`);
    const consumi = [], mancano = [], usi = [];
    let minScad = null, minNome = '';
    for (const rg of righe) {
      if (!rg.valid) throw aziNo(`Nella scheda «${r.nome}» l’ingrediente ${rg.nome} non è valido: va corretta la scheda tecnica.`);
      let tot = 0; const parti = [];
      for (const l of rg.lots) {
        const vb = r6((String(l.q).trim() === '' ? 0 : pnum(l.q)) * rg.fct);
        if (vb <= EPS) continue;
        consumi.push({tipo: rg.tipo, refId: rg.refId, nome: rg.nome, lotId: l.key, qta: vb}); tot += vb;
        parti.push(`${fmtQ(vb / rg.fct, rg.du)} dal ${l.label.charAt(0).toLowerCase() + l.label.slice(1)}`);
        if (l.scad && (!minScad || l.scad < minScad)) { minScad = l.scad; minNome = rg.nome; }
      }
      const miss = r6(rg.needBase - tot);
      if (miss > Math.max(EPS, rg.needBase * 1e-6)) {
        if (i.registra_comunque) { consumi.push({tipo: rg.tipo, refId: rg.refId, nome: rg.nome, lotId: null, qta: miss}); parti.push(`${fmtQ(miss / rg.fct, rg.du)} senza lotto`); }
        else mancano.push(`${rg.nome} (${fmtQ(miss / rg.fct, rg.du)})`);
      }
      usi.push(`${rg.nome}: ${parti.join(' + ') || '—'}`);
    }
    if (mancano.length) throw aziNo(`In magazzino mancano: ${mancano.join(', ')}. Chiedi se registrare prima l’acquisto, o se registrare comunque (le quantità mancanti restano senza lotto).`);
    const codice = lotCode(r, data), detto = aziT(i.operatore, 60), operatore = detto || lsGet('bf-operatore') || '';
    const doc = {lotto: codice, ricettaId: r.id, ricettaNome: r.nome, data, qta: qb, unita: u, scadenza, tipoScadenza: r.tipoScadenza === 'entro' ? 'entro' : 'preferibilmente', operatore, note: aziT(i.note, 500), consumi,
      allergeni: algSort([...recAllergensOf(r, [r.id])]), tracce: algSort([...recTracceOf(r, [r.id])]), creato: Date.now()};
    return aziPronta({titolo: `Nuova produzione: ${r.nome}`, righe: [`${fmtQ(qb, u)}, prodotti ${aziGiorno(data, t)}`, `Lotto ${codice}, ${scadLabel(doc.tipoScadenza).toLowerCase()} il ${fmtD(scadenza)}`, ...usi,
      operatore ? `Operatore: ${operatore}` : '', doc.note ? `Note: ${doc.note}` : ''],
      avvisi: [minScad && scadenza > minScad ? `Un ingrediente scade prima del prodotto (${minNome}, ${fmtD(minScad)}): va bene per i prodotti cotti; per creme e freschi controlla la scadenza.` : ''],
      ops: [{col: 'produzioni', id: uid(), doc}], ls: detto ? [['bf-operatore', detto]] : [], modulo: {t: 'produzione', ricId: r.id, qta: fmtIn(qb), data}});
  },
  registra_acquisto: i => {
    const t = today(), f = i.fornitore ? aziTrova('forn', i.fornitore, true) : null;
    if (!f && i.tipo !== 'inventario') throw aziNo('Manca il fornitore: chiedilo, serve per risalire alla provenienza dei lotti.');
    const ultimo = f && [...S.data.documenti.values()].filter(d => d.fornitoreId === f.id && ['fattura', 'ddt', 'scontrino'].includes(d.tipo)).sort((a, b) => String(b.data).localeCompare(String(a.data)) || (b.creato || 0) - (a.creato || 0))[0];
    const tipo = TIPI[i.tipo] ? i.tipo : ultimo?.tipo || 'fattura', soloPrezzi = !!i.solo_prezzi && tipo !== 'inventario';
    const data = validIso(i.data) ? i.data : t, numero = aziT(i.numero, 40);
    const ops = [], righe = [], testo = [], problemi = [], nuovi = new Map();
    for (const g of aziArr(i.righe).slice(0, 40)) {
      const tr = assTrova([...S.data.articoli.values()].filter(x => !x.archiviato), g.articolo);
      let a = tr.x || nuovi.get(norm(aziT(g.articolo, 80)));
      if (!a && g.nuovo_articolo && tr.no !== 'ambiguo') {
        const n = aziArticolo({...g.nuovo_articolo, nome: g.articolo, fornitoreId: f?.id || ''});
        if (n.errore) { problemi.push({articolo: String(g.articolo || ''), problema: `articolo nuovo: ${n.errore}`}); continue; }
        a = {...n.doc, id: uid()}; nuovi.set(norm(a.nome), a); ops.push({col: 'articoli', id: a.id, doc: strip(a)});
        testo.push(`Articolo nuovo: ${a.nome} (${CAT[a.categoria].toLowerCase()}${a.confezione ? ', confezione da ' + confTesto(a.confezione) : ''}${a.allergeni.length ? ', allergeni ' + aziAlgTxt(a.allergeni).toLowerCase() : ''})`);
      }
      if (!a) { problemi.push({articolo: String(g.articolo || ''), problema: tr.no === 'ambiguo' ? 'più articoli con questo nome' : 'articolo non trovato: se è nuovo, mettilo nella riga con nuovo_articolo', candidati: tr.candidati || []}); continue; }
      const base = unitOk(a.unita) || 'kg', ok = buyUnits(base);
      let q = +g.quantita, u = U[g.unita] ? g.unita : base;
      if (!(q > 0)) { problemi.push({articolo: a.nome, problema: 'manca la quantità'}); continue; }
      if (!ok.includes(u)) {   // «2 confezioni» di un articolo a peso: con la sua confezione
        const c = a.confezione, x = u === 'pz' && +c?.qta > 0 ? conv(q * +c.qta, c.unita, base) : NaN;
        if (!(x > 0)) { problemi.push({articolo: a.nome, problema: `si compra in ${ok.join(' o ')}`}); continue; }
        q = x; u = base;
      }
      const qb = r6(conv(q, u, base, +a.pesoPz || 0));
      if (!(qb > 0)) { problemi.push({articolo: a.nome, problema: 'quantità non valida'}); continue; }
      let imp = null;
      if (g.importo != null && g.importo !== '') { imp = +g.importo; if (!(imp >= 0)) { problemi.push({articolo: a.nome, problema: 'importo non valido'}); continue; } imp = Math.round(imp * 100) / 100; }
      if (soloPrezzi && imp == null) { problemi.push({articolo: a.nome, problema: 'per lo storico prezzi serve l’importo'}); continue; }
      if (!soloPrezzi && g.scadenza && !validIso(g.scadenza)) { problemi.push({articolo: a.nome, problema: 'scadenza non valida'}); continue; }
      const lotto = soloPrezzi ? '' : aziT(g.lotto, 60), scad = soloPrezzi ? '' : (validIso(g.scadenza) ? g.scadenza : '');
      righe.push({id: uid(), articoloId: a.id, qta: qb, importo: imp, lotto, scadenza: scad});
      testo.push(`${a.nome}: ${fmtQ(qb, base)}${imp != null ? ', ' + EUR(imp) : ''}${lotto ? ', lotto ' + lotto : ''}${scad ? ', scade il ' + fmtD(scad) : ''}`);
    }
    if (problemi.length) throw aziNo('Alcune righe non vanno: chiedi o correggi prima di preparare il riepilogo.', {righe: problemi});
    if (!righe.length) throw aziNo('Nessuna riga: chiedi cosa è arrivato.');
    ops.push({col: 'documenti', id: uid(), doc: {tipo, numero, data, fornitoreId: f?.id || '', fatturaRif: tipo === 'ddt' ? aziT(i.fattura_collegata, 80) : '', soloPrezzi, note: aziT(i.note, 500), allegati: [], righe, creato: Date.now()}});
    const tot = righe.reduce((s, r) => s + (r.importo || 0), 0);
    const doppio = numero && f && [...S.data.documenti.values()].find(d => d.fornitoreId === f.id && d.tipo === tipo && norm(d.numero) === norm(numero));
    const testa = `${TIPI[tipo]}${numero ? ' n. ' + numero : ''} del ${fmtD(data)}${f ? ' · ' + f.nome : ''}`;
    return aziPronta({titolo: soloPrezzi ? `Storico prezzi: ${testa}` : `Acquisto: ${testa}`, ops,
      righe: [...testo, righe.some(r => r.importo != null) ? `Totale senza IVA: ${EUR(tot)}` : '', soloPrezzi ? 'Solo storico prezzi: la merce non entra in magazzino' : ''],
      avvisi: [doppio ? `C’è già ${docName(doppio)} di ${f.nome}: controlla che non sia lo stesso.` : ''],
      modulo: nuovi.size ? null : {t: 'acquisto', pre: {fornitoreId: f?.id || '', tipo, numero, data, righe: righe.map(r => ({articoloId: r.articoloId, qta: fmtIn(r.qta), unita: unitOk(S.data.articoli.get(r.articoloId)?.unita) || 'kg', importo: r.importo != null ? fmtIn(r.importo) : '', lotto: r.lotto, scadenza: r.scadenza}))}}});
  },
  registra_scarico: i => {
    const {tipo, it} = aziCosa(i.cosa), base = baseOf(tipo, it), Dd = drv(), t = today();
    if (!(+i.quantita > 0)) throw aziNo('Manca la quantità: chiedila.');
    const q = aziQta(i.quantita, i.unita, base, it);
    let lots = ((tipo === 'ric' ? Dd.ricLots : Dd.artLots).get(it.id) || []).filter(l => l.res > EPS);
    if (i.lotto) {
      const c = norm(aziT(i.lotto, 60)), ys = lots.filter(l => norm(l.kind === 'prod' ? l.p.lotto : l.lottoF) === c);
      if (!ys.length) throw aziNo(`«${it.nome}» non ha in magazzino il lotto «${aziT(i.lotto, 40)}».`, {lotti: lots.map(l => l.kind === 'prod' ? l.p.lotto : l.lottoF || 'senza codice')});
      lots = ys;
    }
    const avail = r6(lots.reduce((s, l) => s + l.res, 0));
    if (!lots.length) throw aziNo(`Di «${it.nome}» non c’è niente in magazzino da scaricare.`);
    if (q > avail + EPS) throw aziNo(`Di «${it.nome}» ce n’è solo ${fmtQ(avail, base)}${i.lotto ? ' in quel lotto' : ''}: chiedi la quantità giusta.`);
    const motivo = ['vendita', 'scarto', 'uso'].includes(i.motivo) ? i.motivo : (tipo === 'ric' || it.categoria === 'rivendita') ? 'vendita' : 'scarto';
    const data = validIso(i.data) && i.data <= t ? i.data : t, nota = aziT(i.nota, 200), creato = Date.now();
    const ordine = motivo === 'scarto' ? lots : [...lots.filter(l => !(l.scad && l.scad < t)), ...lots.filter(l => l.scad && l.scad < t)];
    let rem = q; const ops = [], dove = [];
    for (const l of ordine) {
      if (rem <= EPS) break;
      const x = r6(Math.min(l.res, rem));
      ops.push({col: 'movimenti', id: uid(), doc: {data, tipo: motivo, lotKind: l.kind, lotId: l.key, delta: -x, nota, creato}});
      dove.push(`Dal lotto ${l.kind === 'prod' ? l.p.lotto : l.lottoF || 'senza codice'}${l.scad ? ` (scade il ${fmtD(l.scad)})` : ''}: ${fmtQ(x, base)}`);
      rem = r6(rem - x);
    }
    return aziPronta({titolo: `Scarico: ${it.nome}`, righe: [`${MOV[motivo]}: ${fmtQ(q, base)}, ${aziGiorno(data, t)}`, ...dove, nota ? `Nota: ${nota}` : ''], ops,
      modulo: !i.lotto ? {t: 'scarico', mov: {item: true, tipo, id: it.id, qta: fmtIn(q), motivo}} : null});
  },
  rettifica_giacenza: i => {
    const {tipo, it} = aziCosa(i.cosa), base = baseOf(tipo, it), Dd = drv(), tutti = (tipo === 'ric' ? Dd.ricLots : Dd.artLots).get(it.id) || [];
    if (i.quantita_contata == null || !(+i.quantita_contata >= 0)) throw aziNo('Manca quanto è stato contato: chiedilo.');
    const c = aziQta(i.quantita_contata, i.unita, base, it), nota = aziT(i.nota, 200), creato = Date.now(), t = today(), mov = [];
    const cod = l => l.kind === 'prod' ? l.p.lotto : l.lottoF || 'senza codice';
    if (i.lotto) {
      const k = norm(aziT(i.lotto, 60)), l = tutti.find(x => norm(cod(x)) === k);
      if (!l) throw aziNo(`«${it.nome}» non ha il lotto «${aziT(i.lotto, 40)}».`, {lotti: tutti.map(cod)});
      mov.push([l, r6(c - l.res)]);
    } else {
      const vivi = tutti.filter(l => l.res > EPS), tot = r6(vivi.reduce((s, l) => s + l.res, 0));
      if (!vivi.length) throw aziNo(`Di «${it.nome}» non ci sono lotti in magazzino: per caricare la merce che c’è, prepara un inventario iniziale con registra_acquisto (tipo inventario).`);
      if (vivi.length === 1) mov.push([vivi[0], r6(c - vivi[0].res)]);
      else if (c > tot + EPS) throw aziNo(`«${it.nome}» ha più lotti: per una quantità in più chiedi su quale lotto.`, {lotti: vivi.map(l => `${cod(l)}: ${fmtQ(l.res, base)}`)});
      else { let rem = r6(tot - c); for (const l of [...vivi].sort(byScad)) { if (rem <= EPS) break; const x = r6(Math.min(l.res, rem)); mov.push([l, -x]); rem = r6(rem - x); } }
    }
    const veri = mov.filter(([, d]) => Math.abs(d) > EPS);
    if (!veri.length) throw aziNo('La giacenza è già giusta: non c’è niente da correggere.');
    const prima = i.lotto ? mov[0][0].res : r6(tutti.filter(l => l.res > EPS).reduce((s, l) => s + l.res, 0));
    return aziPronta({titolo: `Rettifica: ${it.nome}`, righe: [`Contati ${fmtQ(c, base)}, in magazzino ${fmtQ(prima, base)}`, ...veri.map(([l, d]) => `Lotto ${cod(l)}: ${d > 0 ? '+' : '−'}${fmtQ(Math.abs(d), base)}`), nota ? `Nota: ${nota}` : ''],
      ops: veri.map(([l, d]) => ({col: 'movimenti', id: uid(), doc: {data: t, tipo: 'rettifica', lotKind: l.kind, lotId: l.key, delta: d, nota, creato}}))});
  },
  nuovo_articolo: i => {
    const n = aziArticolo(i);
    if (n.errore) throw aziNo(`Articolo nuovo: ${n.errore}.`);
    return aziPronta({titolo: `Articolo nuovo: ${n.doc.nome}`, righe: aziArtRighe(n.doc), ops: [{col: 'articoli', id: uid(), doc: n.doc}],
      modulo: {t: 'articolo', pre: {nome: n.doc.nome, categoria: n.doc.categoria, unita: n.doc.unita, ...(n.doc.confezione ? {confQta: fmtIn(n.doc.confezione.qta), confUnita: n.doc.confezione.unita} : {}), allergeni: n.doc.allergeni, conservazione: n.doc.conservazione, fornitoreId: n.doc.fornitoreId}}});
  },
  modifica_articolo: i => {
    const a = aziTrova('art', i.articolo, true), prima = strip(a), dopo = strip(a);
    const locked = (drv().artLots.get(a.id) || []).length > 0 || [...S.data.ricette.values()].some(r => (r.ingredienti || []).some(g => g.tipo !== 'ric' && g.refId === a.id));
    const noUnita = () => aziNo(`«${a.nome}» si conta in ${dopo.unita} e ha già lotti o è in una scheda: l’unità non si cambia.`);
    if (i.nuovo_nome != null) {
      const n = aziNomeOk(aziT(i.nuovo_nome, 80)); if (!n) throw aziNo('Il nome non può restare vuoto.');
      if ([...S.data.articoli.values()].some(x => x.id !== a.id && norm(String(x.nome || '').trim()) === norm(n))) throw aziNo(`C’è già un articolo «${n}».`);
      dopo.nome = n;
    }
    if (i.tipo != null) { if (!CAT[i.tipo]) throw aziNo('Il tipo è materia, rivendita o imballaggio.'); dopo.categoria = i.tipo; }
    if (i.togli_confezione) dopo.confezione = null;
    if (+i.confezione_quantita > 0) {
      const c = confComoda(+i.confezione_quantita, i.confezione_unita || dopo.confezione?.unita || dopo.unita || 'kg'); if (!c) throw aziNo('Confezione non valida.');
      if (confBase(c.unita) !== (unitOk(dopo.unita) || 'kg')) { if (locked) throw noUnita(); dopo.unita = confBase(c.unita); }
      dopo.confezione = c;
    } else if (unitOk(i.unita) && confBase(i.unita) !== (unitOk(dopo.unita) || 'kg')) {
      if (locked) throw noUnita();
      dopo.unita = confBase(i.unita);
      if (dopo.confezione && confBase(dopo.confezione.unita) !== dopo.unita) dopo.confezione = null;
    }
    if (dopo.unita !== 'pz') dopo.pesoPz = null;
    if (i.peso_pezzo_g != null) { if (dopo.unita !== 'pz') throw aziNo('Il peso del pezzo serve solo agli articoli che si contano in pezzi.'); const v = +i.peso_pezzo_g; if (!(v > 0)) throw aziNo('Peso del pezzo non valido.'); dopo.pesoPz = v; }
    const al = new Set(aziArr(dopo.allergeni)), tr = new Set(aziArr(dopo.tracce));
    for (const k of aziAlg(i.allergeni_aggiungi)) al.add(k); for (const k of aziAlg(i.allergeni_togli)) al.delete(k);
    for (const k of aziAlg(i.tracce_aggiungi)) tr.add(k); for (const k of aziAlg(i.tracce_togli)) tr.delete(k);
    dopo.allergeni = algSort([...al]); dopo.tracce = algSort([...tr].filter(k => !al.has(k)));
    if (i.conservazione != null) { if (!CONS[i.conservazione]) throw aziNo('La conservazione è ambiente, frigo o freezer.'); dopo.conservazione = i.conservazione; }
    if (i.scorta_minima != null) { const v = +i.scorta_minima; if (!(v >= 0)) throw aziNo('Scorta minima non valida.'); dopo.scortaMin = r6(v); }
    if (i.fornitore != null) dopo.fornitoreId = String(i.fornitore).trim() ? aziTrova('forn', i.fornitore, true).id : '';
    if (i.prezzo_vendita != null) { const v = +i.prezzo_vendita; if (!(v >= 0)) throw aziNo('Prezzo di vendita non valido.'); if (dopo.categoria !== 'rivendita') throw aziNo('Il prezzo di vendita serve solo alla rivendita.'); dopo.prezzoVendita = v > 0 ? r6(v) : null; }
    if (dopo.categoria !== 'rivendita') dopo.prezzoVendita = null;
    if (i.note != null) dopo.note = aziT(i.note, 500);
    const d = aziDiff(prima, dopo, AZI_CAMPI_ART);
    if (!d.length) throw aziNo('Niente da cambiare: è già così.');
    return aziPronta({titolo: `Modifica articolo: ${a.nome}`, righe: d, ops: [{col: 'articoli', id: a.id, doc: dopo}]});
  },
  nuovo_fornitore: i => {
    const nome = aziNomeOk(aziT(i.nome, 80)); if (!nome) throw aziNo('Manca il nome del fornitore: chiedilo.');
    if ([...S.data.fornitori.values()].some(f => norm(String(f.nome || '').trim()) === norm(nome))) throw aziNo(`C’è già un fornitore «${nome}».`);
    const doc = {nome, piva: aziT(i.partita_iva, 20), telefono: aziT(i.telefono, 30), email: aziT(i.email, 120), note: aziT(i.note, 500), creato: Date.now()};
    return aziPronta({titolo: `Fornitore nuovo: ${nome}`, righe: [doc.piva ? `Partita IVA: ${doc.piva}` : '', doc.telefono ? `Telefono: ${doc.telefono}` : '', doc.email ? `Email: ${doc.email}` : '', doc.note ? `Note: ${doc.note}` : ''], ops: [{col: 'fornitori', id: uid(), doc}]});
  },
  modifica_fornitore: i => {
    const f = aziTrova('forn', i.fornitore, true), prima = strip(f), dopo = strip(f);
    if (i.nuovo_nome != null) {
      const n = aziNomeOk(aziT(i.nuovo_nome, 80)); if (!n) throw aziNo('Il nome non può restare vuoto.');
      if ([...S.data.fornitori.values()].some(x => x.id !== f.id && norm(String(x.nome || '').trim()) === norm(n))) throw aziNo(`C’è già un fornitore «${n}».`);
      dopo.nome = n;
    }
    if (i.partita_iva != null) dopo.piva = aziT(i.partita_iva, 20);
    if (i.telefono != null) dopo.telefono = aziT(i.telefono, 30);
    if (i.email != null) dopo.email = aziT(i.email, 120);
    if (i.note != null) dopo.note = aziT(i.note, 500);
    const d = aziDiff(prima, dopo, AZI_CAMPI_FORN);
    if (!d.length) throw aziNo('Niente da cambiare: è già così.');
    return aziPronta({titolo: `Modifica fornitore: ${f.nome}`, righe: d, ops: [{col: 'fornitori', id: f.id, doc: dopo}]});
  },
  nuova_scheda: i => {
    const d = aziSchedaDoc(null, i), gia = [...S.data.ricette.values()].find(r => norm(String(r.nome || '').trim()) === norm(d.nome));
    return aziPronta({titolo: `Scheda tecnica nuova: ${d.nome}`, righe: aziSchedaRighe(d, []), avvisi: [gia ? `C’è già una scheda «${gia.nome}»${gia.archiviato ? ', archiviata' : ''}: controlla che non sia la stessa.` : ''],
      ops: [{col: 'ricette', id: uid(), doc: d}]});
  },
  modifica_scheda: i => {
    const r = aziTrova('ric', i.scheda, true), prima = strip(r), dopo = aziSchedaDoc(r, i);
    const d = aziDiff(prima, dopo, [['nome', 'Nome'], ['categoria', 'Categoria'], ['semilavorato', 'Semilavorato', v => v ? 'sì' : 'no'], ['resaQta', 'Resa', (v, x) => fmtQ(+v, unitOk(x.resaUnita) || 'pz')], ['resaUnita', 'Unità della resa'],
      ['pesoPz', 'Peso del pezzo', v => `${num(v)} g`], ['shelfLife', 'Durata', (v, x) => shelfTxt(x)], ['tipoScadenza', 'Scadenza', v => scadLabel(v).toLowerCase()], ['conservazione', 'Conservazione'], ['procedimento', 'Procedimento', v => String(v).length > 80 ? String(v).slice(0, 77) + '…' : v],
      ['tracce', 'Tracce', aziAlgTxt], ['prezzoVendita', 'Prezzo di vendita', v => +v ? EUR(+v) : ''], ['note', 'Note']]);
    const chiave = g => `${g.tipo}:${g.refId}`, pm = new Map(aziArr(prima.ingredienti).map(g => [chiave(g), g])), dm = new Map(dopo.ingredienti.map(g => [chiave(g), g]));
    for (const [k, g] of dm) { const p = pm.get(k); if (!p) d.push(`Aggiunto: ${aziIngTxt(g)}`); else if (+p.qta !== +g.qta || p.unita !== g.unita) d.push(`${itemOf(g.tipo, g.refId)?.nome}: ${fmtQ(+p.qta, p.unita)} → ${fmtQ(g.qta, g.unita)}`); }
    for (const [k, g] of pm) if (!dm.has(k)) d.push(`Tolto: ${aziIngTxt(g)}`);
    if (!d.length) throw aziNo('Niente da cambiare: è già così.');
    const xa = labelInfo(prima, [r.id]).al.join(), xb = labelInfo(dopo, [r.id]);
    if (xb.al.join() !== xa) d.push(`Allergeni, ricalcolati: ${aziAlgTxt(xb.al) || 'nessuno'}`);
    return aziPronta({titolo: `Modifica scheda: ${r.nome}`, righe: d, ops: [{col: 'ricette', id: r.id, doc: dopo}]});
  },
  modifica_lotto: i => {
    const l = aziLotto(i), Dd = drv();
    if (l.kind === 'prod') {
      const p = l.p, u = lotUnit(l), prima = strip(p), dopo = strip(p);
      if (i.quantita != null) { const q = aziQta(i.quantita, u, u, l.item); const min = r6(l.usedQ - l.movQ); if (!(q > 0)) throw aziNo('Quantità non valida.'); if (q < min - EPS) throw aziNo(`Di questo lotto sono già stati usati o scaricati ${fmtQ(min, u)}: la quantità non può essere minore.`); dopo.qta = q; }
      if (i.scadenza != null) { if (!validIso(i.scadenza) || i.scadenza < p.data) throw aziNo('Scadenza non valida: non può essere prima della produzione.'); dopo.scadenza = i.scadenza; }
      if (i.operatore != null) dopo.operatore = aziT(i.operatore, 60);
      if (i.note != null) dopo.note = aziT(i.note, 500);
      if (i.nuovo_codice != null) throw aziNo('Il codice di un lotto prodotto non si cambia.');
      const d = aziDiff(prima, dopo, [['qta', 'Quantità prodotta', v => fmtQ(+v, u)], ['scadenza', scadLabel(p.tipoScadenza), fmtD], ['operatore', 'Operatore'], ['note', 'Note']]);
      if (!d.length) throw aziNo('Niente da cambiare: è già così.');
      return aziPronta({titolo: `Modifica lotto ${p.lotto}: ${lotName(l)}`, righe: d, ops: [{col: 'produzioni', id: p.id, doc: dopo}]});
    }
    const doc = S.data.documenti.get(l.doc.id), dopo = strip(doc), r = dopo.righe.find(x => x.id === l.riga.id), base = lotUnit(l) || 'kg', prima = {...r};
    if (i.quantita != null) { const q = aziQta(i.quantita, base, base, l.item); const min = r6(l.usedQ - l.movQ); if (!(q > 0)) throw aziNo('Quantità non valida.'); if (q < min - EPS) throw aziNo(`Di questo lotto sono già stati usati o scaricati ${fmtQ(min, base)}: la quantità non può essere minore.`); r.qta = q; }
    if (i.scadenza != null) { if (!validIso(i.scadenza)) throw aziNo('Scadenza non valida.'); r.scadenza = i.scadenza; }
    if (i.nuovo_codice != null) r.lotto = aziT(i.nuovo_codice, 60);
    if (i.operatore != null || i.note != null) throw aziNo('Un lotto acquistato ha solo codice, scadenza e quantità: le note sono nel documento (modifica_documento).');
    const d = aziDiff(prima, r, [['qta', 'Quantità', v => fmtQ(+v, base)], ['scadenza', 'Scadenza', fmtD], ['lotto', 'Codice del lotto']]);
    if (!d.length) throw aziNo('Niente da cambiare: è già così.');
    return aziPronta({titolo: `Modifica lotto ${l.lottoF || 'senza codice'}: ${lotName(l)}`, righe: [...d, `Nel documento: ${docName(doc)}${doc.fornitoreId ? ' · ' + fornName(doc.fornitoreId) : ''}`], ops: [{col: 'documenti', id: doc.id, doc: dopo}]});
  },
  modifica_documento: i => {
    const d = aziDoc(i), prima = strip(d), dopo = strip(d), Dd = drv(), testo = [];
    const usata = r => { const l = Dd.acq.get(`${d.id}:${r.id}`); return l && (l.used.length || l.mov.length) ? l : null; };
    if (i.nuovo_numero != null) dopo.numero = aziT(i.nuovo_numero, 40);
    if (i.nuova_data != null) { if (!validIso(i.nuova_data)) throw aziNo('Data non valida.'); dopo.data = i.nuova_data; }
    if (i.nuovo_fornitore != null) dopo.fornitoreId = aziTrova('forn', i.nuovo_fornitore, true).id;
    if (i.nuovo_tipo != null) { if (d.tipo === 'inventario' || !['fattura', 'ddt', 'scontrino'].includes(i.nuovo_tipo)) throw aziNo('Il tipo si cambia solo fra fattura, DDT e scontrino.'); dopo.tipo = i.nuovo_tipo; }
    if (i.fattura_collegata != null) dopo.fatturaRif = aziT(i.fattura_collegata, 80);
    if (dopo.tipo !== 'ddt') dopo.fatturaRif = '';
    if (i.note != null) dopo.note = aziT(i.note, 500);
    let righe = aziArr(dopo.righe).map(r => ({...r}));
    const nome = r => S.data.articoli.get(r.articoloId)?.nome || 'articolo eliminato';
    const riga = g => {
      const t = assTrova([...new Map(righe.map(r => [r.articoloId, {id: r.articoloId, nome: nome(r)}])).values()], g.articolo);
      if (!t.x) throw aziNo(`Nel documento non c’è «${aziT(g.articolo, 60)}».`, {righe: righe.map(nome)});
      let xs = righe.filter(r => r.articoloId === t.x.id);
      if (xs.length > 1 && g.lotto) xs = xs.filter(r => norm(r.lotto) === norm(aziT(g.lotto, 60)));
      if (xs.length !== 1) throw aziNo(`«${t.x.nome}» è su più righe: chiedi il lotto della riga.`, {lotti: righe.filter(r => r.articoloId === t.x.id).map(r => r.lotto || 'senza lotto')});
      return xs[0];
    };
    for (const g of aziArr(i.righe_cambia)) {
      const r = riga(g), a = S.data.articoli.get(r.articoloId), base = unitOk(a?.unita) || 'kg', p = {...r};
      if (g.quantita != null) { const q = aziQta(g.quantita, g.unita, base, a); const l = usata(r), min = l ? r6(l.usedQ - l.movQ) : 0; if (!(q > 0)) throw aziNo(`${nome(r)}: quantità non valida.`); if (q < min - EPS) throw aziNo(`${nome(r)}: ne sono già stati usati o scaricati ${fmtQ(min, base)}, la quantità non può essere minore.`); r.qta = q; }
      if (g.importo != null) { const v = +g.importo; if (!(v >= 0)) throw aziNo(`${nome(r)}: importo non valido.`); r.importo = Math.round(v * 100) / 100; }
      if (g.nuovo_lotto != null) r.lotto = aziT(g.nuovo_lotto, 60);
      if (g.scadenza != null) { if (!validIso(g.scadenza)) throw aziNo(`${nome(r)}: scadenza non valida.`); r.scadenza = g.scadenza; }
      testo.push(...aziDiff(p, r, [['qta', `${nome(r)}, quantità`, v => fmtQ(+v, base)], ['importo', `${nome(r)}, importo`, v => EUR(+v)], ['lotto', `${nome(r)}, lotto`], ['scadenza', `${nome(r)}, scadenza`, fmtD]]));
    }
    for (const g of aziArr(i.righe_togli)) {
      const r = riga(g); if (usata(r)) throw aziNo(`La riga di ${nome(r)} è già usata in produzione o scaricata: non si toglie.`);
      righe = righe.filter(x => x !== r); testo.push(`Riga tolta: ${nome(r)}, ${fmtQ(+r.qta, unitOk(S.data.articoli.get(r.articoloId)?.unita) || 'kg')}`);
    }
    for (const g of aziArr(i.righe_aggiungi)) {
      const a = aziTrova('art', g.articolo), base = unitOk(a.unita) || 'kg';
      let q = +g.quantita, u = U[g.unita] ? g.unita : base;
      if (!buyUnits(base).includes(u)) { const c = a.confezione; q = u === 'pz' && +c?.qta > 0 ? conv(q * +c.qta, c.unita, base) : NaN; u = base; }
      const qb = r6(conv(q, u, base, +a.pesoPz || 0)); if (!(qb > 0)) throw aziNo(`${a.nome}: quantità non valida.`);
      const imp = g.importo != null && g.importo !== '' ? Math.round(+g.importo * 100) / 100 : null; if (imp != null && !(imp >= 0)) throw aziNo(`${a.nome}: importo non valido.`);
      if (g.scadenza && !validIso(g.scadenza)) throw aziNo(`${a.nome}: scadenza non valida.`);
      righe.push({id: uid(), articoloId: a.id, qta: qb, importo: imp, lotto: d.soloPrezzi ? '' : aziT(g.lotto, 60), scadenza: d.soloPrezzi ? '' : (g.scadenza || '')});
      testo.push(`Riga aggiunta: ${a.nome}, ${fmtQ(qb, base)}${imp != null ? ', ' + EUR(imp) : ''}`);
    }
    if (!righe.length) throw aziNo('Il documento resterebbe senza righe: per toglierlo tutto si usa elimina.');
    dopo.righe = righe;
    const tutte = [...aziDiff(prima, dopo, [['tipo', 'Tipo', v => TIPI[v] || v], ['numero', 'Numero'], ['data', 'Data', fmtD], ['fornitoreId', 'Fornitore', v => fornName(v)], ['fatturaRif', 'Fattura collegata'], ['note', 'Note']]), ...testo];
    if (!tutte.length) throw aziNo('Niente da cambiare: è già così.');
    return aziPronta({titolo: `Modifica ${docName(d)}${d.fornitoreId ? ' · ' + fornName(d.fornitoreId) : ''}`, righe: tutte, ops: [{col: 'documenti', id: d.id, doc: dopo}]});
  },
  archivia: i => {
    const k = i.cosa === 'scheda' ? 'ric' : 'art', x = aziTrova(k, i.nome, true), v = !i.ripristina, n = k === 'ric' ? 'la scheda' : 'l’articolo';
    if (!!x.archiviato === v) throw aziNo(`${k === 'ric' ? 'La scheda' : 'L’articolo'} «${x.nome}» ${v ? 'è già in archivio' : 'non è in archivio'}.`);
    return aziPronta({titolo: `${v ? 'Archivia' : 'Ripristina'} ${n} «${x.nome}»`, righe: [v ? `Sparisce dagli elenchi${k === 'ric' ? ' e dai prodotti da produrre' : ''} e resta nello storico; si ripristina quando vuoi` : 'Torna negli elenchi'],
      ops: [{col: k === 'ric' ? 'ricette' : 'articoli', id: x.id, doc: {...strip(x), archiviato: v}}]});
  },
  unisci_articoli: i => {
    const via = aziTrova('art', i.togli), resta = aziTrova('art', i.tieni), x = rioUnisciOps(via.id, resta.id);
    if (x.errore) throw aziNo(`Non si possono unire: ${x.errore}.`);
    const conta = c => x.ops.filter(o => o.col === c).length, pezzi = [[conta('documenti'), 'documento', 'documenti'], [conta('ricette'), 'scheda', 'schede'], [conta('produzioni'), 'produzione', 'produzioni']].filter(([n]) => n).map(([n, a, b]) => `${n} ${n === 1 ? a : b}`);
    return aziPronta({titolo: `Unisci «${via.nome}» in «${resta.nome}»`, righe: [`Passano a «${resta.nome}»: ${pezzi.length ? pezzi.join(', ') : 'niente da spostare'}`, x.nuoviAllergeni.length ? `«${resta.nome}» prende gli allergeni: ${aziAlgTxt(x.nuoviAllergeni).toLowerCase()}` : '',
      `«${via.nome}» va in archivio, con una nota`], ops: x.ops});
  },
  elimina: i => {
    const conDoc = d => `${docName(d)}${d.fornitoreId ? ' · ' + fornName(d.fornitoreId) : ''}`;
    if (i.cosa === 'documento') {
      const d = aziDoc(i), e = elDoc(d), all = S.assets ? aziArr(d.allegati) : [];
      if (e.no) throw aziNo(e.no);
      const n = aziArr(d.righe).length, arts = [...new Set(aziArr(d.righe).map(r => S.data.articoli.get(r.articoloId)?.nome).filter(Boolean))].slice(0, 6).join(', ');
      return aziPronta({elimina: true, titolo: conDoc(d), righe: [`${n === 1 ? '1 riga' : n + ' righe'}${arts ? ': ' + arts : ''}`, d.soloPrezzi ? 'Esce dallo storico dei prezzi' : 'La merce esce dal magazzino', all.length ? 'Con i suoi allegati, che non si recuperano' : ''],
        ops: e.ops, allegati: all.map(a => a.id), senzaAnnulla: !!all.length});
    }
    if (i.cosa === 'lotto') {
      const l = aziLotto(i, true), e = elProd(l);
      if (e.no) throw aziNo(e.no);
      return aziPronta({elimina: true, titolo: `Lotto ${l.p.lotto}: ${lotName(l)}`, righe: [`${fmtQ(l.qta, lotUnit(l))} prodotti il ${fmtD(l.data)}`, 'Gli ingredienti usati tornano disponibili in magazzino', l.mov.length ? `Con ${l.mov.length === 1 ? 'il suo movimento' : `i suoi ${l.mov.length} movimenti`} di magazzino` : ''], ops: e.ops});
    }
    if (i.cosa === 'scarico') {
      const {tipo, it} = aziCosa(i.nome), base = baseOf(tipo, it), lots = (tipo === 'ric' ? drv().ricLots : drv().artLots).get(it.id) || [], keys = new Set(lots.map(l => l.key));
      const gruppi = new Map();
      for (const m of S.data.movimenti.values()) {
        if (!keys.has(m.lotId) || !['vendita', 'scarto', 'uso'].includes(m.tipo) || (i.motivo && m.tipo !== i.motivo) || (validIso(i.data) && m.data !== i.data)) continue;
        const k = `${m.creato || m.id}|${m.tipo}|${m.data}`; if (!gruppi.has(k)) gruppi.set(k, []); gruppi.get(k).push(m);
      }
      const gs = [...gruppi.values()].sort((a, b) => String(b[0].data).localeCompare(String(a[0].data)) || (b[0].creato || 0) - (a[0].creato || 0));
      const desc = g => `${MOV[g[0].tipo]}: ${fmtQ(-g.reduce((s, m) => s + +m.delta, 0), base)} ${aziGiorno(g[0].data)}`;
      if (gs.length !== 1) throw aziNo(gs.length ? 'Più scarichi corrispondono: chiedi quale (data e motivo).' : `Nessuno scarico di «${it.nome}»${validIso(i.data) ? ' in quella data' : ''}.`, {candidati: gs.slice(0, 8).map(desc)});
      return aziPronta({elimina: true, titolo: `Scarico di ${it.nome}`, righe: [aziNomeOk(desc(gs[0])), 'La giacenza torna com’era prima'], ops: gs[0].map(m => ({col: 'movimenti', id: m.id, doc: null}))});
    }
    if (i.cosa === 'articolo') {
      const a = aziTrova('art', i.nome, true), e = elArt(a);
      if (e.no) throw aziNo(e.no + (e.arch ? ' Proponi l’archivio (archivia).' : ''));
      return aziPronta({elimina: true, titolo: `Articolo «${a.nome}»`, righe: [e.docs.length ? `Con ${e.docs.length === 1 ? 'il suo acquisto: ' + conDoc(e.docs[0]) : `i suoi ${e.docs.length} acquisti`}` : 'Nessun acquisto collegato', e.lots.length ? 'La merce esce dal magazzino' : ''], ops: e.ops});
    }
    if (i.cosa === 'scheda') {
      const r = aziTrova('ric', i.nome, true), e = elRic(r);
      if (e.no) throw aziNo(e.no + (e.arch ? ' Proponi l’archivio (archivia).' : ''));
      return aziPronta({elimina: true, titolo: `Scheda tecnica «${r.nome}»`, righe: [`${(r.ingredienti || []).length} ingredienti, resa ${fmtQ(+r.resaQta, unitOk(r.resaUnita) || 'pz')}`], ops: e.ops});
    }
    if (i.cosa === 'fornitore') {
      const f = aziTrova('forn', i.nome || i.fornitore, true), e = elForn(f);
      if (e.no) throw aziNo(e.no);
      return aziPronta({elimina: true, titolo: `Fornitore «${f.nome}»`, righe: ['Nessun documento d’acquisto collegato'], ops: e.ops});
    }
    if (i.cosa === 'incasso') {
      const iso = validIso(i.data) ? i.data : ''; if (!iso) throw aziNo('Di quale giorno è l’incasso? Serve la data.');
      const x = S.data.incassi.get(iso); if (!x) throw aziNo(`Nessun incasso registrato ${aziGiorno(iso)}.`);
      return aziPronta({elimina: true, titolo: x.chiuso ? `Giorno di chiusura nella Prima nota: ${aziGiorno(iso)}` : `Incasso ${pnDiGiorno(iso)}: ${EUR(+x.totale)}`, righe: ['Esce dalla Prima nota'], ops: [{col: 'incassi', id: iso, doc: null}]});
    }
    if (i.cosa === 'spesa') {
      const parole = norm(i.nome || '').split(/\s+/).filter(Boolean), iso = validIso(i.data) ? i.data : '';
      const xs = [...S.data.spese.values()].filter(s => (!iso || s.data === iso) && parole.every(w => norm(`${s.descrizione || ''} ${s.fornitore?.nome || ''} ${PN_CATN[s.categoria] || ''}`).includes(w)))
        .sort((a, b) => String(b.data).localeCompare(String(a.data)));
      const desc = s => `${pnSpTitolo(s)}, ${EUR(+s.importo)} ${aziGiorno(s.data)}`;
      if (xs.length !== 1) throw aziNo(xs.length ? 'Più spese corrispondono: chiedi quale (data o importo).' : 'Nessuna spesa così nella Prima nota.', {candidati: xs.slice(0, 8).map(desc)});
      return aziPronta({elimina: true, titolo: `${xs[0].verso === 'entrata' ? 'Entrata' : 'Spesa'}: ${pnSpTitolo(xs[0])}`, righe: [aziNomeOk(desc(xs[0])), 'Esce dalla Prima nota'], ops: [{col: 'spese', id: xs[0].id, doc: null}]});
    }
    throw aziNo('Cosa eliminare: documento, lotto, scarico, articolo, scheda, fornitore, incasso o spesa.');
  },
  haccp_temperature: i => {
    const {c, iso} = aziHcGiorno(i);
    if (!c.temperature.length) throw aziNo('Nel registro non ci sono temperature da controllare.');
    const chi = aziHcChi(i, c), x = hcRec(iso)?.temp, voce = n => aziHcVoce(c.temperature, n, 'le temperature');
    const off = Object.fromEntries(c.temperature.map(t => [t.id, x ? hcArr(x.spenti).includes(t.id) : t.spento]));
    const val = Object.fromEntries(c.temperature.map(t => [t.id, x?.valori?.[t.id] != null ? x.valori[t.id] : t.solito]));
    for (const n of aziArr(i.spente)) off[voce(n).id] = true;
    for (const n of aziArr(i.riaccese)) off[voce(n).id] = false;
    for (const v of aziArr(i.valori)) { const t = voce(v.voce), g = hcNum(v.gradi); if (g == null || g < -60 || g > 300) throw aziNo(`${hcNome(t)}: temperatura non valida.`); val[t.id] = g; off[t.id] = false; }
    const note = {}; for (const n of aziArr(i.non_conformita)) note[voce(n.voce).id] = hcTxt(n.nota, 300);
    const valori = {}, nc = {}, righe = [], spenti = c.temperature.filter(t => off[t.id]).map(t => t.id);
    for (const t of c.temperature) {
      if (off[t.id]) { righe.push(`${hcNome(t)}: spento`); continue; }
      valori[t.id] = val[t.id];
      if (!hcFuori(t, val[t.id])) { righe.push(`${hcNome(t)}: ${hcDeg(val[t.id])}`); continue; }
      const n = note[t.id] || x?.nc?.[t.id];
      if (!n) throw aziNo(`${hcNome(t)} segna ${hcDeg(val[t.id])}, fuori limite (${hcLimTxt(t)}): chiedi cosa è stato fatto.`);
      nc[t.id] = n; righe.push(`${hcNome(t)}: ${hcDeg(val[t.id])}, NC: ${n}`);
    }
    return aziPronta({titolo: hcTitolo('Temperature', iso), righe: [...righe, `Firma: ${chi}`],
      avvisi: [x ? `Corregge la registrazione di ${x.chi} delle ${hcOra(x.t)}: resta segnata anche la prima conferma.` : ''], ls: [['bf-haccp-chi', chi]],
      ops: aziHcOps(iso, 'temp', {chi, t: Date.now(), valori, spenti, nc}, chi, c, spenti)});
  },
  haccp_pulizie: i => {
    const {c, iso} = aziHcGiorno(i);
    if (!c.pulizie.length) throw aziNo('Nel registro non ci sono pulizie da segnare.');
    const chi = aziHcChi({...i, cosa: 'fatto le pulizie'}, c), x = hcRec(iso)?.pul, nc = {};
    for (const n of aziArr(i.non_conformita)) { const v = aziHcVoce(c.pulizie, n.voce, 'le pulizie'), t = hcTxt(n.nota, 300); if (!t) throw aziNo(`${hcNome(v)} non è conforme: chiedi cosa è stato fatto.`); nc[v.id] = t; }
    const quante = c.pulizie.length - Object.keys(nc).length;
    return aziPronta({titolo: hcTitolo('Pulizie', iso),
      righe: [quante ? `${quante === c.pulizie.length ? 'Tutte le voci' : quante === 1 ? '1 voce' : quante + ' voci'} conformi (C)` : '', ...c.pulizie.filter(v => nc[v.id]).map(v => `${hcNome(v)}, NC: ${nc[v.id]}`), `Firma: ${chi}`],
      avvisi: [x ? `Corregge la registrazione di ${x.chi} delle ${hcOra(x.t)}: resta segnata anche la prima conferma.` : ''], ls: [['bf-haccp-chi', chi]],
      ops: aziHcOps(iso, 'pul', {chi, t: Date.now(), nc}, chi, c, null)});
  },
  registra_incasso: i => {
    const t = today(), iso = validIso(i.data) ? i.data : t, quando = aziGiorno(iso, t), prima = S.data.incassi.get(iso);
    if (iso > t) throw aziNo('L’incasso si registra per oggi o per un giorno passato.');
    const era = prima ? (prima.chiuso ? 'segnato come giorno di chiusura' : `${EUR(+prima.totale)}`) : '', avvisi = prima ? [`Sostituisce quello già registrato (${era})`] : [];
    if (i.chiuso === true) return aziPronta({titolo: `Giorno di chiusura nella Prima nota: ${quando}`, righe: ['Quel giorno non manca l’incasso: il bar era chiuso'], avvisi, ops: [{col: 'incassi', id: iso, doc: {data: iso, chiuso: true, note: aziT(i.note, 300), fonte: 'assistente', t: Date.now(), creato: prima?.creato || Date.now()}}]});
    const eur = (v, n) => { if (v == null || v === '') return null; const x = +v; if (!isFinite(x) || x < 0 || x > 1e6) throw aziNo(`${n}: l’importo non va bene.`); return r2(x); };
    const tot = eur(i.totale, 'Totale'); if (!(tot > 0)) throw aziNo('Manca il totale della giornata, IVA compresa: chiedilo.');
    let ct = eur(i.contanti, 'Contanti'), el = eur(i.elettronico, 'Elettronico'); const nr = eur(i.non_riscosso, 'Non riscosso') || 0;
    if ((ct || 0) + (el || 0) + nr > tot + .01) throw aziNo('Contanti, elettronico e non riscosso superano il totale: chiedi i numeri giusti.');
    if (ct != null && el == null) el = r2(tot - ct - nr); else if (el != null && ct == null) ct = r2(tot - el - nr);   // il resto
    const reps = aziArr(i.reparti).map(r => ({nome: aziNomeOk(aziT(r?.nome, 40)), importo: eur(r?.importo, 'Reparto')})).filter(r => r.nome && r.importo != null);
    const sr = r2(reps.reduce((s, r) => s + r.importo, 0));
    if (reps.length && Math.abs(sr - tot) > .01) avvisi.push(`I reparti fanno ${EUR(sr)}, il totale è ${EUR(tot)}`);
    const doc = {data: iso, totale: tot, ...(ct != null ? {contanti: ct} : {}), ...(el != null ? {elettronico: el} : {}), ...(nr ? {nonRiscosso: nr} : {}), ...(reps.length ? {reparti: reps} : {}),
      note: aziT(i.note, 300), fonte: 'assistente', t: Date.now(), creato: prima?.creato || Date.now()};
    return aziPronta({titolo: `Incasso ${pnDiGiorno(iso)}: ${EUR(tot)} IVA compresa`, righe: [ct != null ? `Contanti ${EUR(ct)}, elettronico ${EUR(el)}${nr ? `, non riscosso ${EUR(nr)}` : ''}` : '',
      reps.length ? `Reparti: ${reps.map(r => `${r.nome} ${EUR(r.importo)}`).join(', ')}` : '', `Senza IVA ${EUR(pnSenzaIva(doc))}`, doc.note ? `Note: ${doc.note}` : ''], avvisi, ops: [{col: 'incassi', id: iso, doc}]});
  },
  registra_spesa: i => {
    const t = today(), iso = validIso(i.data) ? i.data : t, entrata = i.entrata === true;
    if (iso > addDays(t, 366)) throw aziNo('La data è troppo avanti.');
    const imp = +i.importo; if (!(imp > 0) || imp > 1e6) throw aziNo('Manca l’importo pagato, IVA compresa: chiedilo.');
    const descr = aziNomeOk(aziT(i.descrizione, 120)); if (!descr) throw aziNo('Manca la descrizione: chiedi che spesa è.');
    const al = PN_IVA.includes(+i.iva) ? +i.iva : 0, voce = PN_CATN[i.voce] ? i.voce : 'altro', forn = aziT(i.fornitore, 80);
    const doc = {data: iso, verso: entrata ? 'entrata' : 'uscita', descrizione: descr, ...(entrata ? {} : {categoria: voce}), importo: r2(imp), aliquota: al, pagamento: PN_PAGN[i.pagamento] ? i.pagamento : '',
      note: aziT(i.note, 300), ...(forn ? {fornitore: {nome: forn, piva: ''}} : {}), ...(aziT(i.numero, 40) ? {numero: aziT(i.numero, 40)} : {}), creato: Date.now()};
    const netto = pnSpNetto(doc), simili = [...S.data.spese.values()].filter(s => s.data === iso && Math.abs(+s.importo - doc.importo) < .01);
    return aziPronta({titolo: `${entrata ? 'Entrata' : 'Spesa'} ${aziGiorno(iso, t)}: ${descr}, ${EUR(doc.importo)}`, righe: [entrata ? 'Altra entrata nella Prima nota' : `Voce: ${PN_CATN[voce]}`,
      al ? `IVA ${al}% compresa: senza IVA ${EUR(netto)}` : 'Senza IVA indicata: conta tutto l’importo', doc.pagamento ? `${entrata ? 'Incassata' : 'Pagata'} con: ${PN_PAGN[doc.pagamento].toLowerCase()}` : '',
      forn ? `Fornitore: ${forn}${doc.numero ? `, fattura n. ${doc.numero}` : ''}` : '', doc.note ? `Note: ${doc.note}` : ''],
      avvisi: [simili.length ? `${aziNomeOk(aziGiorno(iso, t))} c’è già una spesa di ${EUR(doc.importo)}: ${pnSpTitolo(simili[0])}` : ''], ops: [{col: 'spese', id: uid(), doc}]});
  },
  haccp_giorno_chiuso: i => {
    const c = hcfg(); if (!c || !hcOn()) throw aziNo('Il registro HACCP non è impostato: si imposta in Impostazioni → Registro HACCP.');
    const t = today(), iso = validIso(i.data) ? i.data : t;
    if (iso > t || daysBetween(iso, t) > 31) throw aziNo('Si segna oggi, o fino a un mese indietro.');
    const r = hcRec(iso), quando = aziNomeOk(aziGiorno(iso, t));
    if (i.chiuso !== false) {
      if (r?.temp || r?.pul) throw aziNo(`${quando} ci sono già registrazioni: il giorno risulta aperto.`);
      if (r?.chiuso) throw aziNo(`${quando} è già segnato come giorno di chiusura.`);
      return aziPronta({titolo: `Giorno di chiusura: ${aziGiorno(iso, t)}`, righe: ['Sulle schede del registro quel giorno compare «chiuso»'], ops: [{col: 'haccp', id: iso, doc: {data: iso, chiuso: true, t: Date.now()}}]});
    }
    if (!r?.chiuso) throw aziNo(`${quando} non è segnato come giorno di chiusura.`);
    return aziPronta({titolo: `Riapri ${aziGiorno(iso, t)} nel registro HACCP`, righe: ['Si potranno registrare temperature e pulizie'], ops: [{col: 'haccp', id: iso, doc: null}]});
  },
  modifica_bar: i => {
    const prev = S.data.impostazioni.get('generale'), c = cfg(), dopo = {...(prev ? strip(prev) : {})};
    const prima = {nome: c.nome, ragione: c.ragione, indirizzo: c.indirizzo, piva: c.piva, referente: c.referente, telefono: c.telefono, email: c.email, giorniAvviso: c.giorniAvviso, iva: c.iva, sogliaRincaro: c.sogliaRincaro, scaricoVendite: c.vendite};
    const ora = {...prima};
    if (i.nome != null) ora.nome = aziT(i.nome, 80);
    if (i.indirizzo != null) ora.indirizzo = aziT(i.indirizzo, 140);
    if (i.partita_iva != null) ora.piva = aziT(i.partita_iva, 20);
    if (i.ragione_sociale != null) ora.ragione = aziT(i.ragione_sociale, 120);
    if (i.referente != null) ora.referente = aziT(i.referente, 80);
    if (i.telefono != null) { ora.telefono = aziT(i.telefono, 30); if (!anaTelOk(ora.telefono)) throw aziNo('Il telefono del bar ha solo cifre, spazi e +.'); }
    if (i.email != null) { ora.email = aziT(i.email, 120).toLowerCase(); if (!anaEmailOk(ora.email)) throw aziNo('L’email del bar non sembra giusta.'); }
    if (i.giorni_avviso != null) { const g = Math.round(+i.giorni_avviso); if (!(g >= 0 && g <= 60)) throw aziNo('I giorni di avviso delle scadenze vanno da 0 a 60.'); ora.giorniAvviso = g; }
    if (i.iva != null) { const v = +i.iva; if (!(v >= 0 && v <= 50)) throw aziNo('Percentuale IVA non valida.'); ora.iva = v; }
    if (i.soglia_rincaro != null) { const v = +i.soglia_rincaro; if (!(v >= 0 && v <= 100)) throw aziNo('La soglia dei rincari va da 0 a 100.'); ora.sogliaRincaro = v; }
    if (i.vendite != null) { if (!['banco', 'scadenze'].includes(i.vendite)) throw aziNo('Le vendite si scaricano al Banco, o si seguono solo le scadenze.'); ora.scaricoVendite = i.vendite === 'banco'; }
    const d = aziDiff(prima, ora, [['nome', 'Nome del bar'], ['ragione', 'Ragione sociale'], ['indirizzo', 'Indirizzo'], ['piva', 'Partita IVA'], ['referente', 'Referente'], ['telefono', 'Telefono'], ['email', 'Email'], ['giorniAvviso', 'Avviso delle scadenze', v => `${v} ${+v === 1 ? 'giorno' : 'giorni'} prima`], ['iva', 'IVA', v => `${num(+v)}%`],
      ['sogliaRincaro', 'Soglia dei rincari', v => `${num(+v)}%`], ['scaricoVendite', 'Vendite', v => v ? 'si scaricano al Banco' : 'solo scadenze']]);
    if (!d.length) throw aziNo('Niente da cambiare: è già così.');
    Object.assign(dopo, ora);
    if (!dopo.registrato && dopo.nome && !countSample()) dopo.registrato = Date.now();
    return aziPronta({titolo: 'Dati del bar', righe: d, ops: [{col: 'impostazioni', id: 'generale', doc: dopo}]});
  },
  /* una fattura arrivata dalla posta (o caricata), importata come con «Importa fattura»: le righe come le abbina l'app
     o le ha proposte Claude, il fornitore e gli articoli nuovi. Fatto: la fattura esce da quelle da importare (e la mail
     dalla coda); annullato: ci torna */
  importa_fattura: i => {
    const t = feTrova(i); if (!t.e) throw aziNo(t.no, t.candidati ? {fatture: t.candidati} : undefined);
    const e = t.e, f = e.f;
    if (e.ai?.stato === 'attesa') throw aziNo('Claude sta ancora controllando questa fattura: riprova tra poco.');
    const p = fePiano(e);
    if (!p.ok) throw aziNo(`${feTitolo(e)} non si importa da qui: ${p.motivo}. Va aperta e controllata a mano (apri, cosa fattura_da_importare).`, p.aperte.length ? {da_abbinare: p.aperte} : undefined);
    const x = feOps(e, p.fid, p.solo, p.lines, p.carica, p.nuovi);
    if (!x) throw aziNo('Un articolo nuovo proposto da Claude è senza nome: la fattura va aperta e abbinata a mano.');
    const righe = [`Fornitore: ${f.forn.nome || 'senza nome'}${p.nuovoForn ? ' (nuovo: si crea)' : ''}`, ...p.righe,
      p.solo ? 'Collegata ai DDT già registrati: si completano i loro prezzi, la merce è già in magazzino.' : ''];
    return aziPronta({titolo: `Importa la ${feTitolo(e).replace(/^Fattura/, 'fattura')}`, righe, avvisi: p.avvisi, ops: x.ops,
      dopo: async () => { e.done = true; feAiMemo(e, 'via'); if (e.posta) await fePostaClose(); feRidisegna(); },
      annullato: async () => { e.done = false; if (e.posta) await fePostaRiapri(e); feRidisegna(); }});
  },
  apri: i => {
    const a = aziApri(i);
    return {dati: {fatto: true, aperto: a.etichetta}, azione: {apri: a}};
  },
  scarica: i => {
    let s;
    if (i.cosa === 'scheda_tecnica') { const r = aziTrova('ric', i.nome, true); s = {act: 'dl-scheda', id: r.id, etichetta: `Scarica la scheda tecnica di ${r.nome}`}; }
    else if (i.cosa === 'scheda_produzione') { const l = aziLotto(i, true); s = {act: 'pdf-lotto', id: l.key, etichetta: `Scarica la scheda di produzione del lotto ${l.p.lotto}`}; }
    else if (i.cosa === 'registro_haccp') {
      if (!hcfg()) throw aziNo('Il registro HACCP non è impostato.');
      const m = /^\d{4}-\d{2}$/.test(i.mese || '') ? i.mese : today().slice(0, 7);
      if (m > today().slice(0, 7)) throw aziNo('Quel mese deve ancora venire.');
      s = {act: 'hc-pdf', m, etichetta: `Scarica il registro HACCP di ${hcMeseNome(m)}`};
    } else throw aziNo('Cosa scaricare: scheda tecnica, scheda di produzione o registro HACCP.');
    return {dati: {pronto: true, nota: 'Sotto la risposta c’è il pulsante per scaricarlo.'}, azione: {scarica: s}};
  },
};
AZI_FARE.apri.libero = AZI_FARE.scarica.libero = true;   // non cambiano i dati: si usano anche in sola lettura

/* --- apri: dove andare --- */
const AZI_SEZ = {oggi: 'Oggi', banco: 'Banco', produzione: 'Produzione', schede: 'Schede tecniche', magazzino: 'Magazzino', acquisti: 'Acquisti', prezzi: 'Prezzi', fornitori: 'Fornitori', primanota: 'Prima nota', haccp: 'Registro HACCP', dochaccp: 'Documenti HACCP', impostazioni: 'Impostazioni'};
function aziApri(i) {
  if (i.cosa === 'sezione') {
    const s = AZI_SEZ[i.sezione] ? i.sezione : ''; if (!s) throw aziNo('Quale sezione? oggi, banco, produzione, schede, magazzino, acquisti, prezzi, fornitori, primanota, haccp, dochaccp o impostazioni.');
    if (s === 'banco' && !vendite()) throw aziNo('Il Banco è spento: le vendite non si scaricano (Impostazioni → Il tuo bar).');
    if (s === 'haccp' && !hcOn()) throw aziNo('Il registro HACCP non è attivo: si imposta in Impostazioni → Registro HACCP.');
    return {k: 'sez', id: s, etichetta: AZI_SEZ[s]};
  }
  if (i.cosa === 'articolo' || i.cosa === 'prezzi') { const a = aziTrova('art', i.nome, true); return {k: i.cosa === 'prezzi' ? 'prezzi' : 'art', id: a.id, etichetta: i.cosa === 'prezzi' ? `i prezzi di ${a.nome}` : a.nome}; }
  if (i.cosa === 'scheda') { const r = aziTrova('ric', i.nome, true); return {k: 'ric', id: r.id, etichetta: r.nome}; }
  if (i.cosa === 'fornitore') { const f = aziTrova('forn', i.nome || i.fornitore, true); return {k: 'forn', id: f.id, etichetta: f.nome}; }
  if (i.cosa === 'lotto') { const l = aziLotto({lotto: i.nome}); return {k: l.kind, id: l.key, etichetta: `il lotto ${l.kind === 'prod' ? l.p.lotto : l.lottoF}`}; }
  if (i.cosa === 'documento') { const d = aziDoc({documento: i.nome, fornitore: i.fornitore, data: i.data}); return {k: 'doc', id: d.id, etichetta: docName(d)}; }
  if (i.cosa === 'fatture_da_importare') return {k: 'fatture', etichetta: 'le fatture da importare'};
  if (i.cosa === 'fattura_da_importare') {
    const t = feTrova({fattura: i.nome, fornitore: i.fornitore, data: i.data}); if (!t.e) throw aziNo(t.no, t.candidati ? {fatture: t.candidati} : undefined);
    return {k: 'fattura', id: t.e.key, etichetta: feTitolo(t.e).replace(/^Fattura/, 'la fattura')};
  }
  throw aziNo('Cosa aprire: sezione, articolo, scheda, lotto, documento, fornitore, prezzi, fatture da importare o una fattura da importare.');
}
function aziApriEsegui(a) {
  if (!a) return;
  if (a.k === 'sez') { const o = top(); if (o?.isAss) closeSheet(); if (route() !== a.id) location.hash = a.id; return; }
  if (a.k === 'art' && S.data.articoli.has(a.id)) sheetArticolo(a.id);
  else if (a.k === 'prezzi' && S.data.articoli.has(a.id)) sheetPrezzi(a.id);
  else if (a.k === 'ric' && S.data.ricette.has(a.id)) sheetScheda(a.id);
  else if (a.k === 'forn' && S.data.fornitori.has(a.id)) formFornitore(a.id);
  else if (a.k === 'prod' && drv().prod.has(a.id)) sheetLotto(a.id);
  else if (a.k === 'acq' && drv().acq.has(a.id)) sheetLottoAcq(a.id);
  else if (a.k === 'doc' && S.data.documenti.has(a.id)) sheetDocumento(a.id);
  else if (a.k === 'fatture') sheetFatture();
  else if (a.k === 'fattura') { const e = feTutte().find(x => x.key === a.id); if (e?.f && !e.done) sheetFattura(e); else sheetFatture(); }
}

/* --- lo strumento chiamato: gli errori detti a Claude, mai un'eccezione --- */
function aziFai(nome, input) {
  const h = AZI_FARE[nome]; if (!h) return null;
  if (S.ro && !h.libero) return {dati: {errore: 'L’app è in sola lettura (servizio sospeso o accesso solo in lettura): non si può cambiare niente. Dillo alla persona.'}};
  try { return h(input && typeof input === 'object' ? input : {}); }
  catch (e) { if (e?.dati) return e; console.error(e); return {dati: {errore: 'Non è riuscito: riprova o chiedi in un altro modo.'}}; }
}

/* ---------- le proposte nella chat: Conferma, Lascia stare, Annulla, Elimina per sempre ---------- */
const aziFirma = p => JSON.stringify([p.titolo, p.righe, p.avvisi]);
const aziIds = (v, elim) => aziArr(v?.prop).filter(i => AS.prop[i] && !!AS.prop[i].elimina === !!elim);
/* le operazioni delle proposte ancora da confermare di una risposta: quelle che le proposte dopo devono già vedere */
const aziInSospeso = v => aziIds(v).map(i => AS.prop[i]).filter(p => p.stato === 'attesa').flatMap(p => p.ops);
async function aziApplica(ops) {   // una dopo l'altra, con la copia di prima; se una non riesce, si torna indietro
  const undo = [];
  for (const o of ops) {
    const prima = S.data[o.col].get(o.id);
    const ok = o.doc ? await put(o.col, o.id, o.doc, true) : await del(o.col, o.id, true);
    if (!ok) { await aziRipristina(undo); return null; }
    const dopo = S.data[o.col].get(o.id);
    undo.push({col: o.col, id: o.id, prima: prima ? strip(prima) : null, dopo: dopo ? strip(dopo) : null});
  }
  return undo;
}
async function aziRipristina(undo) {
  let ok = true;
  for (const u of [...undo].reverse()) ok = (u.prima ? await put(u.col, u.id, u.prima, true) : await del(u.col, u.id, true)) && ok;
  return ok;
}
/* si può annullare se nessuno ha toccato quello che si è scritto (per ogni documento conta l'ultima scrittura), e se
   quello che si è creato non è già usato altrove */
function aziSiAnnulla(undo) {
  const ultima = new Map(), prima = new Map();
  for (const u of undo) { const k = `${u.col}:${u.id}`; ultima.set(k, u); if (!prima.has(k)) prima.set(k, u); }
  const via = new Set([...prima].filter(([, u]) => !u.prima).map(([k]) => k)), Dd = drv();
  const fuori = (col, ok) => [...S.data[col].values()].some(x => !via.has(`${col}:${x.id}`) && ok(x));
  for (const [k, u] of ultima) {
    const ora = S.data[u.col].get(u.id);
    if (u.dopo ? !ora || JSON.stringify(strip(ora)) !== JSON.stringify(u.dopo) : ora) return 'nel frattempo questi dati sono stati cambiati';
    if (!via.has(k) || !u.dopo) continue;
    if (u.col === 'documenti' && aziArr(u.dopo.righe).some(r => { const l = Dd.acq.get(`${u.id}:${r.id}`); return l && (l.used.some(x => !via.has(`produzioni:${x.prodId}`)) || l.mov.some(m => !via.has(`movimenti:${m.id}`))); })) return 'la merce di questo acquisto è già stata usata o scaricata';
    if (u.col === 'produzioni') { const l = Dd.prod.get(u.id); if (l && (l.used.some(x => !via.has(`produzioni:${x.prodId}`)) || l.mov.some(m => !via.has(`movimenti:${m.id}`)))) return 'il lotto è già stato usato o scaricato'; }
    if (u.col === 'articoli' && (fuori('documenti', d => aziArr(d.righe).some(r => r.articoloId === u.id)) || fuori('ricette', r => aziArr(r.ingredienti).some(g => g.tipo !== 'ric' && g.refId === u.id)))) return 'l’articolo è già in un acquisto o in una scheda';
    if (u.col === 'ricette' && (fuori('produzioni', p => p.ricettaId === u.id) || fuori('ricette', r => aziArr(r.ingredienti).some(g => g.tipo === 'ric' && g.refId === u.id)))) return 'la scheda è già usata';
    if (u.col === 'fornitori' && fuori('documenti', d => d.fornitoreId === u.id)) return 'il fornitore ha già dei documenti';
  }
  return '';
}
/* Conferma: le proposte (non eliminazioni) di una risposta, tutte o niente. Ognuna si rifà sui dati di adesso, con le
   precedenti già scritte, e si scrive; se una è cambiata o non riesce, si torna indietro. Torna 'fatto', 'cambiata' o '' */
async function aziConferma(vi) {
  const ids = aziIds(AS.vista[vi]).filter(i => ['attesa', 'errore'].includes(AS.prop[i].stato));
  if (!ids.length || AZI.lavora || !guard()) return '';
  AZI.lavora = true;
  const fatti = [], indietro = async () => { for (const f of [...fatti].reverse()) await aziRipristina(f.u); };
  const tutte = stato => { for (const i of ids) Object.assign(AS.prop[i], stato); assDipingi(); };
  try {
    for (const i of ids) {
      const p = AS.prop[i], x = aziFai(p.strumento, p.input);
      if (!x?.proposta) { await indietro(); tutte({stato: 'errore', errore: `Non si può più fare: ${x?.dati?.errore || 'i dati sono cambiati'}`}); return ''; }
      if (aziFirma(x.proposta) !== aziFirma(p)) { await indietro(); Object.assign(p, x.proposta, {cambiata: true}); tutte({stato: 'attesa', errore: ''}); return 'cambiata'; }
      const u = await aziApplica(x.proposta.ops);
      if (!u) { await indietro(); tutte({stato: 'errore', errore: 'Non si è salvato: riprova.'}); return ''; }
      fatti.push({i, prop: x.proposta, u});
    }
    for (const f of fatti) { Object.assign(AS.prop[f.i], f.prop, {stato: 'fatta', undo: f.u, errore: '', cambiata: false}); for (const [a, b] of f.prop.ls) lsSet(a, b); }
    for (const f of fatti) if (f.prop.dopo) { try { await f.prop.dopo(); } catch (err) { console.error(err); } }
    AS.note.push(`confermato e fatto: ${ids.map(i => AS.prop[i].titolo).join('; ')}`);
    buzz(); assDipingi(); return 'fatto';
  } finally { AZI.lavora = false; }
}
/* Elimina per sempre: una proposta alla volta, solo dal tasto rosso */
async function aziElimina(pi) {
  const p = AS.prop[pi];
  if (!p?.elimina || !['attesa', 'errore'].includes(p.stato) || AZI.lavora || !guard()) return '';
  AZI.lavora = true;
  try {
    const x = aziFai(p.strumento, p.input);
    if (!x?.proposta) { Object.assign(p, {stato: 'errore', errore: `Non si può più eliminare: ${x?.dati?.errore || 'i dati sono cambiati'}`}); assDipingi(); return ''; }
    if (aziFirma(x.proposta) !== aziFirma(p)) { Object.assign(p, x.proposta, {stato: 'attesa', cambiata: true, errore: ''}); assDipingi(); return 'cambiata'; }
    const u = await aziApplica(x.proposta.ops);
    if (!u) { Object.assign(p, {stato: 'errore', errore: 'Non si è eliminato: riprova.'}); assDipingi(); return ''; }
    for (const id of x.proposta.allegati) { try { await S.assets?.delete(id); } catch { /* resta orfano */ } }
    Object.assign(p, x.proposta, {stato: 'fatta', undo: u, errore: '', cambiata: false});
    AS.note.push(`eliminato per sempre: ${p.titolo}`);
    buzz(); assDipingi(); return 'fatto';
  } finally { AZI.lavora = false; }
}
function aziLascia(vi, pi) {   // senza pi: tutte quelle in attesa della risposta
  const ids = pi != null ? [pi] : aziArr(AS.vista[vi]?.prop);
  const via = ids.filter(i => ['attesa', 'errore'].includes(AS.prop[i]?.stato));
  if (!via.length) return false;
  for (const i of via) Object.assign(AS.prop[i], {stato: 'scartata', errore: ''});
  AS.note.push(`non confermato: ${via.map(i => AS.prop[i].titolo).join('; ')}`);
  assDipingi(); return true;
}
/* Annulla: le proposte fatte di una risposta (o l'eliminazione pi), all'indietro */
async function aziAnnulla(vi, pi) {
  const ids = (pi != null ? [pi] : aziIds(AS.vista[vi])).filter(i => AS.prop[i]?.stato === 'fatta' && AS.prop[i].undo && !AS.prop[i].senzaAnnulla);
  if (!ids.length || AZI.lavora || !guard()) return false;
  const tutti = ids.flatMap(i => AS.prop[i].undo), no = aziSiAnnulla(tutti);
  if (no) { toast(`Non si può annullare: ${no}. Correggi a mano.`, true); return false; }
  AZI.lavora = true;
  try {
    let ok = true;
    for (const i of [...ids].reverse()) ok = (await aziRipristina(AS.prop[i].undo)) && ok;
    if (!ok) { toast('Annullare non è riuscito del tutto: controlla i dati.', true); return false; }
    for (const i of ids) Object.assign(AS.prop[i], {stato: 'annullata', undo: null});
    for (const i of ids) if (AS.prop[i].annullato) { try { await AS.prop[i].annullato(); } catch (err) { console.error(err); } }
    AS.note.push(`annullato (i dati sono tornati com’erano): ${ids.map(i => AS.prop[i].titolo).join('; ')}`);
    assDipingi(); return true;
  } finally { AZI.lavora = false; }
}
/* le proposte ancora da confermare: nell'ultima risposta che ne ha */
function aziInAttesa() {
  for (let vi = AS.vista.length - 1; vi >= 0; vi--) {
    const v = AS.vista[vi]; if (!v?.prop?.length) continue;
    const ns = aziIds(v).filter(i => ['attesa', 'errore'].includes(AS.prop[i].stato)), elim = aziIds(v, true).filter(i => ['attesa', 'errore'].includes(AS.prop[i].stato));
    if (ns.length || elim.length) return {vi, norm: ns, elim};
  }
  return null;
}
function aziUltimaFatta() {   // l'ultima risposta con proposte fatte che si possono annullare
  for (let vi = AS.vista.length - 1; vi >= 0; vi--) {
    const v = AS.vista[vi]; if (!v?.prop?.length) continue;
    if (aziArr(v.prop).some(i => AS.prop[i]?.stato === 'fatta' && AS.prop[i].undo && !AS.prop[i].senzaAnnulla)) return vi;
  }
  return -1;
}

/* --- le carte nella chat --- */
const AZI_TESTA = {attesa: 'Da confermare', fatta: 'Fatto', annullata: 'Annullato: i dati sono tornati com’erano', scartata: 'Non confermato', errore: 'Non è riuscito', modulo: 'Aperto nel modulo'};
function aziCarta(p) {
  return `<div class="ass-prop-x"><b>${esc(p.titolo)}</b>${p.righe.length ? `<ul>${p.righe.map(r => `<li>${esc(r)}</li>`).join('')}</ul>` : ''}${p.avvisi.map(a => `<p class="note">${esc(a)}</p>`).join('')}</div>`;
}
function aziCarte(v, vi) {
  // finché Claude scrive ancora la risposta i pulsanti sono spenti: confermando prima, la risposta che arriva dopo
  // chiederebbe di confermare una cosa già fatta (e le proposte di una risposta si confermano tutte insieme)
  let h = '';
  const ns = aziIds(v), spento = AS.busy ? ' disabled' : '';
  if (ns.length) {
    const ps = ns.map(i => AS.prop[i]), st = ps[0].stato, cambiata = ps.some(p => p.cambiata), err = ps.find(p => p.errore)?.errore;
    const testa = st === 'attesa' && cambiata ? 'I dati sono cambiati nel frattempo: controlla e conferma' : AZI_TESTA[st];
    const az = st === 'attesa' || st === 'errore'
      ? `<button type="button" class="btn pri" data-act="ass-conferma" data-v="${vi}"${spento}>${IC.check}Conferma</button><button type="button" class="btn" data-act="ass-lascia" data-v="${vi}"${spento}>Lascia stare</button>${ns.length === 1 && ps[0].modulo ? `<button type="button" class="lnk" data-act="ass-prop-modulo" data-p="${ns[0]}"${spento}>Apri il modulo</button>` : ''}`
      : st === 'fatta' && ps.every(p => p.undo && !p.senzaAnnulla) ? `<button type="button" class="btn" data-act="ass-annulla" data-v="${vi}">Annulla</button>` : '';
    h += `<div class="ass-prop s-${st}" role="group" aria-label="${esc(testa)}"><p class="ass-prop-h">${st === 'fatta' ? IC.check : ''}<span>${esc(testa)}</span></p>${ps.map(aziCarta).join('')}${err ? `<p class="err">${esc(err)}</p>` : ''}${az ? `<div class="ass-prop-az">${az}</div>` : ''}</div>`;
  }
  for (const i of aziIds(v, true)) {
    const p = AS.prop[i], st = p.stato;
    const testa = st === 'attesa' ? (p.cambiata ? 'I dati sono cambiati: controlla prima di eliminare' : 'Eliminare per sempre?') : st === 'fatta' ? 'Eliminato' : st === 'annullata' ? 'Ripristinato: non è più eliminato' : AZI_TESTA[st];
    const az = st === 'attesa' || st === 'errore' ? `<button type="button" class="btn dan" data-act="ass-elimina" data-p="${i}"${spento}>${IC.trash}Elimina per sempre</button><button type="button" class="btn" data-act="ass-lascia" data-v="${vi}" data-p="${i}"${spento}>Lascia stare</button>`
      : st === 'fatta' && p.undo && !p.senzaAnnulla ? `<button type="button" class="btn" data-act="ass-annulla" data-v="${vi}" data-p="${i}">Annulla</button>` : '';
    h += `<div class="ass-prop del s-${st}" role="group" aria-label="${esc(testa)}"><p class="ass-prop-h">${st === 'attesa' || st === 'errore' ? IC.trash : st === 'fatta' ? IC.check : ''}<span>${esc(testa)}</span></p>${aziCarta(p)}${p.errore ? `<p class="err">${esc(p.errore)}</p>` : ''}${az ? `<div class="ass-prop-az">${az}</div>` : ''}</div>`;
  }
  for (const a of aziArr(v.azioni)) {
    if (a.scarica) h += `<div class="ass-mod">${IC.down}<span>${esc(a.scarica.etichetta)}</span><button type="button" class="btn sm pri" data-act="${esc(a.scarica.act)}" ${a.scarica.m ? `data-m="${esc(a.scarica.m)}"` : `data-id="${esc(a.scarica.id)}"`}>Scarica</button></div>`;
    else if (a.apri) h += `<div class="ass-mod">${IC.info}<span>Aperto: ${esc(a.apri.etichetta)}</span><button type="button" class="btn sm" data-act="ass-riapri" data-v="${vi}">Riapri</button></div>`;
  }
  return h;
}
