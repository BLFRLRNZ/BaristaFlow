/* ---------- a mani libere: si parla con l'assistente e lui risponde a voce ----------
   Un tocco sul microfono accende la conversazione: l'app ascolta (il riconoscimento vocale del telefono, in italiano), a
   fine frase manda la richiesta, legge la risposta ad alta voce e si rimette ad ascoltare. «Sì» conferma il riepilogo,
   «no» lo lascia stare, «annulla» torna indietro, «basta» chiude. Eliminare per sempre resta un tocco sul tasto rosso.
   Toccando il microfono mentre ascolta si manda subito; mentre parla, la si interrompe. Se il telefono non lascia
   riascoltare da solo, si tocca il microfono a ogni turno. Dove il riconoscimento vocale non c'è, il microfono resta
   la dettatura della tastiera. */
const VC = {on: false, rec: null, stato: '', zitti: 0, manuale: false, timer: 0, voce: undefined};
const VC_TESTI = {ascolto: 'Ti ascolto…', penso: 'Ci penso…', parlo: 'Ti rispondo: tocca il microfono per interrompere', tocca: 'Tocca il microfono e parla'};
const vcPuo = () => !!(window.SpeechRecognition || window.webkitSpeechRecognition) && typeof window.speechSynthesis?.speak === 'function';

function vcTocco() {   // il microfono dell'assistente
  if (!vcPuo()) { assMic(); return; }
  if (!VC.on) { vcAccendi(); return; }
  if (VC.stato === 'parlo') { vcZitto(); vcAscolta(true); return; }
  if (VC.stato === 'ascolto') { try { VC.rec?.stop(); } catch { /* già fermo */ } return; }
  if (VC.stato === 'tocca' || !VC.stato) vcAscolta(true);
}
function vcAccendi() {
  VC.on = true; VC.zitti = 0; VC.manuale = false;
  // su iPhone la voce si sblocca solo dentro un tocco: una frase vuota, subito
  try { speechSynthesis.cancel(); speechSynthesis.speak(new SpeechSynthesisUtterance(' ')); } catch { /* senza voce */ }
  vcAscolta(true);
}
function vcSpegni(msg) {
  if (!VC.on && !VC.rec && VC.stato !== 'parlo') return;
  VC.on = false; clearInterval(VC.timer);
  const r = VC.rec; VC.rec = null; try { r?.abort(); } catch { /* già fermo */ }
  try { speechSynthesis.cancel(); } catch { /* senza voce */ }
  VC.stato = ''; vcCampo(''); vcMostra();
  if (msg) toast(msg);
}
function vcZitto() { clearInterval(VC.timer); try { speechSynthesis.cancel(); } catch { /* senza voce */ } if (VC.stato === 'parlo') VC.stato = ''; }

function vcAscolta(daTocco) {
  if (!VC.on || AS.busy) return;
  const R = window.SpeechRecognition || window.webkitSpeechRecognition;
  let r = null; try { r = new R(); } catch { r = null; }
  if (!r) { vcSpegni('A mani libere non funziona su questo dispositivo: usa il microfono della tastiera.'); return; }
  r.lang = 'it-IT'; r.interimResults = true; r.continuous = false; r.maxAlternatives = 1;
  let detto = '', err = '';
  VC.rec = r; VC.stato = 'ascolto'; vcMostra();
  r.onresult = e => { detto = ''; for (const x of e.results) detto += x[0]?.transcript || ''; vcCampo(detto); };
  r.onerror = e => { err = e?.error || 'errore'; };
  r.onend = () => {
    if (VC.rec !== r) return;
    VC.rec = null; vcCampo('');
    if (!VC.on) return;
    const t = detto.trim();
    if (err === 'not-allowed' && !daTocco) { vcTocca(); return; }   // il telefono non lascia riascoltare da solo
    if (err && !['no-speech', 'aborted'].includes(err)) { vcSpegni(assMicErr(err)); return; }
    if (!t) { if (++VC.zitti >= 2) { vcSpegni('Mani libere in pausa: tocca il microfono per riprendere.'); return; } vcAscolta(daTocco); return; }
    VC.zitti = 0; vcDetto(t);
  };
  try { r.start(); } catch { VC.rec = null; if (daTocco) vcSpegni('Il microfono non è partito: riprova, o usa il microfono della tastiera.'); else vcTocca(); }
}
function vcTocca() { VC.manuale = true; VC.stato = 'tocca'; vcMostra(); }
async function vcDetto(t) {
  if (/^(basta|fine|stop|chiudi|ferma(ti)?|smetti|ho finito|a posto cos[iì])[.!\s]*$/i.test(t)) { VC.on = false; vcDi('A dopo.', () => { VC.stato = ''; vcMostra(); }); return; }
  VC.stato = 'penso'; vcMostra();
  await assChiedi(t);
}
/* dopo ogni risposta: si legge, poi si riascolta (o si aspetta il tocco) */
function vcRisposta(testo) {
  if (!VC.on) return;
  const t = vcPulito(testo);
  if (t) vcDi(t, vcDopo); else vcDopo();
}
function vcDopo() { if (!VC.on) return; if (VC.manuale) vcTocca(); else vcAscolta(false); }
function vcDi(t, poi) {
  let finito = false;
  const fine = () => { if (finito) return; finito = true; clearInterval(VC.timer); if (VC.stato === 'parlo') VC.stato = ''; vcMostra(); poi?.(); };
  try {
    speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(t), v = vcVoce();
    u.lang = 'it-IT'; if (v) u.voice = v;
    u.onend = fine; u.onerror = fine;
    VC.stato = 'parlo'; vcMostra();
    speechSynthesis.speak(u);
    // su alcuni telefoni la fine della lettura non arriva: si guarda ogni tanto se sta ancora parlando
    const t0 = Date.now(); let sentita = false;
    clearInterval(VC.timer);
    VC.timer = setInterval(() => { if (speechSynthesis.speaking) sentita = true; else if (sentita || Date.now() - t0 > 3000) fine(); }, 400);
  } catch { fine(); }
}
function vcVoce() {   // una voce italiana, se il telefono ne ha una
  if (VC.voce !== undefined && VC.voce) return VC.voce;
  try { const vs = speechSynthesis.getVoices().filter(v => /^it([-_]|$)/i.test(v.lang)); VC.voce = vs.find(v => v.localService) || vs[0] || null; } catch { VC.voce = null; }
  return VC.voce;
}
/* il testo da leggere: senza segni di formattazione, a frasi; se è lungo, l'inizio e il resto sullo schermo */
function vcPulito(t) {
  let s = String(t || '').replace(/\*\*/g, '').replace(/^#{1,6}\s+/gm, '').replace(/^\s*(?:[-•*]|\d+[.)])\s+/gm, '').replace(/→/g, ', poi').replace(/\s*\n+\s*/g, '. ').replace(/([.?!])\.\s/g, '$1 ').replace(/\s+/g, ' ').trim();
  if (s.length > 450) { const c = s.slice(0, 450), k = Math.max(c.lastIndexOf('. '), c.lastIndexOf('? '), c.lastIndexOf('! ')); s = (k > 120 ? c.slice(0, k + 1) : c + '…') + ' Il resto è sullo schermo.'; }
  return s;
}
function vcCampo(t) { const q = $('#ass-q'); if (q && (VC.on || !t)) { q.value = t; assAltezza(q); } }
function vcMostra() {
  const b = $('[data-act=ass-mic]'), s = $('#ass-voce'), q = $('#ass-q');
  if (b && assOn()) {
    b.classList.toggle('on', VC.on); b.classList.toggle('vivo', VC.stato === 'ascolto');
    b.setAttribute('aria-pressed', String(VC.on));
    b.setAttribute('aria-label', !VC.on ? 'Parla a mani libere' : VC.stato === 'ascolto' ? 'Ho finito di parlare' : VC.stato === 'parlo' ? 'Interrompi e parla' : 'Parla');
  }
  if (s) { s.hidden = !VC.on; s.dataset.stato = VC.stato; const t = $('.t', s); if (t) t.textContent = VC_TESTI[VC.stato] || 'A mani libere'; }
  if (q && assOn()) q.placeholder = VC.on ? (VC.stato === 'ascolto' ? 'Ti ascolto…' : 'A mani libere') : 'Chiedi, scrivi o parla…';
}
