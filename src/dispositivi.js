/* ---------- dispositivi del bar: aggiungerne uno mostrando il QR, collegare questo inquadrando il QR di un altro ----------
   Il bar sta su più dispositivi grazie allo script di Google del bar (sincro.js): chi ha già il bar mostra il QR con
   indirizzo e chiave dello script (collegaLink, posta.js), il dispositivo nuovo lo inquadra con la fotocamera dentro
   l'app (qrleggi.js) e si collega. Su iPhone e iPad va letto qui: la fotocamera di sistema aprirebbe il link in Safari,
   che ha un archivio diverso da quello dell'app sulla schermata Home. */

// Impostazioni → Dispositivi del bar
function impDispositivi() {
  if (!postaOk()) return `<div class="setgrp"><div class="card"><p class="muted">${S.mode === 'cloud' ? 'Qui su claude.ai i dati del bar stanno nel tuo account: sono già gli stessi su tutti i dispositivi da cui apri l’app.' : 'I dispositivi del bar si collegano dall’app pubblicata sul tuo sito (GitHub Pages).'}</p></div></div>`;
  const reg = registered(), sinc = sincroOn();
  const aggiungi = `<div class="setgrp" id="disp-aggiungi"><h2>Aggiungi un dispositivo</h2><div class="card">
    <p>Per avere questo bar anche su un iPad, un computer o un altro telefono: qui mostri il QR, sull’altro dispositivo lo inquadri da Barista Flow. Da quel momento hanno gli stessi dati.</p>
    ${!reg ? `<p class="note">${IC.info}<span>Prima registra il tuo bar: i dati di esempio restano solo su questo dispositivo.</span></p>`
      : !postaOn() ? `<p class="note">${IC.info}<span>I dispositivi restano insieme grazie allo script di Google del bar, lo stesso che porta le fatture dalla posta. Si prepara una volta sola: il primo passo è quello.</span></p>`
      : !sinc ? '<p class="hint">Su questo dispositivo si accende la sincronizzazione: i suoi dati diventano quelli del bar.</p>' : ''}
    ${S.ro ? '' : `<button type="button" class="btn pri w" data-act="disp-aggiungi" ${reg ? '' : 'disabled'}>${IC.qr}Mostra il QR</button>`}</div></div>`;
  const collega = `<div class="setgrp" id="disp-collega"><h2>Collega questo dispositivo</h2><div class="card">
    <p>Il bar c’è già su un altro dispositivo? Lì apri Impostazioni → Dispositivi del bar → «Mostra il QR», poi qui inquadralo.</p>
    ${reg ? '<p class="hint">Con i dati di un altro bar, prima di collegarti ti chiedo se unirli o tenere solo quelli del bar.</p>' : ''}
    ${S.ro ? '' : `<div class="acts"><button type="button" class="btn${reg ? '' : ' pri'}" data-act="qr-inquadra">${IC.cam}Inquadra il QR</button><button type="button" class="btn" data-act="collega-incolla">Incolla il link</button></div>`}</div></div>`;
  return reg ? `${aggiungi}${sincroCard(true)}${dhFileCard()}${collega}` : `${collega}${aggiungi}`;
}

/* «Mostra il QR»: prima quello che manca (lo script, la sincronizzazione), poi il QR */
async function dispAggiungi() {
  if (!guard() || !postaOk()) return;
  if (!registered()) { toast('Prima registra il tuo bar: i dati di esempio restano solo su questo dispositivo.', true); return; }
  if (!postaOn()) { formPosta(() => dispAggiungi()); return; }   // collegato lo script, si torna qui
  if (!sincroOn() && sincroOk()) {   // senza l'archivio per sincronizzare (browser vecchi) il QR collega almeno la posta
    await sincroAttiva();
    if (!sincroOn()) return;   // non è andata: il motivo l'ha già detto
  }
  collegaAltro();
}

/* --- «Inquadra il QR»: la fotocamera nel foglio, un fotogramma ogni pochi centesimi di secondo al lettore --- */
function qrInquadra() {
  if (!postaOk() || !guard()) return;
  if (!navigator.mediaDevices?.getUserMedia) { toast('Da qui la fotocamera non si può usare: incolla il link che ti dà l’altro dispositivo.', true); if (!stack.some(x => x.incolla)) collegaIncolla(); return; }
  const o = {title: 'Inquadra il QR', small: true, scan: true, cam: 'environment', fase: 'avvio', errore: '', camere: 0, stream: null, timer: 0, giro: 0, avviso: 0};
  o.body = () => o.fase === 'errore' ? `<p class="note warn">${IC.alert}<span>${esc(o.errore)}</span></p>`
    : `<div class="scan${o.cam === 'user' ? ' specchio' : ''}"><video playsinline muted autoplay aria-label="Quello che vede la fotocamera"></video><span class="scan-mirino" aria-hidden="true"></span></div>
      <p class="hint scan-msg" id="scan-msg" role="status">${o.fase === 'avvio' ? 'Avvio la fotocamera…' : 'Tieni il QR dell’altro dispositivo dentro il riquadro.'}</p>`;
  o.foot = () => o.fase === 'errore'
    ? '<button type="button" class="btn" data-act="qr-incolla">Incolla il link</button><button type="button" class="btn pri" data-act="qr-riprova">Riprova</button>'
    : `<button type="button" class="btn" data-act="close">Annulla</button>${o.camere > 1 ? `<button type="button" class="btn" data-act="qr-camera">${IC.cam}Cambia fotocamera</button>` : ''}`;
  o.after = qrAggancia;
  o.onClose = () => qrFerma(o);
  openSheet(o);
  qrAvvia(o);
}
function qrAggancia(o) {   // dopo ogni disegno del foglio il video nuovo riprende il flusso della fotocamera
  const v = $('.scan video', o.el);
  if (v && o.stream && v.srcObject !== o.stream) { v.srcObject = o.stream; v.play?.()?.catch?.(() => {}); }
}
function qrFerma(o) {
  clearTimeout(o.timer); o.timer = 0;
  if (o.stream) { for (const t of o.stream.getTracks()) t.stop(); o.stream = null; }
}
async function qrAvvia(o) {
  qrFerma(o); o.fase = 'avvio'; o.errore = ''; paintSheet(o);
  let s;
  try { s = await navigator.mediaDevices.getUserMedia({audio: false, video: {facingMode: {ideal: o.cam}, width: {ideal: 1280}, height: {ideal: 720}}}); }
  catch (e) {
    if (!stack.includes(o)) return;
    const n = e?.name || '';
    o.fase = 'errore';
    o.errore = n === 'NotAllowedError' || n === 'SecurityError' ? 'Barista Flow non ha il permesso di usare la fotocamera. Tocca «Riprova» e consentilo; se non lo chiede più, su iPhone e iPad apri Impostazioni → Safari → Fotocamera e scegli «Chiedi». Oppure incolla il link.'
      : n === 'NotFoundError' || n === 'OverconstrainedError' ? 'Non trovo una fotocamera su questo dispositivo: incolla il link che ti dà l’altro dispositivo.'
      : n === 'NotReadableError' ? 'La fotocamera la sta usando un’altra app: chiudila e tocca «Riprova».'
      : 'La fotocamera non si è avviata: tocca «Riprova», o incolla il link.';
    paintSheet(o); return;
  }
  if (!stack.includes(o)) { for (const t of s.getTracks()) t.stop(); return; }
  o.stream = s; o.fase = 'attiva'; paintSheet(o);
  try { o.camere = (await navigator.mediaDevices.enumerateDevices()).filter(d => d.kind === 'videoinput').length; } catch { o.camere = 0; }
  if (stack.includes(o)) paintSheet(o);   // cambia solo il piede: il video resta
  clearTimeout(o.timer); o.timer = setTimeout(() => qrCiclo(o), 200);
}
function qrCiclo(o) {
  o.timer = 0;
  if (!stack.includes(o) || !o.stream) return;
  if (o.stream.getVideoTracks().every(t => t.readyState === 'ended')) { qrAvvia(o); return; }   // l'app è tornata dallo sfondo: si riparte
  const v = $('.scan video', o.el);
  let testo = null;
  if (document.visibilityState === 'visible' && v && v.readyState >= 2 && v.videoWidth > 0) {
    // un giro il riquadro a piena risoluzione (QR piccolo o lontano), un giro tutto il fotogramma (QR fuori dal riquadro)
    const vw = v.videoWidth, vh = v.videoHeight, riquadro = ++o.giro % 2 === 1;
    let sx = 0, sy = 0, sw = vw, sh = vh;
    if (riquadro) { const l = Math.min(vw, vh) * .8; sx = (vw - l) / 2; sy = (vh - l) / 2; sw = sh = l; }
    const k = Math.min(1, (riquadro ? 720 : 800) / Math.max(sw, sh)), dw = Math.max(1, Math.round(sw * k)), dh = Math.max(1, Math.round(sh * k));
    const c = o.tela || (o.tela = document.createElement('canvas'));
    if (c.width !== dw || c.height !== dh) { c.width = dw; c.height = dh; }
    try {
      const x = c.getContext('2d', {willReadFrequently: true});
      x.drawImage(v, sx, sy, sw, sh, 0, 0, dw, dh);
      testo = qrLeggi(x.getImageData(0, 0, dw, dh), 150);
    } catch { testo = null; }
  }
  if (testo && collegaLeggi(testo)) {
    qrFerma(o); navigator.vibrate?.(30);
    if (top() === o) closeSheet();
    if (top()?.incolla) closeSheet();   // anche «Collega a un bar già avviato», se era sotto
    collegaArrivo(testo);
    return;
  }
  if (testo && Date.now() > o.avviso) {   // un QR, ma non quello per collegare un dispositivo
    o.avviso = Date.now() + 5000;
    const m = $('#scan-msg', o.el); if (m) m.textContent = 'Questo QR non è quello di Barista Flow: sull’altro dispositivo apri Impostazioni → Dispositivi del bar → «Mostra il QR».';
  }
  o.timer = setTimeout(() => qrCiclo(o), 60);
}
