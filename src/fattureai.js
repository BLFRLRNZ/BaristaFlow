/* ---------- Claude sulle fatture: abbinamenti, articoli nuovi, conversioni, prezzi strani, PDF da rileggere ----------
   Quando si apre una fattura da importare, le righe che l'app non sa già abbinare (quelle che il fornitore non ha mai
   abbinato) vanno al ponte, che le passa a Claude con l'elenco degli articoli. Tornano le proposte: l'articolo, uno
   nuovo da creare o «non è merce», con la conversione per il magazzino, lotto e scadenza se scritti nella descrizione e
   una nota se qualcosa non torna. I PDF che l'app non ha letto bene li rilegge Claude dal testo. Il controllo non toglie
   niente alle foto del bar (il ponte lo conta a parte). Parte da solo appena le fatture arrivano dalla posta o si
   scelgono (feSfondo, in fatture.js), così aprendole le proposte ci sono già. Si conferma sempre: gli articoli nuovi
   nascono con «Importa». Dal ponte 14 Claude dice anche che documento è ogni PDF (fattura, ordine, DDT, preventivo…):
   il numero di un ordine non diventa quello di una fattura, e quello che non è una fattura non si carica. */
const feAiOn = () => claudeOn() && servCache()?.fatture === true;
const feAiTipoOn = () => feAiOn() && (+servCache()?.versione || 0) >= 14;
// un PDF che Claude non ha ancora guardato per dire che documento è (le note di credito l'app le riconosce già)
const feAiTipoServe = f => !!f?.pdf && !f.tipoDa && f.tipo !== 'TD04' && Array.isArray(f.testo) && f.testo.length > 0 && feAiTipoOn();
// l'elenco degli articoli per Claude: quanto basta per abbinare, niente di più
function feAiArticoli(fid) {
  const d = drv();
  return [...S.data.articoli.values()].filter(a => !a.archiviato).slice(0, 1500).map(a => {
    const x = {id: a.id, nome: String(a.nome || '').slice(0, 80), unita: unitOk(a.unita) || 'kg', categoria: CAT[a.categoria] ? a.categoria : 'materia'};
    if (+a.confezione?.qta > 0) x.conf = `${fmtIn(+a.confezione.qta)} ${a.confezione.unita}`;
    if (fid && a.fornitoreId === fid) x.fornitore = true;
    const c = d.lastCost.get(a.id); if (c != null && Number.isFinite(c)) x.prezzo = Math.round(c * 10000) / 10000;
    return x;
  });
}
function feAiErr(e) {
  const c = e?.code;
  if (c === 'codice') return 'Il codice del bar non è riconosciuto: controllalo in Impostazioni → Servizio e collegamenti.';
  if (c === 'sospeso' || c === 'limitato') return 'Il controllo con Claude è fermo per questo bar: trovi i dettagli in Oggi.';
  if (c === 'tetto') return 'Il controllo con Claude delle fatture si è fermato per questo mese.';
  if (c === 'chiave_api' || c === 'crediti') return 'Il controllo con Claude non è disponibile in questo momento: avvisa chi ti ha installato Barista Flow.';
  if (c === 'occupato') return 'Claude è molto occupato: riapri la fattura tra un minuto.';
  if (e?.name === 'AbortError') return 'Il controllo con Claude ci ha messo troppo: riapri la fattura per riprovare.';
  if (!navigator.onLine) return 'Sei senza connessione: il controllo con Claude riparte quando riapri la fattura con la rete.';
  return 'Il controllo con Claude non è riuscito: riapri la fattura per riprovare.';
}
// un PDF da rileggere: righe che mancano, importi che non tornano, quantità non lette
const feAiPdf = (f, m) => !!f.pdf && Array.isArray(f.testo) && f.testo.length > 0 && (!f.righe.length || f.quadra !== true || f.righe.some((r, i) => !m[i]?.skip && !r.ok));
/* chiede a Claude le proposte per una fattura. fatto() si chiama quando il controllo parte e quando finisce: anche se
   l'ha già fatto partire qualcun altro (il controllo in sottofondo, il foglio della fattura), lo sa chi è in ascolto */
const feAiAvvisa = e => { for (const fn of [...(e.aiAscolta || [])]) { try { fn(); } catch (err) { console.error(err); } } };
const feAiServe = e => {   // da controllare in sottofondo: non importata, del bar, con righe nuove, un PDF da rileggere o di cui dire che documento è
  if (!e?.f || e.done || e.scartata || e.err || ['attesa', 'fatto'].includes(e.ai?.stato) || feIntestata(e.f) === false) return false;
  const fid = feFornOf(e.f);
  if (feAiTipoServe(e.f)) return !feDup(e.f, fid);
  if (!FE_TIPI.includes(e.f.tipo)) return false;
  const m = feMatch(e.f, fid);
  return !feDup(e.f, fid) && ((feAiPdf(e.f, m) && !e.f.come) || m.some(x => !x.sure));
};
async function feAiChiedi(e, fatto, gia) {   // gia: che documento è, se Claude l'ha già detto in una domanda di prima
  if (fatto) (e.aiAscolta ||= new Set()).add(fatto);
  if (!feAiOn() || !e.f || ['attesa', 'fatto'].includes(e.ai?.stato)) return;
  const f = e.f, fid = feFornOf(f), m = feMatch(f, fid), tipo = feAiTipoServe(f), fatt = FE_TIPI.includes(f.tipo);
  // un PDF che l'app crede un ordine (o un DDT…): a Claude si chiede solo che documento è, senza righe né articoli.
  // Un DDT o un ordine importati come tali non si fanno rileggere: per Claude non sono fatture, e le righe le lascerebbe vuote
  const pdf = fatt && !f.come && feAiPdf(f, m);
  const idx = pdf || !fatt ? [] : f.righe.map((r, i) => i).filter(i => !m[i].sure);
  if (!pdf && !idx.length && !tipo) return;   // tutte già abbinate da prima: niente da chiedere
  e.ai = {stato: 'attesa', pdf};
  feAiAvvisa(e);
  const f0 = e.f, testo = () => f.testo.slice(0, 2500).map(t => String(t).slice(0, 400));
  const base = {cosa: 'fatture', fornitore: {nome: f.forn.nome || '', piva: fePiva(f.forn.piva) || ''}, articoli: pdf || idx.length ? feAiArticoli(fid) : []};
  let ancora = false;
  try {
    const j = await claudeReq(claudeCfg(), pdf ? {...base, modo: 'pdf', testo: testo()}
      : {...base, modo: 'righe', righe: idx.map(i => { const r = f.righe[i]; return {i, descr: String(r.descr || '').slice(0, 300), codice: r.codice || '', qta: r.qta, um: r.um || '', prezzo: r.prezzo, totale: r.totale}; }), ...(tipo ? {testo: testo()} : {})});
    if (e.f !== f0) { delete e.ai; feAiAvvisa(e); return; }   // nel frattempo è arrivato l'XML dello stesso documento: si ricontrolla quello
    const documento = {...(j.documento || {merce: true, nota: ''}), ...(gia?.tipo && !j.documento?.tipo ? {tipo: gia.tipo, numero: gia.numero, data: gia.data} : {})};   // resta salvato anche che documento è
    e.ai = {stato: 'fatto', pdf, documento, righe: Array.isArray(j.righe) ? j.righe : []};
    feAiTipo(e);
    if (pdf) feAiRighePdf(e);
    // l'app lo credeva un ordine, per Claude è una fattura: adesso le righe
    ancora = !pdf && !idx.length && FE_TIPI.includes(f.tipo) && (feAiPdf(f, feMatch(f, fid)) || feMatch(f, fid).some(x => !x.sure));
    if (ancora) { gia = documento; e.ai = null; } else feAiMemo(e, true);
  } catch (err) { if (e.f !== f0) { delete e.ai; feAiAvvisa(e); return; } e.ai = {stato: 'errore', pdf, errore: feAiErr(err)}; }
  if (ancora) return feAiChiedi(e, undefined, gia);
  feAiAvvisa(e);
}
/* che documento è il PDF, per Claude: un ordine, un DDT, un preventivo… non si carica, e il suo numero va a parte (f.rif);
   una fattura prende il numero e la data letti da Claude se l'app non li aveva trovati accanto alla parola «Fattura».
   Se l'hai detto tu («È una fattura») resta come l'hai detto */
const FE_AI_TIPO = {fattura: 'TD01', nota_credito: 'TD04', ordine: 'ORD', ddt: 'DDT', preventivo: 'PREV', proforma: 'PROF', altro: 'ALTRO'};
function feAiTipo(e) {
  const f = e.f, d = e.ai?.documento || {}, t = FE_AI_TIPO[d.tipo];
  if (!f?.pdf || !t || f.tipoDa === 'utente') return;
  const num = String(d.numero || '').trim();
  if (t === 'TD01') {
    if (!FE_TIPI.includes(f.tipo)) { f.tipo = 'TD01'; f.numero = ''; f.forte = {numero: false, data: false}; }   // l'app lo credeva un ordine
    if (num && !(f.forte?.numero && f.numero)) f.numero = num;
    if (validIso(d.data) && !(f.forte?.data && f.data)) f.data = d.data;
  } else if (t === 'TD04') { f.tipo = 'TD04'; if (num) f.numero = num; }
  else {
    if (FE_TIPI.includes(f.tipo)) { f.rif = f.numero || f.rif || ''; f.numero = ''; }
    f.tipo = t; if (num) f.rif = num;
    if (validIso(d.data)) f.data = d.data;
  }
  f.tipoDa = 'claude';
}
/* il PDF riletto da Claude: le sue righe prendono il posto di quelle dell'app se tornano con l'imponibile (o se l'app non
   ne aveva lette); le proposte di Claude valgono per le sue righe, nello stesso ordine */
function feAiRighePdf(e) {
  const f = e.f, ai = e.ai, d = ai.documento || {}, R = ai.righe.filter(r => r && String(r.descr || '').trim());
  if (!FE_TIPI.includes(f.tipo)) { ai.prop = new Map(); return; }   // per Claude non è una fattura: le sue righe non servono
  const somma = Math.round(R.reduce((t, r) => t + (+r.totale || 0), 0) * 100) / 100, ref = +d.imponibile > 0 ? +d.imponibile : f.imponibile;
  const torna = R.length > 0 && ref > 0 && Math.abs(somma - ref) < .02;
  if (!R.length || (!torna && f.righe.length)) { ai.prop = new Map(); ai.tenute = true; return; }   // tengo le righe dell'app
  f.righe = R.map((r, i) => ({n: i + 1, codice: r.codice || '', descr: r.descr, qta: +r.qta > 0 ? +r.qta : null, um: r.um || '', prezzo: +r.prezzo || null, totale: Number.isFinite(+r.totale) ? +r.totale : null, tipoCP: '', ok: true,
    lotto: r.lotto || feLotto(r.descr), scadenza: r.scadenza || feScadTxt(r.descr)}));
  f.quadra = torna; if (ref > 0) f.imponibile = ref;
  if (!f.numero && d.numero && FE_TIPI.includes(f.tipo)) f.numero = d.numero;
  if (!f.data && validIso(d.data)) f.data = d.data;
  if (!f.forn.nome && d.fornitore) f.forn.nome = d.fornitore;
  if (!fePiva(f.forn.piva) && d.piva) f.forn.piva = d.piva;
  ai.riletto = true;
  ai.prop = new Map(R.map((r, i) => [i, r]));
}
// le proposte per indice di riga
const feAiProp = ai => ai?.prop || new Map((ai?.righe || []).map(r => [Math.round(+r.i), r]));

/* un articolo nuovo come l'ha proposto Claude: {id} se uno con lo stesso nome c'è già, altrimenti {id, doc} da scrivere */
function feAiArticoloDoc(spec, fid, nota) {
  const nome = String(spec?.nome || '').replace(/\s+/g, ' ').trim().slice(0, 80); if (!nome) return null;
  const gia = [...S.data.articoli.values()].find(a => String(a.nome || '').trim().toLowerCase() === nome.toLowerCase());
  if (gia) return {id: gia.id};
  const unita = unitOk(spec.unita) || 'kg', conf = +spec.confQta > 0 && confBase(spec.confUnita) === unita ? {qta: r6(+spec.confQta), unita: spec.confUnita} : null;
  return {id: uid(), doc: {nome, categoria: CAT[spec.categoria] ? spec.categoria : 'materia', unita, confezione: conf, pesoPz: null, etichetta: '', allergeni: algSort((spec.allergeni || []).filter(k => ALGN[k])), tracce: [],
    conservazione: ['ambiente', 'frigo', 'freezer'].includes(spec.conservazione) ? spec.conservazione : 'ambiente', scortaMin: 0, fornitoreId: fid || '', prezzoVendita: null, note: nota, archiviato: false, creato: Date.now()}};
}
async function feAiCrea(spec, fid, nota) {
  const x = feAiArticoloDoc(spec, fid, nota); if (!x) return null;
  if (!x.doc) return x.id;
  return (await put('articoli', x.id, x.doc)) ? x.id : null;
}
// «Farina Manitoba W350 · materia prima · in kg · confezione 10 kg · ambiente · glutine»
function feAiNuovoTxt(n) {
  const conf = +n.confQta > 0 && confBase(n.confUnita) === n.unita ? `confezione ${fmtIn(+n.confQta)} ${n.confUnita === 'pz' ? 'pz' : n.confUnita}` : '';
  return [CAT[n.categoria] ? CAT[n.categoria].toLowerCase() : '', `in ${n.unita === 'pz' ? 'pezzi' : n.unita}`, conf, ({ambiente: 'a temperatura ambiente', frigo: 'in frigo', freezer: 'in congelatore'})[n.conservazione] || '',
    (n.allergeni || []).length ? 'allergeni: ' + n.allergeni.map(k => (ALGN[k] || k).toLowerCase()).join(', ') : ''].filter(Boolean).join(' · ');
}

/* --- prezzi e quantità strani: si guarda lo storico dell'articolo (una conversione sbagliata dà prezzi assurdi) --- */
function feAnomalia(q, tot, a) {   // q: quantità in unità del magazzino; tot: importo della riga senza IVA; a: l'articolo (o quello nuovo proposto)
  if (!(q > 0) || !a) return '';
  const u = a.unita === 'pz' ? 'pezzo' : a.unita;
  if (a.id && S.data.articoli.has(a.id)) {
    const d = drv(), ultimo = d.lastCost.get(a.id);
    if (tot != null && tot > 0 && ultimo > 0) {
      const p = tot / q, rap = p / ultimo;
      if (rap > 1.8 || rap < 1 / 1.8) return `Prezzo strano: ${EUR(p)} al ${u}, l’ultima volta ${EUR(ultimo)} (${rap > 1 ? '+' : ''}${Math.round((rap - 1) * 100)}%). Controlla quantità e conversione.`;
    }
    const qs = (d.prices.get(a.id) || []).slice(-10).map(s => +s.q).filter(v => v > 0).sort((x, y) => x - y);
    if (qs.length >= 2) { const med = qs[Math.floor(qs.length / 2)]; if (q > med * 8 || q < med / 8) return `Quantità insolita: ${fmtQ(q, a.unita)}, di solito ${fmtQ(med, a.unita)}. Controlla la conversione.`; }
    return '';
  }
  if ((a.unita !== 'pz' && q > 2000) || (a.unita === 'pz' && q > 50000) || (tot != null && tot > 0 && tot / q < .005)) return `Quantità molto alta per una riga: ${fmtQ(q, a.unita)}. Controlla la conversione.`;
  return '';
}

/* --- a chi è intestata la fattura: true, false, o null se non si può dire (il bar senza partita IVA, la fattura senza cliente) --- */
const feBarPiva = () => String(cfg().piva || '').replace(/\D/g, '');
function feIntestata(f) {
  if (f.come) return null;   // un DDT o un ordine importati come tali: la partita IVA del bar può non esserci
  const bar = feBarPiva(); if (bar.length < 8) return null;
  if (f.pdf) return (f.testo || []).some(l => String(l).replace(/[\s.]/g, '').includes(bar));
  const cl = f.cliente; if (!cl) return null;
  const pv = fePiva(cl.piva).replace(/\D/g, ''), cf = String(cl.cf || '').replace(/\s/g, '');
  const ids = [pv, /^\d{11}$/.test(cf) ? cf : ''].filter(Boolean);
  return ids.length ? ids.includes(bar) : null;
}
