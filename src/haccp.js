/* ---------- registro HACCP: l'autocontrollo di tutti i giorni ----------
   Le schede del registro di autocontrollo come quelle di carta che il consulente lascia al bar: le temperature al
   mattino e le pulizie a fine giornata, confermate con un tocco da chi le ha fatte (il suo nome e l'ora valgono come la
   firma della riga). Se qualcosa non va, nella casella esce «NC» e si scrive cosa si è fatto. A fine mese il PDF con le
   stesse pagine della carta, da stampare e far firmare al responsabile dell'autocontrollo.
   Voci, intestazione e persone si impostano una volta (Impostazioni → Registro HACCP) o arrivano con il file del
   registro, preparato da chi installa Barista Flow ricopiando le schede di carta. Un giorno è un documento della
   raccolta «haccp» con la data come codice: {data, chiuso, temp: {chi, t, valori, spenti, nc}, pul: {chi, t, nc}}. */
const HC_FREQ = {G: 'Giornaliera', S: 'Settimanale', DU: 'Dopo l’uso'};
const HC_MAXCOL = 10;   // colonne per scheda, come sulla carta
const hcArr = x => Array.isArray(x) ? x : [];
const hcTxt = (s, n) => String(s ?? '').replace(/\s+/g, ' ').trim().slice(0, n);
const hcNum = v => { const n = typeof v === 'number' ? v : pnum(v); return isFinite(n) ? r6(n) : null; };

/* le impostazioni del registro, ripulite: quello che arriva da un file o da un'altra versione non rompe niente */
function hcNorm(x) {
  if (!x || typeof x !== 'object') return null;
  const seen = new Set();
  const idOf = (v, p, i) => { let k = /^[A-Za-z0-9_-]{1,40}$/.test(String(v.id || '')) ? String(v.id) : `${p}${i + 1}`; while (seen.has(k)) k += 'x'; seen.add(k); return k; };
  const pulizie = hcArr(x.pulizie).filter(v => v && hcTxt(v.nome, 60)).slice(0, 200).map((v, i) => ({id: idOf(v, 'p', i), nome: hcTxt(v.nome, 60), num: hcTxt(v.num, 8),
    freq: HC_FREQ[v.freq] ? v.freq : 'G', scheda: Math.min(20, Math.max(1, Math.round(+v.scheda) || 1))}));
  const temperature = hcArr(x.temperature).filter(v => v && hcTxt(v.nome, 60) && hcNum(v.solito) != null).slice(0, 60).map((v, i) => {
    const s = hcNum(v.solito), l = hcNum(v.limite);
    // senza limite: per il caldo il valore solito è il minimo; per il freddo il massimo, e per i congelatori -18 °C
    return {id: idOf(v, 't', i), nome: hcTxt(v.nome, 60), num: hcTxt(v.num, 8), solito: s, limite: l ?? (s < -18 ? -18 : s), spento: !!v.spento};
  });
  return {attivo: x.attivo !== false, ditta: hcTxt(x.ditta, 90), indirizzo: hcTxt(x.indirizzo, 90), comune: hcTxt(x.comune, 90), edizione: validIso(x.edizione) ? x.edizione : '', revisione: hcTxt(x.revisione, 12),
    dataRevisione: validIso(x.dataRevisione) ? x.dataRevisione : '', allegatoPulizie: hcTxt(x.allegatoPulizie ?? '2', 8), allegatoTemperature: hcTxt(x.allegatoTemperature ?? '8', 8),
    pulizie, temperature, persone: [...new Set(hcArr(x.persone).map(p => hcTxt(p, 40)).filter(Boolean))].slice(0, 30), dal: validIso(x.dal) ? x.dal : ''};
}
const hcfg = () => hcNorm(S.data.impostazioni.get('haccp'));
const hcOn = () => { const c = hcfg(); return !!(c && c.attivo && (c.pulizie.length || c.temperature.length)); };
async function hcSalvaCfg(next, quiet) { return put('impostazioni', 'haccp', {...next}, quiet); }

const hcCaldo = x => x.solito >= 20;
const hcFuori = (x, v) => v != null && x.limite != null && (hcCaldo(x) ? v < x.limite : v > x.limite);
const hcLimTxt = x => x.limite == null ? '' : hcCaldo(x) ? `almeno ${num(x.limite)} °C` : `fino a ${num(x.limite)} °C`;
const hcNome = x => `${x.nome}${x.num ? ' ' + x.num : ''}`;
const hcDeg = v => v == null ? '—' : `${num(v)} °C`;
const hcRec = iso => S.data.haccp.get(iso) || null;
const hcGiorni = mese => { const [y, m] = mese.split('-').map(Number), n = new Date(y, m, 0).getDate(); return Array.from({length: n}, (_, i) => `${mese}-${pad(i + 1)}`); };
const hcMeseNome = mese => new Date(+mese.slice(0, 4), +mese.slice(5, 7) - 1, 1).toLocaleDateString('it-IT', {month: 'long', year: 'numeric'});
const hcMeseCorrente = () => { const t = today().slice(0, 7), m = UI.hcMese; return /^\d{4}-\d{2}$/.test(m || '') && m <= t ? m : t; };
const hcMeseSposta = (mese, k) => { const d = new Date(+mese.slice(0, 4), +mese.slice(5, 7) - 1 + k, 1); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}`; };
const hcGiornoNome = iso => cap(new Date(+iso.slice(0, 4), +iso.slice(5, 7) - 1, +iso.slice(8, 10)).toLocaleDateString('it-IT', {weekday: 'long', day: 'numeric', month: 'long'}));
/* si registra oggi e, per chi se n'è dimenticato, fino a un mese indietro: la riga porta l'ora vera della conferma */
const hcScrivibile = iso => !S.ro && validIso(iso) && iso <= today() && daysBetween(iso, today()) <= 31;
const hcOra = t => { const d = new Date(+t || 0); return `${pad(d.getHours())}:${pad(d.getMinutes())}`; };
/* la firma della riga: «Sandro 08:12»; confermata un altro giorno, anche la data: «Sandro 29/11 09:15» */
function hcFirma(x, iso) {
  if (!x?.chi) return '';
  const d = new Date(+x.t || 0);
  return `${x.chi} ${isoOf(d) !== iso ? `${pad(d.getDate())}/${pad(d.getMonth() + 1)} ` : ''}${hcOra(x.t)}`;
}
const hcNnc = x => Object.keys(x?.nc || {}).length;

/* le pagine del registro: le schede pulizie con il loro numero, poi le temperature; al massimo 10 colonne per pagina */
function hcPagine(c) {
  const chunk = a => { const r = []; for (let i = 0; i < a.length; i += HC_MAXCOL) r.push(a.slice(i, i + HC_MAXCOL)); return r; };
  const pul = [...new Set(c.pulizie.map(v => v.scheda))].sort((a, b) => a - b).flatMap(n => chunk(c.pulizie.filter(v => v.scheda === n)));
  const tmp = chunk(c.temperature);
  return [...pul.map((voci, k) => ({tipo: 'pulizie', voci, i: k + 1, tot: pul.length})), ...tmp.map((voci, k) => ({tipo: 'temperature', voci, i: k + 1, tot: tmp.length}))];
}

/* ---------- in Oggi ---------- */
function haccpCard(sez = false) {   // sez: in cima alla sezione HACCP, dove il registro del mese è già sotto
  if (!hcOn()) return '';
  const c = hcfg(), t = today(), y = addDays(t, -1), r = hcRec(t), ry = hcRec(y), dal = c.dal || '0000';
  const riga = (k, iso, label) => {
    const x = hcRec(iso)?.[k === 't' ? 'temp' : 'pul'], nnc = hcNnc(x), ieri = iso !== t;
    const tot = k === 't' ? c.temperature.filter(v => !v.spento).length : c.pulizie.length;
    const sub = x ? `Fatte alle ${hcOra(x.t)} da ${x.chi}` : ieri ? 'Non registrate: se le avete fatte, confermale adesso'
      : k === 't' ? `${tot === 1 ? '1 attrezzatura' : tot + ' attrezzature'} da controllare` : `${tot} voci da spuntare`;
    const chip = !x ? '<span class="chip amb">Da fare</span>' : nnc ? `<span class="chip red">${nnc === 1 ? '1 non conforme' : nnc + ' non conformi'}</span>` : '<span class="chip okk">Fatto</span>';
    return `<button type="button" class="row" data-act="${k === 't' ? 'hc-temp' : 'hc-pul'}" data-d="${iso}">${av(x && !nnc ? IC.check : k === 't' ? IC.thermo : IC.clean, !x ? 'amb' : nnc ? 'red' : 'good')}<span class="m"><b>${esc(label)}</b><span>${esc(sub)}</span></span><span class="s">${chip}</span></button>`;
  };
  const rows = [];
  if (y >= dal && !ry?.chiuso) {   // ieri dimenticato: si vede qui, e chi le ha fatte può ancora confermarle
    if (c.temperature.length && !ry?.temp) rows.push(riga('t', y, 'Temperature di ieri'));
    if (c.pulizie.length && !ry?.pul) rows.push(riga('p', y, 'Pulizie di ieri'));
  }
  const ieri = rows.length;
  if (r?.chiuso) rows.push(`<div class="row has-act"><span class="row-main">${av(IC.info)}<span class="m"><b>Oggi siamo chiusi</b><span>Sulle schede di oggi c’è «chiuso»</span></span></span>${S.ro ? '' : '<button type="button" class="btn sm w" data-act="hc-aperto">Riapri</button>'}</div>`);
  else {
    if (c.temperature.length) rows.push(riga('t', t, 'Temperature'));
    if (c.pulizie.length) rows.push(riga('p', t, 'Pulizie'));
  }
  const da = !r?.chiuso && ((c.temperature.length && !r?.temp) || (c.pulizie.length && !r?.pul)), nc = hcNnc(r?.temp) + hcNnc(r?.pul);
  const tone = nc ? 'red' : da || ieri ? 'amb' : r?.chiuso ? '' : 'good';
  return `<section class="hc" id="${sez ? 'hc-sez' : 'hc-oggi'}" aria-label="${sez ? 'Controlli di oggi' : 'Registro HACCP'}"><div class="todo-h"><i class="dot ${tone}" aria-hidden="true"></i><h3>${sez ? 'Oggi' : 'Registro HACCP'}</h3>${sez ? '' : '<button type="button" class="lnk" data-act="nav" data-to="haccp">Registro del mese</button>'}</div>
    <div class="list">${rows.join('')}</div>
    ${!r && !S.ro ? '<p class="hc-foot"><button type="button" class="lnk" data-act="hc-chiuso">Oggi siamo chiusi</button></p>' : ''}</section>`;
}

/* ---------- conferma: chi ha controllato ---------- */
function hcChiIniziale(c, x) {
  if (x?.chi) return x.chi;
  const m = lsGet('bf-haccp-chi');
  if (m && c.persone.includes(m)) return m;
  return c.persone.length === 1 ? c.persone[0] : '';
}
const hcChiDi = (st, c) => (st.altro || !c.persone.length) ? hcTxt(st.nuovo, 40) : st.chi;
function hcChiHtml(st, c, ro) {
  if (ro) return '';
  const nuovo = st.altro || !c.persone.length;
  return `<div class="fld hc-chi"><span>Chi ha controllato</span>${c.persone.length ? `<div class="dchips">${c.persone.map(p => `<button type="button" class="dchip" data-act="hc-chi" data-v="${esc(p)}" aria-pressed="${!st.altro && st.chi === p}">${esc(p)}</button>`).join('')}<button type="button" class="dchip" data-act="hc-chi-altro" aria-pressed="${!!st.altro}">+ Altra persona</button></div>` : ''}
    ${nuovo ? `<label class="fld" style="margin:${c.persone.length ? '10px' : '2px'} 0 0"><span>${c.persone.length ? 'Nome' : 'Il tuo nome'}</span><input type="text" data-k="nuovo" id="hc-nuovo" value="${esc(st.nuovo)}" placeholder="Es. Sandro" maxlength="40" autocomplete="name"></label>` : ''}</div>`;
}
/* ridisegna il foglio tenendo il punto e il campo in cui eri */
function hcRepaint(o, el) {
  const b = $('.sh-body', o.el), y = b.scrollTop, k = el?.dataset?.k, s = el && typeof el.selectionStart === 'number' ? [el.selectionStart, el.selectionEnd] : null;
  paintSheet(o); b.scrollTop = y;
  if (!k) return;
  const i = $(`[data-k="${k}"]`, o.el); if (!i) return;
  i.focus({preventScroll: true}); if (s) { try { i.setSelectionRange(s[0], s[1]); } catch { /* campo senza selezione */ } }
}
/* salva un giorno: una conferma nuova tiene traccia della prima, se la si corregge */
async function hcScrivi(iso, k, x) {
  const prev = hcRec(iso), old = prev?.[k];
  if (old) x.prima = old.prima || {chi: old.chi, t: old.t};
  return put('haccp', iso, {...(prev ? strip(prev) : {}), data: iso, chiuso: false, [k]: x});
}
async function hcDopo(chi) {   // il nome usato resta proposto su questo telefono; un nome nuovo entra tra le persone
  lsSet('bf-haccp-chi', chi);
  const raw = S.data.impostazioni.get('haccp'), c = hcfg();
  if (raw && c && !c.persone.includes(chi)) await hcSalvaCfg({...strip(raw), persone: [...c.persone, chi]}, true);
}
const hcTitolo = (k, iso) => `${k}${iso === today() ? ' di oggi' : iso === addDays(today(), -1) ? ' di ieri' : ` del ${fmtD(iso)}`}`;
function hcPersona(x) { if (!x?.chi) return ''; const p = x.prima && (x.prima.chi !== x.chi || x.prima.t !== x.t) ? ` Prima conferma: ${hcFirma(x.prima, isoOf(new Date(+x.t)))}.` : ''; return `Confermate da ${x.chi} il ${fmtD(isoOf(new Date(+x.t)))} alle ${hcOra(x.t)}.${p}`; }

/* ---------- temperature: valori soliti già scritti, si guarda il display e si conferma ---------- */
function sheetTemp(iso = today()) {
  const c = hcfg(); if (!c || !validIso(iso)) return;
  const x = hcRec(iso)?.temp, ro = !hcScrivibile(iso);
  const st = {v: {}, off: {}, nc: {...(x?.nc || {})}, chi: hcChiIniziale(c, x), altro: false, nuovo: ''};
  for (const t of c.temperature) {
    st.off[t.id] = x ? hcArr(x.spenti).includes(t.id) : t.spento;
    st.v[t.id] = x?.valori?.[t.id] != null ? fmtIn(x.valori[t.id]) : fmtIn(t.solito);
  }
  const val = id => hcNum(st.v[id]);
  const ordine = [...c.temperature.filter(t => !st.off[t.id]), ...c.temperature.filter(t => st.off[t.id])];
  const riga = t => {
    const off = st.off[t.id], v = val(t.id), nc = !off && hcFuori(t, v), id = esc(t.id);
    const ctl = off ? (ro ? '' : `<button type="button" class="btn sm" data-act="hc-off" data-id="${id}">Riacceso</button>`)
      : ro ? `<span class="hc-v">${x ? esc(hcDeg(x.valori?.[t.id])) : '—'}</span>`
      : `<span class="bk-st hc-st"><button type="button" class="btn icon" data-act="hc-step" data-id="${id}" data-d="-1" aria-label="Un grado in meno: ${esc(hcNome(t))}">${IC.minus}</button><input type="text" inputmode="decimal" id="hc-v-${id}" data-k="v.${id}" value="${esc(st.v[t.id])}" aria-label="Temperatura di ${esc(hcNome(t))}, in gradi" autocomplete="off"><button type="button" class="btn icon" data-act="hc-step" data-id="${id}" data-d="1" aria-label="Un grado in più: ${esc(hcNome(t))}">${IC.plus}</button></span>`;
    const nota = !nc ? '' : ro ? `<p class="hc-nota-ro">${esc(st.nc[t.id] || '')}</p>`
      : `<label class="fld hc-nota"><span>Fuori limite: cosa hai fatto?</span><textarea data-k="nc.${id}" id="hc-n-${id}" rows="2" maxlength="300" placeholder="Es. prodotti spostati nel banco frigo, chiamato il tecnico">${esc(st.nc[t.id] || '')}</textarea></label>`;
    return `<div class="hc-r${nc ? ' nc' : ''}${off ? ' off' : ''}" id="hc-${id}"><span class="m"><b>${esc(hcNome(t))}</b><span>${off ? 'Spento' : nc ? `Fuori limite: ${esc(hcLimTxt(t))}` : esc(cap(hcLimTxt(t)))}</span></span>${ctl}
      ${!off && !ro ? `<button type="button" class="lnk hc-sp" data-act="hc-off" data-id="${id}">È spento</button>` : ''}${nota}</div>`;
  };
  openSheet({form: !ro, st, title: hcTitolo('Temperature', iso),
    body: () => `${ro ? `<p class="hint hc-intro">${x ? esc(hcPersona(x)) : hcRec(iso)?.chiuso ? 'Il bar era chiuso.' : 'Non registrate.'}</p>` : `<p class="hint hc-intro">Guarda i display: se segnano questi valori tocca <b>Confermo</b>. Se uno è diverso, correggilo.</p>`}
      <div class="list hc-list">${ordine.map(riga).join('')}</div>
      ${hcChiHtml(st, c, ro)}<p class="err" id="ferr" role="alert"></p>`,
    foot: () => ro ? '' : `<button type="button" class="btn" data-act="close">Annulla</button><button type="button" class="btn pri" data-act="save">${x ? 'Salva le correzioni' : 'Confermo'}</button>`,
    onField: (k, o, kind, el) => {
      if (!k.startsWith('v.')) return;
      const id = k.slice(2), t = c.temperature.find(z => z.id === id); if (!t) return;
      if (hcFuori(t, val(id)) !== !!$(`#hc-${CSS.escape(id)}`, o.el)?.classList.contains('nc')) hcRepaint(o, el);
    },
    onSave: async o => {
      const valori = {}, nc = {}, spenti = c.temperature.filter(t => st.off[t.id]).map(t => t.id);
      for (const t of c.temperature) {
        if (st.off[t.id]) continue;
        const v = val(t.id);
        if (v == null || v < -60 || v > 300) return ferr(o, `Scrivi la temperatura di ${hcNome(t)}.`);
        valori[t.id] = v;
        if (hcFuori(t, v)) { const n = hcTxt(st.nc[t.id], 300); if (!n) return ferr(o, `${hcNome(t)} è fuori limite: scrivi cosa hai fatto.`); nc[t.id] = n; }
      }
      const chi = hcChiDi(st, c); if (!chi) return ferr(o, 'Scegli chi ha controllato le temperature.');
      if (!(await hcScrivi(iso, 'temp', {chi, t: Date.now(), valori, spenti, nc}))) return;
      // acceso o spento vale anche per i giorni dopo
      const raw = S.data.impostazioni.get('haccp');
      if (iso === today() && raw && c.temperature.some(t => !!st.off[t.id] !== t.spento)) await hcSalvaCfg({...strip(raw), temperature: hcArr(raw.temperature).map(t => ({...t, spento: !!st.off[t.id]}))}, true);
      await hcDopo(chi);
      o.dirty = false; closeSheet(); buzz();
      const n = Object.keys(nc).length;
      toast(n ? `Temperature registrate: ${n === 1 ? '1 non conformità' : n + ' non conformità'}` : `Temperature registrate alle ${hcOra(Date.now())}`, n > 0);
    }});
}

/* ---------- pulizie: tutto conforme con un tocco; una voce toccata diventa «NC» e chiede cosa si è fatto ---------- */
function sheetPul(iso = today()) {
  const c = hcfg(); if (!c || !validIso(iso)) return;
  const x = hcRec(iso)?.pul, ro = !hcScrivibile(iso);
  const st = {no: Object.fromEntries(Object.keys(x?.nc || {}).map(k => [k, true])), nc: {...(x?.nc || {})}, chi: hcChiIniziale(c, x), altro: false, nuovo: ''};
  const pag = hcPagine(c).filter(p => p.tipo === 'pulizie');
  const riga = v => {
    const no = !!st.no[v.id], id = esc(v.id);
    const nota = !no ? '' : ro ? `<p class="hc-nota-ro">${esc(st.nc[v.id] || '')}</p>`
      : `<label class="fld hc-nota"><span>Cosa non va e cosa hai fatto?</span><textarea data-k="nc.${id}" id="hc-n-${id}" rows="2" maxlength="300" placeholder="Es. affettatrice da rifare: pulita di nuovo a fine servizio">${esc(st.nc[v.id] || '')}</textarea></label>`;
    return `<div class="hc-r${no ? ' nc' : ''}" id="hc-${id}"><span class="m"><b>${esc(hcNome(v))}</b><span>${no ? 'Non conforme' : esc(HC_FREQ[v.freq])}</span></span>${ro
      ? `<span class="hc-c ro" aria-pressed="${no}">${no ? 'NC' : x ? 'C' : '—'}</span>`
      : `<button type="button" class="hc-c" data-act="hc-nc" data-id="${id}" aria-pressed="${no}" aria-label="${esc(hcNome(v))}: ${no ? 'non conforme, tocca per tornare conforme' : 'conforme, tocca se non lo è'}">${no ? 'NC' : 'C'}</button>`}${nota}</div>`;
  };
  openSheet({form: !ro, st, title: hcTitolo('Pulizie', iso),
    body: () => `${ro ? `<p class="hint hc-intro">${x ? esc(hcPersona(x)) : hcRec(iso)?.chiuso ? 'Il bar era chiuso.' : 'Non registrate.'}</p>` : `<p class="hint hc-intro">Se è tutto pulito e in ordine tocca <b>Confermo</b>: ogni voce prende la C. Se qualcosa non va, tocca la sua C e scrivi cosa hai fatto.</p>`}
      ${pag.map(p => `<h3 class="hc-h3">Scheda ${p.i} di ${p.tot}</h3><div class="list hc-list">${p.voci.map(riga).join('')}</div>`).join('')}
      ${hcChiHtml(st, c, ro)}<p class="err" id="ferr" role="alert"></p>`,
    foot: () => ro ? '' : `<button type="button" class="btn" data-act="close">Annulla</button><button type="button" class="btn pri" data-act="save">${x ? 'Salva le correzioni' : 'Confermo'}</button>`,
    onSave: async o => {
      const nc = {};
      for (const v of c.pulizie) if (st.no[v.id]) { const n = hcTxt(st.nc[v.id], 300); if (!n) return ferr(o, `${hcNome(v)} non è conforme: scrivi cosa hai fatto.`); nc[v.id] = n; }
      const chi = hcChiDi(st, c); if (!chi) return ferr(o, 'Scegli chi ha fatto le pulizie.');
      if (!(await hcScrivi(iso, 'pul', {chi, t: Date.now(), nc}))) return;
      await hcDopo(chi);
      o.dirty = false; closeSheet(); buzz();
      const n = Object.keys(nc).length;
      toast(n ? `Pulizie registrate: ${n === 1 ? '1 non conformità' : n + ' non conformità'}` : `Pulizie registrate alle ${hcOra(Date.now())}`, n > 0);
    }});
}

/* ---------- giorno chiuso ---------- */
async function hcChiuso(on, iso = today()) {
  if (!guard() || !hcScrivibile(iso)) return;
  const r = hcRec(iso), quando = iso === today() ? 'Oggi' : `Il ${fmtD(iso)}`;
  if (on) {
    if (r?.temp || r?.pul) { toast(`${quando} ci sono già registrazioni: il giorno risulta aperto.`, true); return; }
    if (!(await ask(`${quando} il bar è chiuso? Sulle schede del registro quel giorno comparirà «chiuso».`, 'Sì, è chiuso'))) return;
    if (await put('haccp', iso, {data: iso, chiuso: true, t: Date.now()})) { if (top()?.isGiorno) closeSheet(); toast('Segnato come giorno di chiusura'); }
  } else if (r?.chiuso && !r.temp && !r.pul) {
    if (await del('haccp', iso)) { if (top()?.isGiorno) closeSheet(); toast('Giorno riaperto: ora si possono registrare temperature e pulizie'); }
  }
}

/* ---------- il registro del mese ---------- */
function vHaccp() {
  const c = hcfg();
  const head = `<section id="v-haccp"><div class="ph"><div><h1>Registro HACCP</h1><p>Temperature e pulizie di ogni giorno, con le stesse schede del registro di carta. A fine mese si scarica il PDF, si stampa e lo firma il responsabile.</p></div></div><div class="subnav">${hcNav('haccp')}</div>`;
  if (!c) return head + empty('Il registro non è ancora impostato: si imposta in Impostazioni → Registro HACCP.', IC.reg) + `<p style="margin-top:16px"><a class="btn" href="#impostazioni/haccp">Vai alle impostazioni</a></p></section>`;
  const t = today(), mese = hcMeseCorrente(), dal = c.dal || '0000';
  const giorni = hcGiorni(mese).filter(d => d <= t && d >= dal).reverse();
  let fattiT = 0, fattiP = 0, chiusi = 0, nnc = 0;
  const rows = giorni.map(d => {
    const r = hcRec(d), n = +d.slice(8, 10);
    if (r?.chiuso) { chiusi++; return `<button type="button" class="row" data-act="hc-giorno" data-d="${d}">${av(String(n))}<span class="m"><b>${esc(hcGiornoNome(d))}</b><span>Chiuso</span></span></button>`; }
    if (r?.temp) fattiT++; if (r?.pul) fattiP++;
    const k = hcNnc(r?.temp) + hcNnc(r?.pul); nnc += k;
    const manca = (c.temperature.length && !r?.temp) || (c.pulizie.length && !r?.pul);
    const parti = [c.temperature.length ? (r?.temp ? `Temperature: ${hcFirma(r.temp, d)}` : 'Temperature da registrare') : '', c.pulizie.length ? (r?.pul ? `Pulizie: ${hcFirma(r.pul, d)}` : 'Pulizie da registrare') : ''].filter(Boolean);
    const chips = `${k ? `<span class="chip red">${k === 1 ? '1 non conforme' : k + ' non conformi'}</span>` : ''}${manca ? `<span class="chip amb">${d === t ? 'Da fare' : 'Manca'}</span>` : ''}`;
    return `<button type="button" class="row" data-act="hc-giorno" data-d="${d}">${av(String(n), k ? 'red' : manca ? 'amb' : 'good')}<span class="m"><b>${esc(hcGiornoNome(d))}</b>${parti.map(p => `<span>${esc(p)}</span>`).join('')}${chips ? `<span class="mc">${chips}</span>` : ''}</span></button>`;
  }).join('');
  const aperti = giorni.length - chiusi, nome = hcMeseNome(mese);
  const sintesi = !giorni.length ? '' : [c.temperature.length ? `temperature ${fattiT} su ${aperti}` : '', c.pulizie.length ? `pulizie ${fattiP} su ${aperti}` : ''].filter(Boolean).join(', ');
  return head + (mese === t.slice(0, 7) ? haccpCard(true) : '') + `<div class="hc-mese"><button type="button" class="btn icon" data-act="hc-mese" data-d="-1" aria-label="Mese prima" ${mese.slice(0, 7) <= dal.slice(0, 7) ? 'disabled' : ''}>${IC.left}</button><b>${esc(cap(nome))}</b><button type="button" class="btn icon" data-act="hc-mese" data-d="1" aria-label="Mese dopo" ${mese >= t.slice(0, 7) ? 'disabled' : ''}>${IC.right}</button></div>
    ${giorni.length ? `<p class="finding">${esc(cap(sintesi))}${chiusi ? `, ${chiusi === 1 ? '1 giorno chiuso' : chiusi + ' giorni chiusi'}` : ''}${nnc ? `. ${nnc === 1 ? '1 non conformità' : nnc + ' non conformità'}.` : '.'}</p>` : ''}
    <div class="acts hc-acts"><button type="button" class="btn pri" data-act="hc-pdf" data-m="${mese}">${IC.down}PDF di ${esc(nome)}</button><button type="button" class="btn w" data-act="hc-edit">Voci del registro</button></div>
    ${rows ? `<div class="list" id="hc-giorni">${rows}</div>` : empty(mese < dal.slice(0, 7) ? `Il registro in Barista Flow parte dal ${fmtD(dal)}.` : 'Nessun giorno da mostrare.', IC.cal)}</section>`;
}
function sheetHcGiorno(iso) {
  if (!validIso(iso)) return;
  openSheet({live: true, small: true, isGiorno: true, title: hcGiornoNome(iso),
    body: () => {
      const c = hcfg(), r = hcRec(iso); if (!c) return '';
      const can = hcScrivibile(iso);
      const riga = (k, lab) => { const x = r?.[k === 't' ? 'temp' : 'pul'], n = hcNnc(x); return `<button type="button" class="row" data-act="${k === 't' ? 'hc-temp' : 'hc-pul'}" data-d="${iso}">${av(x && !n ? IC.check : k === 't' ? IC.thermo : IC.clean, !x ? 'amb' : n ? 'red' : 'good')}<span class="m"><b>${lab}</b><span>${x ? esc(`${hcFirma(x, iso)}${n ? ` · ${n === 1 ? '1 non conforme' : n + ' non conformi'}` : ''}`) : can ? 'Da registrare' : 'Non registrate'}</span></span></button>`; };
      if (r?.chiuso) return `<p>Il bar era chiuso.</p>${can ? '<div class="acts"><button type="button" class="btn w" data-act="hc-aperto-g" data-d="' + iso + '">Era aperto: riapri il giorno</button></div>' : ''}`;
      return `<div class="list">${c.temperature.length ? riga('t', 'Temperature') : ''}${c.pulizie.length ? riga('p', 'Pulizie') : ''}</div>
        ${can && !r ? `<p style="margin-top:14px"><button type="button" class="lnk" data-act="hc-chiuso-g" data-d="${iso}">Quel giorno il bar era chiuso</button></p>` : ''}`;
    }});
}

/* ---------- PDF del mese: le stesse pagine del registro di carta ---------- */
function registroPdf(c, mese) {
  const d = pdfDoc(), W = d.W, M = 30, CW = W - 2 * M, oggi = today(), giorni = hcGiorni(mese), dal = c.dal || '0000';
  const gg = iso => `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(2, 4)}`;
  const testata = () => {
    const y0 = 26, h1 = 24, h2 = 13, h3 = 17, h = h1 + h2 + h3, wl = 104, wr = 78, wm = CW - wl - wr, x1 = M + wl, x2 = x1 + wm, q = wm / 4, lw = .8;
    d.box(M, y0, CW, h, lw);
    d.line(x1, y0, x1, y0 + h, 0, lw); d.line(x2, y0, x2, y0 + h, 0, lw);
    d.line(x1, y0 + h1, x2, y0 + h1, 0, lw); d.line(x1, y0 + h1 + h2, x2, y0 + h1 + h2, 0, lw);
    d.line(x1 + wm / 2, y0 + h1, x1 + wm / 2, y0 + h, 0, lw);
    d.line(x1 + q, y0 + h1 + h2, x1 + q, y0 + h, 0, lw); d.line(x1 + 3 * q, y0 + h1 + h2, x1 + 3 * q, y0 + h, 0, lw);
    pdfWrap(c.ditta, wl - 10, 9).slice(0, 4).forEach((ln, i) => d.text(M + 5, y0 + 12 + i * 10.5, ln, 9));
    d.text(x1 + wm / 2, y0 + 16, 'REGISTRO AUTOCONTROLLO ALIMENTARE', 10.5, {align: 'center'});
    d.text(x1 + wm / 4, y0 + h1 + 9.5, 'EDIZIONE REGISTRO', 7.5, {align: 'center'});
    d.text(x1 + 3 * wm / 4, y0 + h1 + 9.5, 'REVISIONE REGISTRO', 7.5, {align: 'center'});
    const y3 = y0 + h1 + h2 + 11.5;
    d.text(x1 + q / 2, y3, 'DATA:', 8, {align: 'center'});
    d.text(x1 + 1.5 * q, y3, c.edizione ? fmtD(c.edizione) : '', 8, {align: 'center'});
    d.text(x1 + 2.5 * q, y3, c.revisione ? `REV.${c.revisione}` : 'REV.', 8, {align: 'center'});
    d.text(x1 + 3.5 * q, y3, `DATA:${c.dataRevisione ? fmtD(c.dataRevisione) : ''}`, 8, {align: 'center'});
    d.text(x2 + wr / 2, y0 + h / 2 + 4, 'HACCP', 12, {align: 'center'});
  };
  const firme = () => {
    const y = 758;
    d.text(M, y, 'Data', 9); d.line(M, y + 22, M + 120, y + 22, 0, .6);
    d.text(W - M - 200, y, 'Responsabile Autocontrollo', 9); d.line(W - M - 200, y + 22, W - M, y + 22, 0, .6);
  };
  // la copertina, come la prima pagina del registro di carta: norme, ditta e indirizzo, più il mese delle schede
  d.page(); testata();
  let yc = 292;
  d.text(W / 2, yc, 'REGISTRO AUTOCONTROLLO ALIMENTARE', 20, {align: 'center', bold: true}); yc += 36;
  pdfWrap(HC_NORME, CW - 40, 11.5).forEach(ln => { d.text(W / 2, yc, ln, 11.5, {align: 'center', bold: true}); yc += 16; });
  yc += 46;
  [c.ditta || cfg().nome, c.indirizzo, c.comune].filter(Boolean).forEach(ln => pdfWrap(ln, CW - 40, 16).forEach(l => { d.text(W / 2, yc, l, 16, {align: 'center', bold: true}); yc += 23; }));
  d.text(W / 2, Math.max(yc + 60, 620), `Schede di ${hcMeseNome(mese)}`, 12, {align: 'center'});
  // le non conformità sotto la tabella; se non ci stanno continuano su una pagina in più, con la stessa testata
  const note = (righe, y, titolo) => {
    let first = true;
    while (righe.length) {
      if (first) { d.text(M, y, 'Non conformità e azioni correttive', 8.5, {bold: true}); y += 11; first = false; }
      const ls = pdfWrap(righe[0], CW, 7.5);
      if (y + ls.length * 9.5 > 744) {
        firme(); d.page(); testata(); d.text(W / 2, 98, `${titolo}: non conformità (continua)`, 11, {align: 'center'}); y = 118; first = true; continue;
      }
      ls.forEach(ln => { d.text(M, y, ln, 7.5); y += 9.5; });
      righe.shift(); y += 1.5;
    }
  };
  for (const p of hcPagine(c)) {
    const pul = p.tipo === 'pulizie';
    d.page(); testata();
    const last = giorni[giorni.length - 1];
    const titolo = `${pul ? 'Scheda Pulizie' : 'Scheda Temperature'} dal ${gg(giorni[0])} al ${gg(last)} (Allegato ${pul ? c.allegatoPulizie : c.allegatoTemperature}) Scheda n° ${p.i}/${p.tot}`;
    d.text(W / 2, 98, titolo, 11, {align: 'center'});
    const top = 108, hh = 78, wD = 46, wF = 72, wc = (CW - wD - wF) / p.voci.length, rh = Math.min(16, (690 - top - hh) / giorni.length);
    const xs = [M, M + wD, ...p.voci.map((_, i) => M + wD + (i + 1) * wc)], xF = xs[xs.length - 1], bottom = top + hh + giorni.length * rh;
    // intestazioni delle colonne, scritte in verticale come sulla carta
    const vert = (x, w, s, size = 7.5) => {
      const lh = size * 1.12, ls = pdfWrap(s, hh - 8, size).slice(0, Math.max(1, Math.floor((w - 3) / lh)));
      const x0 = x + (w - ((ls.length - 1) * lh + size)) / 2 + size * .78;
      ls.forEach((ln, k) => d.textR(x0 + k * lh, top + hh - 4, ln, size));
    };
    vert(M, wD, 'DATA', 8);
    p.voci.forEach((v, i) => vert(xs[i + 1], wc, pul ? `${hcNome(v)} (${v.freq})` : hcNome(v)));
    vert(xF, wF, 'FIRMA', 8);
    // la griglia
    d.box(M, top, CW, bottom - top, .8);
    [...xs.slice(1), xF].forEach(x => d.line(x, top, x, bottom, 0, .5));
    d.line(M, top + hh, M + CW, top + hh, 0, .8);
    for (let i = 1; i < giorni.length; i++) d.line(M, top + hh + i * rh, M + CW, top + hh + i * rh, 0, .35);
    const righe = [];
    giorni.forEach((iso, i) => {
      const y = top + hh + i * rh, yb = y + rh / 2 + 2.8, r = hcRec(iso);
      d.text(M + wD / 2, yb, gg(iso), 7.5, {align: 'center'});
      if (iso > oggi || iso < dal || !r) return;
      if (r.chiuso) { d.rect(xs[1] + .5, y + .5, xF - xs[1] - 1, rh - 1, 1); d.text(xs[1] + (xF - xs[1]) / 2, yb, 'CHIUSO', 7.5, {align: 'center', bold: true, gray: .45}); return; }
      const x = pul ? r.pul : r.temp; if (!x) return;
      p.voci.forEach((v, k) => {
        const cx = xs[k + 1] + wc / 2, ncs = x.nc?.[v.id];
        if (pul) d.text(cx, yb, ncs ? 'NC' : 'C', 8, {align: 'center', bold: !!ncs});
        else if (hcArr(x.spenti).includes(v.id)) d.line(cx, y, cx, y + rh, .25, .8);   // spento: la colonna barrata, come a mano
        else if (x.valori?.[v.id] != null) d.text(cx, yb, `${num(x.valori[v.id])}${ncs ? ' NC' : ''}`, 8, {align: 'center', bold: !!ncs});
        if (ncs) righe.push(`${gg(iso).slice(0, 5)} · ${hcNome(v)}${pul ? '' : ` a ${hcDeg(x.valori?.[v.id])}`}: ${ncs} (${x.chi})`);
      });
      // la firma della riga: nome e ora di chi ha confermato
      let f = hcFirma(x, iso), sz = 7;
      while (sz > 5.4 && pdfLarg(f, sz) > wF - 6) sz -= .3;
      while (f.length > 4 && pdfLarg(f, sz) > wF - 6) f = f.slice(0, -2);
      d.text(xF + wF / 2, yb, f, sz, {align: 'center'});
    });
    note(righe, bottom + 14, pul ? `Scheda Pulizie n° ${p.i}/${p.tot}` : `Scheda Temperature n° ${p.i}/${p.tot}`);
    firme();
  }
  const nome = hcMeseNome(mese);
  return d.out(`Registro autocontrollo alimentare ${nome}`, `${c.ditta ? c.ditta + ' · ' : ''}Registro autocontrollo alimentare di ${nome} · Barista Flow, ${fmtD(oggi)}`);
}
function hcScaricaPdf(mese) {
  const c = hcfg(); if (!c || !/^\d{4}-\d{2}$/.test(mese || '')) return;
  if (!hcPagine(c).length) { toast('Nel registro non ci sono voci: aggiungile da Voci del registro.', true); return; }
  saveFile(`Registro HACCP ${hcMeseNome(mese)}.pdf`, registroPdf(c, mese));
}

/* ---------- impostazioni: il registro si importa dal file o si imposta a mano ---------- */
const HC_NORME = 'Sistema HACCP conforme a Regolamento (CE) n. 178/2002 - artt. 18 e 19 - Regolamento (CE) n. 852/2004 art. 5';
/* i documenti HACCP in Impostazioni: ci sono anche senza il registro */
function dhSetCard() {
  const n = dhAttivi().length, u = dhDaRinnovare().length;
  return `<div class="card dh-set"><p><b>Documenti HACCP</b><br><span class="muted">${n ? `${n === 1 ? '1 documento' : n + ' documenti'}${u ? `, ${u === 1 ? '1 da rinnovare' : u + ' da rinnovare'}` : ', in regola'}` : 'Attestati del personale, analisi, disinfestazione e manutenzioni, con le scadenze.'}</span></p>
    <div class="acts"><button type="button" class="btn w" data-act="nav" data-to="dochaccp">${n ? 'Apri i documenti' : 'Aggiungi i documenti'}</button></div></div>`;
}
function haccpSetCard() {
  if (S.mode === 'loading') return '';
  const c = hcfg(), dis = S.ro ? 'disabled' : '';
  const p = S.ro ? null : hcPronto();
  if (!c) return `<div class="setgrp" id="haccp-set"><h2>Registro HACCP</h2><div class="card">
      <p>Le schede del registro di autocontrollo, temperature e pulizie, si compilano dal telefono con un tocco al giorno. A fine mese esce il PDF con le stesse pagine della carta, da stampare e firmare.</p>
      ${p ? `<p class="hc-pronto-set">Pronto per questo bar: <b>${esc(p.ditta || cfg().nome)}</b><br><span class="muted">${hcConta(p)}</span></p>` : ''}
      <div class="acts">${p ? '<button type="button" class="btn pri w" data-act="hc-pronto">Usa questo registro</button>' : ''}<label class="btn ${p ? '' : 'pri '}w">Importa il registro<input type="file" accept="application/json,.json" data-file="haccp" ${dis}></label><button type="button" class="btn w" data-act="hc-nuovo">Ricopia a mano le schede</button></div>
      <p class="hint" style="margin-top:10px">Il file del registro lo prepara chi ti ha installato Barista Flow, ricopiando le schede di carta del consulente HACCP.</p></div>${dhSetCard()}</div>`;
  const ns = new Set(c.pulizie.map(v => v.scheda)).size;
  return `<div class="setgrp" id="haccp-set"><h2>Registro HACCP</h2><div class="card">
      <p><b>${esc(c.ditta || cfg().nome || 'Registro di autocontrollo')}</b>${c.indirizzo || c.comune ? `<br><span class="muted">${esc([c.indirizzo, c.comune].filter(Boolean).join(', '))}</span>` : ''}<br><span class="muted">${c.pulizie.length} ${c.pulizie.length === 1 ? 'voce' : 'voci'} di pulizia${ns ? ` in ${ns === 1 ? '1 scheda' : ns + ' schede'}` : ''} · ${c.temperature.length === 1 ? '1 temperatura' : c.temperature.length + ' temperature'}${c.persone.length ? ' · ' + esc(c.persone.join(', ')) : ''}</span></p>
      <p class="muted" style="margin-top:6px">${c.attivo ? 'Ha la sua sezione, HACCP, e i controlli di ogni giorno sono anche in Oggi.' : 'Nascosto: niente sezione e niente controlli in Oggi. Le registrazioni restano, e il registro si apre da qui.'}</p>
      <div class="acts"><button type="button" class="btn" data-act="nav" data-to="haccp">Apri il registro</button><button type="button" class="btn w" data-act="hc-edit">Voci e intestazione</button><button type="button" class="btn w" data-act="hc-attivo">${c.attivo ? 'Nascondi il registro' : 'Mostra il registro'}</button>${p && hcVoci(p) !== hcVoci(c) ? '<button type="button" class="btn w" data-act="hc-pronto">Usa il registro preparato</button>' : ''}<label class="btn w">Sostituisci con un file<input type="file" accept="application/json,.json" data-file="haccp" ${dis}></label></div></div>${dhSetCard()}</div>`;
}
async function hcNuovo() {
  if (!guard() || hcfg()) return;
  if (!(await hcSalvaCfg({attivo: true, ditta: cfg().nome, indirizzo: '', comune: '', edizione: '', revisione: '', dataRevisione: '', allegatoPulizie: '2', allegatoTemperature: '8', pulizie: [], temperature: [], persone: [], dal: today()}))) return;
  toast('Ricopia le colonne di ogni scheda come sono sulla carta, nello stesso ordine.');
  sheetHcEdit();
}
/* il file del registro: quello preparato per il bar ({tipo: 'registro-haccp', registro}) o un backup che lo contiene */
async function hcImporta(file) {
  if (!guard()) return;
  let obj; try { obj = JSON.parse(await file.text()); } catch { toast('Il file non è un registro valido.', true); return; }
  const raw = obj?.tipo === 'registro-haccp' ? obj.registro : obj?.app === 'barista-flow' ? hcArr(obj.dati?.impostazioni).find(x => x?.id === 'haccp') : obj;
  const n = hcNorm(raw);
  if (!n || (!n.pulizie.length && !n.temperature.length)) { toast('Nel file non c’è un registro HACCP di Barista Flow.', true); return; }
  await hcImposta(n, true);
}
const hcConta = n => { const ns = new Set(n.pulizie.map(v => v.scheda)).size; return `${n.pulizie.length} voci di pulizia${ns ? ` in ${ns === 1 ? '1 scheda' : ns + ' schede'}` : ''} e ${n.temperature.length === 1 ? '1 temperatura' : n.temperature.length + ' temperature'}`; };
// mette il registro n al posto di quello di adesso. Se le voci sono diverse (stesso codice, nome diverso) i giorni già registrati
// finirebbero sulle voci sbagliate: si avvisa e si cancellano. chiedi: conferma prima anche quando non si cancella niente
async function hcImposta(n, chiedi) {
  const prev = hcfg(), key = v => v.nome.toLowerCase().replace(/\s+/g, ' ');
  const prima = new Map(prev ? [...prev.pulizie, ...prev.temperature].map(v => [v.id, key(v)]) : []);
  const vecchi = [...n.pulizie, ...n.temperature].some(v => prima.has(v.id) && prima.get(v.id) !== key(v)) ? [...S.data.haccp.keys()] : [], uno = vecchi.length === 1;
  const msg = `Imposto il registro${n.ditta ? ` «${n.ditta}»` : ''}: ${hcConta(n)}.${prev ? ` Prende il posto di quello di adesso${vecchi.length ? '.' : '; le registrazioni dei giorni restano.'}` : ''}`
    + (vecchi.length ? ` Le voci sono diverse: ${uno ? 'il giorno già registrato lo cancello' : `i ${vecchi.length} giorni già registrati li cancello`}, perché sulle voci nuove ${uno ? 'sarebbe sbagliato' : 'sarebbero sbagliati'}. Se ${uno ? 'ti serve' : 'ti servono'}, prima scarica il PDF.` : '');
  if ((chiedi || vecchi.length) && !(await ask(msg, vecchi.length ? 'Imposta e cancella' : 'Imposta il registro', !!vecchi.length))) return false;
  for (const id of vecchi) await del('haccp', id, true);
  const doc = {...n, persone: [...new Set([...(prev?.persone || []), ...n.persone])], dal: vecchi.length ? n.dal || today() : prev?.dal || n.dal || today()};
  if (!(await hcSalvaCfg(doc))) return false;
  toast('Registro HACCP impostato: lo trovi nella sezione HACCP.'); return true;
}
/* registri preparati: chi installa l'app ricopia le schede di carta di un bar e le mette nell'app con registro_pronto.py.
   Nel codice pubblico sono cifrati con il nome del bar: li apre solo un bar che si chiama così, e l'app li propone in Oggi e in Impostazioni */
const HC_PRONTI = /*REGISTRI_PRONTI*/[];
const hcNomi = nome => {   // le parole del nome, attaccate: «Bar Centrale» prova barcentrale, bar, centrale
  const t = String(nome || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim().split(' ').filter(Boolean).slice(0, 12), out = new Set();
  for (let i = 0; i < t.length; i++) for (let j = i + 1; j <= Math.min(t.length, i + 6); j++) out.add(t.slice(i, j).join(''));
  return [...out];
};
async function hcCercaPronto(nome) {
  if (!HC_PRONTI.length || !globalThis.crypto?.subtle) return null;
  const sha = async x => new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(x)));
  const hex = b => [...b].map(x => x.toString(16).padStart(2, '0')).join(''), bin = x => Uint8Array.from(atob(x), ch => ch.charCodeAt(0));
  for (const k of hcNomi(nome)) for (const e of HC_PRONTI) {
    if (hex(await sha(`bf-registro-tag|${e.s}|${k}`)).slice(0, 16) !== e.t) continue;
    try {
      const chiave = await crypto.subtle.importKey('raw', await sha(`bf-registro-chiave|${e.s}|${k}`), 'AES-GCM', false, ['decrypt']);
      const n = hcNorm(JSON.parse(new TextDecoder().decode(await crypto.subtle.decrypt({name: 'AES-GCM', iv: bin(e.iv)}, chiave, bin(e.d))))?.registro);
      if (n && (n.pulizie.length || n.temperature.length)) return n;
    } catch {}
  }
  return null;
}
// il registro preparato per il nome del bar di adesso: si cerca una volta per nome, e quando c'è si ridisegna
function hcPronto() {
  const nome = cfg().nome || '', p = UI.hcPronto;
  if (p?.nome === nome) return p.reg;
  if (p?.cerca !== nome) {
    UI.hcPronto = {cerca: nome};
    hcCercaPronto(nome).then(reg => { if (UI.hcPronto?.cerca !== nome) return; UI.hcPronto = {nome, reg}; if (reg) bump(); }, () => { UI.hcPronto = {nome, reg: null}; });
  }
  return null;
}
const hcVoci = c => JSON.stringify([c.pulizie.map(v => [v.id, v.nome, v.num, v.freq, v.scheda]), c.temperature.map(v => [v.id, v.nome, v.num, v.solito, v.limite])]);
function hcProntoCard() {   // in Oggi, quando il registro non c'è ancora
  if (S.mode === 'loading' || S.ro || hcfg()) return '';
  const p = hcPronto(); if (!p) return '';
  return `<section class="hc" id="hc-pronto" aria-label="Registro HACCP pronto"><div class="todo-h"><i class="dot amb" aria-hidden="true"></i><h3>Registro HACCP</h3></div>
    <div class="card hc-pronto"><p>Il registro di <b>${esc(p.ditta || cfg().nome)}</b> è già pronto: ${hcConta(p)}, come le schede di carta.</p>
    <button type="button" class="btn pri w" data-act="hc-pronto">Usa questo registro</button></div></section>`;
}
async function hcUsaPronto() {
  if (!guard()) return;
  const p = hcPronto(); if (p) await hcImposta(p, !!hcfg());
}
async function hcAttivo() {
  if (!guard()) return;
  const raw = S.data.impostazioni.get('haccp'), c = hcfg(); if (!raw || !c) return;
  if (await hcSalvaCfg({...strip(raw), attivo: !c.attivo})) toast(c.attivo ? 'Registro nascosto' : 'Il registro è di nuovo nella sua sezione e in Oggi');
}
/* voci, intestazione e persone */
function sheetHcEdit() {
  openSheet({live: true, title: 'Voci del registro HACCP', body: () => {
    const c = hcfg(); if (!c) return empty('Il registro non è impostato.', IC.reg);
    const ro = S.ro, nums = [...new Set(c.pulizie.map(v => v.scheda))].sort((a, b) => a - b);
    const voce = (k, v, sub, ic) => `<button type="button" class="row" data-act="hc-voce" data-k="${k}" data-id="${esc(v.id)}" ${ro ? 'disabled' : ''}>${av(ic)}<span class="m"><b>${esc(hcNome(v))}</b><span>${esc(sub)}</span></span></button>`;
    const add = (k, t) => ro ? '' : `<button type="button" class="row" data-act="hc-voce" data-k="${k}">${av(IC.plus, 'pri')}<span class="m"><b>${t}</b></span></button>`;
    return `<div class="list"><button type="button" class="row" data-act="hc-testa" ${ro ? 'disabled' : ''}>${av(IC.doc)}<span class="m"><b>Copertina e intestazione</b><span>${esc([c.ditta || 'Ditta da scrivere', c.edizione ? 'edizione ' + fmtD(c.edizione) : '', c.revisione ? 'rev. ' + c.revisione + (c.dataRevisione ? ' del ' + fmtD(c.dataRevisione) : '') : ''].filter(Boolean).join(' · '))}</span></span></button>
      <button type="button" class="row" data-act="hc-persone" ${ro ? 'disabled' : ''}>${av(initials(c.persone[0] || '?'))}<span class="m"><b>Persone</b><span>${esc(c.persone.length ? c.persone.join(', ') : 'Nessuna: si aggiungono alla prima conferma')}</span></span></button></div>
      <h3>Temperature <small class="muted">· Allegato ${esc(c.allegatoTemperature)}</small></h3><div class="list">${c.temperature.map(t => voce('t', t, `Di solito ${hcDeg(t.solito)}, ${hcLimTxt(t)}${t.spento ? ' · spento' : ''}`, IC.thermo)).join('')}${add('t', 'Aggiungi una temperatura')}</div>
      ${nums.map(n => `<h3>Pulizie · scheda ${n} <small class="muted">· Allegato ${esc(c.allegatoPulizie)}</small></h3><div class="list">${c.pulizie.filter(v => v.scheda === n).map(v => voce('p', v, HC_FREQ[v.freq], IC.clean)).join('')}</div>`).join('')}
      <div class="list" style="margin-top:12px">${add('p', 'Aggiungi una voce di pulizia')}</div>
      <p class="hint" style="margin-top:12px">Il PDF del mese usa le voci come sono adesso. Valori soliti e limiti li dice il manuale HACCP del bar.</p>`;
  }});
}
function formHcVoce(k, id) {
  if (!guard()) return;
  const c = hcfg(), raw = S.data.impostazioni.get('haccp'); if (!c || !raw) return;
  const t = k === 't', list = t ? c.temperature : c.pulizie, ex = id ? list.find(v => v.id === id) : null;
  const maxS = Math.max(0, ...c.pulizie.map(v => v.scheda));
  const libera = maxS && c.pulizie.filter(v => v.scheda === maxS).length < HC_MAXCOL ? maxS : maxS + 1;
  const st = t ? {nome: ex?.nome || '', num: ex?.num || '', solito: ex ? fmtIn(ex.solito) : '', limite: ex ? fmtIn(ex.limite) : ''}
    : {nome: ex?.nome || '', num: ex?.num || '', freq: ex?.freq || 'G', scheda: String(ex?.scheda || libera)};
  openSheet({form: true, st, title: ex ? hcNome(ex) : t ? 'Nuova temperatura' : 'Nuova voce di pulizia',
    body: () => `<div class="g2"><label class="fld"><span>Nome</span><input type="text" data-k="nome" value="${esc(st.nome)}" placeholder="${t ? 'Es. Vetrina dolci' : 'Es. Macchina del caffè'}" maxlength="60" autocomplete="off"></label>
      <label class="fld"><span>Numero</span><input type="text" data-k="num" value="${esc(st.num)}" placeholder="Es. 43" maxlength="8" autocomplete="off"></label></div>
      ${t ? `<div class="g2"><label class="fld"><span>Di solito (°C)</span><input type="text" inputmode="decimal" data-k="solito" value="${esc(st.solito)}" placeholder="Es. 4" autocomplete="off"></label>
        <label class="fld"><span>Limite (°C)</span><input type="text" inputmode="decimal" data-k="limite" value="${esc(st.limite)}" placeholder="Es. 5" autocomplete="off"></label></div>
        <p class="hint" style="margin:-6px 0 14px">Per frigoriferi e congelatori il limite è il massimo («fino a»), per piani e vetrine calde il minimo («almeno»). Oltre il limite l’app chiede cosa si è fatto.</p>`
      : `<div class="fld"><span>Frequenza</span>${fseg('freq', st.freq, [['G', 'Giornaliera'], ['S', 'Settimanale'], ['DU', 'Dopo l’uso']])}</div>
        <label class="fld"><span>Scheda</span><select data-k="scheda">${Array.from({length: Math.max(maxS + 1, +st.scheda)}, (_, i) => opt(String(i + 1), `Scheda ${i + 1}${i + 1 > maxS ? ' (nuova)' : ''}`, st.scheda)).join('')}</select></label>`}
      ${ex ? `<div class="morebar w"><button type="button" class="btn dan" data-act="hc-voce-del" data-k="${k}" data-id="${esc(id)}">Togli dal registro</button></div>` : ''}
      <p class="err" id="ferr" role="alert"></p>`,
    foot: () => foot(ex ? 'Salva' : 'Aggiungi'),
    onSave: async o => {
      const nome = hcTxt(st.nome, 60); if (!nome) return ferr(o, 'Scrivi il nome.');
      const cur = hcArr(raw[t ? 'temperature' : 'pulizie']);
      let v;
      if (t) {
        const s = hcNum(st.solito), l = String(st.limite).trim() ? hcNum(st.limite) : (s != null && s < -18 ? -18 : s);
        if (s == null || s < -60 || s > 300) return ferr(o, 'Scrivi la temperatura di solito, in gradi.');
        if (l == null || l < -60 || l > 300) return ferr(o, 'Limite non valido.');
        v = {nome, num: hcTxt(st.num, 8), solito: s, limite: l, spento: !!ex?.spento};
      } else {
        const sc = Math.round(+st.scheda) || 1;
        if (c.pulizie.filter(x => x.scheda === sc && x.id !== id).length >= HC_MAXCOL) return ferr(o, `La scheda ${sc} è piena: sulla carta ci stanno ${HC_MAXCOL} colonne. Scegli un’altra scheda.`);
        v = {nome, num: hcTxt(st.num, 8), freq: HC_FREQ[st.freq] ? st.freq : 'G', scheda: sc};
      }
      const nid = ex ? ex.id : `${k}${uid()}`;
      const next = ex ? cur.map(x => x.id === nid ? {...x, ...v, id: nid} : x) : [...cur, {id: nid, ...v}];
      if (!(await hcSalvaCfg({...strip(raw), [t ? 'temperature' : 'pulizie']: next}))) return;
      o.dirty = false; closeSheet(); toast(ex ? 'Voce aggiornata' : 'Voce aggiunta al registro');
    }});
}
async function hcVoceDel(k, id) {
  if (!guard()) return;
  const raw = S.data.impostazioni.get('haccp'), key = k === 't' ? 'temperature' : 'pulizie', v = hcArr(raw?.[key]).find(x => x.id === id); if (!v) return;
  if (!(await ask(`Tolgo «${hcNome(v)}» dal registro? Non comparirà più nelle schede, nemmeno nei PDF dei mesi passati.`, 'Togli', true))) return;
  if (!(await hcSalvaCfg({...strip(raw), [key]: hcArr(raw[key]).filter(x => x.id !== id)}))) return;
  const o = top(); if (o?.form) { o.dirty = false; closeSheet(); }
  toast('Voce tolta dal registro');
}
function formHcTesta() {
  if (!guard()) return;
  const c = hcfg(), raw = S.data.impostazioni.get('haccp'); if (!c || !raw) return;
  const st = {ditta: c.ditta, indirizzo: c.indirizzo, comune: c.comune, edizione: c.edizione, revisione: c.revisione, dataRevisione: c.dataRevisione, allegatoPulizie: c.allegatoPulizie, allegatoTemperature: c.allegatoTemperature};
  openSheet({form: true, st, title: 'Copertina e intestazione',
    body: () => `<label class="fld"><span>Ditta</span><input type="text" data-k="ditta" value="${esc(st.ditta)}" placeholder="Come è scritta sul registro" maxlength="90" autocomplete="off"></label>
      <label class="fld"><span>Indirizzo</span><input type="text" data-k="indirizzo" value="${esc(st.indirizzo)}" placeholder="Es. Via Roma, 1" maxlength="90" autocomplete="off"></label>
      <label class="fld"><span>CAP e comune</span><input type="text" data-k="comune" value="${esc(st.comune)}" placeholder="Es. 00100 Roma (RM)" maxlength="90" autocomplete="off"></label>
      <div class="g2"><label class="fld"><span>Edizione del registro</span><input type="date" data-k="edizione" value="${esc(st.edizione)}"></label><label class="fld"><span>Revisione</span><input type="text" data-k="revisione" value="${esc(st.revisione)}" placeholder="Es. 01" maxlength="12" autocomplete="off"></label></div>
      <div class="g2"><label class="fld"><span>Data della revisione</span><input type="date" data-k="dataRevisione" value="${esc(st.dataRevisione)}"></label><span></span></div>
      <div class="g2"><label class="fld"><span>Allegato delle pulizie</span><input type="text" data-k="allegatoPulizie" value="${esc(st.allegatoPulizie)}" maxlength="8" autocomplete="off"></label><label class="fld"><span>Allegato delle temperature</span><input type="text" data-k="allegatoTemperature" value="${esc(st.allegatoTemperature)}" maxlength="8" autocomplete="off"></label></div>
      <p class="hint" style="margin:-6px 0 14px">Come sono scritti sulla copertina e in alto su ogni pagina del registro di carta: quando il consulente fa una revisione, cambiali qui.</p>
      <p class="err" id="ferr" role="alert"></p>`,
    foot: () => foot('Salva'),
    onSave: async o => {
      if ((st.edizione && !validIso(st.edizione)) || (st.dataRevisione && !validIso(st.dataRevisione))) return ferr(o, 'Data non valida.');
      if (!(await hcSalvaCfg({...strip(raw), ditta: hcTxt(st.ditta, 90), indirizzo: hcTxt(st.indirizzo, 90), comune: hcTxt(st.comune, 90), edizione: st.edizione, revisione: hcTxt(st.revisione, 12), dataRevisione: st.dataRevisione, allegatoPulizie: hcTxt(st.allegatoPulizie, 8), allegatoTemperature: hcTxt(st.allegatoTemperature, 8)}))) return;
      o.dirty = false; closeSheet(); toast('Intestazione salvata');
    }});
}
function formHcPersone() {
  if (!guard()) return;
  const c = hcfg(), raw = S.data.impostazioni.get('haccp'); if (!c || !raw) return;
  const st = {persone: [...c.persone], nuovo: ''};
  openSheet({form: true, st, title: 'Persone che confermano',
    body: () => `<p class="hint" style="margin:0 0 12px">Chi registra temperature e pulizie: il nome esce nella colonna FIRMA delle schede, con l’ora.</p>
      ${st.persone.length ? `<div class="list">${st.persone.map((p, i) => `<div class="row has-act"><span class="row-main">${av(initials(p))}<span class="m"><b>${esc(p)}</b></span></span><button type="button" class="btn sm dan" data-act="hc-persona-via" data-i="${i}">Togli</button></div>`).join('')}</div>` : ''}
      <label class="fld" style="margin-top:14px"><span>Aggiungi una persona</span><input type="text" data-k="nuovo" id="hc-p-nuovo" value="${esc(st.nuovo)}" placeholder="Es. Giulia" maxlength="40" autocomplete="off"></label>
      <p class="err" id="ferr" role="alert"></p>`,
    foot: () => foot('Salva'),
    onSave: async o => {
      const n = hcTxt(st.nuovo, 40), ps = [...new Set([...st.persone, ...(n ? [n] : [])])];
      if (!(await hcSalvaCfg({...strip(raw), persone: ps}))) return;
      o.dirty = false; closeSheet(); toast('Persone salvate');
    }});
}
