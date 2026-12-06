/* ---------- fatture dalla posta: una casella Gmail collegata con uno script di Google ----------
   Lo script (apps-script/fatture-dalla-posta.gs) elenca gli allegati XML, P7M, ZIP e PDF arrivati nella casella
   e li passa all'app. Le mail nuove finiscono in una coda; appena arrivano si scaricano e si leggono in sottofondo, come i
   file scelti a mano, e Claude le controlla (feSfondo): «Importa fatture» le trova già pronte. */
const POSTA_GS = /*POSTA_GS*/'';
const POSTA = {busy: false, last: 0, timer: 0};
const postaCfg = () => S.data.impostazioni.get('posta') || null;
const postaOk = () => S.mode === 'local';   // su claude.ai la pagina non può chiamare siti esterni
const postaOn = () => { const p = postaCfg(); return postaOk() && !!(p && p.url && p.chiave); };
const postaCoda = () => (postaOn() && !servLimitato() && Array.isArray(postaCfg().coda) ? postaCfg().coda : []);   // con il servizio limitato la coda aspetta
const postaMail = coda => new Set(coda.map(x => String(x.id).split(':')[0])).size;   // una mail = una fattura, anche con XML e PDF allegati
const postaScript = k => POSTA_GS.replace('__CHIAVE__', k);
/* --- lo script del bar si aggiorna da solo (dalla versione 5): quando risponde con una versione più vecchia di quella che
   l'app conosce, l'app gli chiede «aggiorna» e lui scarica la nuova da GitHub. Si riprova al massimo ogni ora (ogni giorno
   se la nuova va copiata a mano o non è partita). SCRIPT_AGG: l'ultimo tentativo su questo dispositivo --- */
const POSTA_VERSIONE = +(POSTA_GS.match(/^var VERSIONE = (\d+);/m) || [])[1] || 0;
const SCRIPT_DA_SOLO = 5;   // la prima versione che sa aggiornarsi
const SCRIPT_AGG = 'bf-script-agg', SCRIPT_V = 'bf-script-v';
const scriptAgg = () => { try { return JSON.parse(localStorage.getItem(SCRIPT_AGG) || 'null') || {}; } catch { return {}; } };
const scriptV = () => { try { return +localStorage.getItem(SCRIPT_V) || 0; } catch { return 0; } };
function scriptVisto(p, v) {   // ogni risposta dello script collegato dice la sua versione
  const c = postaCfg(); if (!c || p?.url !== c.url || !(v > 0)) return;
  if (v !== scriptV()) { try { localStorage.setItem(SCRIPT_V, String(v)); } catch { /* niente */ } }
  if (v < SCRIPT_DA_SOLO || v >= POSTA_VERSIONE || POSTA.agg || !navigator.onLine) return;
  const a = scriptAgg(), aspetta = ['a mano', 'rotta'].includes(a.esito) ? 864e5 : 36e5;
  if (a.per === POSTA_VERSIONE && Date.now() - (+a.t || 0) < aspetta) return;
  setTimeout(() => scriptAggiorna(false), 1500);   // dopo la risposta che l'ha detto
}
async function scriptAggiorna(aMano) {
  if (POSTA.agg || !postaOn()) return;
  POSTA.agg = true; if (aMano) bump();
  const prima = scriptV();
  let j, esito = {t: Date.now(), per: POSTA_VERSIONE};
  try { j = await postaReq(postaCfg(), null, {op: 'aggiorna'}, 120000); esito.esito = j.nuova ? 'ok' : 'gia'; esito.v = j.nuova || +j.versione || prima; }
  catch (e) { const x = e?.j || {}; esito.esito = x.motivo || (e?.code === 'risposta' || e?.name === 'AbortError' ? 'rete' : String(e?.code || 'errore')); esito.v = x.nuova || 0; esito.dettagli = String(x.dettagli || '').slice(0, 160); }
  finally { POSTA.agg = false; }
  try { localStorage.setItem(SCRIPT_AGG, JSON.stringify(esito)); } catch { /* niente */ }
  if (esito.esito === 'ok') { try { localStorage.setItem(SCRIPT_V, String(esito.v)); } catch { /* niente */ } toast(`Script del bar aggiornato alla versione ${esito.v}: non devi fare niente.`); }
  else if (aMano) toast(scriptAggTxt(esito) || 'Lo script è già aggiornato.', esito.esito !== 'gia');
  bump();
}
/* copiato a mano (la prima volta, o una versione con permessi nuovi): finché lo script non risponde con la versione
   nuova, la scheda glielo richiede da sola, al massimo ogni due minuti, e quando si torna sull'app (da script.google.com);
   «Controlla di nuovo» lo fa subito. Se Google risponde ancora con quella di prima, il passo che manca è la pubblicazione:
   salvare il testo non basta. SCRIPT_CHK.t: l'ultima volta che l'ha chiesto (0: mai, da quando l'app è aperta) */
const SCRIPT_CHK = {busy: false, t: 0, errore: ''};
function scriptDaCopiare() {
  const v = scriptV(), a = scriptAgg();
  return !!v && (v < SCRIPT_DA_SOLO || (v < POSTA_VERSIONE && a.per === POSTA_VERSIONE && a.esito === 'a mano'));
}
async function scriptControlla() {
  if (SCRIPT_CHK.busy || POSTA.agg || !postaOn() || !navigator.onLine) return;
  SCRIPT_CHK.busy = true; SCRIPT_CHK.t = Date.now(); bump();
  // una richiesta leggera, che ogni versione capisce (le prime, che non conoscono «sincro-stato», guardano solo l'ultimo giorno di posta)
  try { await postaFetch(postaCfg(), {op: 'sincro-stato', dal: Date.now() - 864e5}); SCRIPT_CHK.errore = ''; }
  catch (e) { SCRIPT_CHK.errore = postaErr(e); }
  finally { SCRIPT_CHK.busy = false; bump(); }
}
// cosa dire dell'ultimo tentativo, nella scheda dello script
function scriptAggTxt(a) {
  if (a.esito === 'a mano') return `La versione ${a.v || POSTA_VERSIONE} dello script chiede a Google permessi nuovi: va copiata a mano, una volta, come la prima (qui sotto, «Modifica» → «Lo script c’è già? Come aggiornarlo»).`;
  if (a.esito === 'rotta' || a.esito === 'non parte') return `La versione ${a.v || POSTA_VERSIONE} dello script non è partita: resta quella di prima, che funziona. Avvisa chi ti ha installato Barista Flow.`;
  if (a.esito === 'scaricare' || a.esito === 'rete') return 'Non sono riuscito a scaricare la versione nuova dello script: riprovo più tardi.';
  if (a.esito === 'gia') return '';
  return a.esito && a.esito !== 'ok' ? 'L’aggiornamento dello script non è riuscito: riprovo più tardi.' : '';
}
const POSTA_TRENTA = 30 * 864e5;
function postaChiave() {
  const b = crypto.getRandomValues(new Uint8Array(18));
  return btoa(String.fromCharCode(...b)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
function fmtWhen(ts) {
  const d = new Date(+ts); if (!+ts || isNaN(d)) return '';
  const iso = isoOf(d), hm = d.toLocaleTimeString('it-IT', {hour: '2-digit', minute: '2-digit'});
  return `${iso === today() ? 'oggi' : iso === isoOf(new Date(Date.now() - 864e5)) ? 'ieri' : 'il ' + fmtD(iso)} alle ${hm}`;
}

/* --- lo spazio di Google dell'account dello script: posta, Drive e Foto insieme (15 GB gratuiti). Quando è pieno Gmail non
   riceve più le mail, cioè le fatture: l'app lo tiene d'occhio e avvisa in Oggi dall'85%. Lo script lo rilegge ogni ora. */
const SPAZIO_KEY = 'bf-spazio';
function spazioSalva(s) {
  if (!(+s?.limite > 0) || !(+s.usato >= 0)) return;
  try { localStorage.setItem(SPAZIO_KEY, JSON.stringify({usato: +s.usato, limite: +s.limite, tutto: s.tutto !== false, t: +s.t || Date.now()})); } catch { /* niente */ }
}
function spazioGoogle() {
  if (!postaOn()) return null;
  try { const s = JSON.parse(localStorage.getItem(SPAZIO_KEY) || 'null'); return s && s.limite > 0 && Date.now() - s.t < 7 * 864e5 ? {...s, quota: s.usato / s.limite} : null; } catch { return null; }
}
const fmtGB = b => (b >= 1024 ** 3 ? `${num(Math.round(b / 1024 ** 3 * 10) / 10)} GB` : b >= 1024 ** 2 ? `${num(Math.round(b / 1024 ** 2 * 10) / 10)} MB` : `${NF.format(Math.max(1, Math.round(b / 1024)))} kB`);   // come Google: i 15 GB sono 15 × 1024³ byte
function spazioRiga() {   // in Oggi, dall'85%
  const s = spazioGoogle(); if (!s || s.quota < .85) return '';
  return `<div class="row"><span class="row-main">${av(IC.alert, s.quota >= .95 ? 'red' : 'amb')}<span class="m"><b>Lo spazio di Google è quasi pieno</b><span>Usati ${esc(fmtGB(s.usato))} su ${esc(fmtGB(s.limite))}${s.tutto ? '' : ' nel Drive'}: quando è pieno, le mail con le fatture non arrivano più. Libera spazio in Gmail, Drive o Google Foto e svuota i cestini; la cartella Barista Flow lasciala: tiene le copie e le foto dei documenti.</span></span></span></div>`;
}

/* --- chiamate allo script --- */
const postaFetch = (p, params) => postaReq(p, params, null);
// GET con i parametri nell'indirizzo, o POST con un testo JSON: in entrambi i casi richieste «semplici», che lo script accetta da un altro sito
async function postaReq(p, params, body, ms = 45000) {   // ms: quanto aspettare (di più per i file grandi)
  if (!navigator.onLine) throw Object.assign(new Error('senza rete'), {code: 'risposta'});   // senza rete non si prova nemmeno (lo dice postaErr)
  const u = new URL(p.url);
  if (!body) { u.searchParams.set('k', p.chiave); for (const [k, v] of Object.entries(params || {})) u.searchParams.set(k, String(v)); }
  const ctl = new AbortController(), t = setTimeout(() => ctl.abort(), ms);
  let txt;
  try {
    const r = await fetch(u.href, body ? {method: 'POST', body: JSON.stringify({...body, k: p.chiave}), signal: ctl.signal, cache: 'no-store'} : {signal: ctl.signal, cache: 'no-store'});
    if (!r.ok) throw Object.assign(new Error('http'), {code: 'risposta'});
    txt = await r.text();
  } finally { clearTimeout(t); }
  let j; try { j = JSON.parse(txt); } catch { throw Object.assign(new Error('json'), {code: 'risposta'}); }
  if (j?.spazio) spazioSalva(j.spazio);   // lo spazio di Google, che lo script dice quasi sempre
  if (+j?.versione) scriptVisto(p, +j.versione);
  if (!j || j.ok !== true) throw Object.assign(new Error('script'), {code: String(j?.errore || 'risposta'), j});
  return j;
}
function postaErr(e) {
  if (e?.code === 'chiave') return 'La chiave non corrisponde: lo script del bar va copiato da Barista Flow (Script del bar → Modifica), non da GitHub, perché contiene la chiave del bar. Incollalo, salva e pubblica una nuova versione.';
  if (e?.name === 'AbortError') return 'Lo script non ha risposto in tempo: riprova tra poco.';
  if (!navigator.onLine) return 'Sei senza connessione: la posta si controlla quando torna.';
  if (!e?.code || e.code === 'risposta') return 'Lo script non risponde: controlla l’URL (finisce con /exec) e che l’accesso sia «Chiunque».';
  return 'Lo script ha dato un errore: ' + String(e.code).slice(0, 160);
}

/* --- controllo della casella: all'avvio, quando si torna sull'app e ogni 15 minuti mentre è aperta --- */
async function postaSync(manual) {
  const p = postaCfg();
  if (!postaOn() || POSTA.busy || !allLoaded() || S.ro || servLimitato()) return null;   // con l'abbonamento limitato la posta aspetta
  if (!manual && !navigator.onLine) return null;
  POSTA.busy = true; POSTA.last = Date.now(); refreshSheets();
  let n = null;
  try {
    const j = await postaFetch(p, {dal: p.dal || Date.now() - POSTA_TRENTA});
    const cur = postaCfg(); if (!cur || cur.url !== p.url) return null;   // scollegata o cambiata nel frattempo
    const files = (Array.isArray(j.file) ? j.file : []).filter(x => x && typeof x.id === 'string' && x.id.length < 200);
    const visti = {...(cur.visti || {})}, coda = [...(cur.coda || [])];
    const nuovi = files.filter(x => !visti[x.id]);
    for (const x of nuovi) {
      visti[x.id] = +x.data || Date.now();
      coda.push({id: x.id, nome: String(x.nome || 'allegato').slice(0, 120), data: +x.data || Date.now(), da: String(x.da || '').slice(0, 120), oggetto: String(x.oggetto || '').slice(0, 160)});
    }
    const old = Date.now() - 120 * 864e5;
    for (const k of Object.keys(visti)) if (visti[k] < old) delete visti[k];
    const dal = Math.max(+cur.dal || 0, ...files.map(x => +x.data || 0)) || Date.now() - POSTA_TRENTA;
    await put('impostazioni', 'posta', {...strip(cur), visti, coda, dal, controllata: Date.now(), casella: String(j.casella || cur.casella || '').slice(0, 120), errore: ''}, true);
    n = nuovi.length;
    if (n) feSfondo();   // scaricate, lette e controllate da Claude prima ancora di aprirle
    const m = postaMail(nuovi), o = stack.find(x => x.fe);
    if (m) toast(m === 1 ? 'È arrivata una fattura dalla posta' : `Sono arrivate ${m} fatture dalla posta`, false, o ? null : {label: 'Vedi', fn: () => sheetFatture()});
    else if (manual) toast('Nessuna fattura nuova nella posta');
    if (o && n) fePostaLoad(o);
  } catch (e) {
    const msg = postaErr(e), cur = postaCfg();
    if (cur) await put('impostazioni', 'posta', {...strip(cur), errore: msg, controllata: Date.now()}, true);
    if (manual) toast(msg, true);
  } finally { POSTA.busy = false; refreshSheets(); bump(); }   // anche la pagina: «Controlla adesso» torna attivo
  return n;
}
function postaStart() {
  clearInterval(POSTA.timer); POSTA.timer = 0;
  if (!postaOn()) return;
  POSTA.timer = setInterval(() => { if (document.visibilityState === 'visible' && Date.now() - POSTA.last > 14 * 60e3) postaSync(); }, 60e3);
  postaSync().then(() => { if (postaCoda().length) feSfondo(); });   // fatture già in coda dall'ultima volta
}
function postaBoot() {   // appena l'archivio è caricato
  let n = 0;
  const t = setInterval(() => { if (allLoaded() || ++n > 80) { clearInterval(t); postaStart(); } }, 250);
}
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState !== 'visible' || !postaOn()) return;
  if (Date.now() - POSTA.last > 10 * 60e3) postaSync();
  else if (scriptDaCopiare() && Date.now() - SCRIPT_CHK.t > 60e3) scriptControlla();   // di ritorno da script.google.com, dopo averlo copiato
});
async function postaRiparti() {   // finita la prova, le fatture importate con gli esempi sono state cancellate: si riprendono dalla posta
  const p = postaCfg(); if (!p || !p.url) return;
  await put('impostazioni', 'posta', {...strip(p), visti: {}, coda: [], dal: Date.now() - POSTA_TRENTA}, true);
  postaSync();
}
async function postaOff() {
  if (!(await ask(`Scollego lo script del bar da questo dispositivo? Qui si fermano le fatture dalla posta, le notifiche${sincroOn() ? ' e la sincronizzazione con gli altri dispositivi' : ''}. Le fatture già importate restano; quelle arrivate e non ancora importate escono dall’elenco.`, 'Scollega', true))) return;
  clearInterval(POSTA.timer); POSTA.timer = 0;
  if (notifCfg().attive) await notifSpegni();
  if (await del('impostazioni', 'posta')) toast('Script del bar scollegato. Lo script resta nel tuo account Google: puoi eliminarlo da script.google.com.');
}

/* --- nell'elenco di «Importa fatture» --- */
/* una mail della coda: si scarica e si legge una volta sola, anche se la chiedono insieme l'elenco, il lavoro in
   sottofondo e l'assistente; quello che si legge resta per la sessione (FE.posta) */
function fePostaScarica(x) {
  if (FE.posta.has(x.id)) return Promise.resolve(FE.posta.get(x.id));
  if (FE.scarico.has(x.id)) return FE.scarico.get(x.id);
  const pr = (async () => {
    const p = postaCfg(); if (!p) throw Object.assign(new Error('posta'), {code: 'risposta'});
    const j = await postaFetch(p, {op: 'file', id: x.id});
    const file = new File([Uint8Array.from(atob(String(j.b64 || '')), c => c.charCodeAt(0))], String(j.nome || x.nome));
    const r = await feRead([file]), out = [];
    // lo stesso documento già letto da un altro allegato (XML e PDF nella stessa mail): una voce sola, e l'XML vale più del PDF
    const note = [...FE.list, ...[...FE.posta.values()].flatMap(v => v.out)];
    for (const e of r.out) {
      const ex = e.f && note.find(y => y.f && y.key === e.key);
      if (!ex) { e.posta = x.id; e.postaRec = {...x}; e.mail = {da: x.da || '', oggetto: x.oggetto || '', data: x.data || 0}; feAiMemo(e); out.push(e); continue; }
      if (ex.f.pdf && !e.f.pdf && !ex.done) { Object.assign(ex, {file: e.file, f: e.f}); if (ex.ai?.stato !== 'attesa') delete ex.ai; }
    }
    const v = {out, ignored: r.ignored, altri: r.altri || []}; FE.posta.set(x.id, v);
    return v;
  })();
  FE.scarico.set(x.id, pr);
  pr.catch(() => {}).finally(() => FE.scarico.delete(x.id));
  return pr;
}
async function fePostaLoad(o) {
  const p = postaCfg(); if (!p || o.busy) return;
  const todo = postaCoda().filter(x => !FE.list.some(e => e.posta === x.id));
  if (!todo.length) return;
  o.busy = 'posta'; paintSheet(o);
  const vuoti = [];
  for (const x of todo) {
    let v;
    try { v = await fePostaScarica(x); }
    catch (err) { FE.list.push({key: 'posta:' + x.id, file: x.nome, posta: x.id, retry: true, err: 'non scaricato dalla posta. ' + postaErr(err)}); continue; }
    if (FE.list.some(e => e.posta === x.id)) continue;
    FE.list.push(...v.out); FE.ignored += v.ignored; FE.altri.push(...(v.altri || []));
    if (!v.out.length) vuoti.push(x.id);   // metadati del Sistema di Interscambio o doppione (lo stesso documento in XML e in PDF)
  }
  o.busy = false;
  await fePostaClose(vuoti);
  if (stack.includes(o)) paintSheet(o);
  feSfondo();
}
/* un allegato esce dalla coda quando tutte le sue fatture sono importate, già presenti, scartate o non leggibili */
async function fePostaClose(extra = []) {
  const p = postaCfg(); if (!p || !(p.coda || []).length) return;
  const by = new Map();
  for (const e of feVoci()) if (e.posta) { if (!by.has(e.posta)) by.set(e.posta, []); by.get(e.posta).push(e); }
  // importate o scartate; quelle già presenti, che non si caricano o non si leggono escono solo dopo che si sono viste nell'elenco
  // un PDF che sembra un ordine (o un DDT…) esce solo dopo che Claude ha detto che documento è, se il ponte lo sa fare
  const certo = e => !e.f.pdf || e.f.tipoDa || e.f.tipo === 'TD04' || !feAiTipoOn() || e.ai?.stato === 'errore';
  const viste = new Set(FE.list), fine = e => !e.retry && (e.done || e.scartata || (viste.has(e) && (!e.f || ['dup', 'err'].includes(feStatus(e).k) || (feStatus(e).k === 'skip' && certo(e)))));
  const coda = p.coda.filter(x => !extra.includes(x.id) && !(by.has(x.id) && by.get(x.id).every(fine)));
  if (coda.length !== p.coda.length) await put('impostazioni', 'posta', {...strip(p), coda}, true);
}
function postaBar() {
  if (!postaOk() || S.ro) return '';
  const p = postaCfg();
  if (!postaOn()) return `<p class="note posta-bar">${IC.mail}<span>Vuoi che le fatture arrivino da sole dalla posta? <button type="button" class="lnk" data-act="posta-setup">Collega lo script del bar</button></span></p>`;
  const what = p.errore ? esc(p.errore) : `Posta collegata${p.casella ? ` (${esc(p.casella)})` : ''}: ${p.controllata ? 'controllata ' + esc(fmtWhen(p.controllata)) : 'non ancora controllata'}.`;
  return `<p class="note posta-bar${p.errore ? ' warn' : ''}">${p.errore ? IC.alert : IC.mail}<span>${what} <button type="button" class="lnk" data-act="posta-sync" ${POSTA.busy || servLimitato() ? 'disabled' : ''}>${POSTA.busy ? 'Controllo…' : 'Controlla adesso'}</button></span></p>`;
}
function postaRow() {
  const coda = postaCoda(), n = postaMail(coda);
  const pronte = coda.flatMap(x => FE.posta.get(x.id)?.out || []).filter(e => ['proposta', 'ready'].includes(feStatus(e).k)).length;
  const sotto = pronte ? `${pronte === 1 ? 'Una è pronta' : pronte + ' sono pronte'}${feAiOn() ? ' con le proposte di Claude' : ''}: controllale e importale` : 'Controllale e importale negli acquisti';
  return n ? `<button type="button" class="row" data-act="fe-import">${av(IC.mail, 'amb')}<span class="m"><b>${n === 1 ? 'Una fattura arrivata' : n + ' fatture arrivate'} dalla posta</b><span>${esc(sotto)}</span></span></button>` : '';
}

/* --- Impostazioni → Servizio e collegamenti: lo script di Google del bar, un collegamento solo per tutto quello che fa --- */
const SCRIPT_FA = 'le fatture che arrivano per mail compaiono da sole in «Importa fatture»; le notifiche delle scadenze arrivano sul telefono anche ad app chiusa; telefono, computer e tablet del bar hanno gli stessi dati; ogni notte una copia di tutto finisce nel tuo Google Drive';
function scriptCard() {
  const head = '<div class="setgrp" id="script"><h2>Script del bar</h2><div class="card">', end = '</div></div>';
  if (!postaOk()) return `${head}<p class="muted">Un piccolo script di Google, gratuito, nell’account Gmail del bar: ${SCRIPT_FA}. Si collega dall’app pubblicata sul tuo sito (GitHub Pages): da qui la pagina non può collegarsi a Google.</p>${end}`;
  if (!postaOn()) return S.ro ? '' : `${head}<p>Un piccolo script di Google, gratuito, che prepari una volta sola nell’account Gmail del bar. Collegato, fa quattro cose: ${SCRIPT_FA}.</p>
    <button type="button" class="btn pri w" data-act="posta-setup">${IC.mail}Collega lo script</button>
    <p class="hint" style="margin-top:10px">Il bar c’è già su un altro dispositivo con lo script collegato? Non va rifatto: collega questo dispositivo da <a class="lnk" href="#impostazioni/dispositivi">Dispositivi del bar</a>.</p>${end}`;
  const p = postaCfg(), v = scriptV(), a = scriptAgg(), vecchia = v && v < POSTA_VERSIONE, txt = vecchia && a.per === POSTA_VERSIONE ? scriptAggTxt(a) : '';
  const daCopiare = scriptDaCopiare(), chiesto = SCRIPT_CHK.t && !SCRIPT_CHK.errore;
  if (daCopiare && !SCRIPT_CHK.busy && !POSTA.agg && Date.now() - SCRIPT_CHK.t > 120e3 && Date.now() - (POSTA.last || 0) > 60e3) setTimeout(scriptControlla, 300);   // copiato da poco? glielo richiede
  const ancora = `Google risponde ancora con lo script della versione ${v}. Se l’hai già copiato e salvato, manca la pubblicazione: nel progetto Esegui il deployment → Gestisci deployment → la matita → Versione: «Nuova versione» → Esegui il deployment (non «Nuovo deployment», che crea un altro URL). Se non l’hai ancora copiato: «Modifica» → «Lo script c’è già? Come aggiornarlo».`;
  const ricontrolla = `<button type="button" class="lnk" data-act="script-controlla">Controlla di nuovo</button>`;
  const ver = !v ? '' : POSTA.agg ? `<p class="hint" id="script-v">Aggiorno lo script alla versione ${POSTA_VERSIONE}…</p>`
    : daCopiare && SCRIPT_CHK.busy ? `<p class="hint" id="script-v">Chiedo allo script la sua versione…</p>`
    : daCopiare && chiesto ? `<p class="note warn" id="script-v">${IC.alert}<span>${esc(ancora)} ${ricontrolla}</span></p>`
    : v < SCRIPT_DA_SOLO ? `<p class="note warn" id="script-v">${IC.alert}<span>Lo script è della versione ${v}: copialo a mano un’ultima volta («Modifica» → «Lo script c’è già? Come aggiornarlo»). Dalla versione ${SCRIPT_DA_SOLO} si aggiorna da solo. ${ricontrolla}</span></p>`
    : vecchia ? `<p class="${txt ? 'note warn' : 'hint'}" id="script-v">${txt ? IC.alert : ''}<span>Script versione ${v}, c’è la ${POSTA_VERSIONE}. ${esc(txt || 'Si aggiorna da solo.')} ${a.esito !== 'a mano' ? '<button type="button" class="lnk" data-act="script-agg">Aggiorna adesso</button>' : ''}</span></p>`
    : `<p class="hint" id="script-v">Script versione ${v}: si aggiorna da solo.</p>`;
  return `${head}<p><b>Collegato</b> alla casella ${esc(p.casella || 'Gmail')}. Fa da solo le quattro cose qui sotto: fatture dalla posta, notifiche, dispositivi del bar e copia di ogni notte nel Drive.</p>
    ${p.errore && !servLimitato() ? `<p class="note warn">${IC.alert}<span>${esc(p.errore)}</span></p>` : ''}${SCRIPT_CHK.errore && SCRIPT_CHK.errore !== p.errore ? `<p class="note warn">${IC.alert}<span>${esc(SCRIPT_CHK.errore)}</span></p>` : ''}${ver}
    <div class="acts"><a class="btn" href="#impostazioni/dispositivi">${IC.disp}Dispositivi del bar</a><button type="button" class="btn" data-act="posta-setup">Modifica</button><button type="button" class="btn dan" data-act="posta-off">Scollega</button></div>
    <p class="hint" style="margin-top:10px">Per avere il bar anche su un altro telefono, un tablet o un computer: Dispositivi del bar → «Mostra il QR».</p>${end}`;
}
function postaCard() {   // con lo script collegato: le fatture dalla posta
  if (S.ro || !postaOk() || !postaOn()) return '';
  const p = postaCfg(), n = postaMail(postaCoda());
  return `<div class="setgrp" id="posta"><h2>Fatture dalla posta</h2><div class="card"><p>Le fatture che arrivano come allegato nella casella, XML o PDF, compaiono da sole in «Importa fatture». La posta si controlla quando apri l’app e ogni 15 minuti mentre è aperta${p.controllata ? `; ultimo controllo ${esc(fmtWhen(p.controllata))}` : ''}.</p>
    ${servLimitato() ? `<p class="note bad">${IC.alert}<span>Ferma finché il servizio di Barista Flow non torna attivo: trovi i dettagli in Oggi.</span></p>` : ''}
    ${n ? `<p><button type="button" class="lnk" data-act="fe-import">${n === 1 ? 'Una fattura da importare' : n + ' fatture da importare'}</button></p>` : ''}
    <div class="acts"><button type="button" class="btn" data-act="posta-sync" ${POSTA.busy || servLimitato() ? 'disabled' : ''}>Controlla adesso</button></div></div></div>`;
}
function formPosta(poi) {   // poi: cosa fare quando lo script è collegato (per esempio mostrare il QR)
  if (!guard() || !postaOk()) return;
  let p = postaCfg() || {};
  if (!p.chiave) { p = {...p, chiave: postaChiave()}; put('impostazioni', 'posta', strip(p), true); }   // la chiave resta la stessa anche se chiudi e riapri
  const st = {url: p.url || ''}, key = p.chiave;
  openSheet({form: true, st, title: p.url ? 'Script del bar' : 'Collega lo script del bar',
    body: () => `<p class="muted">Un piccolo script di Google, gratuito, che crei una volta sola con l’account Gmail del bar. Fa quattro cose: le fatture che arrivano come allegato (XML, P7M, ZIP o PDF) compaiono da sole in «Importa fatture»; le notifiche delle scadenze arrivano sul telefono; i dispositivi del bar hanno gli stessi dati; ogni notte una copia di tutto va nel Google Drive.</p>
      <ol class="steps">
        <li><b>La casella.</b> Meglio una casella Gmail solo per il bar, per esempio fatture.nomedelbar@gmail.com. Nel servizio dove arrivano le fatture attiva l’invio di una copia via mail a quell’indirizzo, con il file allegato.</li>
        <li><b>Lo script.</b> Con l’account di quella casella apri <a href="https://script.google.com/home/projects/create" target="_blank" rel="noopener">script.google.com</a>: si apre un progetto nuovo. Cancella il testo che c’è e incolla lo script.<span class="acts"><button type="button" class="btn sm" data-act="posta-copia">${IC.copy}Copia lo script</button></span></li>
        <li><b>I permessi.</b> Premi Esegui con la funzione «prova». Google avvisa che l’app non è verificata: è il tuo script, quindi scegli Avanzate, poi Vai al progetto, e consenti tutto: lettura di Gmail, Google Drive (per i dispositivi del bar e la copia di ogni notte), invio delle notifiche ed esecuzione ogni 15 minuti.</li>
        <li><b>La pubblicazione.</b> In alto a destra: Esegui il deployment, Nuovo deployment. Accanto a «Seleziona tipo» tocca l’ingranaggio e scegli App web. Esegui come: Io; Chi ha accesso: Chiunque (non «Chiunque abbia un Account Google»). Poi Esegui il deployment, copia l’URL dell’app web e incollalo qui sotto.</li>
      </ol>
      <details class="fe-raw"><summary>Lo script c’è già? Come aggiornarlo</summary><p class="hint">Apri il progetto su script.google.com, sostituisci tutto il testo con lo script copiato da qui (non da GitHub: questo contiene la chiave del bar) e salva. Salvare non basta: poi Esegui il deployment, Gestisci deployment, la matita, Versione: Nuova versione, Esegui il deployment. Non «Nuovo deployment», che crea un altro URL: così l’URL resta lo stesso. Se Google chiede nuovi permessi (dalla versione 4 anche Google Drive, per i dispositivi del bar e le foto dei documenti), premi Esegui con «prova» e consenti. Dalla versione 5 lo script si aggiorna da solo: va copiato a mano solo quando una versione chiede permessi nuovi.</p></details>
      <label class="fld"><span>URL dell’app web, o il link di un altro dispositivo</span><input type="url" data-k="url" value="${esc(st.url)}" placeholder="https://script.google.com/macros/s/…/exec" autocomplete="off" spellcheck="false"></label>
      <p class="hint" style="margin-top:-6px">Se lo script è già collegato su un altro dispositivo, incolla qui il link copiato da lì (Impostazioni → Dispositivi del bar → «Mostra il QR» → «Con il link»): lo script non va rifatto.</p>
      <details class="fe-raw posta-gs"><summary>Vedi lo script</summary><pre>${esc(postaScript(key))}</pre></details>
      <p class="hint">Lo script copiato da qui contiene la chiave di questo collegamento. Chi ha l’URL e la chiave può leggere gli allegati delle fatture e, con i dispositivi del bar sincronizzati, tutti i dati del bar: non condividerli.</p>
      <p class="err" id="ferr" role="alert"></p>`,
    foot: () => foot(p.url ? 'Prova e salva' : 'Prova e collega'),
    onSave: async o => {
      let url = st.url.trim(), k = key;
      const cl = collegaLeggi(url);   // il link di «Collega un altro dispositivo»
      if (cl) { url = cl.url; k = cl.chiave; }
      else if (/#collega=/.test(url)) return ferr(o, 'Il link non è completo: copialo di nuovo dall’altro dispositivo.');
      else {
        if (!/^https:\/\/\S+$/i.test(url) && !/^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?\/\S*$/i.test(url)) return ferr(o, 'Incolla l’URL dell’app web: comincia con https://script.google.com/ e finisce con /exec.');
        try {   // il link delle versioni di prima: l'URL dello script con la chiave
          const u = new URL(url), kk = u.searchParams.get('k');
          if (kk != null) { if (kk.length < 16) return ferr(o, 'Il link non è completo: copialo di nuovo dall’altro dispositivo.'); k = kk; u.searchParams.delete('k'); url = u.href; }
        } catch { return ferr(o, 'Questo URL non è valido.'); }
      }
      let rec;
      try { rec = await postaCollega(url, k); } catch (e) { return ferr(o, postaErr(e)); }
      if (!rec) return;
      o.dirty = false; closeSheet();
      toast(rec.casella ? `Script del bar collegato: ${rec.casella}` : 'Script del bar collegato');
      if (cl?.sincro && sincroOk() && !sincroOn()) sincroAttiva();   // il bar ha i dispositivi sincronizzati: arrivano i suoi dati
      else if (typeof poi === 'function') poi();
    }});
}
/* prova lo script e salva il collegamento. La stessa casella con un nuovo deployment tiene le mail già viste */
async function postaCollega(url, chiave) {
  const j = await postaFetch({url, chiave}, {dal: Date.now() - POSTA_TRENTA});
  const cur = postaCfg() || {}, casella = String(j.casella || '').slice(0, 120), same = !!cur.casella && cur.casella === casella;
  const rec = {...strip(cur), url, chiave, casella, dal: same && cur.dal ? cur.dal : Date.now() - POSTA_TRENTA, visti: same ? cur.visti || {} : {}, coda: same ? cur.coda || [] : [], controllata: 0, errore: ''};
  if (!(await put('impostazioni', 'posta', rec))) return null;
  postaStart();
  return rec;
}
async function postaCopia(b) {
  const o = sheetOf(b), k = postaCfg()?.chiave; if (!k) return;
  try { await navigator.clipboard.writeText(postaScript(k)); toast('Script copiato: incollalo nel progetto di script.google.com'); }
  catch {
    const d = o && $('.posta-gs', o.el);
    if (d) { d.open = true; const r = document.createRange(); r.selectNodeContents($('pre', d)); const s = getSelection(); s.removeAllRanges(); s.addRange(r); }
    toast('Non riesco a copiarlo da qui: ho selezionato il testo dello script, copialo tu.', true);
  }
}
/* ---------- collegare un altro dispositivo: con il QR o con il link, a scelta ----------
   Il link apre Barista Flow sull'altro dispositivo, che si collega da solo allo script del bar (e, se il bar ha i
   dispositivi sincronizzati, ne riceve i dati). URL dello script e chiave stanno dopo il #: il browser non li manda a nessun sito. */
const POSTA_ID = /^https:\/\/script\.google\.com\/macros\/s\/([A-Za-z0-9_-]+)\/exec$/;
function collegaLink(p) {
  const m = POSTA_ID.exec(p.url), dove = m ? m[1] : encodeURIComponent(p.url).replace(/~/g, '%7E');
  return location.origin + location.pathname + '#collega=' + dove + '~' + encodeURIComponent(p.chiave).replace(/~/g, '%7E') + (sincroOn() ? '~s' : '');
}
function collegaLeggi(testo) {   // da un link aperto o incollato: {url, chiave, sincro}, o null
  const m = /#collega=([^#\s]+)/.exec(String(testo || ''));
  if (!m) return null;
  const [dove, k, f] = m[1].split('~');
  let chiave = '';
  try { chiave = decodeURIComponent(k || ''); } catch { return null; }
  if (!dove || chiave.length < 16) return null;
  let url;
  if (/^[A-Za-z0-9_-]+$/.test(dove)) url = `https://script.google.com/macros/s/${dove}/exec`;
  else {
    try { url = decodeURIComponent(dove); } catch { return null; }
    if (!/^https:\/\/\S+$/i.test(url) && !/^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?\/\S*$/i.test(url)) return null;
  }
  return {url, chiave, sincro: f === 's'};
}
function collegaAltro() {
  const p = postaCfg(); if (!p?.url) return;
  const link = collegaLink(p), st = {modo: 'qr'};   // prima il QR: l'altro dispositivo lo inquadra da Barista Flow
  const cosa = sincroOn() ? 'si collega da solo allo script del bar e ne riceve i dati' : 'si collega da solo alla posta';
  openSheet({title: 'Collega un altro dispositivo', small: true, st, link,
    body: () => `<div class="seg collega-modo" role="group"><button type="button" data-act="collega-modo" data-v="qr" aria-pressed="${st.modo === 'qr'}">Con il QR</button><button type="button" data-act="collega-modo" data-v="link" aria-pressed="${st.modo === 'link'}">Con il link</button></div>
      ${st.modo === 'qr' ? `<div class="qr">${qrSvg(link, 'Codice QR per collegare un altro dispositivo')}</div>
        <p>Sull’altro dispositivo apri Barista Flow e inquadra questo QR: se è nuovo, con «Collega a un bar già avviato»; se no, da Impostazioni → Dispositivi del bar → «Inquadra il QR». Barista Flow ${cosa}.</p>`
      : `<p>Manda il link all’altro dispositivo, per esempio a te stesso su WhatsApp o per mail, e aprilo lì: Barista Flow ${cosa}. Oppure incollalo lì in Impostazioni → Dispositivi del bar → «Incolla il link».</p>
        <pre class="posta-link">${esc(link)}</pre>
        <div class="acts"><button type="button" class="btn pri" data-act="collega-copia">${IC.copy}Copia il link</button>${navigator.share ? '<button type="button" class="btn" data-act="collega-condividi">Condividi…</button>' : ''}</div>`}
      <p class="hint">${sincroOn() ? 'Il link apre tutti i dati del bar' : 'Il link apre le fatture della casella'}: mandalo solo a te stesso e non mostrarlo ad altri.</p>`});
}
async function collegaCopia(testo, fatto) {
  try { await navigator.clipboard.writeText(testo); toast(fatto); return true; }
  catch { toast('Non riesco a copiarlo da qui: tieni premuto sul link e copialo tu.', true); return false; }
}
/* aperto il link (o inquadrato il QR) su questo dispositivo */
async function collegaArrivo(testo) {
  const c = collegaLeggi(testo);
  if (!c) { toast('Questo link per collegare un dispositivo non è completo: chiedilo di nuovo all’altro dispositivo.', true); return; }
  if (!postaOk() || !guard()) return;
  const cur = postaCfg();
  if (cur?.url === c.url && cur?.chiave === c.chiave) {   // già collegato a questo script
    if (c.sincro && sincroOk() && !sincroOn()) { sincroAttiva(); return; }
    toast('Questo dispositivo è già collegato a questo bar.'); return;
  }
  const pieno = String(testo).startsWith('#') ? location.origin + location.pathname + testo : String(testo);   // il link intero, da copiare
  const ios = rischioSafari() === 'ios', o = {title: 'Collega questo dispositivo', small: true, fase: 'prova', c, testo: pieno, casella: '', errore: ''};
  o.body = () => o.fase === 'prova' ? '<p>Controllo il collegamento con lo script di Google del bar…</p><div class="prog"><span style="width:40%"></span></div>'
    : o.fase === 'errore' ? `<p class="note warn">${IC.alert}<span>${esc(o.errore)}</span></p><p class="muted">Chiedi di nuovo il QR o il link all’altro dispositivo.</p>`
    : `<p>Lo script del bar risponde${o.casella ? ` (casella <b>${esc(o.casella)}</b>)` : ''}. Collegando questo dispositivo, qui arrivano le fatture dalla posta${c.sincro ? ' e i dati del bar, che da ora restano sincronizzati con gli altri dispositivi' : ''}.</p>
      ${cur?.url ? `<p class="note warn">${IC.alert}<span>Questo dispositivo è collegato a un’altra casella${cur.casella ? ` (${esc(cur.casella)})` : ''}: lo collego a questa al suo posto.</span></p>` : ''}
      ${ios ? `<p class="note warn" id="collega-ios">${IC.alert}<span>Su iPhone conviene usare Barista Flow dalla schermata Home, che ha un archivio tutto suo: copia il link, apri l’app dalla schermata Home e lì tocca «Collega a un bar già avviato» (o Impostazioni → Dispositivi del bar → «Incolla il link») e incollalo.</span></p>` : ''}`;
  o.foot = () => o.fase !== 'pronto' ? '' : ios
    ? `<button type="button" class="btn" data-act="collega-qui">Collega qui in Safari</button><button type="button" class="btn pri" data-act="collega-copia-qui">${IC.copy}Copia il link</button>`
    : `<button type="button" class="btn" data-act="close">Annulla</button><button type="button" class="btn pri" data-act="collega-qui">Collega</button>`;
  openSheet(o);
  try { const j = await postaFetch({url: c.url, chiave: c.chiave}, {dal: Date.now()}); o.casella = String(j.casella || '').slice(0, 120); o.fase = 'pronto'; }
  catch (e) { o.fase = 'errore'; o.errore = postaErr(e); }
  if (stack.includes(o)) paintSheet(o);
}
/* dal benvenuto: un dispositivo nuovo si collega al bar incollando il link (il QR, inquadrato, apre direttamente l'app) */
function collegaIncolla() {
  if (!postaOk()) return;
  const st = {link: ''};
  openSheet({form: true, st, small: true, incolla: true, title: 'Collega a un bar già avviato',
    body: () => `<p>Sul dispositivo dove il bar c’è già apri Impostazioni → Dispositivi del bar → «Mostra il QR», poi qui inquadralo.</p>
      <button type="button" class="btn pri w" data-act="qr-inquadra">${IC.cam}Inquadra il QR</button>
      <p class="hint" style="margin:16px 0 6px">Oppure incolla qui il link che ti dà l’altro dispositivo con «Con il link».</p>
      <label class="fld"><span>Link dell’altro dispositivo</span><input type="url" data-k="link" value="${esc(st.link)}" placeholder="https://…#collega=…" autocomplete="off" spellcheck="false"></label>
      <p class="err" id="ferr" role="alert"></p>`,
    foot: () => foot('Collega'),
    onSave: async o => {
      const t = st.link.trim();
      if (!collegaLeggi(t)) return ferr(o, t ? 'Questo non è il link di «Mostra il QR», o non è completo: copialo di nuovo.' : 'Incolla il link che ti dà l’altro dispositivo, o inquadra il QR.');
      o.dirty = false; closeSheet();
      collegaArrivo(t);
    }});
}
async function collegaQui(b) {
  const o = sheetOf(b); if (!o?.c || o.busy) return;
  o.busy = true; b.disabled = true;
  let rec;
  try { rec = await postaCollega(o.c.url, o.c.chiave); }
  catch (e) { o.busy = false; o.fase = 'errore'; o.errore = postaErr(e); paintSheet(o); return; }
  o.busy = false;
  if (!rec) { b.disabled = false; return; }
  if (top() === o) closeSheet();
  toast(rec.casella ? `Dispositivo collegato: ${rec.casella}` : 'Dispositivo collegato');
  if (o.c.sincro && sincroOk() && !sincroOn()) sincroAttiva();   // e arrivano i dati del bar
}
