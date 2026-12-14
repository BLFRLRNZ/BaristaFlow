/* ---------- file scaricabili ---------- */
const MIME = {pdf: 'application/pdf', html: 'text/html', csv: 'text/csv', json: 'application/json', xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'};
async function saveFile(filename, data) {
  filename = filename.replace(/[\\/:*?"<>|]+/g, '-');
  if (S.mode === 'local') {
    const type = MIME[filename.split('.').pop().toLowerCase()] || 'application/octet-stream', blob = new Blob([data], {type});
    // su iPhone e iPad il PDF e il file Excel passano dal foglio di condivisione (Salva su File, Stampa, Mail, WhatsApp):
    // dall'app aggiunta alla schermata Home un download diretto si aprirebbe in un riquadro senza uscita
    if ((type === 'application/pdf' || type === MIME.xlsx) && notifIos() && navigator.canShare) {
      const file = new File([blob], filename, {type});
      if (navigator.canShare({files: [file]})) {
        try { await navigator.share({files: [file], title: filename.replace(/\.(pdf|xlsx)$/i, '')}); return; }
        catch (e) { if (e?.name === 'AbortError') return; }
      }
    }
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob); a.download = filename;
    document.body.append(a); a.click();
    setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1500);
    return;
  }
  if (!S.downloads) { toast('Il download non è disponibile in questa vista.', true); return; }
  try { await S.downloads.save({filename, data}); }
  catch (e) {
    const c = e?.code;
    if (c === 'declined') return;
    if (c === 'host_unavailable') toast('Questa app non può salvare file: apri la pagina dal browser o dal computer.', true);
    else if (c === 'rate_limited') toast('Attendi un attimo e riprova.', true);
    else toast('Download non riuscito.', true);
  }
}
const bizLine = () => { const c = cfg(); return [c.nome, c.indirizzo, c.piva ? 'P.IVA ' + c.piva : ''].filter(Boolean).map(esc).join(' · '); };
function printable(title, body) {
  return `<!DOCTYPE html><html lang="it"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${esc(title)}</title><style>body{font:15px/1.5 Arial,Helvetica,sans-serif;color:#111;max-width:800px;margin:28px auto;padding:0 20px}h1{font-size:26px;margin:0 0 4px}h2{font-size:17px;margin:24px 0 8px;border-bottom:1.5px solid #333;padding-bottom:4px}table{width:100%;border-collapse:collapse;margin:4px 0}th,td{border-bottom:1px solid #bbb;padding:6px 6px;text-align:left;vertical-align:top}th{font-size:13px;color:#444}.n{text-align:right;white-space:nowrap}.muted{color:#555}.box{border:1.5px solid #111;padding:10px 14px;margin:8px 0}table.kv th{width:34%}.nw{white-space:nowrap}.sub td:first-child{padding-left:22px}section{page-break-inside:avoid;margin-bottom:22px}@media print{body{margin:0}}</style></head><body>${bizLine() ? `<p class="muted" style="margin:0 0 14px">${bizLine()}</p>` : ''}${body}<p class="muted" style="margin-top:30px">Barista Flow · documento generato il ${fmtD(today())}</p></body></html>`;
}
function schedaDoc(r) {
  const u = unitOk(r.resaUnita), info = labelInfo(r, [r.id]), c = recCostOf(r, [r.id]);
  const rows = (r.ingredienti || []).map(g => { const it = itemOf(g.tipo, g.refId); return `<tr><td>${esc(it?.nome || 'Ingrediente eliminato')}${g.tipo === 'ric' ? ' (semilavorato)' : ''}</td><td class="n">${fmtQ(+g.qta, g.unita)}</td></tr>`; }).join('');
  return printable(`Scheda tecnica ${r.nome}`, `<h1>Scheda tecnica: ${esc(r.nome)}</h1><p class="muted">${esc(r.categoria || '')}${r.semilavorato ? ' · semilavorato' : ''} · ${cfg().lotti.sigla ? 'sigla lotti' : 'sigla'} ${esc(r.sigla || autoSigla(r.nome))}</p>
    <table class="kv"><tr><th>Resa</th><td>${fmtQ(+r.resaQta, u)}${u === 'pz' && +r.pesoPz > 0 ? ` da ${num(+r.pesoPz)} g` : ''}</td></tr><tr><th>Durata</th><td>${esc(shelfTxt(r))} · ${esc(scadLabel(r.tipoScadenza).toLowerCase())}</td></tr><tr><th>Conservazione</th><td>${esc(r.conservazione || 'Non indicata')}</td></tr><tr><th>Costo ingredienti</th><td>${EUR(c.tot)}${+r.resaQta > 0 && !c.miss.length ? ` · ${EUR(c.tot / +r.resaQta)} ${u === 'pz' ? 'al pezzo' : 'al ' + u}` : ''}</td></tr></table>
    <h2>Ingredienti</h2><table><tr><th>Ingrediente</th><th class="n">Quantità</th></tr>${rows}</table>
    <h2>Allergeni</h2><p>${info.al.length ? esc(info.al.map(k => ALGN[k]).join(', ')) : 'Nessuno dei 14 allergeni principali'}${info.tr.length ? `<br>Può contenere tracce di: ${esc(info.tr.map(k => ALGN[k].toLowerCase()).join(', '))}` : ''}</p>
    <h2>Elenco ingredienti per il cartello</h2><div class="box">${emph(esc(labelPlain(r, [r.id]))).replace(/\n/g, '<br>')}</div>
    ${r.procedimento ? `<h2>Procedimento</h2><p style="white-space:pre-wrap">${esc(r.procedimento)}</p>` : ''}${r.note ? `<h2>Note</h2><p style="white-space:pre-wrap">${esc(r.note)}</p>` : ''}`);
}
function libroDoc() {
  const rs = [...S.data.ricette.values()].filter(r => !r.archiviato && !r.semilavorato).sort(byName);
  return printable('Libro ingredienti', `<h1>Libro degli ingredienti e degli allergeni</h1><p class="muted">Prodotti di nostra produzione in vendita. Per qualsiasi informazione sugli allergeni chiedi al personale.</p>
    ${rs.map(r => `<section><h2>${esc(r.nome)}</h2><p>${emph(esc(labelPlain(r, [r.id]))).replace(/\n/g, '<br>')}</p></section>`).join('') || '<p>Nessun prodotto.</p>'}`);
}
const csvCell = v => { let s = String(v ?? '').replace(/ /g, ' '); if (/^[=+\-@\t\r]/.test(s)) s = "'" + s; return /[";\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
function csvGiacenze() {
  const Dd = drv(), rows = [['Tipo', 'Nome', 'Lotto', 'Origine', 'Fornitore', 'Scadenza', 'Residuo', 'Unità', 'Stato']];
  for (const l of [...Dd.acq.values()].filter(l => l.res > EPS).sort((a, b) => lotName(a).localeCompare(lotName(b), 'it') || byScad(a, b))) rows.push([CAT[l.item?.categoria] || CAT.materia, lotName(l), l.lottoF, docName(l.doc), fornName(l.doc.fornitoreId), l.scad ? fmtD(l.scad) : '', String(l.res).replace('.', ','), lotUnit(l), st(l).t]);
  for (const l of [...Dd.prod.values()].filter(l => l.res > EPS && !l.vetrina).sort((a, b) => lotName(a).localeCompare(lotName(b), 'it') || byScad(a, b))) rows.push(['Produzione', lotName(l), l.p.lotto, `Prodotto il ${fmtD(l.data)}`, '', fmtD(l.scad), String(l.res).replace('.', ','), lotUnit(l), st(l).t]);
  return '\ufeff' + rows.map(r => r.map(csvCell).join(';')).join('\r\n');
}
function csvPrezzi() {
  const rows = [['Articolo', 'Data', 'Fornitore', 'Documento', 'Quantità', 'Unità', 'Importo senza IVA', 'Prezzo unitario']];
  for (const [id, s] of drv().prices) {
    const a = S.data.articoli.get(id); if (!a) continue;
    for (const x of s) rows.push([a.nome, fmtD(x.date), fornName(x.forn), docName(S.data.documenti.get(x.docId)), String(r6(x.q)).replace('.', ','), unitOk(a.unita), String(r6(x.imp)).replace('.', ','), String(Math.round(x.p * 10000) / 10000).replace('.', ',')]);
  }
  rows.splice(1, rows.length - 1, ...rows.slice(1).sort((a, b) => a[0].localeCompare(b[0], 'it') || a[1].split('/').reverse().join('').localeCompare(b[1].split('/').reverse().join(''))));
  return '\ufeff' + rows.map(r => r.map(csvCell).join(';')).join('\r\n');
}
function backupJSON(file) {
  const out = {app: 'barista-flow', versione: 1, esportato: new Date().toISOString(), dati: {}};
  for (const c of COLS) out.dati[c] = [...S.data[c].values()].map(v => clone(v));
  if (file?.length) out.file = file;   // le foto e i PDF dei documenti HACCP di questo dispositivo
  return JSON.stringify(out, null, 1);
}
const backupCompleto = async () => backupJSON(await dhFileBackup().catch(() => []));
async function importBackup(file) {
  let obj;
  try { obj = JSON.parse(await file.text()); } catch { toast('Il file non è un backup valido.', true); return; }
  if (!obj || !['barista-flow', 'gestionale-bar'].includes(obj.app) || typeof obj.dati !== 'object' || !obj.dati) { toast('Il file non è un backup di Barista Flow.', true); return; }
  const ops = [];
  for (const c of COLS) for (const v of (Array.isArray(obj.dati[c]) ? obj.dati[c] : [])) {
    if (!v || typeof v !== 'object' || typeof v.id !== 'string' || !/^[A-Za-z0-9_\-~:@+]{1,120}$/.test(v.id)) continue;
    ops.push([c, v.id, strip(v)]);
  }
  if (!ops.length) { toast('Il backup non contiene dati.', true); return; }
  const demo = sampleOps();
  if (!(await ask(demo.length ? `Stai usando i dati di esempio: li cancello e importo ${ops.length} elementi dal backup. Continuo?` : `Importo ${ops.length} elementi dal backup. Quelli con lo stesso codice verranno sostituiti, gli altri restano. Continuo?`, demo.length ? 'Cancella esempi e importa' : 'Importa', !!demo.length))) return;
  if (demo.length) {
    const keep = new Set(ops.map(([c, id]) => c + '/' + id)), del0 = demo.filter(([c, id]) => !keep.has(c + '/' + id));
    if (del0.length && (await runOps('Cancello i dati di prova', del0)) < del0.length) { toast('Non sono riuscito a cancellare tutti i dati di esempio: riprova.', true); return; }
  }
  const ok = await runOps('Importo il backup', ops), nf = await dhFileRipristina(obj.file);
  toast(ok === ops.length ? `Importati ${ok} elementi${nf ? ` e ${nf === 1 ? '1 file' : nf + ' file'}` : ''}.` : `Importati ${ok} elementi su ${ops.length}: riprova per i mancanti.`, ok < ops.length);
}

/* ---------- azioni ---------- */
const guard = () => {
  if (!S.ro) return true;
  toast(ARCHIVIO.tipo === 'errore' ? 'L’archivio di questo dispositivo non si è aperto: chiudi l’app e riaprila prima di inserire dati.'
    : S.roServizio ? (daAttivare() ? 'Per registrare dati nuovi attiva il servizio: Impostazioni → Servizio e collegamenti. Intanto puoi vedere ed esportare i dati.' : 'Barista Flow è in sola lettura finché l’abbonamento è sospeso: puoi vedere ed esportare i dati.') : 'Hai accesso solo in lettura.', true);
  return false;
};
const sheetOf = el => { const w = el.closest('.sheet-wrap'); return w ? stack.find(x => x.el === w) : null; };
const ACT = {
  close: () => requestClose(),
  ask: b => top()?.resolve?.(b.dataset.v === '1'),
  save: async () => {
    const o = top(); if (!o?.onSave || o.saving) return;
    o.saving = true; $$('.sh-foot .btn', o.el).forEach(x => { x.disabled = true; });
    try { await o.onSave(o); } finally { o.saving = false; if (stack.includes(o)) $$('.sh-foot .btn', o.el).forEach(x => { x.disabled = false; }); }
  },
  seg: b => { UI[b.dataset.k] = b.dataset.v; renderMain(); },
  periodo: () => sheetPeriodo(),
  'per-rapido': b => perImposta(b.dataset.da, b.dataset.a),
  'per-togli': () => perImposta('', ''),
  // ricerca unica: cosa cercare e i filtri di ciascun tipo
  'cerca-cosa': b => cercaImposta({cosa: b.dataset.v, doc: '', stato: '', cat: ''}),
  'cerca-doc': b => cercaImposta({doc: b.dataset.v}),
  'cerca-stato': b => cercaImposta({stato: b.dataset.v}),
  'cerca-cat': b => cercaImposta({cat: b.dataset.v}),
  'cerca-altri': () => { CERCA.n += PAG; cercaDipingi(); },
  'todo-all': () => { UI.todoAll = true; renderMain(); },
  'todo-f': b => {
    UI.todoF = UI.todoF === b.dataset.f ? '' : b.dataset.f; renderMain();
    if (UI.todoF) document.getElementById('da-controllare')?.scrollIntoView({behavior: calm() ? 'auto' : 'smooth', block: 'start'});
  },
  'todo-tutto': () => { UI.todoF = ''; renderMain(); },
  fseg: b => { const o = sheetOf(b); if (!o) return; setPath(o.st, b.dataset.k, b.dataset.v); o.dirty = true; $$(`[data-act=fseg][data-k="${b.dataset.k}"]`, o.el).forEach(x => x.setAttribute('aria-pressed', x === b)); o.onField?.(b.dataset.k, o, 'change', b); },
  altog: b => { const o = sheetOf(b); if (!o) return; const arr = o.st[b.dataset.k], v = b.dataset.v, i = arr.indexOf(v); if (i < 0) arr.push(v); else arr.splice(i, 1); o.dirty = true; b.setAttribute('aria-pressed', i < 0); o.onField?.(b.dataset.k, o, 'change', b); },
  'toggle-arch': () => { UI.schArch = !UI.schArch; renderMain(); },
  'new-prod': b => { if (guard()) { sincroFresco(); formProduzione(b.dataset.ric); } },   // il codice del lotto si conta su dati freschi
  'new-doc': () => { if (guard()) formDocumento(); },
  'new-ric': () => { if (guard()) formRicetta(); },
  'new-art': () => { if (guard()) formArticolo(); },
  // dalla fotocamera del Magazzino: il modulo dell'articolo nuovo e subito la foto (nello stesso tocco, come vuole Safari)
  'new-art-foto': () => { if (!guard()) return; formArticolo(); $('.sheet-wrap:last-child input[data-file=etichetta-art]')?.click(); },
  'new-forn': () => { if (guard()) formFornitore(); },
  // Prima nota: incassi del giorno, spese e altre entrate, il mese, l'Excel
  'new-incasso': b => { if (guard()) formIncasso(b.dataset.d || null); },
  'open-incasso': b => formIncasso(b.dataset.id),
  'del-incasso': b => pnElimina('incassi', b.dataset.id),
  'new-spesa': () => { if (guard()) formSpesa(); },
  'open-spesa': b => formSpesa(b.dataset.id),
  'del-spesa': b => pnElimina('spese', b.dataset.id),
  'pn-mese': b => { UI.pnMese = hcMeseSposta(pnMese(), +b.dataset.d); renderMain(); },
  'pn-excel': () => sheetPnExcel(),
  'pn-rep-add': b => { const o = sheetOf(b); if (!o?.st?.reparti) return; o.st.reparti.push({nome: '', importo: ''}); o.dirty = true; paintSheet(o); $$('.pn-rep input', o.el).at(-2)?.focus(); },
  'pn-rep-via': b => { const o = sheetOf(b); if (!o?.st?.reparti) return; o.st.reparti.splice(+b.dataset.i, 1); o.dirty = true; paintSheet(o); },
  'pn-aliquote-via': b => { const o = sheetOf(b); if (!o?.st) return; o.st.aliquote = []; o.dirty = true; paintSheet(o); },
  'pn-spesa-fe': b => { const o = sheetOf(b); if (o?.entry) pnSpesaDaFattura(o.entry, o); },
  // documenti HACCP: attestati, analisi, disinfestazione, manutenzioni
  'new-dh': () => { if (guard()) formDh(); },
  'open-dh': b => sheetDh(b.dataset.id),
  'dh-modifica': b => { if (guard()) formDh(b.dataset.id); },
  'dh-rinnova': b => { if (guard()) formDh(null, b.dataset.id); },
  'del-dh': b => dhElimina(b.dataset.id),
  'dh-file': b => { const f = (S.data.dochaccp.get(b.dataset.id)?.file || []).find(x => x.id === b.dataset.f); if (f) dhApriFile(f); },
  'dh-file-via': b => { const o = sheetOf(b); if (!o?.st?.file) return; o.st.file.splice(+b.dataset.i, 1); o.dirty = true; paintSheet(o); },
  'dh-pdf': () => saveFile(`Documenti HACCP${cfg().nome ? ' ' + cfg().nome : ''} ${today()}.pdf`, dhPdf()),
  'dh-storico': () => { DH.storico = !DH.storico; renderMain(); },
  'script-agg': () => scriptAggiorna(true),
  'script-controlla': () => scriptControlla(),
  'dh-libera': () => dhLiberaSpazio(),
  'open-lotto': b => sheetLotto(b.dataset.id),
  'open-acq': b => sheetLottoAcq(b.dataset.id),
  'open-ric': b => sheetScheda(b.dataset.id),
  'open-art': b => sheetArticolo(b.dataset.id),
  'open-doc': b => sheetDocumento(b.dataset.id),
  'open-forn': b => formFornitore(b.dataset.id),
  'open-prezzi': b => sheetPrezzi(b.dataset.id),
  nav: b => { if (route() !== b.dataset.to) location.hash = b.dataset.to; },
  quick: () => sheetQuick(),
  qgo: b => { const a = b.dataset.go; closeSheet(); if (a === 'scarico') sheetScarico(); else ACT[a]?.(b); },
  qprod: b => { closeSheet(); if (guard()) formProduzione(b.dataset.ric, {qta: b.dataset.qta}); },
  dset: b => {
    const o = sheetOf(b); if (!o?.st) return;
    const k = b.dataset.k, i = $(`[data-k="${k}"]`, o.el);
    setPath(o.st, k, b.dataset.v); o.dirty = true; if (i) i.value = b.dataset.v;
    dchips(o.el, k, b.dataset.v); o.onField?.(k, o, 'change', i);
  },
  'scarico-go': b => { const t = {item: true, tipo: b.dataset.tipo, id: b.dataset.id}; closeSheet(); formMov(t); },
  'banco-add': b => bancoAdd(b.dataset.k),
  'banco-sub': b => bancoSub(b.dataset.k),
  'banco-svuota': () => bancoSvuota(),
  'banco-invio': () => bancoInvio(),
  'banco-apri': () => sheetBanco(),
  'banco-annulla': b => bancoAnnulla(b.dataset.id),
  'banco-tutti': () => { BANCO.tutti = true; renderMain(); },
  altri: b => { const p = UI.pag[b.dataset.k]; if (p) { p.n += PAG; renderMain(); } },
  tema: b => { const t = TEMI.some(x => x[0] === b.dataset.v) ? b.dataset.v : 'caffe'; lsSet('bf-tema', t === 'caffe' ? '' : t); applicaTema(t); renderMain(); },
  'banco-new-art': () => { if (guard()) formArticolo(null, null, {categoria: 'rivendita', unita: 'pz'}); },
  search: () => sheetSearch(),
  car: b => scrollLabels(+b.dataset.dir),
  riordina: b => { if (!guard()) return; const a = S.data.articoli.get(b.dataset.id); if (a) formDocumento(null, {fornitoreId: a.fornitoreId, articoloId: a.id}); },
  step: b => { const o = sheetOf(b); if (!o) return; const v = pnum(o.st.qta), nv = Math.max(1, Math.round((isNaN(v) ? 0 : v) + +b.dataset.d)); o.st.qta = String(nv); const i = $('[data-k=qta]', o.el); if (i) i.value = o.st.qta; o.dirty = true; o.onField?.('qta', o, 'input', i); },
  'dl-prezzi': () => saveFile(`Storico prezzi ${today()}.csv`, csvPrezzi()),
  'add-riga': b => { const o = sheetOf(b); o.st.righe.push({id: uid(), articoloId: '', qta: '', unita: '', importo: '', lotto: '', scadenza: ''}); o.dirty = true; paintSheet(o); const s = $$('.card', o.el).pop(); s?.scrollIntoView({block: 'nearest'}); $('select', s)?.focus({preventScroll: true}); },
  'del-riga': b => { const o = sheetOf(b); o.st.righe.splice(+b.dataset.i, 1); o.dirty = true; paintSheet(o); },
  'add-ing': b => { const o = sheetOf(b); o.st.ingredienti.push({ref: '', qta: '', unita: 'g'}); o.dirty = true; paintSheet(o); const s = $$('.card', o.el).pop(); s?.scrollIntoView({block: 'nearest'}); $('select', s)?.focus({preventScroll: true}); },
  'del-ing': b => { const o = sheetOf(b); o.st.ingredienti.splice(+b.dataset.i, 1); o.dirty = true; paintSheet(o); },
  'del-att': b => { const o = sheetOf(b); o.st.allegati.splice(+b.dataset.i, 1); o.dirty = true; paintSheet(o); },
  'mov-all': b => { const o = sheetOf(b); o.st.qta = fmtIn(o.totRes); const i = $('[data-k=qta]', o.el); if (i) i.value = o.st.qta; o.dirty = true; },
  mov: b => { if (guard()) formMov({kind: b.dataset.kind, id: b.dataset.id}); },
  'mov-item': b => { if (guard()) formMov({item: true, tipo: b.dataset.tipo, id: b.dataset.id}); },
  esaurito: b => {
    if (!guard()) return;
    const l = drv().prod.get(b.dataset.id); if (!l || l.res <= EPS) return;
    movWithUndo({data: today(), tipo: 'vendita', lotKind: 'prod', lotId: l.key, delta: -l.res, nota: 'Lotto esaurito', creato: Date.now()}, `Lotto ${l.p.lotto} esaurito: ${nb(fmtQ(l.res, lotUnit(l)))} venduti`);
  },
  smaltisci: async b => {
    if (!guard()) return;
    const l = drv()[b.dataset.kind === 'prod' ? 'prod' : 'acq'].get(b.dataset.id); if (!l || l.res <= EPS) return;
    const row = b.closest('#main .row'), g = row?.closest('.todo-g');
    // se è l'ultima riga del gruppo esce tutto il gruppo, intestazione compresa
    const out = rowOut(g && g.querySelectorAll('.row').length === 1 ? g : row);
    await out?.finished.catch(() => {});
    if (!(await movWithUndo({data: today(), tipo: 'scarto', lotKind: l.kind, lotId: l.key, delta: -l.res, nota: 'Smaltito perché scaduto', creato: Date.now()}, `Smaltiti ${nb(fmtQ(l.res, lotUnit(l)))} di ${lotName(l)}`))) rowBack(out);
  },
  'smaltisci-tutti': async () => {
    if (!guard()) return;
    const t = today(), Dd = drv(), lots = [...Dd.acq.values(), ...Dd.prod.values()].filter(l => l.res > EPS && l.scad && l.scad < t);
    if (!lots.length) return;
    const outs = [rowOut($('#g-scaduti'))].filter(Boolean);
    await Promise.all(outs.map(a => a.finished.catch(() => {})));
    const ms = lots.map(l => ({data: t, tipo: 'scarto', lotKind: l.kind, lotId: l.key, delta: -l.res, nota: 'Smaltito perché scaduto', creato: Date.now()}));
    if (!(await movsWithUndo(ms, lots.length === 1 ? 'Smaltito 1 lotto scaduto' : `Smaltiti ${lots.length} lotti scaduti`))) outs.forEach(rowBack);
  },
  'del-mov': async b => {
    if (!guard()) return;
    if (!(await ask('Elimino questo movimento? La giacenza torna com’era prima.', 'Elimina movimento', true))) return;
    if (await del('movimenti', b.dataset.id)) toast('Movimento eliminato');
  },
  'edit-prod': b => { if (guard()) formEditProd(b.dataset.id); },
  azioni: b => apriAzioni(b.dataset.k, b.dataset.id),
  assistente: () => sheetAssistente(),
  'ass-invia': () => assInvia(),
  'ass-mic': () => assOn() ? vcTocco() : assMic(),   // l'assistente a mani libere; la chat Aiuto detta e basta
  'ass-voce-fine': () => vcSpegni(),
  'voce-apri': () => sheetVoce(),
  'voce-prova': b => voceProva(b.dataset.v),
  'voce-usa': b => voceUsa(b.dataset.v),
  'voce-scarica': b => voceScarica(b.dataset.v),
  'voce-togli': b => voceTogli(b.dataset.v),
  'voce-vel': b => voceVel(b.dataset.v),
  'ass-sugg': b => assChiedi(b.dataset.v),
  'ass-nuova': () => { if (AS.busy || AZI.lavora) return; Object.assign(AS, {msg: [], vista: [], prop: [], note: []}); assDipingi(); $('#ass-q')?.focus(); },
  'ass-riprova': b => { const v = b.dataset.v; if (AS.vista.at(-1)?.err) AS.vista.pop(); if (AS.vista.at(-1)?.tu === v) AS.vista.pop(); assChiedi(v); },
  // i riepiloghi dell'assistente: Conferma, Lascia stare, Annulla, Elimina per sempre, oppure il modulo da completare a mano
  // i riepiloghi con un tocco (mentre Claude scrive la risposta i pulsanti sono spenti); a mani libere la domanda
  // «Confermi?» è superata: l'app dice com'è andata e riascolta (vcEsito)
  'ass-conferma': async b => {
    if (AS.busy) return;
    const vi = +b.dataset.v, r = await aziConferma(vi);
    if (r === 'cambiata') toast(AS_ESITO.cambiata, true);
    if (r || aziIds(AS.vista[vi]).some(i => AS.prop[i].stato === 'errore')) vcEsito(AS_ESITO[r] || AS_ESITO.errore);
  },
  'ass-lascia': b => { if (!AS.busy && aziLascia(+b.dataset.v, b.dataset.p != null ? +b.dataset.p : undefined)) vcEsito(AS_ESITO.lascia); },
  'ass-annulla': async b => { if (await aziAnnulla(+b.dataset.v, b.dataset.p != null ? +b.dataset.p : undefined)) vcEsito(AS_ESITO.annullato); },
  'ass-elimina': async b => {
    if (AS.busy) return;
    const r = await aziElimina(+b.dataset.p);
    if (r === 'cambiata') toast('Nel frattempo i dati sono cambiati: controlla prima di eliminare.', true);
    if (r) vcEsito(r === 'fatto' ? AS_ESITO.eliminato : 'Nel frattempo i dati sono cambiati: controlla prima di eliminare.');
  },
  'ass-prop-modulo': b => {
    const p = AS.prop[+b.dataset.p]; if (AS.busy || !p?.modulo || p.stato !== 'attesa' || !guard()) return;
    p.stato = 'modulo'; AS.note.push(`aperto nel modulo, da completare a mano: ${p.titolo}`); assDipingi(); assApriModulo(p.modulo);
  },
  'ass-riapri': b => { const a = (AS.vista[+b.dataset.v]?.azioni || []).find(x => x.apri); if (a) aziApriEsegui(a.apri); },
  'ass-tutti': b => {   // le righe trovate dall'assistente, tutte, nella lente con gli stessi filtri
    const [n, m] = String(b.dataset.v).split('.').map(Number), r = AS.vista[n]?.righe?.[m]; if (!r?.k) return;
    Object.assign(CERCA, {q: r.f.q, cosa: r.k, doc: r.f.doc, stato: r.f.stato, cat: r.f.cat, per: r.f.per, n: PAG}); sheetSearch();
  },
  'del-prod': async b => {
    if (!guard()) return;
    const l = drv().prod.get(b.dataset.id); if (!l) return;
    const e = elProd(l);   // le regole per eliminare stanno in azioni.js: le usa anche l'assistente
    if (e.no) { await nonSi(e.no); return; }
    if (!(await ask(e.msg, 'Elimina lotto', true))) return;
    for (const m of l.mov) await del('movimenti', m.id, true);
    if (await del('produzioni', l.key)) { chiudiSe('prod:' + l.key); toast(`Lotto ${l.p.lotto} eliminato`); }
  },
  'edit-ric': b => { if (guard()) formRicetta(b.dataset.id); },
  'dup-ric': b => { if (guard()) formRicetta(null, b.dataset.id); },
  'arch-ric': async b => { if (!guard()) return; const r = S.data.ricette.get(b.dataset.id); if (r) await archivia('ric', r); },
  'del-ric': async b => {
    if (!guard()) return;
    const r = S.data.ricette.get(b.dataset.id); if (!r) return;
    const e = elRic(r);
    if (e.no) { if (await nonSi(e.no, e.arch)) await archivia('ric', r); return; }
    if (!(await ask(e.msg, 'Elimina scheda', true))) return;
    if (await del('ricette', r.id)) { chiudiSe('ric:' + r.id); toast('Scheda eliminata'); }
  },
  'edit-art': b => { if (guard()) formArticolo(b.dataset.id); },
  'arch-art': async b => { if (!guard()) return; const a = S.data.articoli.get(b.dataset.id); if (a) await archivia('art', a); },
  'del-art': async b => {
    if (!guard()) return;
    const a = S.data.articoli.get(b.dataset.id); if (!a) return;
    const e = elArt(a);
    if (e.no) { if (await nonSi(e.no, e.arch)) await archivia('art', a); return; }
    if (!(await ask(e.msg, e.docs.length ? 'Elimina tutto' : 'Elimina articolo', true))) return;
    for (const d of e.docs) if (!(await cancellaDoc(d))) return;
    if (await del('articoli', a.id)) { chiudiSe('art:' + a.id); toast(e.docs.length ? (e.docs.length === 1 ? 'Articolo e acquisto eliminati' : 'Articolo e acquisti eliminati') : 'Articolo eliminato'); }
  },
  'edit-doc': b => { if (guard()) formDocumento(b.dataset.id); },
  'del-doc': async b => {
    if (!guard()) return;
    const d = S.data.documenti.get(b.dataset.id); if (!d) return;
    const e = elDoc(d);
    if (e.no) { await nonSi(e.no); return; }
    if (!(await ask(e.msg, 'Elimina documento', true))) return;
    if (await cancellaDoc(d)) { chiudiSe('doc:' + d.id); toast('Documento eliminato'); }
  },
  'del-forn': async b => {
    if (!guard()) return;
    const f = S.data.fornitori.get(b.dataset.id); if (!f) return;
    const e = elForn(f);
    if (e.no) { await nonSi(e.no); return; }
    if (!(await ask(e.msg, 'Elimina fornitore', true))) return;
    if (await del('fornitori', f.id)) { chiudiSe('forn:' + f.id); toast('Fornitore eliminato'); }
  },
  'copy-ing': async b => {
    const r = S.data.ricette.get(b.dataset.id); if (!r) return;
    try { await navigator.clipboard.writeText(labelPlain(r, [r.id])); toast('Testo copiato: incollalo nel cartello ingredienti'); }
    catch { toast('Copia non riuscita: seleziona il testo e copialo a mano.', true); }
  },
  'dl-scheda': b => { const r = S.data.ricette.get(b.dataset.id); if (r) saveFile(`Scheda tecnica - ${r.nome}.html`, schedaDoc(r)); },
  'pdf-lotto': b => { const p = S.data.produzioni.get(b.dataset.id), pdf = p && schedaProduzionePdf(p.id); if (pdf) saveFile(`Scheda di produzione ${p.lotto}.pdf`, pdf); },
  'dl-libro': () => saveFile(`Libro ingredienti ${today()}.html`, libroDoc()),
  'dl-csv': () => saveFile(`Giacenze ${today()}.csv`, csvGiacenze()),
  'dl-backup': async () => saveFile(`Backup Barista Flow ${today()}.json`, await backupCompleto()),
  'del-sample': () => { if (guard()) clearSample(); },
  'fe-import': () => sheetFatture(),
  'fe-open': b => { const e = FE.list[+b.dataset.i]; if (e?.f) sheetFattura(e); },
  'fe-fattura': () => { const o = top(); if (o?.entry?.f) feFatturaComunque(o.entry, o); },
  'fe-come': b => { const o = top(); if (o?.entry?.f) feImportaCome(o.entry, b.dataset.v, o); },
  'fe-come-mano': () => feComeAMano(top()),
  'fe-all': () => feAll(),
  'fe-proposte': () => sheetProposte(),
  'fe-proposte-ok': () => feImportaProposte(),
  'fe-open-k': b => { const e = feTutte().find(x => x.key === b.dataset.k); if (e?.f && !e.done) sheetFattura(e); },
  'fe-scarta': async () => { const o = top(), e = o?.entry; if (!e) return; o.dirty = false; e.scartata = true; closeSheet(); await fePostaClose(); refreshSheets(); toast('Non importata: esce dalle fatture arrivate dalla posta.'); },
  'posta-setup': () => formPosta(),
  'posta-sync': () => postaSync(true),
  'posta-off': () => postaOff(),
  'claude-setup': () => formClaude(),
  'claude-prova': () => claudeProva(),
  'serv-check': () => servRicontrolla(),
  'avviso-letto': b => avvisoLetto(b),
  'sinc-attiva': () => sincroAttiva(),
  'sinc-ora': async () => { if (await sincroGiro(true)) toast(SINC.attesa ? 'Sincronizzato: restano modifiche da mandare, partono tra poco.' : 'Sincronizzato con gli altri dispositivi.'); },
  'sinc-copia': () => sincroCopia(),
  'sinc-stop': () => sincroStop(),
  'sinc-scelta': b => top()?.resolve?.(b.dataset.v),
  'lotto-ricodifica': b => lottoRicodifica(b.dataset.id),
  'archivio-proteggi': async () => {
    const p = await archivioProtetto(true);
    toast(p ? 'Archivio protetto: il browser non lo cancella per fare spazio.' : 'Il browser per ora non lo concede: di solito lo fa quando l’app è installata e la usi spesso. Intanto esporta ogni tanto il backup.', !p);
  },
  ricarica: () => location.reload(),
  'posta-copia': b => postaCopia(b),
  'collega-altro': () => collegaAltro(),
  'fe-ai-modifica': b => sheetOf(b)?.aiModifica?.(+b.dataset.i),
  'rio-apri': () => sheetRiordino(),
  'rio-chiedi': b => sheetOf(b)?.chiedi?.(),
  'disp-aggiungi': () => dispAggiungi(),
  'qr-inquadra': () => qrInquadra(),
  'qr-riprova': b => { const o = sheetOf(b); if (o?.scan) qrAvvia(o); },
  'qr-camera': b => { const o = sheetOf(b); if (o?.scan) { o.cam = o.cam === 'user' ? 'environment' : 'user'; qrAvvia(o); } },
  'qr-incolla': b => { const o = sheetOf(b); if (o?.scan && top() === o) closeSheet(); if (!stack.some(x => x.incolla)) collegaIncolla(); },
  'collega-modo': b => { const o = sheetOf(b); if (o?.st) { o.st.modo = b.dataset.v; paintSheet(o); } },
  'collega-copia': b => { const o = sheetOf(b); if (o?.link) collegaCopia(o.link, 'Link copiato: aprilo sull’altro dispositivo, o incollalo lì in Dispositivi del bar → «Incolla il link».'); },
  'collega-condividi': async b => { const o = sheetOf(b); if (!o?.link) return; try { await navigator.share({title: 'Barista Flow', text: 'Collega questo dispositivo al bar', url: o.link}); } catch { /* annullato */ } },
  'collega-qui': b => collegaQui(b),
  'collega-copia-qui': b => { const o = sheetOf(b); if (o?.testo) collegaCopia(o.testo, 'Link copiato: apri Barista Flow dalla schermata Home e incollalo in «Collega a un bar già avviato».'); },
  'collega-incolla': () => collegaIncolla(),
  'notif-on': () => notifAttiva(),
  'notif-off': () => notifDisattiva(),
  'notif-prova': () => notifProva(),
  'load-sample': () => loadSample(),
  'reset-sample': () => { if (guard()) resetSample(); },
  register: () => { if (!guard()) return; while (stack.length) closeSheet(); if (registered()) clearSample(); else formRegistra(); },
  prova: () => sheetProva(),
  'inv-start': () => { if (guard()) formDocumento(null, {tipo: 'inventario'}); },
  'primi-hide': () => { lsSet('bf-primi-passi', 'no'); renderMain(); toast('Primi passi nascosti'); },
  // registro HACCP
  'hc-temp': b => sheetTemp(b.dataset.d),
  'hc-pul': b => sheetPul(b.dataset.d),
  'hc-step': b => { const o = sheetOf(b); if (!o) return; const id = b.dataset.id, v = hcNum(o.st.v[id]); o.st.v[id] = fmtIn(r6((v ?? 0) + +b.dataset.d)); o.dirty = true; hcRepaint(o); },
  'hc-off': b => { const o = sheetOf(b); if (!o) return; o.st.off[b.dataset.id] = !o.st.off[b.dataset.id]; o.dirty = true; hcRepaint(o); },
  'hc-nc': b => { const o = sheetOf(b); if (!o) return; const id = b.dataset.id; o.st.no[id] = !o.st.no[id]; o.dirty = true; hcRepaint(o); if (o.st.no[id]) $(`#hc-n-${CSS.escape(id)}`, o.el)?.focus({preventScroll: false}); },
  'hc-chi': b => { const o = sheetOf(b); if (!o) return; o.st.chi = b.dataset.v; o.st.altro = false; hcRepaint(o); },
  'hc-chi-altro': b => { const o = sheetOf(b); if (!o) return; o.st.altro = true; hcRepaint(o); $('#hc-nuovo', o.el)?.focus(); },
  'hc-chiuso': () => hcChiuso(true),
  'hc-aperto': () => hcChiuso(false),
  'hc-chiuso-g': b => hcChiuso(true, b.dataset.d),
  'hc-aperto-g': b => hcChiuso(false, b.dataset.d),
  'hc-giorno': b => sheetHcGiorno(b.dataset.d),
  'hc-mese': b => { UI.hcMese = hcMeseSposta(hcMeseCorrente(), +b.dataset.d); renderMain(); },
  'hc-pdf': b => hcScaricaPdf(b.dataset.m),
  'hc-nuovo': () => hcNuovo(),
  'hc-pronto': () => hcUsaPronto(),
  'hc-attivo': () => hcAttivo(),
  'hc-edit': () => sheetHcEdit(),
  'hc-voce': b => formHcVoce(b.dataset.k, b.dataset.id),
  'hc-voce-del': b => hcVoceDel(b.dataset.k, b.dataset.id),
  'hc-testa': () => formHcTesta(),
  'hc-persone': () => formHcPersone(),
  'hc-persona-via': b => { const o = sheetOf(b); if (!o) return; o.st.persone.splice(+b.dataset.i, 1); o.dirty = true; hcRepaint(o); }
};

const nb = t => String(t).replace(/\u00a0/g, ' ');
async function movWithUndo(m, msg) { return movsWithUndo([m], msg); }
async function movsWithUndo(ms, msg) {
  const ids = [];
  for (const m of ms) { const id = uid(); if (!(await put('movimenti', id, m))) break; ids.push(id); }
  if (ids.length) { buzz(); toast(msg, false, {label: 'Annulla', fn: async () => { let ok = true; for (const id of ids) ok = (await del('movimenti', id)) && ok; if (ok) toast('Operazione annullata'); }}); }
  return ids.length === ms.length;
}
/* ---------- le azioni delle righe: il menu ⋮ e, sul telefono, la riga trascinata a sinistra ---------- */
const AZ = {   // per ogni tipo: il nome e le voci [azione, etichetta, icona, classe]
  art: id => { const a = S.data.articoli.get(id); return a && {nome: a.nome, voci: [['edit-art', 'Modifica', IC.pen], ['arch-art', a.archiviato ? 'Ripristina' : 'Archivia', IC.arch], ['del-art', 'Elimina', IC.trash, 'dan']]}; },
  ric: id => { const r = S.data.ricette.get(id); return r && {nome: r.nome, voci: [['edit-ric', 'Modifica', IC.pen], ['dup-ric', 'Duplica', IC.copy], ['arch-ric', r.archiviato ? 'Ripristina' : 'Archivia', IC.arch], ['del-ric', 'Elimina', IC.trash, 'dan']]}; },
  doc: id => { const d = S.data.documenti.get(id); return d && {nome: docName(d), voci: [['edit-doc', 'Modifica', IC.pen], ['del-doc', 'Elimina', IC.trash, 'dan']]}; },
  prod: id => { const l = drv().prod.get(id); return l && {nome: `${lotName(l)}, lotto ${l.p.lotto}`, voci: [['edit-prod', 'Modifica', IC.pen], ['del-prod', 'Elimina', IC.trash, 'dan']]}; },
  forn: id => { const f = S.data.fornitori.get(id); return f && {nome: f.nome, voci: [['open-forn', 'Modifica', IC.pen], ['del-forn', 'Elimina', IC.trash, 'dan']]}; },
  inc: id => { const x = S.data.incassi.get(id); return x && {nome: x.chiuso ? `Giorno di chiusura ${pnDiGiorno(id)}` : `Incasso ${pnDiGiorno(id)}`, voci: [['open-incasso', 'Modifica', IC.pen], ['del-incasso', 'Elimina', IC.trash, 'dan']]}; },
  sp: id => { const s = S.data.spese.get(id); return s && {nome: pnSpTitolo(s), voci: [['open-spesa', 'Modifica', IC.pen], ['del-spesa', 'Elimina', IC.trash, 'dan']]}; },
  dh: id => { const x = S.data.dochaccp.get(id); return x && {nome: dhNome(x), voci: [['dh-modifica', 'Modifica', IC.pen], ...(x.sostituito ? [] : [['dh-rinnova', 'Rinnova', IC.cal]]), ['del-dh', 'Elimina', IC.trash, 'dan']]}; },
};
function apriAzioni(k, id) {
  const v = AZ[k]?.(id); if (!v) return;
  swChiudi(false);
  openSheet({title: v.nome, small: true, body: () => `<div class="list plain az-menu">${v.voci.map(([act, t, ic, c]) => `<button type="button" class="row${c ? ' ' + c : ''}" data-act="${act}" data-id="${esc(id)}">${av(ic, c ? 'red' : 'tint')}<span class="m"><b>${t}</b></span></button>`).join('')}</div>`});
}
const SW = {aperta: null, zitto: null};   // la riga aperta; la riga appena trascinata, il cui clic finale non deve aprirla
function swChiudi(anim = true) {
  const r = SW.aperta; SW.aperta = null; if (!r) return;
  const f = $('.az-fronte', r); if (f) { f.style.transition = anim ? '' : 'none'; f.style.transform = ''; }
  const d = $('.az-dietro', r); if (d) { d.setAttribute('aria-hidden', 'true'); $$('button', d).forEach(x => { x.tabIndex = -1; }); }
}
function swDietro(r) {   // dietro la riga: Modifica ed Elimina, creati al primo trascinamento
  let d = $('.az-dietro', r); if (d) return d;
  const v = AZ[r.dataset.az]?.(r.dataset.id); if (!v) return null;
  const voci = [v.voci[0], v.voci.find(x => x[3] === 'dan')].filter(Boolean);
  r.insertAdjacentHTML('afterbegin', `<span class="az-dietro" aria-hidden="true">${voci.map(([act, t, ic, c]) => `<button type="button" class="az-b${c ? ' ' + c : ''}" tabindex="-1" data-act="${act}" data-id="${esc(r.dataset.id)}">${ic}<span>${t}</span></button>`).join('')}</span>`);
  return $('.az-dietro', r);
}
function swipeRighe() {
  let r = null, f = null, x0 = 0, y0 = 0, base = 0, dx = 0, modo = '', larg = 0, pid = null;
  document.addEventListener('pointerdown', e => {
    if (e.pointerType === 'mouse' || !e.isPrimary) return;
    const riga = e.target.closest?.('.row.az');
    if (SW.aperta && riga !== SW.aperta) swChiudi();
    r = null;
    if (!riga || S.ro || e.target.closest('.az-dietro')) return;
    r = riga; f = $('.az-fronte', r); x0 = e.clientX; y0 = e.clientY; dx = 0; modo = ''; pid = e.pointerId;
    base = r === SW.aperta ? -($('.az-dietro', r)?.offsetWidth || 0) : 0;
  });
  document.addEventListener('pointermove', e => {
    if (!r || e.pointerId !== pid) return;
    const mx = e.clientX - x0, my = e.clientY - y0;
    if (!modo) {
      if (Math.hypot(mx, my) < 10) return;
      if (Math.abs(mx) < Math.abs(my) * 1.3 || (!base && mx > 0)) { r = null; return; }   // in verticale scorre la pagina; a destra non c'è niente
      const d = swDietro(r); if (!d) { r = null; return; }
      larg = d.offsetWidth; modo = 'x'; f.style.transition = 'none';
      try { r.setPointerCapture(pid); } catch { /* il dito è già uscito */ }
    }
    let x = Math.min(0, base + mx);
    if (x < -larg) x = -larg - Math.pow(-x - larg, .75);   // oltre i pulsanti, con resistenza
    dx = x; f.style.transform = `translateX(${x}px)`;
  });
  const fine = e => {
    if (!r || e.pointerId !== pid) return;
    const riga = r; r = null;
    if (modo !== 'x') return;
    SW.zitto = {r: riga, t: e.timeStamp};
    f.style.transition = '';
    if (e.type === 'pointerup' && dx < -larg * .4) {
      f.style.transform = `translateX(${-larg}px)`; SW.aperta = riga;
      const d = $('.az-dietro', riga); d.removeAttribute('aria-hidden'); $$('button', d).forEach(x => { x.tabIndex = 0; });
    } else { SW.aperta = riga; swChiudi(); }
  };
  document.addEventListener('pointerup', fine);
  document.addEventListener('pointercancel', fine);
  document.addEventListener('click', e => {
    const riga = e.target.closest?.('.row.az');
    if (!riga || e.target.closest('.az-dietro')) return;
    const z = SW.zitto; SW.zitto = null;
    if (z && z.r === riga && e.timeStamp - z.t < 300) { e.preventDefault(); e.stopPropagation(); return; }   // il clic con cui il browser chiude un trascinamento
    if (riga === SW.aperta) { e.preventDefault(); e.stopPropagation(); swChiudi(); }   // riga aperta: un tocco la richiude
  }, true);
}
/* eliminare: si chiede conferma; se non si può, si dice perché e, se c'è, si propone l'archivio */
const nomiE = xs => xs.length < 2 ? xs.join('') : `${xs.slice(0, -1).join(', ')} e ${xs[xs.length - 1]}`;
const chiudiSe = cosa => { const o = top(); if (cosa && o?.cosa === cosa) { o.dirty = false; closeSheet(); } };
async function nonSi(msg, arch) { return (await scegli('Non si può eliminare', `<p>${esc(msg)}</p>`, arch ? [['', 'Annulla'], ['arch', 'Archivia', 'pri']] : [['', 'Ho capito', 'pri']])) === 'arch'; }
async function cancellaDoc(d) {   // il documento e i suoi allegati
  if (!(await del('documenti', d.id))) return false;
  if (S.assets) for (const a of (d.allegati || [])) { try { await S.assets.delete(a.id); } catch { /* resta orfano */ } }
  return true;
}
async function archivia(k, x) {   // archivia o ripristina un articolo o una scheda; archiviando, «Annulla» lo riporta com'era
  const col = k === 'art' ? 'articoli' : 'ricette', v = !x.archiviato;
  if (!(await put(col, x.id, {...strip(x), archiviato: v}))) return;
  const msg = k === 'art' ? (v ? 'Articolo archiviato' : 'Articolo ripristinato') : (v ? 'Scheda archiviata: non compare più tra i prodotti da produrre' : 'Scheda ripristinata');
  toast(msg, false, v ? {label: 'Annulla', fn: async () => { const y = S.data[col].get(x.id); if (y && await put(col, y.id, {...strip(y), archiviato: false})) toast(k === 'art' ? 'Articolo ripristinato' : 'Scheda ripristinata'); }} : undefined);
}
/* la riga (o il gruppo) esce di lato e si richiude: quando i dati cambiano, l'elenco è già al suo posto */
function rowOut(el) {
  if (!el || !el.animate || calm()) return null;
  const h = el.offsetHeight, cs = getComputedStyle(el), full = {height: h + 'px', minHeight: h + 'px', paddingTop: cs.paddingTop, paddingBottom: cs.paddingBottom, marginBottom: cs.marginBottom};
  el.style.overflow = 'hidden'; el.style.pointerEvents = 'none';
  return el.animate([{opacity: 1, transform: 'none', ...full}, {opacity: 0, transform: 'translateX(-32px)', ...full, offset: .45}, {opacity: 0, transform: 'translateX(-32px)', height: '0px', minHeight: '0px', paddingTop: '0px', paddingBottom: '0px', marginBottom: el.classList.contains('todo-g') ? '-20px' : cs.marginBottom}], {duration: 380, easing: 'cubic-bezier(.3,.7,.2,1)', fill: 'forwards'});
}
function rowBack(a) { if (!a) return; a.cancel(); const el = a.effect?.target; if (el) { el.style.overflow = ''; el.style.pointerEvents = ''; } }
/* una vibrazione brevissima conferma le operazioni sul telefono (dove il browser la permette) */
const buzz = () => { try { navigator.vibrate?.(12); } catch { /* non disponibile */ } };
/* le scelte rapide Oggi e Ieri sotto le date dei moduli */
function dchips(root, k, v) { $$(`[data-act=dset][data-k="${k}"]`, root).forEach(x => x.setAttribute('aria-pressed', x.dataset.v === v)); }

/* ---------- eventi ---------- */
function onClick(e) {
  const b = e.target.closest('[data-act]');
  if (!b || b.disabled) return;
  const f = ACT[b.dataset.act]; if (!f) return;
  e.preventDefault();
  if (b.closest('.az-menu')) { const o = sheetOf(b); if (o && top() === o) closeSheet(); }
  if (b.closest('.az-dietro')) swChiudi(false);
  f(b, e);
}
function onFieldEvent(e, kind) {
  const t = e.target;
  if (t.dataset && t.dataset.notif !== undefined) { if (kind === 'change') notifImposta(t.dataset.notif, t.type === 'checkbox' ? t.checked : t.value); return; }
  if (t.dataset && t.dataset.dhqui !== undefined) { if (kind === 'change') dhQuiImposta(t.checked); return; }
  if (t.dataset && t.dataset.q !== undefined) { if (kind === 'input') { UI.q[t.dataset.q] = t.value; renderMain(); } return; }
  if (/^lot[A-Z]/.test(t.name || '') && t.closest?.('#cfgForm')) { lotAnteprima(); return; }
  if (t.name === 'vendite' && t.closest?.('#cfgForm')) { const n = $('#cfg-ven-nota'); if (n) n.hidden = (t.value !== 'scadenze') === cfg().vendite; return; }
  if (t.dataset && t.dataset.bq !== undefined) { if (kind === 'input') BANCO.draft = {k: t.dataset.bq, v: t.value}; else bancoSet(t.dataset.bq, t.value, true); return; }
  if (t.dataset && (t.dataset.gq || t.dataset.sq)) {
    if (kind !== 'input') return;
    const o = sheetOf(t); if (!o) return;
    if (o.isSearch) { CERCA.q = t.value; CERCA.n = PAG; } else o.q = t.value;
    const sel = [t.selectionStart, t.selectionEnd], id = t.id;
    clearTimeout(o.qt);
    o.qt = setTimeout(() => { if (!stack.includes(o)) return; paintSheet(o); const i = document.getElementById(id); if (i) { i.focus({preventScroll: true}); try { i.setSelectionRange(sel[0], sel[1]); } catch { /* nessuna selezione */ } } }, 120);
    return;
  }
  if (t.type === 'file') { if (kind === 'change') onFile(t); return; }
  const k = t.dataset?.k; if (!k) return;
  const o = sheetOf(t); if (!o || !o.st) return;
  const isText = t.tagName === 'TEXTAREA' || (t.tagName === 'INPUT' && !['checkbox', 'radio', 'date'].includes(t.type));
  if ((kind === 'input') !== isText) return;
  setPath(o.st, k, t.type === 'checkbox' ? t.checked : t.value);
  o.dirty = true;
  if (t.type === 'date') dchips(o.el, k, t.value);
  o.onField?.(k, o, kind, t);
}
function onFile(t) {
  const files = [...(t.files || [])]; t.value = '';
  if (!files.length) return;
  if (t.dataset.file === 'import') { if (guard()) importBackup(files[0]); }
  else if (t.dataset.file === 'att') { const o = sheetOf(t); if (o) uploadAtt(o, files); }
  else if (t.dataset.file === 'fe') { const o = sheetOf(t); if (o) feAddFiles(o, files); }
  else if (t.dataset.file === 'etichetta') { const o = sheetOf(t); if (o) claudeLeggi(o, {...t.dataset}, files); }
  else if (t.dataset.file === 'etichetta-art') { const o = sheetOf(t); if (o) claudeLeggiArt(o, files); }
  else if (t.dataset.file === 'chiusura') { const o = sheetOf(t); if (o) pnLeggiChiusura(o, files); }
  else if (t.dataset.file === 'dh') { const o = sheetOf(t); if (o) dhAggiungiFile(o, files); }
  else if (t.dataset.file === 'haccp') hcImporta(files[0]);
}
async function saveCfg(f) {
  if (!guard()) return;
  const fd = new FormData(f), prev = S.data.impostazioni.get('generale'), c = cfg();
  const txt = (k, max, cur) => fd.has(k) ? String(fd.get(k) || '').trim().slice(0, max) : cur;
  const nome = txt('nome', 80, c.nome), indirizzo = txt('indirizzo', 140, c.indirizzo), piva = txt('piva', 20, c.piva);
  const ragione = txt('ragione', 120, c.ragione), referente = txt('referente', 80, c.referente), telefono = txt('telefono', 30, c.telefono), email = txt('email', 120, c.email).toLowerCase();
  if (!anaTelOk(telefono)) { toast('Il telefono del bar ha solo cifre, spazi e +.', true); return; }
  if (!anaEmailOk(email)) { toast('L’email del bar non sembra giusta.', true); return; }
  // ogni sezione delle Impostazioni salva i suoi campi: quelli che non ci sono restano come sono
  const num = (k, cur) => fd.has(k) ? pnum(fd.get(k)) : cur;
  const g = fd.has('giorniAvviso') ? Math.round(pnum(fd.get('giorniAvviso'))) : c.giorniAvviso, iva = num('iva', c.iva), sr = num('sogliaRincaro', c.sogliaRincaro);
  if (!(g >= 0 && g <= 60)) { toast('Avviso scadenze: scrivi un numero di giorni da 0 a 60.', true); return; }
  if (!(iva >= 0 && iva <= 50)) { toast('Percentuale IVA non valida.', true); return; }
  if (!(sr >= 0 && sr <= 100)) { toast('Soglia dei rincari: scrivi una percentuale da 0 a 100.', true); return; }
  const reg = prev?.registrato || (nome && !countSample() ? Date.now() : null);
  const ven = fd.has('vendite') ? fd.get('vendite') !== 'scadenze' : c.vendite;
  // codice dei lotti: «Parti da» conta solo con anno e progressivo; con l'anno vale per quest'anno
  let lotti = c.lotti;
  if (f.elements.lotNumero) {
    const lc = lotDalForm(f), conta = contaLotti(lc), pdTxt = String(fd.get('lotPartiDa') ?? '').trim(), pd = pdTxt === '' ? 1 : pnum(pdTxt);
    if (conta && !(Number.isInteger(pd) && pd >= 1 && pd <= 999999)) { toast('Parti da: scrivi un numero intero da 1 a 999999.', true); return; }
    lotti = {...lc, partiDa: conta ? pd : 1, partiDaAnno: lc.numero === 'anno' ? today().slice(0, 4) : ''};
  }
  const lotNuovi = JSON.stringify(lotCfg(lotti)) !== JSON.stringify(c.lotti);
  if (!(await put('impostazioni', 'generale', {...(prev ? strip(prev) : {}), nome, indirizzo, piva, ragione, referente, telefono, email, giorniAvviso: g, iva, sogliaRincaro: sr, scaricoVendite: ven, lotti, ...(reg ? {registrato: reg} : {})}))) return;
  const x = lotRicEsempio();
  toast(ven !== c.vendite ? (ven ? 'Impostazioni salvate: il Banco è di nuovo acceso.' : 'Impostazioni salvate: il Banco è spento, dei prodotti si seguono solo le scadenze.')
    : lotNuovi ? `Impostazioni salvate: il prossimo lotto sarà ${lotCode(x.r, today(), lotCfg(lotti))}` : 'Impostazioni salvate');
}
function wire() {
  swipeRighe();
  document.addEventListener('visibilitychange', () => { if (document.hidden) vcSpegni(); });   // a mani libere solo con l'app davanti
  document.addEventListener('click', onClick);
  document.addEventListener('contextmenu', e => {   // col mouse, il tasto destro su una riga apre il suo menu
    const r = e.target.closest?.('.row.az'); if (!r || S.ro || e.pointerType === 'touch') return;
    e.preventDefault(); apriAzioni(r.dataset.az, r.dataset.id);
  });
  document.addEventListener('input', e => onFieldEvent(e, 'input'));
  document.addEventListener('change', e => onFieldEvent(e, 'change'));
  document.addEventListener('submit', e => { e.preventDefault(); if (e.target.id === 'cfgForm') saveCfg(e.target); });
  document.addEventListener('input', e => { if (e.target.id === 'ass-q') assAltezza(e.target); });
  document.addEventListener('keydown', e => {
    if (e.key === 'Enter' && !e.shiftKey && !e.isComposing && document.activeElement?.id === 'ass-q') { e.preventDefault(); assInvia(); return; }   // Invio manda, Maiuscolo+Invio va a capo
    if (e.key === 'Escape' && stack.length) { e.preventDefault(); requestClose(); return; }
    if (e.key === 'Enter' && bancoEnter(e)) return;
    if (e.key === 'Enter' && document.activeElement?.id === 'q-globale') { e.preventDefault(); document.activeElement.blur(); return; }
    const typing = /^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement?.tagName || '');
    if (((e.key === '/' && !typing) || ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k')) && !stack.length) { e.preventDefault(); sheetSearch(); return; }
    if (document.activeElement?.id === 'labels' && (e.key === 'ArrowRight' || e.key === 'ArrowLeft')) { e.preventDefault(); scrollLabels(e.key === 'ArrowRight' ? 1 : -1); }
  });
  window.addEventListener('hashchange', goRoute);
  // toccare la sezione in cui sei già riporta in cima, come nelle app del telefono
  $('#tabs').addEventListener('click', e => {
    const a = e.target.closest('a[data-tab]');
    if (!a || a.getAttribute('href') !== '#' + route()) return;
    e.preventDefault(); window.scrollTo({top: 0, behavior: calm() ? 'auto' : 'smooth'});
  });
  const tb = $('#topbar'); let ticking = false;
  window.addEventListener('scroll', () => { if (ticking) return; ticking = true; requestAnimationFrame(() => { tb.classList.toggle('scrolled', window.scrollY > 36); ticking = false; }); }, {passive: true});
}

/* cambio di pagina: ogni sezione ricorda dove eri arrivato, e la pagina nuova entra con una dissolvenza breve */
const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
const scrollMem = {};
let curRoute = null;
function goRoute() {
  if (/^#collega=/.test(location.hash)) {   // il link di «Collega un altro dispositivo» aperto con l'app già aperta
    const h = location.hash;
    try { history.replaceState(null, '', location.pathname + location.search + (curRoute ? '#' + curRoute : '')); } catch { /* cronologia non disponibile */ }
    collegaArrivo(h);
    return;
  }
  const prev = curRoute ?? route(), next = route();
  if (prev !== next) sincroFresco();   // cambiando pagina, le ultime modifiche degli altri dispositivi
  bancoRicorda();
  if (prev !== next) scrollMem[prev] = window.scrollY;
  while (stack.length) closeSheet();
  let done = false;
  const apply = () => { if (done) return; done = true; curRoute = next; paint(); window.scrollTo(0, prev === next ? 0 : scrollMem[next] || 0); };
  if (!document.startViewTransition || calm() || prev === next || document.visibilityState !== 'visible') { apply(); return; }
  // se il passaggio animato non parte (scheda in secondo piano, browser occupato) la pagina cambia lo stesso
  const vt = document.startViewTransition(apply);
  vt.updateCallbackDone.catch(apply); vt.ready.catch(() => {}); vt.finished.catch(() => {});
  setTimeout(apply, 400);
}

/* ---------- avvio ---------- */
function subscribe() {
  const timer = setTimeout(() => { if (S.fresh.size < COLS.length) { S.slow = true; bump(); } }, 10000);
  for (const c of COLS) {
    S.db.collection(c).onSnapshot(snap => {
      const m = new Map();
      for (const d of snap.docs) { const v = d.data(); if (v && typeof v === 'object') m.set(d.id, {...v, id: d.id}); }
      S.data[c] = m; S.got.add(c);
      if (!snap.metadata?.fromCache) S.fresh.add(c);
      if (S.fresh.size === COLS.length) { clearTimeout(timer); S.slow = false; }
      bump();
    }, err => {
      S.got.add(c); S.fresh.add(c);
      if (err?.code === 'revoked') { S.ro = true; document.body.classList.add('ro'); }
      if (!S.errShown) { S.errShown = true; toast('Una parte dei dati non è raggiungibile in questo momento. Ricarica la pagina più tardi.', true); }
      bump();
    });
  }
}
/* chi lascia l'app sul Banco (il telefono o il tablet della cassa) la ritrova lì quando la riapre */
const bancoRicorda = () => lsSet('bf-banco', route() === 'banco' ? '1' : '');
async function init() {
  // aperto con il QR o il link di «Collega un altro dispositivo»: la chiave esce subito dall'indirizzo e dalla cronologia
  const collega = /^#collega=/.test(location.hash) ? location.hash : '';
  if (collega) { try { history.replaceState(null, '', location.pathname + location.search); } catch { /* cronologia non disponibile */ } }
  if (!location.hash && lsGet('bf-banco') === '1') { try { history.replaceState(history.state, '', '#banco'); } catch { /* cronologia non disponibile */ } }
  applicaTema(temaScelto());
  wire(); paint(); curRoute = route(); bancoRicorda();
  const w = window.claude;
  if (!w || typeof w.use !== 'function') {
    S.db = await apriArchivio('barista-flow-v1'); S.mode = 'local'; document.body.classList.remove('nodl');
    if (ARCHIVIO.tipo === 'errore') S.ro = true;   // l'archivio non si è aperto: niente dati inseriti che andrebbero persi
  }
  else {
    const get = n => Promise.resolve().then(() => w.use(n)).catch(() => null);
    const [db, user] = await Promise.all([get('db'), get('user')]);
    S.user = user;
    if (db) { S.db = db; S.mode = 'cloud'; } else { S.db = localDB(null); S.mode = 'temp'; }
    if (user && db) { try { if ((await user.can('data.write')) === false) S.ro = true; } catch { /* nessuna informazione */ } }
    get('downloads').then(d => { S.downloads = d; document.body.classList.toggle('nodl', !d); bump(); });
    get('assets').then(a => { S.assets = a; bump(); });
  }
  document.body.classList.toggle('ro', S.ro);
  setupPWA();
  subscribe();
  paint();
  if (S.mode === 'local' && ARCHIVIO.tipo !== 'errore') { postaBoot(); servBoot(); sincroBoot(); setTimeout(archivioProtetto, 1500); setTimeout(dhPulisciFile, 20000); }
  if (voceCfg().voce) nvControlla().then(() => bump()).catch(() => {});   // la voce neurale scelta è ancora sul dispositivo?
  if (collega) { let n = 0; const t = setInterval(() => { if (allLoaded() || ++n > 40) { clearInterval(t); collegaArrivo(collega); } }, 150); }
  // tocco su una notifica con l'app già aperta: il service worker dice quale pagina mostrare
  navigator.serviceWorker?.addEventListener('message', e => { if (e.data?.tipo === 'apri' && /^#[a-z-]*$/.test(e.data.hash || '')) location.hash = e.data.hash; });
}
init();
