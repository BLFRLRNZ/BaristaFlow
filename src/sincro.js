/* ---------- dispositivi del bar: la sincronizzazione ----------
   Fuori da claude.ai ogni dispositivo tiene tutti i dati nel suo archivio (IndexedDB). Le modifiche fatte qui si segnano
   da mandare (core.js) e partono a riposo verso lo script di Google del bar, lo stesso della posta, che le mette in fila;
   intanto arrivano quelle degli altri dispositivi. Per ogni elemento vince la modifica più recente, con l'ora dello script.
   Restano solo su questo dispositivo il collegamento allo script con la sua posta (impostazioni/posta) e i dati di esempio. */
const SINC = {busy: false, ancora: false, presto: 0, timer: 0, ultimo: 0, attesa: 0, cartella: '', statoChiesto: false};
const SINC_VERSIONE = 4;       // la versione dello script che sa sincronizzare
const FILE_VERSIONE = 5;       // e quella che passa le foto e i PDF dei documenti HACCP fra i dispositivi
const SINC_BLOCCO = 300000;    // byte di modifiche al massimo in una richiesta: il resto alla successiva
const sincroOk = () => S.mode === 'local' && ARCHIVIO.tipo === 'idb' && !!S.db?.sinc;
const sincCfg = () => ARCHIVIO.sincro || {};
const sincroOn = () => sincroOk() && postaOn() && !!sincCfg().attiva;
const sincNome = () => {
  const ua = navigator.userAgent;
  if (/iPad/.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)) return 'iPad';
  if (/iPhone|iPod/.test(ua)) return 'iPhone';
  if (/Android/.test(ua)) return /Mobile/.test(ua) ? 'Telefono Android' : 'Tablet Android';
  return /Windows/.test(ua) ? 'Computer Windows' : /Macintosh/.test(ua) ? 'Mac' : 'Computer';
};
const sincNuovoId = () => sincNome().toLowerCase().replace(/[^a-z]+/g, '-') + '-' + postaChiave().slice(0, 10);
const sincK = (c, id) => c + '\u0001' + id;
// dal registro dello script [seq, c, id, v, t, d], per ogni elemento solo la modifica che vince
function sincUltime(voci) {
  const m = new Map();
  for (const e of voci) { const k = sincK(e[0], e[1]), x = m.get(k); if (!x || dopoSinc(e[3], e[4], x[3], x[4])) m.set(k, e); }
  return [...m.values()];
}

/* --- le richieste allo script --- */
async function sincReq(body) {
  const j = await postaReq(postaCfg(), null, body);
  if ((+j.versione || 0) < SINC_VERSIONE) throw Object.assign(new Error('versione'), {code: 'versione'});
  return j;
}
function sincErr(e) {
  if (e?.message === 'istantanea') return 'I dati del bar nello script si stanno ricostruendo (per esempio dopo che la cartella nel Drive è stata cancellata): riprova tra qualche minuto.';
  if (e?.code === 'versione') return 'Lo script di Google è di una versione precedente: aggiornalo da Impostazioni → Servizio e collegamenti → Script del bar → Modifica («Lo script c’è già? Come aggiornarlo»).';
  if (/spazio di archiviazione|storage/i.test(String(e?.code || ''))) return 'Il tuo Google Drive è pieno: libera spazio (anche il cestino conta), poi la sincronizzazione riparte da sola.';
  if (e?.code === 'risposta' && navigator.onLine) return 'Lo script non risponde. Se l’hai appena aggiornato, su script.google.com premi Esegui con la funzione «prova» e consenti i permessi nuovi (Google Drive).';
  return postaErr(e);
}

/* --- un giro: si mandano le modifiche fatte qui e si prendono quelle degli altri, a blocchi, finché ce ne sono --- */
async function sincroGiro(manuale) {
  if (!sincroOn()) return false;
  if (SINC.busy && manuale) { for (let i = 0; SINC.busy && i < 400; i++) await sleep(150); }   // chiesto con il pulsante: si aspetta il giro in corso e se ne fa un altro
  if (SINC.busy) { SINC.ancora = true; return false; }
  if (!manuale && !navigator.onLine) return false;
  SINC.busy = true; SINC.ancora = false; bump();
  let ok = false;
  try {
    // una scheda per volta: le altre trovano il lavoro già fatto
    if (navigator.locks?.request) await navigator.locks.request('barista-flow-sincro', {ifAvailable: true}, async l => { if (l) await sincroCorpo(); });
    else await sincroCorpo();
    ok = true;
  } catch (e) {
    const msg = sincErr(e);
    try { await S.db.sinc.salva({errore: msg}); } catch { /* resta in memoria */ }
    if (manuale) toast(msg, true);
  } finally {
    SINC.busy = false; SINC.ultimo = Date.now();
    try { SINC.attesa = await S.db.sinc.contaAttesa(); } catch { /* resta quello di prima */ }
    bump();
  }
  if (SINC.ancora) { SINC.ancora = false; setTimeout(() => sincroGiro(), 300); }
  if (ok) dhDopoGiro();   // le foto e i PDF dei documenti: si caricano quelli nuovi (e si scaricano tutti, se lo si vuole)
  return ok;
}
async function sincroCorpo() {
  const db = S.db.sinc;
  let c = await db.rileggi();   // un'altra scheda può aver appena sincronizzato
  if (!c?.attiva) return;
  for (let giro = 0; giro < 60; giro++) {
    const pend = await db.inAttesa(400), invio = [];
    let byte = 0;
    for (const x of pend) { const n = JSON.stringify(x[2]).length + 80; if (invio.length && byte + n > SINC_BLOCCO) break; invio.push(x); byte += n; }
    const j = await sincReq({op: 'sincro', disp: c.disp, nome: c.nome, da: c.da ?? 0, epoca: c.epoca || '', cambi: invio.map(([cc, id, v, t]) => [cc, id, v, t])});
    await db.inviati(invio);
    const patch = {ultima: Date.now(), errore: '', scarto: (+j.ora || Date.now()) - Date.now(), epoca: j.epoca, base: j.base, dispositivi: j.dispositivi || c.dispositivi || {}, copia: j.copia ?? c.copia, copiaT: j.copiaT ?? c.copiaT, versione: +j.versione || 0};
    let daCapo = false;
    if (j.nuovaEpoca || (c.epoca && j.epoca !== c.epoca)) {
      // lo script è ripartito da capo (i suoi file nel Drive non ci sono più, o è uno script nuovo): si rimanda tutto quello che c'è qui
      await db.segnaTutti();
      c = await db.salva({...patch, da: 0});
      daCapo = true;
    }
    if (j.daCapo) { c = await db.salva(patch); await sincroScarica('riprendi'); c = sincCfg(); continue; }   // fermo da più di un mese
    await db.remoti(sincUltime((j.voci || []).map(v => v.slice(1))));
    c = await db.salva({...patch, da: j.fino});
    if (!daCapo && !j.altro && invio.length === pend.length && pend.length < 400) break;
  }
}

/* --- tutti i dati del bar: per un dispositivo nuovo, o fermo da più di un mese ---
   modo: «sostituisci» (qui solo i dati del bar), «unisci» (restano anche quelli di qui, da mandare), «riprendi» (vince il più recente) */
async function sincroScarica(modo, passo) {
  const c = sincCfg();
  let voci = [], base = null, epoca = '';
  for (let pag = 0, pagine = 1, prove = 0; pag < pagine;) {
    const j = await sincReq({op: 'istantanea', pagina: pag});
    if (base !== null && j.base !== base) { if (++prove > 3) throw new Error('istantanea'); voci = []; base = null; pag = 0; pagine = 1; continue; }   // rifatta di notte mentre arrivava: si ricomincia
    base = j.base; epoca = j.epoca; pagine = j.pagine; voci.push(...j.voci); pag++;
    passo?.(voci.length);
  }
  let da = base || 0;
  for (let giro = 0; giro < 200; giro++) {   // e le modifiche arrivate dopo
    const j = await sincReq({op: 'sincro', disp: c.disp, nome: c.nome, da, epoca, cambi: []});
    if (j.daCapo || j.epoca !== epoca) throw new Error('istantanea');
    voci.push(...(j.voci || []).map(v => v.slice(1))); da = j.fino;
    passo?.(voci.length);
    if (!j.altro) break;
  }
  const ultime = sincUltime(voci);
  if (modo === 'sostituisci') await S.db.sinc.sostituisci(ultime);
  else {
    await S.db.sinc.remoti(ultime);
    if (modo === 'unisci') {   // da mandare quello che c'è solo qui o è diverso; quello uguale allo script no
      const uguali = new Set(ultime.filter(([cc, id, v]) => JSON.stringify(S.db.leggi(cc, id) ?? null) === JSON.stringify(v ?? null)).map(([cc, id]) => sincK(cc, id)));
      await S.db.sinc.segnaTutti(uguali);
    }
  }
  await S.db.sinc.salva({da, epoca, base: base || 0, ultima: Date.now(), errore: ''});
  return ultime.filter(e => e[2] != null).length;
}

/* --- accendere, spegnere, la copia --- */
function scegli(titolo, html, scelte) {   // scelte: [[valore, etichetta, classe]]
  return new Promise(res => {
    let done = false;
    const o = openSheet({title: titolo, small: true, body: () => html,
      foot: () => scelte.map(([v, l, k]) => `<button type="button" class="btn ${k || ''}" data-act="sinc-scelta" data-v="${esc(v)}">${esc(l)}</button>`).join('')});
    o.resolve = v => { if (done) return; done = true; if (top() === o) closeSheet(); res(v); };
    o.onClose = () => { if (!done) { done = true; res(''); } };
  });
}
async function sincroAttiva() {
  if (!guard() || !sincroOk() || SINC.busy) return;
  if (!postaOn()) { formPosta(); return; }
  SINC.busy = true; bump();
  let st;
  try { st = await sincReq({op: 'sincro-stato'}); }
  catch (e) { toast(sincErr(e), true); return; }
  finally { SINC.busy = false; bump(); }
  const c = sincCfg(), base = {traccia: true, disp: c.disp || sincNuovoId(), nome: c.nome || sincNome(), cartella: st.cartella || c.cartella || '', copia: st.copia || '', copiaT: st.copiaT || 0, dispositivi: st.dispositivi || {}};
  // già sincronizzato con questo script: si riprende da dove si era (le modifiche fatte intanto partono ora)
  if (c.epoca && c.epoca === st.epoca && c.da != null) { await S.db.sinc.salva({...base, attiva: true}); toast('Sincronizzazione ripresa.'); sincroAvvia(); return; }
  const mie = ownCount(), vuoto = !st.seq && !st.base;
  if (vuoto) {   // il primo dispositivo: i suoi dati diventano quelli del bar
    if (!registered()) { toast('Prima registra il tuo bar: i dati di esempio restano su questo dispositivo e non si sincronizzano.', true); return; }
    await S.db.sinc.salva({...base, attiva: true, da: 0, epoca: '', errore: ''});
    const n = await S.db.sinc.segnaTutti();
    toast(n ? `Sincronizzazione attiva: mando allo script ${n === 1 ? 'un elemento' : n + ' elementi'}.` : 'Sincronizzazione attiva.');
    sincroAvvia(); return;
  }
  let modo = 'sostituisci';
  if (mie) {
    modo = await scegli('Unire i dati?', `<p>Su questo dispositivo ${mie === 1 ? 'c’è già un elemento tuo' : `ci sono già ${NF.format(mie)} elementi tuoi`}, e lo script del bar ha già i dati di un altro dispositivo.</p>
      <p><b>Unisci</b>: restano tutti. Gli elementi uguali si fondono; se hai inserito le stesse cose su due dispositivi, le trovi doppie.</p>
      <p><b>Usa i dati del bar</b>: qui restano solo quelli dello script, e quello che c’è solo su questo dispositivo si cancella. Se ti serve, prima esporta un backup.</p>`,
      [['', 'Annulla'], ['sostituisci', 'Usa i dati del bar', 'dan'], ['unisci', 'Unisci', 'pri']]);
    if (!modo) return;
  }
  const o = {title: 'Arrivano i dati del bar', small: true, n: 0, body: () => `<p>Dallo script di Google arrivano i dati degli altri dispositivi${o.n ? `: ${NF.format(o.n)} finora` : ''}…</p><div class="prog"><span style="width:${Math.min(95, 10 + o.n / 30)}%"></span></div>`};
  openSheet(o);
  SINC.busy = true; bump();
  try {
    await S.db.sinc.salva({...base, attiva: false, da: null, epoca: ''});
    const n = await sincroScarica(modo, k => { o.n = k; if (stack.includes(o)) paintSheet(o); });
    await S.db.sinc.salva({attiva: true});
    if (top() === o) closeSheet();
    toast(`Dispositivo sincronizzato: ${n === 1 ? 'un elemento' : NF.format(n) + ' elementi'} dal bar.`);
  } catch (e) {
    if (top() === o) closeSheet();
    toast(sincErr(e), true); return;
  } finally { SINC.busy = false; bump(); }
  sincroAvvia();
}
async function sincroStop() {
  if (!(await ask('Smetto di sincronizzare questo dispositivo? I dati restano qui, ma da ora quello che fai su questo dispositivo non arriva agli altri, e viceversa, finché non lo riattivi.', 'Smetti', true))) return;
  clearInterval(SINC.timer); SINC.timer = 0;
  await S.db.sinc.salva({attiva: false}); bump();
  toast('Sincronizzazione spenta su questo dispositivo.');
}
async function sincroCopia() {
  if (!sincroOn() || SINC.busy) return;
  SINC.busy = true; bump();
  try {
    await sincroCorpo();   // prima le ultime modifiche di qui
    const st = await sincReq({op: 'copia-ora'});
    await S.db.sinc.salva({copia: st.copia, copiaT: st.copiaT, cartella: st.cartella || sincCfg().cartella || '', dispositivi: st.dispositivi || sincCfg().dispositivi});
    toast('Copia fatta: nel tuo Google Drive, cartella Barista Flow → Copie.');
  } catch (e) { toast(sincErr(e), true); }
  finally { SINC.busy = false; SINC.ultimo = Date.now(); bump(); }
}
// il link alla cartella del Drive, una volta per apertura dell'app (lo dà solo lo stato dello script)
async function sincroStato() {
  if (!sincroOn() || SINC.statoChiesto) return;
  SINC.statoChiesto = true;
  try { const st = await sincReq({op: 'sincro-stato'}); await S.db.sinc.salva({cartella: st.cartella || '', copia: st.copia, copiaT: st.copiaT, versione: +st.versione || 0, ...(st.file ? {fileDrive: st.file} : {})}); bump(); } catch { /* alla prossima */ }
}

/* --- quando: all'avvio, a ogni modifica (a riposo), tornando sull'app, con la rete che torna, ogni minuto mentre è aperta --- */
function sincroAvvia() {
  clearInterval(SINC.timer); SINC.timer = 0;
  if (!sincroOn()) return;
  SINC.timer = setInterval(() => { if (document.visibilityState === 'visible' && Date.now() - SINC.ultimo > 55e3) sincroGiro(); }, 15e3);
  sincroGiro().then(ok => { if (ok && !sincCfg().cartella) sincroStato(); });   // il link alla cartella del Drive, appena c'è
}
function sincroBoot() {
  if (!sincroOk()) return;
  ARCHIVIO.dopoScrittura = () => { if (!sincroOn()) return; clearTimeout(SINC.presto); SINC.presto = setTimeout(() => sincroGiro(), 1500); };
  S.db.sinc.contaAttesa().then(n => { SINC.attesa = n; }, () => {});
  let n = 0;
  const t = setInterval(() => { if (allLoaded() || ++n > 80) { clearInterval(t); sincroAvvia(); } }, 250);
}
// prima di dare un codice di lotto o di confermare il registro conviene avere le ultime modifiche degli altri: si chiedono subito
const sincroFresco = () => { if (sincroOn() && navigator.onLine && Date.now() - SINC.ultimo > 10e3) sincroGiro(); };
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && sincroOn() && Date.now() - SINC.ultimo > 15e3) sincroGiro(); });
addEventListener('online', () => { if (sincroOn()) sincroGiro(); });

/* --- codici di lotto doppi: due dispositivi che registrano lo stesso prodotto nello stesso momento, prima di sentirsi --- */
function lottiDoppi() {
  const per = new Map();
  for (const p of S.data.produzioni.values()) {
    if (p.esempio || !p.lotto) continue;
    const k = String(p.lotto);
    if (!per.has(k)) per.set(k, []);
    per.get(k).push(p);
  }
  return [...per.entries()].filter(([, ps]) => ps.length > 1).map(([k, ps]) => [k, ps.sort((a, b) => String(a.id).localeCompare(String(b.id)))]);
}
function lottiDoppiNote() {
  if (S.ro) return '';
  return lottiDoppi().slice(0, 3).map(([k, ps]) => {
    const ultimo = ps[ps.length - 1];
    return `<p class="note warn lotto-doppio">${IC.alert}<span>Il codice di lotto <b>${esc(k)}</b> è stato dato a ${ps.length} lotti (${esc([...new Set(ps.map(p => p.ricettaNome || 'prodotto'))].join(', '))}), registrati quasi insieme su due dispositivi. <button type="button" class="btn sm" data-act="lotto-ricodifica" data-id="${esc(ultimo.id)}">Dai un codice nuovo all’ultimo</button></span></p>`;
  }).join('');
}
async function lottoRicodifica(id) {
  if (!guard()) return;
  const p = S.data.produzioni.get(id); if (!p) return;
  const r = S.data.ricette.get(p.ricettaId) || {nome: p.ricettaNome}, vecchio = p.lotto;
  const nuovo = lotCode(r, p.data);
  if (!(await put('produzioni', id, {...strip(p), lotto: nuovo, lottoPrima: vecchio}))) return;
  toast(`Il lotto ${vecchio} delle ${fmtOra(p)} ora è ${nuovo}: se ne avevi già stampato l’etichetta, ristampala.`);
}
const fmtOra = p => { const t = parseInt(String(p.id).slice(0, 8), 36); return t > 1e12 ? new Date(t).toLocaleTimeString('it-IT', {hour: '2-digit', minute: '2-digit'}) : '—'; };

/* --- in Impostazioni --- */
function sincroCard(qui = false) {   // qui: dentro Impostazioni → Dispositivi del bar
  if (S.mode !== 'local') return '';
  const head = `<div class="setgrp" id="sincro"><h2>${qui ? 'Sincronizzazione' : 'Dispositivi del bar'}</h2><div class="card">`, end = '</div></div>';
  const cosa = 'Telefono, computer e tablet del bar con gli stessi dati: quello che registri su uno compare sugli altri. Le modifiche passano dal tuo script di Google, che ogni notte fa anche una copia di tutti i dati nel tuo Google Drive.';
  if (!sincroOk()) return ARCHIVIO.tipo === 'errore' || ARCHIVIO.tipo === 'bloccato' ? '' : `${head}<p class="muted">${cosa}</p><p class="note warn">${IC.info}<span>Questo browser non ha l’archivio che serve (IndexedDB): aggiornalo, o usa Chrome, Edge o Safari recenti.</span></p>${end}`;
  if (!postaOn()) return '';   // lo spiega e lo collega «Script del bar», qui sopra
  const c = sincCfg();
  if (!c.attiva) return `${head}<p>${cosa}</p>${c.errore ? `<p class="note warn">${IC.alert}<span>${esc(c.errore)}</span></p>` : ''}
    ${S.ro ? '' : `<button type="button" class="btn pri w" data-act="sinc-attiva" ${SINC.busy ? 'disabled' : ''}>${SINC.busy ? 'Controllo lo script…' : 'Sincronizza questo dispositivo'}</button>`}
    <p class="hint" style="margin-top:10px">Serve lo script aggiornato: se è di prima, copialo di nuovo da «Script del bar» (Modifica → «Lo script c’è già? Come aggiornarlo») e consenti a Google l’accesso al Drive.</p>${end}`;
  const stato = SINC.busy ? 'Sincronizzo…' : !c.ultima ? 'Non ancora sincronizzato.' : c.errore ? `Ultima sincronizzazione riuscita ${fmtWhen(c.ultima)}.` : `Sincronizzato ${fmtWhen(c.ultima)}.`;
  const attesa = SINC.attesa ? ` ${SINC.attesa === 1 ? 'Una modifica da mandare' : NF.format(SINC.attesa) + ' modifiche da mandare'}.` : '';
  const disp = Object.entries(c.dispositivi || {}).sort((a, b) => (b[1].visto || 0) - (a[1].visto || 0))
    .map(([id, d]) => `<li><span class="n"><b>${esc(d.nome || 'Dispositivo')}</b>${id === c.disp ? ' (questo)' : ''}</span><span>${esc(fmtWhen(d.visto) || '')}</span></li>`).join('');
  const copia = c.copiaT ? `Ultima copia nel Drive ${esc(fmtWhen(c.copiaT))}.` : 'La prima copia nel Drive arriva stanotte.';
  return `${head}<p><b>Attiva su questo dispositivo.</b> ${esc(stato)}${esc(attesa)}</p>
    ${c.errore ? `<p class="note warn">${IC.alert}<span>${esc(c.errore)}</span></p>` : ''}
    ${disp ? `<ul class="sinc-disp">${disp}</ul>` : ''}
    <p class="muted">${copia}${c.cartella ? ` <a class="lnk" href="${esc(c.cartella)}" target="_blank" rel="noopener">Apri la cartella Barista Flow</a>` : ''}</p>
    <div class="acts"><button type="button" class="btn" data-act="sinc-ora" ${SINC.busy ? 'disabled' : ''}>Sincronizza adesso</button><button type="button" class="btn" data-act="sinc-copia" ${SINC.busy ? 'disabled' : ''}>Fai una copia adesso</button><button type="button" class="btn dan" data-act="sinc-stop">Smetti su questo dispositivo</button></div>
    ${qui ? '' : '<p class="hint" style="margin-top:10px">Per aggiungere un dispositivo: <a class="lnk" href="#impostazioni/dispositivi">Dispositivi del bar</a> → «Mostra il QR». L’altro dispositivo lo inquadra, si collega allo script e riceve i dati del bar.</p>'}${end}`;
}
