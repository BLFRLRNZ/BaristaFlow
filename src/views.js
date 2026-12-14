/* ---------- disegno della pagina ---------- */
let raf = 0;
function bump() { S.ver++; schedule(); notifSoon(); }
function schedule() { if (!raf) raf = requestAnimationFrame(() => { raf = 0; paint(); }); }
function paint() { servApplica(true); renderChrome(); renderMain(); refreshSheets(); cercaAggiorna(); }   // prima, se l'attivazione serve o non serve più
const VIEWS = {oggi: vOggi, banco: vBanco, produzione: vProduzione, schede: vSchede, magazzino: vMagazzino, acquisti: vAcquisti, prezzi: vPrezzi, fornitori: vFornitori, primanota: vPrimanota, impostazioni: vImpostazioni, haccp: vHaccp, dochaccp: vDocHaccp};
const TITOLI = {oggi: 'Oggi', banco: 'Banco', produzione: 'Produzione', schede: 'Schede tecniche', magazzino: 'Magazzino', acquisti: 'Acquisti', prezzi: "Prezzi d'acquisto", fornitori: 'Fornitori', primanota: 'Prima nota', impostazioni: 'Impostazioni', haccp: 'Registro HACCP', dochaccp: 'Documenti HACCP'};
const TAB = {schede: 'produzione', prezzi: 'acquisti', fornitori: 'acquisti', dochaccp: 'haccp'};
const route = () => { const h = location.hash.slice(1).split('/')[0]; return VIEWS[h] ? h : 'oggi'; };
/* le sezioni delle Impostazioni: #impostazioni è l'indice, #impostazioni/servizio una sezione */
const SEZ_SET = {
  bar: ['Il tuo bar', IC.shop], lotti: ['Codice dei lotti', IC.tag], haccp: ['Registro HACCP', IC.reg], dispositivi: ['Dispositivi del bar', IC.disp],
  servizio: ['Servizio e collegamenti', IC.link], dati: ['Dati e backup', IC.db], voce: ['Voce dell’assistente', IC.voce], aspetto: ['Aspetto', IC.tema]};
const setSez = () => { const m = /^#impostazioni\/([a-z]+)$/.exec(location.hash); return m && SEZ_SET[m[1]] ? m[1] : ''; };

function renderChrome() {
  // il registro HACCP ha la sua sezione quando è attivo; spento, si apre da Impostazioni
  const r = route(), hc = hcOn(), tab = (r === 'haccp' || r === 'dochaccp') && !hc ? 'impostazioni' : TAB[r] || r;   // senza registro, registro e documenti si aprono da Impostazioni
  $$('#tabs a').forEach(a => a.dataset.tab === tab ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current'));
  $('#tabs a[data-tab=acquisti]').classList.toggle('cur-m', r === 'primanota');   // sul telefono la Prima nota sta dentro Acquisti
  $('#tabs a[data-tab=banco]').hidden = !vendite();
  $('#tabs a[data-tab=haccp]').hidden = !hc; $('#tabs').classList.toggle('t5', hc);   // cinque sezioni: sul telefono il + si stacca dalla barra
  const cl = $('#cfgLink'); if (tab === 'impostazioni') cl.setAttribute('aria-current', 'page'); else cl.removeAttribute('aria-current');
  // in alto il nome del bar e, sotto, la partita IVA (o l'indirizzo); finché il bar non ha un nome, Barista Flow
  const c = cfg(), nome = String(c.nome || '').trim(), sotto = !nome ? 'Banco e laboratorio' : c.piva ? `P.IVA ${c.piva}` : String(c.indirizzo || '').trim() || 'Barista Flow';
  for (const [n, s] of [['#bizName', '#bizSub'], ['#bizName2', '#bizSub2']]) { $(n).textContent = nome || 'Barista Flow'; $(s).textContent = sotto; }
  $('#assBtn').hidden = !assOn();
  $('#tbTitle').textContent = r === 'impostazioni' && setSez() ? SEZ_SET[setSez()][0] : TITOLI[r];
  const sy = $('#sync'); let t = '', w = false;
  if (S.mode === 'local') {
    if (ARCHIVIO.tipo === 'errore' || ARCHIVIO.tipo === 'bloccato') { t = 'Non salva'; w = true; }
    else if (S.roServizio) { t = daAttivare() ? 'Da attivare' : 'Sola lettura'; w = true; }   // abbonamento sospeso o servizio da attivare: si vede da ogni pagina
    else if (ARCHIVIO.pieno) { t = 'Spazio finito'; w = true; }
    else if (sincroOn()) { if (SINC.busy) t = 'Sincronizzo…'; else if (sincCfg().errore) { t = 'Non sincronizzato'; w = true; } else t = sincCfg().ultima ? 'Sincronizzato' : 'Da sincronizzare'; }
    else t = 'Sul dispositivo';
  }
  else if (S.mode === 'temp') { t = 'Prova: non salva'; w = true; }
  else if (S.mode === 'cloud') {
    if (S.ro) t = 'Sola lettura';
    else if (S.slow) { t = 'Connessione lenta'; w = true; }
    else if (S.fresh.size < COLS.length) t = 'Aggiorno…';
  }
  const demo = S.mode !== 'loading' && countSample() > 0;
  $('#demoPill').hidden = !demo;
  sy.textContent = demo && !w ? '' : t; sy.classList.toggle('warn', w);
}
function renderMain() {
  const main = $('#main');
  const ae = document.activeElement;
  const fid = ae && main.contains(ae) && ae.id ? ae.id : null;
  const sel = fid && typeof ae.selectionStart === 'number' ? [ae.selectionStart, ae.selectionEnd] : null;
  const html = (S.mode === 'loading' || (S.got.size < COLS.length && !S.slow))
    ? `<div class="skel" role="status" aria-label="Carico i dati"><div class="sk" style="height:22px;width:40%"></div><div class="sk" style="height:42px;width:65%"></div><div class="tiles"><div class="sk" style="height:118px"></div><div class="sk" style="height:118px"></div><div class="sk" style="height:118px"></div><div class="sk" style="height:118px"></div></div><div class="sk" style="height:66px"></div><div class="sk" style="height:66px"></div><div class="sk" style="height:66px"></div></div>${ARCHIVIO.aspetta && S.mode === 'loading' ? '<p class="hint" id="archivio-aspetta">Aspetto che si chiuda Barista Flow aperto in un’altra scheda o finestra. Se resta così, chiudi l’app e riaprila.</p>' : ''}`
    : VIEWS[route()]();
  if (main._h === html) return;
  main.innerHTML = html; main._h = html;
  if (fid) { const el = document.getElementById(fid); if (el) { el.focus({preventScroll: true}); if (sel && el.setSelectionRange) { try { el.setSelectionRange(sel[0], sel[1]); } catch { /* campo senza selezione */ } } } }
}

/* ---------- componenti ---------- */
const empty = (t, ic = IC.info) => `<div class="empty"><span class="ei">${ic}</span><span>${esc(t)}</span></div>`;
const search = (k, ph) => `<label class="srch">${IC.search}<input type="search" id="q-${k}" data-q="${k}" value="${esc(UI.q[k])}" placeholder="${esc(ph)}" aria-label="${esc(ph)}" autocomplete="off"></label>`;
const seg = (k, opts) => `<div class="seg" role="group">${opts.map(([v, t]) => `<button type="button" data-act="seg" data-k="${k}" data-v="${esc(v)}" aria-pressed="${UI[k] === v}">${esc(t)}</button>`).join('')}</div>`;
const navSeg = (cur, opts) => `<div class="seg" role="group">${opts.map(([v, t]) => `<button type="button" data-act="nav" data-to="${v}" aria-pressed="${cur === v}">${esc(t)}</button>`).join('')}</div>`;
const algChips = (al, tr) => `<div class="chips">${al.length ? al.map(a => `<span class="chip al">${esc(ALGN[a])}</span>`).join('') : '<span class="chip">Nessuno dei 14 allergeni</span>'}${(tr || []).map(a => `<span class="chip">Tracce: ${esc(ALGN[a].toLowerCase())}</span>`).join('')}</div>`;
/* i riquadri di «Oggi» filtrano l'elenco delle cose da fare; toccati di nuovo lo riaprono tutto */
const tile = (cls, n, label, f, ic) => `<button type="button" class="tile ${n ? cls : ''}" id="tile-${f}" data-act="todo-f" data-f="${f}" aria-pressed="${UI.todoF === f}" aria-controls="todo"><span class="ti">${ic}</span><b>${n}</b><span>${esc(label)}</span></button>`;
/* elenchi che crescono col tempo (documenti, lotti esauriti): si disegnano i primi, gli altri a gruppi su richiesta;
   la ricerca guarda sempre in tutti. Un'altra ricerca o un altro filtro ripartono dal primo gruppo */
const PAG = 40;
function pagina(k, items, sig) { if (UI.pag[k]?.sig !== sig) UI.pag[k] = {sig, n: PAG}; return items.slice(0, UI.pag[k].n); }
function altri(k, items, cosa, ic, hint = '') {
  const rest = items.length - UI.pag[k].n; if (rest <= 0) return '';
  return `<button type="button" class="row" id="${k}-altri" data-act="altri" data-k="${k}">${av(ic)}<span class="m"><b>Mostra altri ${Math.min(rest, PAG)} ${cosa}</b><span>${rest === 1 ? 'Ne resta 1 più vecchio' : `Ne restano ${rest} più vecchi`}${hint}</span></span></button>`;
}
/* periodo (dal… al…) della ricerca: basta anche una data sola, «dal» fino a oggi o tutto «fino al» */
const perTxt = x => x.da && x.a ? (x.da === x.a ? `il ${fmtD(x.da)}` : `dal ${fmtD(x.da)} al ${fmtD(x.a)}`) : x.da ? `dal ${fmtD(x.da)}` : `fino al ${fmtD(x.a)}`;
const perShort = x => x.da && x.a ? (x.da === x.a ? fmtDs(x.da) : `${fmtDs(x.da)} – ${fmtDs(x.a)}`) : x.da ? `Dal ${fmtDs(x.da)}` : `Fino al ${fmtDs(x.a)}`;
/* il foglio del periodo, sopra la ricerca: due date e alcune scelte rapide (che si applicano subito) */
function sheetPeriodo() {
  const x = cercaPer() || {da: '', a: ''}, st = {da: x.da, a: x.a}, t = today();
  const pm1 = addDays(t.slice(0, 8) + '01', -1), pm0 = pm1.slice(0, 8) + '01';
  const rapide = [['Ultimi 7 giorni', addDays(t, -6), t], ['Questo mese', t.slice(0, 8) + '01', t], ['Mese scorso', pm0, pm1], ['Quest’anno', t.slice(0, 4) + '-01-01', t]];
  openSheet({small: true, st, isPeriodo: true, title: 'Periodo',
    body: () => `<div class="g2"><label class="fld"><span>Dal</span><input type="date" id="per-da" data-k="da" value="${esc(st.da)}"></label><label class="fld"><span>Al</span><input type="date" id="per-a" data-k="a" value="${esc(st.a)}"></label></div>
      <p class="hint" style="margin:-6px 0 14px">Conta la data di produzione dei lotti e la data dei documenti d’acquisto. Basta anche una data sola: «dal» fino a oggi, oppure tutto «fino al».</p>
      <div class="fld"><span>Scelte rapide</span><div class="dchips">${rapide.map(([l, da, a]) => `<button type="button" class="dchip" data-act="per-rapido" data-da="${da}" data-a="${a}" aria-pressed="${x.da === da && x.a === a}">${esc(l)}</button>`).join('')}</div></div>
      <p class="err" id="ferr" role="alert"></p>`,
    foot: () => `${cercaPer() ? '<button type="button" class="btn" data-act="per-togli">Togli il periodo</button>' : '<button type="button" class="btn" data-act="close">Annulla</button>'}<button type="button" class="btn pri" data-act="save">Mostra</button>`,
    onSave: o => {
      if ((st.da && !validIso(st.da)) || (st.a && !validIso(st.a))) return ferr(o, 'Data non valida.');
      perImposta(st.da, st.a);
    }});
}
/* applica il periodo alla ricerca; chi cerca i lotti di un periodo li vuole tutti, anche quelli finiti */
function perImposta(da, a) {
  if (da && a && da > a) [da, a] = [a, da];
  if (top()?.isPeriodo) closeSheet();
  cercaImposta({per: da || a ? {da: da || '', a: a || ''} : null});
}
const av = (content, tone = '') => `<span class="av ${tone}" aria-hidden="true">${content}</span>`;
const catIc = c => c === 'rivendita' ? IC.bottle : c === 'imballaggio' ? IC.bag : IC.wheat;
const sigOf = l => esc(String(l.item?.sigla || autoSigla(l.item?.nome || l.p?.ricettaNome)).slice(0, 4));
const initials = s => esc(String(s || '?').replace(/[^\p{L}\p{N} ]/gu, '').split(/\s+/).filter(Boolean).slice(0, 2).map(w => w[0]).join('').toUpperCase() || '?');
/* quiet: con i dati di esempio si tacciono gli avvisi che riguardano i dati veri */
function modeNote(quiet) {
  if (S.mode === 'temp') return `<p class="note warn">${IC.alert}<span>In questa vista l'archivio non è disponibile: puoi provare l'app, ma quello che inserisci non viene salvato. Aprila da claude.ai con l'accesso effettuato.</span></p>`;
  if (S.mode === 'local') {
    if (ARCHIVIO.tipo === 'errore') return archivioErrore();
    if (ARCHIVIO.tipo === 'bloccato') return archivioBloccato();
    if (ARCHIVIO.pieno) return archivioPieno();
    if (quiet) return '';
    const rs = safariNota();
    return rs ? `<p class="note warn" id="nota-safari">${IC.alert}<span>${rs}</span></p>`
      : `<p class="note">${IC.info}<span>I dati sono salvati su questo dispositivo. Esporta un backup ogni tanto da Impostazioni.</span></p>`;
  }
  if (S.slow) return `<p class="note warn">${IC.alert}<span>I dati non sono ancora tutti arrivati: quello che vedi potrebbe non essere aggiornato. La pagina si aggiorna da sola.</span></p>`;
  return '';
}
function labelCard(l) {
  const s = st(l), p = l.p, u = lotUnit(l);
  return `<button type="button" class="lab ${s.c}" data-act="open-lotto" data-id="${esc(l.key)}">
    <span class="lab-top"><span>${esc(s.t)}</span>${IC.clock}</span>
    <span class="lab-body"><span class="lab-name">${esc(lotName(l))}</span><span class="lab-lot">${esc(p.lotto)}</span>
    <span class="lab-grid"><span><small>Prodotto</small><b>${fmtDs(p.data)}</b></span><span><small>${p.tipoScadenza === 'entro' ? 'Scade' : 'Pref. entro'}</small><b>${fmtDs(l.scad)}</b></span><span><small>${l.vetrina ? 'Prodotti' : 'Residuo'}</small><b>${fmtQ(l.vetrina ? l.qta : l.res, u)}</b></span></span></span></button>`;
}
/* una riga con le sue azioni: ⋮ a sinistra apre il menu (Modifica, Archivia, Elimina…); sul telefono la riga
   trascinata a sinistra mostra Modifica ed Elimina. In sola lettura resta una riga semplice. */
function rigaAz(k, id, act, inner, nome) {
  if (S.ro) return `<button type="button" class="row" data-act="${act}" data-id="${esc(id)}">${inner}</button>`;
  return `<div class="row az" data-az="${k}" data-id="${esc(id)}"><span class="az-fronte"><button type="button" class="az-piu" data-act="azioni" data-k="${k}" data-id="${esc(id)}" aria-label="Azioni per ${esc(nome)}" title="Azioni">${IC.dots}</button><button type="button" class="row-main" data-act="${act}" data-id="${esc(id)}">${inner}</button></span></div>`;
}
/* l'anello di Oggi: quanto manca (scadenze) o quanto resta (scorte), con il numero dentro */
const anello = (p, txt, cls = '') => `<span class="ring${cls ? ' ' + cls : ''}" aria-hidden="true"><svg viewBox="0 0 44 44"><circle class="tr" cx="22" cy="22" r="18"/>${p > 0.005 ? `<circle class="pg" cx="22" cy="22" r="18" pathLength="100" stroke-dasharray="${(Math.min(1, p) * 100).toFixed(1)} 100" transform="rotate(-90 22 22)"/>` : ''}</svg>${esc(txt)}</span>`;
/* la scadenza: pieno e rosso il giorno che scade, poi si svuota con i giorni che restano sul preavviso */
function anelloScad(l) {
  const g = daysBetween(today(), l.scad), w = Math.max(1, cfg().giorniAvviso);
  return g <= 0 ? anello(1, 'oggi', 'red') : anello(Math.max(.12, 1 - g / (w + 1)), `${g} g`);
}
function lotInner(l, ring) {
  const s = st(l);
  const sub = l.kind === 'prod' ? `Lotto ${l.p.lotto} · prodotto il ${fmtD(l.data)}` : `${l.lottoF ? 'Lotto ' + l.lottoF + ' · ' : ''}${docName(l.doc)}`;
  return `${ring ? anelloScad(l) : av(l.kind === 'prod' ? sigOf(l) : catIc(l.item?.categoria), s.c)}<span class="m"><b>${esc(lotName(l))}</b><span>${esc(sub)}</span><span class="mc"><span class="chip ${s.c}">${esc(s.t)}</span></span></span>
    <span class="s"><span class="q">${fmtQ(l.vetrina || l.fuori ? l.qta : l.res, lotUnit(l))}</span>${l.vetrina ? '<small class="muted">prodotti</small>' : l.fuori ? '<small class="muted">comprati</small>' : ''}</span>`;
}
function lotRow(l, action, ring) {
  const act = l.kind === 'prod' ? 'open-lotto' : 'open-acq';
  if (action && !S.ro) return `<div class="row has-act"><button type="button" class="row-main" data-act="${act}" data-id="${esc(l.key)}">${lotInner(l, ring)}</button>${action}</div>`;
  return `<button type="button" class="row" data-act="${act}" data-id="${esc(l.key)}">${lotInner(l, ring)}</button>`;
}
function prodRow(l) {
  const s = st(l), u = lotUnit(l);
  return rigaAz('prod', l.key, 'open-lotto', `${av(sigOf(l), s.c)}
    <span class="m"><b>${esc(lotName(l))}</b><span>${esc(l.p.lotto)} · ${fmtD(l.data)}${l.p.operatore ? ' · ' + esc(l.p.operatore) : ''}</span><span class="mc"><span class="chip ${s.c}">${esc(s.t)}</span></span></span>
    <span class="s"><span class="q">${fmtQ(l.vetrina ? l.qta : l.res, u)}</span><small class="muted">${l.vetrina ? 'prodotti' : 'su ' + fmtQ(l.qta, u)}</small></span>`, `${lotName(l)}, lotto ${l.p.lotto}`);
}
function underRow(a) {
  const s = artStock(a.id);
  const p = +a.scortaMin > 0 ? Math.max(0, s.usable) / +a.scortaMin : 0;
  const inner = `${anello(p, `${Math.min(99, Math.round(p * 100))}%`)}<span class="m"><b>${esc(a.nome)}</b><span>Ne hai ${fmtQ(s.usable, a.unita)}, scorta minima ${fmtQ(+a.scortaMin, a.unita)}${a.fornitoreId && fornName(a.fornitoreId) ? ' · ' + esc(fornName(a.fornitoreId)) : ''}</span><span class="mc"><span class="chip amb">Sotto scorta</span></span></span>`;
  if (S.ro) return `<button type="button" class="row" data-act="open-art" data-id="${esc(a.id)}">${inner}</button>`;
  return `<div class="row has-act"><button type="button" class="row-main" data-act="open-art" data-id="${esc(a.id)}">${inner}</button><button type="button" class="btn sm w" data-act="riordina" data-id="${esc(a.id)}">Riordina</button></div>`;
}
function spark(s) {
  if (!s || s.length < 2) return '';
  const W = 72, H = 26, ps = s.map(x => x.p), lo = Math.min(...ps), hi = Math.max(...ps);
  const t0 = parseIso(s[0].date).getTime(), t1 = parseIso(s[s.length - 1].date).getTime();
  const X = x => t1 > t0 ? 4 + (parseIso(x.date).getTime() - t0) / (t1 - t0) * (W - 8) : W / 2;
  const Y = v => hi > lo ? 4 + (1 - (v - lo) / (hi - lo)) * (H - 8) : H / 2;
  const l = s[s.length - 1];
  return `<svg class="spark" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" aria-hidden="true"><polyline points="${s.map(x => `${X(x).toFixed(1)},${Y(x.p).toFixed(1)}`).join(' ')}"/><circle cx="${X(l).toFixed(1)}" cy="${Y(l.p).toFixed(1)}" r="3.5"/></svg>`;
}
const dcls = x => x == null || !isFinite(x) || Math.abs(x) < 0.005 ? '' : x > 0 ? 'up' : 'down';
const arw = up => `<span class="arw" aria-hidden="true">${up ? '▲' : '▼'}</span>`;
const delta = (x, label) => (x == null || !isFinite(x)) ? '' : `<span class="chip ${dcls(x)}"><span>${Math.abs(x) < 0.005 ? 'Stabile' : `${arw(x > 0)} ${pct(x)}`}${label ? ' ' + esc(label) : ''}</span></span>`;

/* ---------- Oggi ---------- */
const EUR0 = v => (v == null || !isFinite(v)) ? '—' : new Intl.NumberFormat('it-IT', {style: 'currency', currency: 'EUR', maximumFractionDigits: 0}).format(Math.abs(v) < 0.5 ? 0 : v);
/* la merce acquistata giorno per giorno: fatture, DDT e scontrini dei fornitori (IVA esclusa, come le righe);
   non contano gli ordini, l'inventario iniziale e i documenti solo per lo storico dei prezzi */
function acquistiGiorni() {
  const G = new Map();
  for (const d of S.data.documenti.values()) if (validIso(d.data) && !docSenzaMerce(d) && d.tipo !== 'inventario') G.set(d.data, (G.get(d.data) || 0) + docTot(d));
  return G;
}
function grafMese() {
  const t = today(), y = +t.slice(0, 4), m = +t.slice(5, 7), g = +t.slice(8, 10), pm = m === 1 ? 12 : m - 1, py = m === 1 ? y - 1 : y;
  const giorni = (yy, mm) => new Date(Date.UTC(yy, mm, 0)).getUTCDate(), G = acquistiGiorni();
  const cum = (yy, mm, n) => { let v = 0; return Array.from({length: n}, (_, i) => (v += G.get(`${yy}-${String(mm).padStart(2, '0')}-${String(i + 1).padStart(2, '0')}`) || 0)); };
  const cur = cum(y, m, g), prev = cum(py, pm, giorni(py, pm));
  return {cur, prev, tot: cur[g - 1], allo: prev[Math.min(g, prev.length) - 1], mese: MESI[m - 1], meseP: MESI[pm - 1], n: giorni(y, m)};
}
/* in cima a Oggi: quanto si è speso in merce nel mese, con la linea di oggi sopra quella tratteggiata del mese prima */
function heroOggi() {
  const x = grafMese(), vuoto = ![...x.cur, ...x.prev].some(v => Math.abs(v) > 0.5);
  const testa = `<span class="hero-l">Merce acquistata a ${x.mese}</span><b class="hero-v">${EUR0(x.tot)}</b>`;
  if (vuoto) return `<section class="hero" id="hero">${testa}<span class="hero-c">Qui vedi, giorno per giorno, quanto spendi in merce con fatture, DDT e scontrini dei fornitori, IVA esclusa.</span></section>`;
  const W = 350, step = W / (Math.max(x.n, x.prev.length) - 1), mx = Math.max(1, ...x.cur, ...x.prev);
  const Y = v => (60 - Math.max(0, v) / mx * 52.5).toFixed(2), X = i => (i * step).toFixed(2);
  const linea = a => a.map((v, i) => `${i ? 'L' : 'M'}${X(i)} ${Y(v)}`).join(' ');
  const k = x.cur.length - 1, pc = k * step / W * 100;
  return `<section class="hero" id="hero">${testa}<span class="hero-c"><i aria-hidden="true"></i>${cap(x.meseP)}, allo stesso giorno: ${EUR0(x.allo)}</span>
    <div class="hero-g"><svg viewBox="0 0 350 62" role="img" aria-label="Acquisti di ${x.mese} giorno per giorno, con la linea di ${x.meseP}"><defs><linearGradient id="area-mese" x1="0" y1="0" x2="0" y2="1"><stop offset="0" style="stop-color:var(--acc);stop-opacity:.34"/><stop offset="1" style="stop-color:var(--acc);stop-opacity:0"/></linearGradient></defs>
      <path class="hg-base" d="M0 60.5H350"/><path class="hg-prima" d="${linea(x.prev)}"/>
      ${k ? `<path class="hg-area" d="${linea(x.cur)} L${X(k)} 60 L0 60Z"/><path class="hg-ora" d="${linea(x.cur)}"/>` : ''}
      <circle class="hg-alone" cx="${X(k)}" cy="${Y(x.tot)}" r="9"/><circle class="hg-punto" cx="${X(k)}" cy="${Y(x.tot)}" r="4"/></svg>
      <div class="hero-x">${pc > 13 ? `<span style="left:0">1 ${x.mese.slice(0, 3)}</span>` : ''}<span class="oggi" style="left:${pc.toFixed(1)}%;transform:translateX(-${pc < 5 ? 0 : pc > 95 ? 100 : 50}%)">oggi</span>${pc < 82 ? '<span style="right:0">fine mese</span>' : ''}</div></div></section>`;
}
/* i quattro tasti rotondi: quello che si registra tutti i giorni */
const qbtn = (go, ic, t, pri) => `<button type="button" class="qbtn${pri ? ' pri' : ''}" data-act="qgo" data-go="${go}"><span aria-hidden="true">${ic}</span>${t}</button>`;
function rincariRecenti() {
  const t = today(), soglia = cfg().sogliaRincaro / 100, d30 = addDays(t, -30);
  return [...drv().prices.entries()].map(([id, s]) => {
    const a = S.data.articoli.get(id); if (!a || a.archiviato || s.length < 2) return null;
    const l = s[s.length - 1], pv = s[s.length - 2], ch = pv.p > 0 ? (l.p - pv.p) / pv.p : 0;
    return l.date >= d30 && ch > 0.0001 && ch >= soglia ? {a, l, pv, ch} : null;
  }).filter(Boolean).sort((x, y) => y.ch - x.ch);
}
function vBenvenuto() {
  return `<section id="v-oggi"><div class="welcome"><span class="logo" aria-hidden="true">${LOGO}</span>
    <h1>Benvenuto in Barista Flow</h1>
    <p>Schede tecniche, lotti con scadenze e fatture, giacenze e prezzi d'acquisto del tuo bar, sempre a portata di mano.</p></div>
    ${modeNote()}
    <div class="wl-opts">
      <button type="button" class="qa main" data-act="load-sample"><span class="ti">${IC.chef}</span><span><b>Esplora con i dati di esempio</b><br><span>Un bar già avviato: quattro settimane di produzioni, acquisti e vendite, diciotto mesi di prezzi. Prova tutto liberamente.</span></span></button>
      <button type="button" class="qa" data-act="register"><span class="ti">${IC.shop}</span><span><b>Registra il tuo bar</b><br><span>Parti subito con i tuoi dati: fornitori, merce in magazzino, schede tecniche.${claudeOk() ? ' Serve il codice di attivazione che ti dà chi ti installa Barista Flow.' : ''}</span></span></button>
      ${postaOk() ? `<button type="button" class="qa" data-act="collega-incolla"><span class="ti">${IC.mail}</span><span><b>Collega a un bar già avviato</b><br><span>Barista Flow c’è già su un altro dispositivo del bar: inquadra il suo QR o incolla il suo link.</span></span></button>` : ''}
    </div>
    <p class="hint wl-hint">Quando registri il bar, i dati di esempio e le prove che hai fatto vengono cancellati.</p></section>`;
}
function demoBanner() {
  const reg = registered();
  return `<div class="demo"><span class="ti">${IC.info}</span><span class="m"><b>Stai provando l'app con dati di esempio</b><span>Produci, scarica e registra acquisti liberamente. ${reg ? 'Quando vuoi, cancelli gli esempi e resti con i tuoi dati.' : 'Quando registri il tuo bar, tutto quello che c’è adesso viene cancellato.'}</span></span>
    <span class="demo-a w"><button type="button" class="btn sm" data-act="prova">Cosa contiene</button><button type="button" class="btn sm ${reg ? 'dan' : 'pri'}" data-act="register">${reg ? 'Cancella gli esempi' : 'Registra il tuo bar'}</button></span></div>`;
}
function primiPassi() {
  if (S.ro || !registered() || countSample() || lsGet('bf-primi-passi') === 'no') return '';
  const steps = [
    [S.data.fornitori.size > 0, 'Aggiungi i fornitori', 'Chi ti rifornisce e in che giorni consegna.', 'new-forn', IC.truck],
    [S.data.documenti.size > 0, 'Carica la merce che hai già', 'Un «Inventario iniziale» con lotti e scadenze di quello che c’è in magazzino.', 'inv-start', IC.box],
    [S.data.ricette.size > 0, 'Crea la prima scheda tecnica', 'Ingredienti e grammature: allergeni e costi si calcolano da soli.', 'new-ric', IC.doc],
    [S.data.produzioni.size > 0, 'Registra la prima produzione', 'Il lotto si porta dietro ingredienti, lotti dei fornitori e scadenza.', 'new-prod', IC.chef]
  ];
  const done = steps.filter(x => x[0]).length;
  if (done === steps.length) return '';
  return `<div class="steps"><div class="steps-h"><h2>Primi passi</h2><span class="chip">${done} di ${steps.length}</span><button type="button" class="lnk" data-act="primi-hide">Nascondi</button></div>
    <div class="list">${steps.map(([ok, t, d, act, ic], i) => `<button type="button" class="row${ok ? ' done' : ''}" data-act="${act}">${av(ok ? IC.check : ic, ok ? 'good' : i === done ? 'pri' : '')}<span class="m"><b>${esc(t)}</b><span>${esc(d)}</span></span></button>`).join('')}</div></div>`;
}
function vOggi() {
  if (showWelcome()) return vBenvenuto();
  const Dd = drv(), t = today(), w = cfg().giorniAvviso, F = UI.todoF;
  const lots = [...Dd.acq.values(), ...Dd.prod.values()].filter(l => l.res > EPS && l.scad);
  const exp = lots.filter(l => l.scad < t).sort(byScad);
  const soon = lots.filter(l => l.scad >= t && daysBetween(t, l.scad) <= w).sort(byScad);
  const dueToday = soon.filter(l => l.scad === t), later = soon.filter(l => l.scad > t);
  const under = [...S.data.articoli.values()].filter(a => !a.archiviato && !soloAcquisti(a) && +a.scortaMin > 0 && artStock(a.id).usable < +a.scortaMin).sort(byName);
  const rincari = rincariRecenti();
  const nToday = [...S.data.produzioni.values()].filter(p => p.data === t).length;
  const active = [...Dd.prod.values()].filter(l => l.res > EPS).sort(byScad);
  const h = new Date().getHours(), greet = h < 13 ? 'Buongiorno' : h < 18 ? 'Buon pomeriggio' : 'Buonasera';
  const dateStr = cap(new Date().toLocaleDateString('it-IT', {weekday: 'long', day: 'numeric', month: 'long'}));
  const smal = l => `<button type="button" class="btn sm dan w" data-act="smaltisci" data-kind="${l.kind}" data-id="${esc(l.key)}">Smaltisci</button>`;
  // con tanti prodotti freschi l'elenco diventa lungo: se ne vedono quattro, gli altri a richiesta
  const more = !UI.todoAll && F !== 'scadenza' && later.length > 5 ? later.length - 4 : 0;
  const laterRows = (more ? later.slice(0, 4) : later).map(l => lotRow(l, '', true));
  if (more) laterRows.push(`<button type="button" class="row" data-act="todo-all">${av(IC.clock, 'amb')}<span class="m"><b>Altri ${more} in scadenza</b><span>Mostra tutto l’elenco</span></span></button>`);
  const posta = postaRow(), pnIeri = pnOggiRiga();
  // le cose da fare per urgenza: prima quello che non si può vendere, poi le scadenze, gli ordini e i prezzi
  const groups = [
    {id: 'scaduti', f: 'scaduti', t: 'Da smaltire', tone: 'red', rows: exp.map(l => lotRow(l, smal(l))), act: exp.length > 1 && !S.ro ? '<button type="button" class="btn sm dan w" data-act="smaltisci-tutti">Smaltisci tutti</button>' : ''},
    {id: 'oggi', f: 'scadenza', t: 'Scade oggi', tone: 'amb', rows: dueToday.map(l => lotRow(l, '', true))},
    {id: 'posta', f: '', t: 'Fatture da importare', tone: 'amb', rows: posta ? [posta] : []},
    {id: 'incasso', f: '', t: 'Prima nota', tone: 'amb', rows: pnIeri ? [pnIeri] : []},
    {id: 'spazio', f: '', t: 'Spazio di Google', tone: (spazioGoogle()?.quota || 0) >= .95 ? 'red' : 'amb', rows: spazioRiga() ? [spazioRiga()] : []},
    {id: 'dochaccp', f: '', t: 'Documenti HACCP da rinnovare', tone: dhDaRinnovare().some(({s}) => s.c === 'red') ? 'red' : 'amb', rows: dhOggiRighe()},
    {id: 'prossimi', f: 'scadenza', t: w === 1 ? 'Scade domani' : `Scade nei prossimi ${w} giorni`, tone: 'amb', rows: laterRows, n: later.length},
    {id: 'scorta', f: 'scorta', t: 'Da ordinare', tone: 'amb', rows: under.map(underRow)},
    {id: 'rincari', f: 'rincari', t: 'Prezzi in aumento', tone: 'red', rows: rincari.map(x => `<button type="button" class="row spk" data-act="open-prezzi" data-id="${esc(x.a.id)}" title="Pagato ${EUR(x.l.p)} ${perU(x.a.unita)} il ${fmtD(x.l.date)}"><span class="m"><b>${esc(x.a.nome)}</b><span>Rincaro: ora ${EUR(x.l.p)} ${perU(x.a.unita)}, prima ${EUR(x.pv.p)}</span></span><span class="s spk-s">${spark((Dd.prices.get(x.a.id) || []).slice(-8))}${delta(x.ch)}</span></button>`)}
  ].filter(g => g.rows.length && (!F || g.f === F));
  const grp = g => `<section class="todo-g" id="g-${g.id}" aria-label="${esc(g.t)}"><div class="todo-h"><i class="dot ${g.tone}" aria-hidden="true"></i><h3>${esc(g.t)}</h3><span class="todo-n">${g.n ?? g.rows.length}</span>${g.act || ''}</div><div class="list">${g.rows.join('')}</div></section>`;
  const FT = {scaduti: 'Lotti scaduti', scadenza: 'In scadenza', scorta: 'Sotto scorta', rincari: 'Rincari'};
  const VUOTO = {scaduti: 'Nessun lotto scaduto da smaltire.', scadenza: `Nessun prodotto scade ${w === 1 ? 'entro domani' : `nei prossimi ${w} giorni`}.`, scorta: 'Tutti gli articoli sono sopra la scorta minima.', rincari: 'Nessun rincaro negli ultimi 30 giorni.'};
  const todo = groups.length ? groups.map(grp).join('')
    : F ? empty(VUOTO[F], IC.check)
    : `<div class="empty done"><span class="ei">${IC.check}</span><b>Tutto in ordine</b><span>Nessuna scadenza vicina, scorte a posto e nessun rincaro.</span></div>`;
  const sample = countSample();
  return `<section id="v-oggi"><div class="ph"><div><p class="kick">${esc(dateStr)}</p><h1>${greet}</h1></div>
    ${vendite() ? `<a class="btn bk-entry mobonly w" href="#banco">${IC.banco}Banco</a>` : ''}</div>
    ${servNote()}
    ${lottiDoppiNote()}
    ${modeNote(sample && S.mode === 'local')}
    <div class="oggi-top">${heroOggi()}
    ${S.ro ? '' : `<div class="qacts">${qbtn('new-prod', IC.chef, 'Produzione', true)}${qbtn('new-doc', IC.receipt, 'Acquisto')}${qbtn('scarico', IC.sell, 'Scarico')}${qbtn('new-incasso', IC.euro, 'Incasso')}</div>`}</div>
    ${sample ? demoBanner() : primiPassi()}
    ${haccpCard()}${hcProntoCard()}
    <div class="tiles">${tile('red', exp.length, 'Lotti scaduti da smaltire', 'scaduti', IC.alert)}${tile('amb', soon.length, w === 1 ? 'In scadenza entro domani' : `In scadenza entro ${w} giorni`, 'scadenza', IC.clock)}${tile('amb', under.length, 'Articoli sotto scorta', 'scorta', IC.box)}${tile('amb', rincari.length, 'Rincari recenti', 'rincari', IC.trend)}</div>
    <h2 id="da-controllare"><span>${F ? `Da fare: ${FT[F].toLowerCase()}` : 'Da fare'}</span>${F ? '<button type="button" class="lnk" data-act="todo-tutto">Mostra tutto</button>' : ''}</h2>
    <div class="todo" id="todo">${todo}</div>
    <h2 id="vetrina"><span>In vetrina e in frigo${active.length ? ` <span class="chip">${active.length}</span>` : ''}${nToday ? ` <span class="chip okk">${nToday === 1 ? '1 prodotto oggi' : nToday + ' prodotti oggi'}</span>` : ''}</span>${active.length > 1 ? `<span class="h2a carnav"><button type="button" class="btn icon" data-act="car" data-dir="-1" aria-label="Etichette precedenti">${IC.left}</button><button type="button" class="btn icon" data-act="car" data-dir="1" aria-label="Etichette successive">${IC.right}</button></span>` : ''}</h2>
    ${active.length ? `<div class="labels" id="labels" tabindex="0" aria-label="Lotti in giacenza">${active.map(labelCard).join('')}</div>` : empty('Nessun prodotto in giacenza. Quando registri una produzione, il lotto compare qui con la sua etichetta.', IC.chef)}</section>`;
}

/* ---------- Produzione e schede ---------- */
const prodNav = cur => `<div class="subnav">${navSeg(cur, [['produzione', 'Lotti'], ['schede', 'Schede tecniche']])}</div>`;
function vProduzione() {
  let lots = [...drv().prod.values()];
  if (UI.prodF === 'attivi') lots = lots.filter(l => l.res > EPS);
  else if (UI.prodF === 'esauriti') lots = lots.filter(l => l.res <= EPS);
  lots.sort((a, b) => b.data.localeCompare(a.data) || (b.p.creato || 0) - (a.p.creato || 0));
  const nRic = [...S.data.ricette.values()].filter(r => !r.archiviato).length;
  return `<section id="v-produzione"><div class="ph"><div><h1>Produzione</h1><p>Ogni lotto conserva gli ingredienti usati, i lotti dei fornitori con le loro fatture e la scadenza.</p></div>
    <div class="acts w"><button type="button" class="btn pri" data-act="new-prod" ${nRic ? '' : 'disabled'}>${IC.plus}Nuova produzione</button></div></div>
    ${prodNav('produzione')}
    ${nRic ? '' : `<p class="note w">${IC.info}<span>Per produrre serve almeno una scheda tecnica. <button type="button" class="lnk" data-act="new-ric">Crea la prima scheda</button></span></p>`}
    <div class="bar">${seg('prodF', vendite() ? [['attivi', 'Con giacenza'], ['esauriti', 'Esauriti'], ['tutti', 'Tutti']] : [['attivi', 'Attivi'], ['esauriti', 'In archivio'], ['tutti', 'Tutti']])}</div>
    ${lots.length ? `<div class="list">${pagina('prod', lots, UI.prodF).map(prodRow).join('')}${altri('prod', lots, 'lotti', IC.chef, '. Per un periodo o un lotto preciso usa la lente in alto.')}</div>` : empty('Nessun lotto in questo elenco.', IC.chef)}</section>`;
}
function ricCard(r) {
  const al = algSort([...recAllergensOf(r, [r.id])]);
  const c = recCostOf(r, [r.id]), rq = +r.resaQta, s = ricStock(r.id), u = unitOk(r.resaUnita);
  const card = `<button type="button" class="rc" data-act="open-ric" data-id="${esc(r.id)}">
    <span class="rc-h"><b>${esc(r.nome)}</b><span class="chip">${esc(r.sigla || '')}</span></span>
    <span class="rc-m">${esc(r.categoria || 'Senza categoria')}${r.semilavorato ? ' · semilavorato' : ''} · resa ${fmtQ(rq, u)} · ${esc(shelfTxt(r))}</span>
    ${algChips(al, [])}
    <span class="rc-f"><span>Costo ${rq > 0 && !c.miss.length ? EUR(c.tot / rq) : '—'} ${u === 'pz' ? 'al pezzo' : 'al ' + u}</span><span>${vendite() || r.semilavorato ? `In giacenza ${fmtQ(s.usable, u)}` : s.n ? `In vetrina: ${s.n === 1 ? '1 lotto' : s.n + ' lotti'}` : 'Niente in vetrina'}</span></span></button>`;
  return S.ro ? card : `<div class="rc-w">${card}<button type="button" class="az-piu rc-piu" data-act="azioni" data-k="ric" data-id="${esc(r.id)}" aria-label="Azioni per ${esc(r.nome)}" title="Azioni">${IC.dots}</button></div>`;
}
function vSchede() {
  let rs = [...S.data.ricette.values()].filter(r => !!r.archiviato === UI.schArch);
  const cats = [...new Set(rs.map(r => r.categoria).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'it'));
  if (UI.schCat && cats.includes(UI.schCat)) rs = rs.filter(r => r.categoria === UI.schCat);
  rs.sort(byName);
  const catSeg = cats.length > 1 ? seg('schCat', [['', 'Tutte'], ...cats.map(c => [c, c])]) : '';
  return `<section id="v-schede"><div class="ph"><div><h1>Schede tecniche</h1><p>Ricetta e grammature, allergeni, elenco ingredienti per il cartello, conservazione, durata e costo.</p></div>
    <div class="acts"><button type="button" class="btn pri w" data-act="new-ric">${IC.plus}Nuova scheda</button><button type="button" class="btn dl" data-act="dl-libro">${IC.down}Libro ingredienti</button></div></div>
    ${prodNav('schede')}
    ${catSeg ? `<div class="bar">${catSeg}</div>` : ''}
    ${rs.length ? `<div class="cards">${rs.map(ricCard).join('')}</div>` : empty(UI.schArch ? 'Nessuna scheda archiviata.' : 'Nessuna scheda tecnica. Crea la prima con «Nuova scheda».', IC.doc)}
    <p style="margin-top:18px"><button type="button" class="lnk" data-act="toggle-arch">${UI.schArch ? 'Torna alle schede attive' : 'Mostra le schede archiviate'}</button></p></section>`;
}

/* ---------- Magazzino ---------- */
function vMagazzino() {
  return `<section id="v-magazzino"><div class="ph"><div><h1>Magazzino</h1><p>Giacenze calcolate dai lotti: caricate con gli acquisti, scalate da produzioni e scarichi.</p></div>
    <div class="acts"><button type="button" class="btn w" data-act="new-art">${IC.plus}Nuovo articolo</button>${claudeOn() ? `<button type="button" class="btn icon cam" data-act="new-art-foto" aria-label="Nuovo articolo da una foto dell’etichetta" title="Nuovo articolo da una foto dell’etichetta">${IC.cam}</button>` : ''}<button type="button" class="btn dl" data-act="dl-csv">${IC.down}Esporta CSV</button></div></div>
    <div class="subnav">${seg('magSeg', [['acq', 'Acquistati'], ['prod', 'Prodotti']])}</div>
    ${UI.magSeg === 'acq' ? `<div class="bar">${seg('magCat', [['tutti', 'Tutti'], ['materia', 'Materie prime'], ['rivendita', 'Rivendita'], ['imballaggio', 'Imballaggi']])}</div>` : ''}
    ${UI.magSeg === 'acq' ? magAcq() : magProd()}</section>`;
}
function artRow(a) {
  if (soloAcquisti(a)) {
    const cost = drv().lastCost.get(a.id);
    return rigaAz('art', a.id, 'open-art', `${av(catIc(a.categoria))}
      <span class="m"><b>${esc(a.nome)}</b><span>${esc(CAT.rivendita)} · solo acquisti e prezzi</span></span>
      <span class="s">${cost != null ? `<span class="q">${EUR(cost)}</span><small class="muted">${perU(a.unita)}</small>` : ''}</span>`, a.nome);
  }
  const s = artStock(a.id), chips = [];
  let tone = '';
  if (s.expired > EPS) { chips.push(`<span class="chip red">Scaduto ${fmtQ(s.expired, a.unita)}</span>`); tone = 'red'; }
  if (s.next) {
    const n = daysBetween(today(), s.next);
    if (n <= cfg().giorniAvviso) { chips.push(`<span class="chip amb">${n === 0 ? 'Scade oggi' : n === 1 ? 'Scade domani' : `Scade tra ${n} giorni`}</span>`); tone ||= 'amb'; }
    else chips.push(`<span class="chip">Scade il ${fmtDs(s.next)}</span>`);
  }
  if (+a.scortaMin > 0 && s.usable < +a.scortaMin) { chips.push(`<span class="chip amb">Sotto scorta</span>`); tone ||= 'amb'; }
  return rigaAz('art', a.id, 'open-art', `${av(catIc(a.categoria), tone)}
    <span class="m"><b>${esc(a.nome)}</b><span>${esc(CAT[a.categoria] || CAT.materia)} · ${s.n === 1 ? '1 lotto' : `${s.n} lotti`} in giacenza</span><span class="mc">${chips.join('')}</span></span>
    <span class="s"><span class="q">${fmtQ(s.usable, a.unita)}</span></span>`, a.nome);
}
function magAcq() {
  let arts = [...S.data.articoli.values()].filter(a => !a.archiviato);
  if (UI.magCat !== 'tutti') arts = arts.filter(a => (a.categoria || 'materia') === UI.magCat);
  arts.sort(byName);
  const rio = feAiOn() && !S.ro && [...S.data.articoli.values()].filter(a => !a.archiviato).length >= 2 ? `<p class="rio-bar"><button type="button" class="btn sm" data-act="rio-apri">${IC.chat}Riordina con Claude</button><span class="hint">Doppioni, nomi, tipi, confezioni, allergeni</span></p>` : '';
  return arts.length ? `${rio}<div class="list">${arts.map(artRow).join('')}</div>` : empty('Nessun articolo in questa categoria.', IC.box);
}
function magProd() {
  const Dd = drv();
  const out = [...S.data.ricette.values()].sort(byName).map(r => {
    const lots = (Dd.ricLots.get(r.id) || []).filter(l => l.res > EPS);
    if (!lots.length) return '';
    const s = stockOf(lots);
    const tot = lots[0].vetrina ? `${lots.length === 1 ? '1 lotto' : lots.length + ' lotti'} in vetrina` : `${fmtQ(s.usable, r.resaUnita)}${s.expired > EPS ? ` <small>+ ${fmtQ(s.expired, r.resaUnita)} scaduti</small>` : ''}`;
    return `<div class="grp"><div class="grp-h"><button type="button" class="lnk" data-act="open-ric" data-id="${esc(r.id)}">${esc(r.nome)}</button><span class="q">${tot}</span></div><div class="list">${lots.map(prodRow).join('')}</div></div>`;
  }).join('');
  return out || empty(vendite() ? 'Nessun prodotto in giacenza.' : 'Nessun prodotto in vetrina.', IC.chef);
}

/* ---------- Acquisti, fornitori ---------- */
const acqNav = cur => navSeg(cur, [['acquisti', 'Documenti'], ['prezzi', 'Prezzi'], ['fornitori', 'Fornitori'], ['primanota', 'Prima nota']]);
const DOCAB = {fattura: 'FT', ddt: 'DDT', scontrino: 'SC', ordine: 'ORD', inventario: 'INV'};
function docRow(d) {
  const n = (d.righe || []).length, att = (d.allegati || []).length;
  const noPrice = d.tipo !== 'inventario' && d.tipo !== 'ordine' && (d.righe || []).some(r => r.importo == null || r.importo === '');
  return rigaAz('doc', d.id, 'open-doc', `${av(DOCAB[d.tipo] || 'DOC', noPrice ? 'amb' : '')}<span class="m"><b>${esc(docName(d))}</b><span>${esc(fornName(d.fornitoreId) || (d.tipo === 'inventario' ? 'Merce già in magazzino' : 'Fornitore non indicato'))} · ${n === 1 ? '1 riga' : `${n} righe`}${att ? ` · ${att === 1 ? '1 allegato' : `${att} allegati`}` : ''}${d.tipo === 'ddt' && d.fatturaRif ? ` · fattura ${esc(d.fatturaRif)}` : ''}</span><span class="mc">${d.soloPrezzi ? '<span class="chip">Solo storico prezzi</span>' : d.tipo === 'ordine' ? '<span class="chip">Senza merce</span>' : ''}${noPrice ? '<span class="chip amb">Prezzi da inserire</span>' : ''}</span></span><span class="s"><span class="q">${EUR(docTot(d))}</span></span>`, docName(d));
}
const ricRow = r => rigaAz('ric', r.id, 'open-ric', `${av(esc(r.sigla || autoSigla(r.nome)), 'pri')}<span class="m"><b>${esc(r.nome)}</b><span>${esc(r.categoria || 'Senza categoria')}${r.semilavorato ? ' · semilavorato' : ''}${r.archiviato ? ' · archiviata' : ''}</span></span>`, r.nome);
function fornRow(f) {
  const mine = [...S.data.documenti.values()].filter(d => d.fornitoreId === f.id), last = mine.map(d => d.data).sort().pop(), tot = mine.reduce((t, d) => t + docTot(d), 0);
  return rigaAz('forn', f.id, 'open-forn', `${av(initials(f.nome))}<span class="m"><b>${esc(f.nome)}</b><span>${mine.length === 1 ? '1 documento' : `${mine.length} documenti`}${last ? ' · ultimo ' + fmtD(last) : ''}${f.note ? ' · ' + esc(f.note) : ''}</span></span><span class="s"><span class="q">${EUR(tot)}</span></span>`, f.nome);
}
function vAcquisti() {
  const docs = [...S.data.documenti.values()].sort((a, b) => String(b.data || '').localeCompare(String(a.data || '')) || (b.creato || 0) - (a.creato || 0));
  const rows = pagina('acq', docs, '').map(docRow).join('') + altri('acq', docs, 'documenti', IC.receipt, '. Per trovarne uno, usa la lente in alto: numero, fornitore, articolo o periodo.');
  return `<section id="v-acquisti"><div class="ph"><div><h1>Acquisti</h1><p>Fatture e DDT: ogni riga diventa un lotto di magazzino con lotto del fornitore, scadenza e costo.</p></div>
    <div class="acts w"><button type="button" class="btn pri" data-act="new-doc">${IC.plus}Registra documento</button><button type="button" class="btn" data-act="fe-import">${IC.down}Importa fatture${postaCoda().length ? ` <span class="chip amb">${postaMail(postaCoda())} dalla posta</span>` : ''}</button><button type="button" class="btn" data-act="new-forn">Nuovo fornitore</button></div></div>
    <div class="subnav">${acqNav('acquisti')}</div>
    ${rows ? `<div class="list">${rows}</div>` : empty('Nessun acquisto registrato. Registra la prima fattura o il primo DDT.', IC.receipt)}</section>`;
}
function vFornitori() {
  const rows = [...S.data.fornitori.values()].sort(byName).map(fornRow).join('');
  return `<section id="v-fornitori"><div class="ph"><div><h1>Fornitori</h1><p>Chi ti rifornisce, con i documenti registrati e la spesa totale.</p></div>
    <div class="acts w"><button type="button" class="btn pri" data-act="new-forn">${IC.plus}Nuovo fornitore</button></div></div>
    <div class="subnav">${acqNav('fornitori')}</div>
    ${rows ? `<div class="list">${rows}</div>` : empty('Nessun fornitore. Aggiungilo con «Nuovo fornitore».', IC.truck)}</section>`;
}

/* ---------- Prezzi d'acquisto ---------- */
function vPrezzi() {
  const k = PERIODI[UI.prezziP] ? UI.prezziP : '3m', start = periodStart(k), Dd = drv();
  const rows = [];
  for (const id of Dd.prices.keys()) { const a = S.data.articoli.get(id); if (a) rows.push({a, ps: priceStats(id, start)}); }
  const head = `<section id="v-prezzi"><div class="ph"><div><h1>Prezzi d'acquisto</h1><p>Prezzo al kg, al litro o al pezzo preso da fatture e DDT, IVA esclusa: così confronti anche confezioni di misura diversa.</p></div>
    <div class="acts"><button type="button" class="btn dl" data-act="dl-prezzi">${IC.down}Esporta CSV</button></div></div>
    <div class="subnav">${acqNav('prezzi')}</div>`;
  if (!rows.length) return head + empty('Ancora nessun prezzo: registra fatture o DDT con gli importi delle righe. Puoi inserire anche fatture vecchie spuntando «Solo storico prezzi», così vedi subito l’andamento.', IC.tag) + '</section>';
  const tot = r6(rows.reduce((t, r) => t + r.ps.extra, 0));
  const act = rows.filter(r => r.ps.inP.length && r.ps.before || r.ps.inP.length > 1);
  const up = act.filter(r => r.ps.chg > 0.005), down = act.filter(r => r.ps.chg < -0.005);
  const lbl = k === 'tutto' ? 'Dal primo acquisto registrato' : `Negli ultimi ${PERIODI[k][0]}`;
  const ref = k === 'tutto' ? 'ai primi prezzi registrati' : 'ai prezzi di inizio periodo';
  const worst = [...rows].sort((x, y) => y.ps.extra - x.ps.extra)[0], best = [...rows].sort((x, y) => x.ps.extra - y.ps.extra)[0];
  const finding = tot > 0.005
    ? `${lbl} hai speso ${EUR(tot)} in più rispetto ${ref}${worst.ps.extra > 0.005 ? `: il rincaro che pesa di più è ${worst.a.nome} (+${EUR(worst.ps.extra)})` : ''}.`
    : tot < -0.005 ? `${lbl} hai risparmiato ${EUR(-tot)} rispetto ${ref}${best.ps.extra < -0.005 ? `, soprattutto su ${best.a.nome}` : ''}.`
    : `${lbl} i prezzi sono rimasti stabili.`;
  const list = [...rows].sort((x, y) => (y.ps.extra - x.ps.extra) || ((y.ps.chg ?? 0) - (x.ps.chg ?? 0)) || byName(x.a, y.a));
  const prodRows = list.map(({a, ps}) => `<button type="button" class="row" data-act="open-prezzi" data-id="${esc(a.id)}">${av(catIc(a.categoria), ps.inP.length ? (dcls(ps.chg) === 'up' ? 'red' : dcls(ps.chg) === 'down' ? 'good' : '') : '')}
      <span class="m"><b>${esc(a.nome)}</b><span>Ultimo ${EUR(ps.last.p)} ${perU(a.unita)} il ${fmtD(ps.last.date)}${fornName(ps.last.forn) ? ' · ' + esc(fornName(ps.last.forn)) : ''}</span><span>${ps.s.length === 1 ? '1 acquisto' : ps.s.length + ' acquisti'}${Math.abs(ps.extra) >= 0.005 ? ` · ${ps.extra > 0 ? `+${EUR(ps.extra)} spesi in più` : `${EUR(-ps.extra)} risparmiati`}` : ''}</span><span class="mc">${ps.inP.length ? delta(ps.chg) : '<span class="chip">Nessun acquisto nel periodo</span>'}</span></span>
      <span class="s">${spark(ps.s)}</span></button>`).join('');
  const iva = cfg().iva;
  const imp = [...S.data.ricette.values()].filter(r => !r.archiviato).map(r => {
    const rq = +r.resaQta, now = recCostOf(r, [r.id]), then = recCostOf(r, [r.id], id => priceAt(id, start));
    if (!(rq > 0) || now.miss.length || then.miss.length || !(then.tot > 0)) return null;
    const cN = now.tot / rq, cT = then.tot / rq, pr = +r.prezzoVendita, net = pr > 0 ? pr / (1 + iva / 100) : 0;
    return {r, cN, cT, ch: (cN - cT) / cT, fN: net ? cN / net * 100 : null, fT: net ? cT / net * 100 : null};
  }).filter(x => x && Math.abs(x.ch) >= 0.005).sort((x, y) => y.ch - x.ch);
  const fc = v => num(Math.round(v * 10) / 10) + '%';
  const impRows = imp.map(x => { const u = unitOk(x.r.resaUnita); return `<button type="button" class="row" data-act="open-ric" data-id="${esc(x.r.id)}">${av(esc(x.r.sigla || autoSigla(x.r.nome)), dcls(x.ch) === 'up' ? 'red' : 'good')}<span class="m"><b>${esc(x.r.nome)}</b><span>Costo ${u === 'pz' ? 'al pezzo' : 'al ' + u}: ${EUR(x.cT)} → ${EUR(x.cN)}</span>${x.fN != null ? `<span>Food cost ${fc(x.fT)} → ${fc(x.fN)}</span>` : ''}<span class="mc">${delta(x.ch)}</span></span></button>`; }).join('');
  const missing = [...S.data.documenti.values()].filter(d => d.tipo !== 'inventario' && d.tipo !== 'ordine' && (d.righe || []).some(r => r.importo == null || r.importo === '')).sort((a, b) => String(b.data || '').localeCompare(String(a.data || '')));
  return head + `<div class="bar">${seg('prezziP', Object.entries(PERIODI).map(([v, [t]]) => [v, t]))}</div>
    <p class="finding">${esc(finding)}</p>
    <div class="stats"><div class="stat ${tot > 0.005 ? 'up' : tot < -0.005 ? 'down' : ''}"><b>${tot > 0.005 ? '+' : tot < -0.005 ? '−' : ''}${EUR(Math.abs(tot))}</b><span>${tot < -0.005 ? 'Risparmiati' : 'Spesi in più'} rispetto ${esc(ref)}</span></div><div class="stat"><b>${up.length}</b><span>${up.length === 1 ? 'Prodotto rincarato' : 'Prodotti rincarati'}</span></div><div class="stat"><b>${down.length}</b><span>${down.length === 1 ? 'Prodotto calato' : 'Prodotti calati'}</span></div></div>
    <h2>Prodotti</h2><p class="muted" style="margin-top:-4px">Variazione del prezzo ${k === 'tutto' ? 'dal primo acquisto registrato' : `negli ultimi ${PERIODI[k][0]}`}, dai rincari che pesano di più.</p>
    <div class="list">${prodRows}</div>
    <h2>Costo delle schede</h2>
    <p class="muted" style="margin-top:-4px">Costo per unità oggi e con i prezzi di ${k === 'tutto' ? 'quando hai iniziato a registrarli' : 'inizio periodo'}.</p>
    ${impRows ? `<div class="list">${impRows}</div>` : empty('Nessuna variazione di costo nelle schede in questo periodo.', IC.doc)}
    ${missing.length ? `<h2>Prezzi da completare</h2><p class="muted" style="margin-top:-4px">${missing.length === 1 ? 'Un documento ha' : missing.length + ' documenti hanno'} righe senza importo. Quando arriva la fattura, apri il documento e inserisci gli importi: entrano subito nello storico.</p><div class="list">${missing.slice(0, 8).map(d => `<button type="button" class="row" data-act="open-doc" data-id="${esc(d.id)}">${av(DOCAB[d.tipo] || 'DOC', 'amb')}<span class="m"><b>${esc(docName(d))}</b><span>${esc(fornName(d.fornitoreId) || 'Fornitore non indicato')}</span><span class="mc"><span class="chip amb">Prezzi da inserire</span></span></span></button>`).join('')}</div>` : ''}</section>`;
}

/* ---------- Impostazioni ---------- */
/* Aspetto: i colori della linea Cosmos, con l'anteprima di ognuno; valgono per questo dispositivo. Caffè di serie;
   «light» è la scelta Chiaro di prima, «dark» lo Scuro di prima (oggi Caffè) */
const TEMI = [
  ['caffe', 'Caffè', 'Di serie', 'Fondo espresso e accento crema: i colori di Barista Flow.', {bg: '#110e0c', surf: '#221d19', acc: '#e3a65b', ink: '#f5efe9'}],
  ['grafite', 'Grafite', 'Come Atlas', 'Grafite e ambra, come Atlas e la console Cosmos.', {bg: '#0e1114', surf: '#1c2126', acc: '#ffb21e', ink: '#f1f3f5'}],
  ['chiaro', 'Chiaro', 'Per tanta luce', 'Sempre chiaro: si legge meglio al banco quando c’è tanta luce.', {bg: '#f2f3f5', surf: '#ffffff', acc: '#ffb21e', ink: '#12161b'}],
  ['auto', 'Automatico', 'Come il telefono', 'Caffè o Chiaro, come il telefono o il computer.', null]];
const TEMA_BG = {caffe: '#110e0c', grafite: '#0e1114', chiaro: '#f2f3f5'};   // come --bg in style.css: il colore della barra del browser e del telefono
const temaScelto = () => { const t = lsGet('bf-tema'); return t === 'light' ? 'chiaro' : TEMI.some(x => x[0] === t) ? t : 'caffe'; };
function applicaTema(t) {
  const r = document.documentElement;
  if (t === 'caffe') delete r.dataset.tema; else r.dataset.tema = t;
  $$('meta[name=theme-color]').forEach(m => { m.content = TEMA_BG[t] || TEMA_BG[/dark/.test(m.media) ? 'caffe' : 'chiaro']; });
}
const temaAnteprima = c => `<span class="tema-p" style="--p-bg:${c.bg};--p-surf:${c.surf};--p-acc:${c.acc};--p-ink:${c.ink}"><i class="t1"></i><i class="t2"></i><i class="t5"></i><i class="t3"></i><i class="t4"></i></span>`;
function temaCard() {
  const t = temaScelto(), sc = TEMI.find(x => x[0] === t);
  const prev = c => c ? temaAnteprima(c) : `<span class="tema-p due">${temaAnteprima(TEMI[0][4])}${temaAnteprima(TEMI[2][4])}</span>`;
  return `<div class="setgrp"><h2>Colori della linea Cosmos</h2><div class="temi" role="group" aria-label="Colori della linea Cosmos">${TEMI.map(([v, l, d, , c]) => `<button type="button" class="tema" data-act="tema" data-v="${v}" aria-pressed="${t === v}"><span aria-hidden="true">${prev(c)}</span><b>${l}</b><small>${esc(d)}</small></button>`).join('')}</div>
    <p class="hint" id="tema-nota" style="margin:12px 4px 0">${esc(sc[3])} Vale solo su questo dispositivo.</p></div>`;
}
/* codice dei lotti di produzione: lettere, sigla, numerazione con un esempio sotto ogni scelta e, in fondo, il prossimo
   codice di un prodotto vero (l'ultimo prodotto), che cambia mentre si sceglie, prima ancora di salvare */
const NUM_LOTTO = {
  data: ['Data e numero del giorno', () => 'Giorno, mese e anno della produzione, poi il numero: riparte da 1 ogni giorno.'],
  giuliana: ['Giorno dell’anno e numero', iso => `Anno e giorno dell’anno (oggi è il ${+lotPeriodo('giuliana', iso).slice(2)}°), poi il numero: riparte da 1 ogni giorno. È la «data giuliana» di molti produttori.`],
  anno: ['Anno e numero', () => 'Anno, poi il numero: riparte da 1 ogni anno.'],
  progressivo: ['Numero progressivo', () => 'Solo il numero, che va sempre avanti.']};
const SEP_LOTTO = [['-', 'Trattino (-)'], ['/', 'Barra (/)'], ['.', 'Punto (.)'], ['', 'Nessuno']];
const CIFRE_LOTTO = [[1, 'Senza zeri (1)'], [2, '2 cifre (01)'], [3, '3 cifre (001)'], [4, '4 cifre (0001)'], [5, '5 cifre (00001)']];
const contaLotti = lc => lc.numero === 'anno' || lc.numero === 'progressivo';
function lotEsempio(n, lc, iso) {
  const per = lotPeriodo(n, iso), x = k => (per ? per + lc.sep : '') + String(k).padStart(lc.cifre, '0');
  return n === 'progressivo' ? `${x(1)}, ${x(2)}, ${x(3)}…` : `${x(1)}, ${x(2)}…`;
}
function lotRicEsempio() {
  const ps = [...S.data.produzioni.values()].filter(p => S.data.ricette.has(p.ricettaId)).sort((a, b) => String(b.data || '').localeCompare(String(a.data || '')) || (b.creato || 0) - (a.creato || 0));
  const r = ps.length ? S.data.ricette.get(ps[0].ricettaId) : [...S.data.ricette.values()].filter(x => !x.archiviato).sort(byName)[0];
  return r ? {r, t: `Prossimo lotto di ${r.nome}`} : {r: {nome: 'Crostata', sigla: 'CRO'}, t: 'Per esempio, una crostata'};
}
const lotPdHint = lc => lc.numero === 'anno' ? 'Se quest’anno numeravate già i lotti a mano, scrivi il numero del prossimo. Dall’anno nuovo si riparte da 1.' : 'Se numeravate già i lotti a mano, scrivi il numero del prossimo: poi si va avanti da lì.';
/* le scelte come sono nel modulo, anche non salvate: per l'anteprima */
function lotDalForm(f) {
  const e = f.elements;
  return lotCfg({lettere: e.lotLettere?.value, sigla: !!e.lotSigla?.checked, numero: e.lotNumero?.value, cifre: e.lotCifre?.value, sep: e.lotSep?.value, partiDa: Math.round(pnum(e.lotPartiDa?.value)), partiDaAnno: today().slice(0, 4)});
}
function lotAnteprima() {
  const f = $('#cfgForm'); if (!f?.elements.lotNumero) return;
  const lc = lotDalForm(f), iso = today(), x = lotRicEsempio();
  $('#cfg-lprev b').textContent = lotCode(x.r, iso, lc);
  $$('[data-lex]', f).forEach(el => { el.textContent = lotEsempio(el.dataset.lex, lc, iso); });
  $('#cfg-lpd-f').hidden = $('#cfg-lpd-h').hidden = !contaLotti(lc);
  $('#cfg-lpd-h').textContent = lotPdHint(lc);
}
function lotCard(c, dis) {
  const lc = c.lotti, iso = today(), x = lotRicEsempio(), conta = contaLotti(lc);
  const pd = lc.numero === 'anno' && lc.partiDaAnno !== iso.slice(0, 4) ? 1 : lc.partiDa;
  return `<div class="setgrp"><h2>Codice dei lotti</h2><div class="card">
      <div class="g2"><label class="fld"><span>Lettere all’inizio</span><input type="text" id="cfg-llet" name="lotLettere" value="${esc(lc.lettere)}" placeholder="Nessuna" maxlength="6" autocomplete="off" autocapitalize="characters" spellcheck="false" style="text-transform:uppercase" ${dis}></label>
      <label class="fld"><span>Separatore</span><select id="cfg-lsep" name="lotSep" ${dis}>${SEP_LOTTO.map(([v, l]) => `<option value="${esc(v)}" ${lc.sep === v ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select></label></div>
      <label class="chk"><input type="checkbox" id="cfg-lsig" name="lotSigla" ${lc.sigla ? 'checked' : ''} ${dis}><span>Aggiungi la sigla del prodotto <small class="muted">(CRO, BIS…: si sceglie nella scheda tecnica)</small></span></label>
      <div class="fld"><span>Numerazione</span><div class="opts" role="radiogroup" aria-label="Numerazione dei lotti">
        ${Object.entries(NUM_LOTTO).map(([v, [t, d]]) => `<label class="opt"><input type="radio" name="lotNumero" value="${v}" ${lc.numero === v ? 'checked' : ''} ${dis}><span><b>${t}</b><small class="lex" data-lex="${v}">${esc(lotEsempio(v, lc, iso))}</small><small>${esc(d(iso))}</small></span></label>`).join('')}
      </div></div>
      <div class="g2"><label class="fld"><span>Cifre del numero</span><select id="cfg-lcif" name="lotCifre" ${dis}>${CIFRE_LOTTO.map(([v, l]) => `<option value="${v}" ${lc.cifre === v ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select></label>
      <label class="fld" id="cfg-lpd-f" ${conta ? '' : 'hidden'}><span>Parti da</span><input type="text" id="cfg-lpd" name="lotPartiDa" inputmode="numeric" value="${pd}" autocomplete="off" ${dis}></label></div>
      <p class="hint" id="cfg-lpd-h" style="margin:-6px 0 14px" ${conta ? '' : 'hidden'}>${esc(lotPdHint(lc))}</p>
      <div class="lotprev" id="cfg-lprev" aria-live="polite"><span>${IC.tag}${esc(x.t)}</span><b>${esc(lotCode(x.r, iso, lc))}</b></div>
      <p class="hint" style="margin:10px 0 0">Vale per i lotti nuovi: quelli già registrati tengono il loro codice. Con la sigla ogni prodotto ha la sua numerazione, senza si contano tutti insieme. Il numero non si ripete mai: si va avanti dal più alto già usato.</p></div></div>`;
}
/* ---------- archivio del dispositivo (fuori da claude.ai) ---------- */
const archivioErrore = () => `<p class="note warn" id="archivio-errore">${IC.alert}<span>L’archivio di questo dispositivo non si è aperto, perciò ora l’app è vuota e non salva. I dati non sono persi: chiudi l’app e riaprila; se non basta, riavvia il telefono o il computer. <button type="button" class="btn sm" data-act="ricarica">Riprova</button></span></p>`;
const archivioBloccato = () => `<p class="note warn" id="archivio-bloccato">${IC.alert}<span>Questo browser non lascia salvare dati a Barista Flow (succede con «Blocca tutti i cookie» o in certe finestre private): puoi provare l’app, ma quello che inserisci si perde quando la chiudi. Consenti ai siti di salvare dati e riaprila.</span></p>`;
const archivioPieno = () => `<p class="note warn" id="archivio-pieno">${IC.alert}<span>${ARCHIVIO.tipo === 'idb' ? 'Lo spazio su questo dispositivo è finito: le ultime modifiche non sono state salvate. Libera spazio (foto, video, app che non usi) e rifalle.' : 'L’archivio del browser è pieno (tiene al massimo 5 MB): le ultime modifiche non sono state salvate. Esporta un backup ed elimina dati vecchi.'}</span></p>`;
function safariNota() {
  const r = rischioSafari();
  if (r === 'ios') return `Su iPhone e iPad usa l’app dalla schermata Home: nel browser, se non la apri per 7 giorni, i dati si possono cancellare. Tocca Condividi, poi «Aggiungi alla schermata Home».${!ownCount() ? '' : sincroOn() ? ' L’app sulla schermata Home parte vuota: lì incolla in Impostazioni → Servizio e collegamenti → Collega lo script il link di «Collega un altro dispositivo», e i dati arrivano da soli.' : ' L’app sulla schermata Home parte vuota: esporta un backup qui e importalo lì, da Impostazioni.'}`;
  if (r === 'mac') return 'In Safari, se non apri l’app per 7 giorni, i dati si possono cancellare: sul computer usala con Chrome o Edge (i dati li porti con un backup), oppure aprila almeno una volta alla settimana.';
  return '';
}
let ARCH_PESO = {ver: -1, kb: 0};
const archivioPeso = () => {
  if (ARCH_PESO.ver !== S.ver) ARCH_PESO = {ver: S.ver, kb: COLS.reduce((t, c) => t + JSON.stringify([...S.data[c].values()]).length, 0) / 1024};
  return ARCH_PESO.kb < 1000 ? `${NF.format(Math.max(1, Math.round(ARCH_PESO.kb)))} KB` : `${new Intl.NumberFormat('it-IT', {maximumFractionDigits: 1}).format(ARCH_PESO.kb / 1024)} MB`;
};
function archivioCard() {
  if (S.mode !== 'local') return '';
  const head = '<div class="setgrp" id="archivio"><h2>Archivio su questo dispositivo</h2><div class="card">', end = '</div></div>';
  if (ARCHIVIO.tipo === 'errore') return head + archivioErrore() + end;
  if (ARCHIVIO.tipo === 'bloccato') return head + archivioBloccato() + end;
  const n = COLS.reduce((t, c) => t + S.data[c].size, 0), rs = safariNota(), p = ARCHIVIO.persistente;
  const dove = ARCHIVIO.tipo === 'idb' ? 'Sta nel database del browser e ogni modifica si salva subito, anche senza rete.' : 'Sta nella memoria semplice del browser (localStorage), che tiene al massimo 5 MB: esporta spesso il backup.';
  return `${head}<p>${n ? `Contiene ${NF.format(n)} ${n === 1 ? 'elemento' : 'elementi'}, circa ${archivioPeso()}.` : 'Per ora è vuoto.'} ${dove}</p>
    ${ARCHIVIO.pieno ? archivioPieno() : ''}
    ${rs ? `<p class="note warn">${IC.alert}<span>${rs}</span></p>` : ''}
    ${p === true ? `<p class="note ok" id="archivio-protetto">${IC.check}<span><b>Protetto</b>: il browser non lo cancella quando gli serve spazio.</span></p>`
      : p === false ? `<p class="muted" id="archivio-protetto">Non ancora protetto: se lo spazio sul dispositivo finisce, il browser potrebbe cancellarlo.</p><div class="acts"><button type="button" class="btn w" data-act="archivio-proteggi">Proteggi l’archivio</button></div>` : ''}
    <p class="hint" style="margin-top:10px">${sincroOn() ? 'Ogni dispositivo ha il suo archivio: le modifiche arrivano agli altri con «Dispositivi del bar».' : 'Ogni dispositivo ha il suo archivio: per avere gli stessi dati su un altro telefono o computer attiva «Dispositivi del bar», oppure usa il backup qui sotto.'}</p>${end}`;
}
function impDove() {
  return S.mode === 'cloud' ? 'I dati sono salvati nell’archivio di questa pagina su claude.ai e si vedono da ogni dispositivo con cui la apri.'
    : S.mode === 'local' ? (ARCHIVIO.tipo === 'errore' ? 'L’archivio di questo dispositivo non si è aperto: quello che inserisci ora non viene salvato.'
      : ARCHIVIO.tipo === 'bloccato' ? 'Questo browser non lascia salvare dati: quello che inserisci si perde quando chiudi l’app.' : 'I dati sono salvati su questo dispositivo: esporta ogni tanto un backup.')
    : 'In questa vista i dati non vengono salvati.';
}
// una riga per sezione, sotto il titolo nell'indice: com'è messa adesso
function impRiassunto(k) {
  const c = cfg();
  if (k === 'bar') return registered() ? [c.nome, c.vendite ? 'scarico al Banco' : 'solo scadenze'].filter(Boolean).join(' · ') : countSample() ? 'In prova con i dati di esempio: da registrare' : 'Da registrare';
  if (k === 'lotti') { const x = lotRicEsempio(); return `Prossimo lotto: ${lotCode(x.r, today(), c.lotti)}`; }
  if (k === 'haccp') { const h = hcfg(); return !h ? 'Non impostato' : `${hcOn() ? 'Attivo' : 'Spento'}${h.ditta ? ' · ' + h.ditta : ''}`; }
  if (k === 'dispositivi') {
    if (!postaOk()) return S.mode === 'cloud' ? 'Su claude.ai i dati sono già su tutti i tuoi dispositivi' : 'Si collegano dall’app pubblicata sul tuo sito';
    const n = sincroOn() ? Object.keys(sincCfg().dispositivi || {}).length : 0;
    return n > 1 ? `${n} dispositivi con gli stessi dati · aggiungine un altro` : registered() ? 'Aggiungi un iPad, un computer o un altro telefono' : 'Collega questo dispositivo a un bar già avviato';
  }
  if (k === 'servizio') {
    if (!claudeOk()) return 'Si collegano dall’app pubblicata sul tuo sito';
    const a = claudeCfg(), st = servStato();
    const serv = !attivato() ? 'Servizio da attivare' : st === 'sospeso' ? 'Servizio sospeso' : st === 'limitato' ? 'Servizio limitato' : `Servizio attivo${a.bar ? ' per ' + a.bar : ''}`;
    return `${serv} · ${postaOn() ? 'script del bar collegato' : 'script del bar da collegare'}`;
  }
  if (k === 'dati') {
    if (S.mode !== 'local') return S.mode === 'cloud' ? 'Archivio su claude.ai · backup ed esportazioni' : 'Backup ed esportazioni';
    const n = COLS.reduce((t, x) => t + S.data[x].size, 0);
    return `${n ? `${NF.format(n)} ${n === 1 ? 'elemento' : 'elementi'} su questo dispositivo` : 'Archivio vuoto'}${sincroOn() ? ' · dispositivi del bar sincronizzati' : ''}`;
  }
  if (k === 'voce') return voceRiassunto();
  if (k === 'aspetto') return `Colori: ${TEMI.find(t => t[0] === temaScelto())[1]}`;
  return '';
}
const SEZ_VISTE = {bar: impBar, lotti: impLotti, haccp: () => haccpSetCard(), dispositivi: () => impDispositivi(), servizio: impServizio, dati: impDati, voce: () => impVoce(), aspetto: () => temaCard()};
function vImpostazioni() {
  const z = setSez();
  if (z) return `<section id="v-impostazioni" data-sez="${z}"><div class="ph"><div><a class="indietro" href="#impostazioni">${IC.left}<span>Impostazioni</span></a><h1>${SEZ_SET[z][0]}</h1></div></div>
    ${SEZ_VISTE[z]()}</section>`;
  const righe = Object.entries(SEZ_SET).filter(([k]) => k !== 'voce' || assOn() || voceCfg().voce).map(([k, [t, ic]]) => `<a class="row" href="#impostazioni/${k}" data-sez="${k}">${av(ic, k === 'servizio' && daAttivare() ? 'red' : 'tint')}<span class="m"><b>${t}</b><span>${esc(impRiassunto(k))}</span></span></a>`).join('');
  return `<section id="v-impostazioni"><div class="ph"><div><h1>Impostazioni</h1><p>${esc(impDove())}</p></div></div>
    ${attivaBox()}
    <nav class="list setidx" aria-label="Sezioni delle impostazioni">${righe}</nav>
    ${aiutoBox()}</section>`;
}
/* Aiuto, in fondo alle Impostazioni: il contatto dell'assistenza scritto nella console (BF Admin), con il numero da
   chiamare e la mail se ci sono, e la mail di Barista Flow; la mail parte già con il nome del bar e la versione dell'app */
const BF_MAIL = 'barista.flow.io@gmail.com';
function aiutoBox() {
  const ct = String(servCache()?.contatto || '').trim(), tel = (ct.match(/\+?\d[\d .\/-]{5,}\d/) || [''])[0], mail = (ct.match(/[\w.+-]+@[\w-]+(?:\.[\w-]+)+/) || [''])[0];
  const c = cfg(), ver = appVersione();
  const scrivi = a => `mailto:${a}?subject=${encodeURIComponent(`Barista Flow: aiuto${c.nome ? ' per ' + c.nome : ''}`)}&body=${encodeURIComponent(`\n\n—\n${c.nome ? 'Bar: ' + c.nome + '\n' : ''}${ver ? 'Versione dell’app: ' + ver : ''}`)}`;
  const riga = (href, ic, t, s) => href ? `<a class="row" href="${esc(href)}">${av(ic, 'tint')}<span class="m"><b>${t}</b><span>${esc(s)}</span></span></a>` : `<div class="row">${av(ic, 'tint')}<span class="m"><b>${t}</b><span>${esc(s)}</span></span></div>`;
  const righe = [
    assOn() ? `<button type="button" class="row" data-act="assistente">${av(IC.chat, 'tint')}<span class="m"><b>Chiedi all’assistente</b><span>Come si usa l’app, i dati del bar; registra e modifica per te, con la tua conferma</span></span></button>`
      : aiutoOn() ? `<button type="button" class="row" data-act="assistente">${av(IC.chat, 'tint')}<span class="m"><b>Chiedi come si usa l’app</b><span>La chat Aiuto risponde su Barista Flow, passo per passo</span></span></button>` : '',
    ct ? riga(tel ? `tel:${tel.replace(/[^\d+]/g, '')}` : '', IC.phone, tel ? 'Chiama l’assistenza' : 'Assistenza', (mail && ct.split(/\s*[·|;,]\s*/).filter(x => x && x !== mail).join(' · ')) || ct) : '',
    mail && mail.toLowerCase() !== BF_MAIL ? riga(scrivi(mail), IC.mail, 'Scrivi all’assistenza', mail) : '',
    riga(scrivi(BF_MAIL), IC.mail, 'Scrivi a Barista Flow', BF_MAIL),
  ].join('');
  return `<div class="setgrp setaiuto"><h2>Aiuto</h2><div class="list">${righe}</div>
    <p class="about"><span class="logo">${LOGO}</span><span><b>Barista Flow</b>${ver ? ` · versione ${esc(ver)}` : ''}<br>Schede tecniche, lotti, scadenze, giacenze e prezzi.</span></p></div>`;
}
// Il tuo bar: nome, indirizzo e partita IVA, vendite, avvisi e calcoli; si salvano insieme
function impBar() {
  const c = cfg(), n = countSample(), reg = registered(), dis = S.ro ? 'disabled' : '';
  const bar = n && !reg
    ? `<div class="setgrp"><h2>Il bar</h2><div class="card regbox"><p>Non hai ancora registrato il bar. Con la registrazione nome, indirizzo e partita IVA compaiono nell'app e sulle schede che stampi, e i dati di esempio vengono cancellati.${claudeOk() && !attivato() ? ' Per registrarlo serve il codice di attivazione che ti dà chi ti ha installato Barista Flow.' : ''}</p><button type="button" class="btn pri w" data-act="register">Registra il tuo bar</button></div></div>`
    : `<div class="setgrp"><h2>Il bar</h2><div class="card">
      <label class="fld"><span>Nome del bar</span><input type="text" id="cfg-nome" name="nome" value="${esc(c.nome)}" placeholder="Es. Bar Centrale" ${dis}></label>
      <label class="fld"><span>Ragione sociale</span><input type="text" id="cfg-rag" name="ragione" value="${esc(c.ragione)}" placeholder="Es. Centrale s.r.l." ${dis}></label>
      <label class="fld"><span>Indirizzo</span><input type="text" id="cfg-ind" name="indirizzo" value="${esc(c.indirizzo)}" placeholder="Es. Via Roma 1, Cittanova" ${dis}></label>
      <div class="g2"><label class="fld"><span>Partita IVA</span><input type="text" id="cfg-piva" name="piva" value="${esc(c.piva)}" inputmode="numeric" ${dis}></label>
        <label class="fld"><span>Referente</span><input type="text" id="cfg-ref" name="referente" value="${esc(c.referente)}" placeholder="Nome e cognome" ${dis}></label></div>
      <div class="g2"><label class="fld"><span>Telefono</span><input type="tel" id="cfg-tel" name="telefono" value="${esc(c.telefono)}" ${dis}></label>
        <label class="fld"><span>Email</span><input type="email" id="cfg-email" name="email" value="${esc(c.email)}" autocapitalize="off" ${dis}></label></div>
      <p class="hint" style="margin:-4px 0 0">Nome, indirizzo e partita IVA compaiono in alto nell'app e sulle schede tecniche e sui documenti dei lotti che scarichi o stampi.${attivato() ? ' Tutti questi dati arrivano anche a chi ti ha installato Barista Flow, per la sua anagrafica dei clienti.' : ''}</p></div></div>`;
  return `<form id="cfgForm">${bar}
    <div class="setgrp"><h2>Vendite</h2><div class="card">
      <div class="opts" role="radiogroup" aria-label="Scarico delle vendite">
        <label class="opt"><input type="radio" name="vendite" value="banco" ${c.vendite ? 'checked' : ''} ${dis}><span><b>Scarico al Banco</b><small>Dopo lo scontrino fiscale si batte lo scontrino interno al Banco e i prodotti venduti escono dal magazzino.</small></span></label>
        <label class="opt"><input type="radio" name="vendite" value="scadenze" ${c.vendite ? '' : 'checked'} ${dis}><span><b>Solo scadenze</b><small>Il Banco si spegne. Dei lotti di produzione si seguono solo le scadenze: l’avviso prima, poi vanno in archivio. La rivendita resta negli acquisti e nei prezzi, senza giacenza. Le materie prime si scaricano sempre con le produzioni.</small></span></label>
      </div>
      <p class="hint" id="cfg-ven-nota" hidden>Premi «Salva impostazioni» qui sotto per applicare la scelta.</p></div></div>
    <div class="setgrp"><h2>Avvisi e calcoli</h2><div class="card">
      <div class="g2"><label class="fld"><span>Avviso scadenze (giorni prima)</span><input type="text" id="cfg-gg" name="giorniAvviso" inputmode="numeric" value="${esc(c.giorniAvviso)}" ${dis}></label>
      <label class="fld"><span>Segnala rincari oltre (%)</span><input type="text" id="cfg-sr" name="sogliaRincaro" inputmode="decimal" value="${esc(fmtIn(c.sogliaRincaro))}" ${dis}></label></div>
      <div class="g2"><label class="fld"><span>IVA sulle vendite (%)</span><input type="text" id="cfg-iva" name="iva" inputmode="decimal" value="${esc(fmtIn(c.iva))}" ${dis}></label></div>
      <p class="hint" style="margin:-4px 0 0">L'IVA serve solo a calcolare il food cost sul prezzo di vendita. In «Oggi» compare un avviso quando un prodotto comprato negli ultimi 30 giorni costa più della soglia rispetto all'acquisto precedente.</p>
    </div></div>
    ${S.ro ? '' : '<button type="submit" class="btn pri w">Salva impostazioni</button>'}</form>`;
}
function impLotti() {
  const c = cfg(), dis = S.ro ? 'disabled' : '';
  return `<form id="cfgForm">${lotCard(c, dis)}${S.ro ? '' : '<button type="submit" class="btn pri w">Salva impostazioni</button>'}</form>`;
}
// Servizio e collegamenti: l'attivazione (il ponte di chi gestisce il servizio) e lo script di Google del bar, con quello che fa
function impServizio() {
  const fa = postaOn() ? `${postaCard()}${notifCard()}${sincroCard()}` : '';
  return `<p class="muted setlead">Due collegamenti soltanto: l’attivazione, con l’indirizzo e il codice che ti dà chi ti ha installato Barista Flow, e lo script di Google del bar, che porta le fatture dalla posta, manda le notifiche e tiene insieme i dispositivi.</p>
    ${claudeCard()}${scriptCard()}${fa ? `<h2 class="setsub">Cosa fa lo script</h2>${fa}` : ''}`;
}
function impDati() {
  const n = countSample(), reg = registered();
  const prova = n ? `<div class="setgrp"><h2>Prova con i dati di esempio</h2><div class="card"><p>Stai usando ${n} elementi di esempio: un bar con quattro settimane di produzioni, acquisti e vendite e diciotto mesi di prezzi. ${reg ? 'Quando vuoi, cancellali per lavorare solo con i tuoi dati.' : 'Quando registri il tuo bar vengono cancellati, insieme a quello che hai inserito durante la prova.'}</p>
      ${S.ro ? '' : `<div class="acts">${reg ? '<button type="button" class="btn dan w" data-act="register">Cancella gli esempi</button>' : ''}<button type="button" class="btn w" data-act="reset-sample">Riporta gli esempi a oggi</button></div>
      <p class="hint" style="margin-top:10px">«Riporta gli esempi a oggi» rimette tutto come all'inizio, con scadenze e consegne aggiornate alla data di oggi.</p>`}</div></div>` : '';
  return `<p class="muted setlead">${esc(impDove())}</p>
    ${prova}
    ${archivioCard()}
    <div class="setgrp"><h2>Backup ed esportazioni</h2><div class="card"><p class="muted">Il backup contiene tutto: schede, acquisti, lotti, movimenti. Serve anche per spostare i dati su un altro dispositivo o sistema.</p>
      <div class="acts"><button type="button" class="btn dl" data-act="dl-backup">${IC.down}Esporta backup</button><label class="btn w">Importa backup<input type="file" accept="application/json,.json" data-file="import"></label><button type="button" class="btn dl" data-act="dl-csv">${IC.down}Giacenze in CSV</button></div>
      ${S.mode !== 'local' && !S.downloads ? '<p class="hint" style="margin-top:10px">Il download dei file non è disponibile in questa vista.</p>' : ''}</div></div>
    ${!n && !ownCount() && !S.ro ? `<div class="setgrp"><h2>Dati di esempio</h2><div class="card"><p>L'archivio è vuoto: puoi riempirlo con un bar di esempio per provare tutte le funzioni. ${reg ? 'Lo cancelli quando vuoi.' : 'Si cancella quando registri il tuo bar.'}</p><button type="button" class="btn w" data-act="load-sample">Carica i dati di esempio</button></div></div>` : ''}`;
}
