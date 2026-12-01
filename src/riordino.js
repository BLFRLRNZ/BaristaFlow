/* ---------- «Riordina con Claude»: doppioni da unire e articoli da sistemare ----------
   Dal Magazzino. Claude guarda l'elenco degli articoli (con quanti acquisti e ricette hanno) e propone: unire due
   articoli che sono lo stesso prodotto (stessa unità), sistemare nome, tipo, unità, confezione, conservazione, e
   aggiungere gli allergeni certi che mancano (mai toglierne). Niente cambia da solo: si sceglie cosa applicare.
   Unire sposta su quello che resta le righe di acquisti e DDT (con i loro lotti), gli ingredienti delle ricette, i
   consumi delle produzioni e gli abbinamenti delle fatture; quello unito va in archivio, non si cancella. */
function rioArticoli() {
  const d = drv(), ric = new Map();
  for (const r of S.data.ricette.values()) for (const g of r.ingredienti || []) if (g.tipo !== 'ric') ric.set(g.refId, (ric.get(g.refId) || 0) + 1);
  return [...S.data.articoli.values()].filter(a => !a.archiviato).slice(0, 1500).map(a => {
    const x = {id: a.id, nome: String(a.nome || '').slice(0, 80), unita: unitOk(a.unita) || 'kg', categoria: CAT[a.categoria] ? a.categoria : 'materia', conservazione: a.conservazione || 'ambiente', allergeni: a.allergeni || []};
    if (+a.confezione?.qta > 0) x.conf = `${fmtIn(+a.confezione.qta)} ${a.confezione.unita}`;
    const forn = S.data.fornitori.get(a.fornitoreId)?.nome; if (forn) x.fornitore = forn;
    const acq = (d.prices.get(a.id) || []).length, nr = ric.get(a.id) || 0;
    if (acq) x.acquisti = acq;
    if (nr) x.ricette = nr;
    if ((d.artLots.get(a.id) || []).length || nr) x.bloccato = true;   // con lotti o ricette l'unità non si cambia
    return x;
  });
}
const RIO_CAMPI = {nome: 'nome', categoria: 'tipo', unita: 'unità', confezione: 'confezione', conservazione: 'conservazione', allergeni: 'allergeni'};
// cosa cambia, in parole: «nome → Farina 00 · conservazione → frigo · allergeni + latte»
function rioModificaTxt(a, p) {
  const c = p.campi || {}, out = [];
  for (const k of p.cambia || []) {
    if (k === 'nome') out.push(`nome → «${c.nome}»`);
    else if (k === 'categoria') out.push(`tipo → ${String(CAT[c.categoria] || c.categoria).toLowerCase()}`);
    else if (k === 'unita') out.push(`unità → ${c.unita}`);
    else if (k === 'confezione') out.push(+c.confQta > 0 ? `confezione → ${fmtIn(+c.confQta)} ${c.confUnita}` : 'confezione → nessuna');
    else if (k === 'conservazione') out.push(`conservazione → ${({ambiente: 'ambiente', frigo: 'frigorifero', freezer: 'congelatore'})[c.conservazione] || c.conservazione}`);
    else if (k === 'allergeni') { const n = (c.allergeni || []).filter(x => !(a.allergeni || []).includes(x)); if (n.length) out.push('allergeni + ' + n.map(x => (ALGN[x] || x).toLowerCase()).join(', ')); }
  }
  return out.join(' · ');
}
function sheetRiordino() {
  if (!guard() || !feAiOn()) return;
  const n = [...S.data.articoli.values()].filter(a => !a.archiviato).length;
  const st = {scelte: []};
  const o = {form: true, st, title: 'Riordina gli articoli', fase: 'pronto', proposte: [], errore: ''};
  o.body = () => {
    if (o.fase === 'pronto') return `<p>Claude guarda i tuoi ${n} articoli e propone come metterli in ordine: doppioni da unire, nomi da sistemare, tipo, unità, confezione, conservazione e allergeni che mancano.</p>
      <p class="hint">Non cambia niente da solo: scegli tu cosa applicare. Unendo due articoli, acquisti, lotti e ricette passano a quello che resta; l’altro va in archivio.</p>`;
    if (o.fase === 'attesa') return `<p class="note">${IC.chat}<span>Claude guarda gli articoli…</span></p><div class="prog"><span style="width:45%"></span></div>`;
    if (o.fase === 'errore') return `<p class="note warn">${IC.alert}<span>${esc(o.errore)}</span></p>`;
    if (!o.proposte.length) return `<p class="note">${IC.check}<span>Per Claude gli articoli sono già in ordine: nessuna proposta.</span></p>`;
    return `<p class="hint">${o.proposte.length === 1 ? 'Una proposta' : o.proposte.length + ' proposte'}: togli la spunta a quelle che non vuoi.</p>
      <div class="rio-list">${o.proposte.map((p, i) => {
        const a = S.data.articoli.get(p.id), b = p.tipo === 'unisci' ? S.data.articoli.get(p.in) : null;
        const cosa = p.tipo === 'unisci' ? `Unisci «${esc(a?.nome || '')}» in «${esc(b?.nome || '')}»` : `«${esc(a?.nome || '')}»: ${esc(rioModificaTxt(a || {}, p))}`;
        return `<label class="chk rio"><input type="checkbox" data-k="scelte.${i}" ${st.scelte[i] ? 'checked' : ''}><span><b>${cosa}</b>${p.motivo ? `<small>${esc(p.motivo)}</small>` : ''}</span></label>`;
      }).join('')}</div><p class="err" id="ferr" role="alert"></p>`;
  };
  o.foot = () => o.fase === 'pronto' ? `<button type="button" class="btn" data-act="close">Annulla</button><button type="button" class="btn pri" data-act="rio-chiedi">${IC.chat}Chiedi a Claude</button>`
    : o.fase === 'fatto' && o.proposte.length ? foot('Applica')
    : o.fase === 'errore' ? `<button type="button" class="btn" data-act="close">Chiudi</button><button type="button" class="btn pri" data-act="rio-chiedi">Riprova</button>`
    : o.fase === 'attesa' ? '' : '<button type="button" class="btn pri" data-act="close">Chiudi</button>';
  o.chiedi = async () => {
    if (o.fase === 'attesa') return;
    o.fase = 'attesa'; paintSheet(o);
    try {
      const j = await claudeReq(claudeCfg(), {cosa: 'fatture', modo: 'riordino', articoli: rioArticoli()});
      // solo proposte su articoli che ci sono ancora; un'unione fra unità diverse non si fa
      o.proposte = (Array.isArray(j.proposte) ? j.proposte : []).filter(p => {
        const a = S.data.articoli.get(p?.id); if (!a || a.archiviato) return false;
        if (p.tipo === 'unisci') { const b = S.data.articoli.get(p.in); return !!b && !b.archiviato && b.id !== a.id && unitOk(a.unita) === unitOk(b.unita); }
        return p.tipo === 'modifica' && Array.isArray(p.cambia) && p.cambia.length > 0 && !!rioModificaTxt(a, p);
      });
      st.scelte = o.proposte.map(() => true);
      o.fase = 'fatto';
    } catch (err) { o.fase = 'errore'; o.errore = feAiErr(err).replace('riapri la fattura per riprovare', 'riprova tra poco').replace('riapri la fattura tra un minuto', 'riprova tra un minuto'); }
    if (stack.includes(o)) paintSheet(o);
  };
  o.onSave = async oo => {
    const scelte = o.proposte.filter((p, i) => st.scelte[i]);
    if (!scelte.length) return ferr(oo, 'Scegli almeno una proposta, o chiudi.');
    const unioni = scelte.filter(p => p.tipo === 'unisci').length;
    if (unioni && !(await ask(`Unire ${unioni === 1 ? 'una coppia' : unioni + ' coppie'} di articoli? Acquisti, lotti e ricette passano all’articolo che resta; l’altro va in archivio.`, 'Unisci', false))) return;
    let fatte = 0; const saltate = [];
    for (const p of scelte) {
      const ok = p.tipo === 'unisci' ? await rioUnisci(p.id, p.in) : await rioModifica(p);
      if (ok === true) fatte++; else saltate.push(ok || 'una proposta non si è applicata');
    }
    oo.dirty = false; closeSheet();
    toast(`${fatte === 1 ? 'Applicata una proposta' : `Applicate ${fatte} proposte`}${saltate.length ? `; ${saltate.length === 1 ? 'una saltata' : saltate.length + ' saltate'}: ${saltate[0]}` : ''}.`, saltate.length > 0);
  };
  openSheet(o);
}
// una modifica: solo i campi proposti; l'unità solo se l'articolo non ha lotti né ricette; gli allergeni si aggiungono
async function rioModifica(p) {
  const a = S.data.articoli.get(p.id); if (!a || a.archiviato) return 'l’articolo non c’è più';
  const c = p.campi || {}, doc = {...strip(a)}, bloccato = (drv().artLots.get(a.id) || []).length > 0 || [...S.data.ricette.values()].some(r => (r.ingredienti || []).some(g => g.tipo !== 'ric' && g.refId === a.id));
  for (const k of p.cambia) {
    if (k === 'nome') {
      const nome = String(c.nome || '').replace(/\s+/g, ' ').trim().slice(0, 80);
      if (!nome) continue;
      if ([...S.data.articoli.values()].some(x => x.id !== a.id && String(x.nome || '').trim().toLowerCase() === nome.toLowerCase())) return `«${nome}» esiste già`;
      doc.nome = nome;
    } else if (k === 'categoria' && CAT[c.categoria]) doc.categoria = c.categoria;
    else if (k === 'unita' && !bloccato && unitOk(c.unita)) { doc.unita = c.unita; if (doc.confezione && confBase(doc.confezione.unita) !== doc.unita) doc.confezione = null; }
    else if (k === 'confezione') doc.confezione = +c.confQta > 0 && confBase(c.confUnita) === (unitOk(doc.unita) || 'kg') ? {qta: r6(+c.confQta), unita: c.confUnita} : doc.confezione;
    else if (k === 'conservazione' && ['ambiente', 'frigo', 'freezer'].includes(c.conservazione)) doc.conservazione = c.conservazione;
    else if (k === 'allergeni') { doc.allergeni = algSort([...new Set([...(a.allergeni || []), ...(c.allergeni || []).filter(x => ALGN[x])])]); doc.tracce = (a.tracce || []).filter(x => !doc.allergeni.includes(x)); }
  }
  return (await put('articoli', a.id, doc)) ? true : 'non si è salvato';
}
/* unire «via» in «resta»: acquisti, ricette, consumi delle produzioni e abbinamenti delle fatture passano a quello che resta,
   che prende anche gli allergeni dell'altro; quello unito va in archivio con una nota. Le operazioni sui dati, senza
   scriverle: le usano «Riordina con Claude» e l'assistente. */
function rioUnisciOps(via, resta) {
  const A = S.data.articoli.get(via), B = S.data.articoli.get(resta);
  if (!A || !B || A.archiviato || B.archiviato) return {errore: 'un articolo non c’è più'};
  if (via === resta) return {errore: 'è lo stesso articolo'};
  if (unitOk(A.unita) !== unitOk(B.unita)) return {errore: `«${A.nome}» e «${B.nome}» hanno unità diverse`};
  const ops = [];
  for (const d of S.data.documenti.values()) if ((d.righe || []).some(r => r.articoloId === via))
    ops.push({col: 'documenti', id: d.id, doc: {...strip(d), righe: d.righe.map(r => r.articoloId === via ? {...r, articoloId: resta} : r)}});
  for (const r of S.data.ricette.values()) if ((r.ingredienti || []).some(g => g.tipo !== 'ric' && g.refId === via))
    ops.push({col: 'ricette', id: r.id, doc: {...strip(r), ingredienti: r.ingredienti.map(g => g.tipo !== 'ric' && g.refId === via ? {...g, refId: resta} : g)}});
  for (const p of S.data.produzioni.values()) if ((p.consumi || []).some(c => c.tipo !== 'ric' && c.refId === via))
    ops.push({col: 'produzioni', id: p.id, doc: {...strip(p), consumi: p.consumi.map(c => c.tipo !== 'ric' && c.refId === via ? {...c, refId: resta} : c)}});
  for (const f of S.data.fornitori.values()) {
    const ab = f.abbinamenti || {}; if (!Object.values(ab).some(x => x?.a === via)) continue;
    ops.push({col: 'fornitori', id: f.id, doc: {...strip(f), abbinamenti: Object.fromEntries(Object.entries(ab).map(([k, x]) => [k, x?.a === via ? {...x, a: resta} : x]))}});
  }
  const al = algSort([...new Set([...(B.allergeni || []), ...(A.allergeni || [])])]);
  if (al.length !== (B.allergeni || []).length) ops.push({col: 'articoli', id: resta, doc: {...strip(B), allergeni: al, tracce: (B.tracce || []).filter(x => !al.includes(x))}});
  ops.push({col: 'articoli', id: via, doc: {...strip(A), archiviato: true, note: [A.note, `Unito in «${B.nome}» il ${fmtD(today())}.`].filter(Boolean).join(' ')}});
  return {ops, nuoviAllergeni: al.filter(k => !(B.allergeni || []).includes(k))};
}
async function rioUnisci(via, resta) {
  const x = rioUnisciOps(via, resta);
  if (x.errore) return x.errore;
  for (const o of x.ops) if (!(await put(o.col, o.id, o.doc, o.col !== 'articoli' || o.id !== via))) return 'non si è salvato';
  return true;
}
