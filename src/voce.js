/* ---------- a mani libere: si parla con l'assistente e lui risponde a voce ----------
   Un tocco sul microfono accende la conversazione: l'app ascolta (il riconoscimento vocale del telefono, in italiano), a
   fine frase manda la richiesta, legge la risposta ad alta voce e si rimette ad ascoltare. «Sì» conferma il riepilogo,
   «no» lo lascia stare, «annulla» torna indietro, «basta» chiude; anche un tocco su Conferma o Lascia stare risponde alla
   domanda: l'app lo dice e riascolta. Eliminare per sempre resta un tocco sul tasto rosso.
   Toccando il microfono mentre ascolta si manda subito; mentre parla, la si interrompe. Se il telefono non lascia
   riascoltare da solo, si tocca il microfono a ogni turno. Dove il riconoscimento vocale non c'è, il microfono resta
   la dettatura della tastiera. La voce che legge è quella scelta in Impostazioni → Voce dell'assistente: una voce
   neurale scaricata sul dispositivo (neurale.js) o, se non c'è o non parte, quella del telefono. */
const VC = {on: false, rec: null, stato: '', zitti: 0, manuale: false, timer: 0, voce: undefined, dice: 0};
const VC_TESTI = {ascolto: 'Ti ascolto…', penso: 'Ci penso…', parlo: 'Ti rispondo: tocca il microfono per interrompere', tocca: 'Tocca il microfono e parla'};
const vcPuo = () => !!(window.SpeechRecognition || window.webkitSpeechRecognition) && typeof window.speechSynthesis?.speak === 'function';

function vcTocco() {   // il microfono dell'assistente
  nvSveglia();   // l'audio della voce neurale si sveglia dentro un tocco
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
  const v = voceNeurale(); if (v) nvCarica(v).catch(() => {});   // la voce neurale si prepara mentre si parla
  vcAscolta(true);
}
function vcSpegni(msg) {
  if (!VC.on && !VC.rec && VC.stato !== 'parlo') return;
  VC.on = false; clearInterval(VC.timer);
  const r = VC.rec; VC.rec = null; try { r?.abort(); } catch { /* già fermo */ }
  try { speechSynthesis.cancel(); } catch { /* senza voce */ }
  nvZitto();
  VC.stato = ''; vcCampo(''); vcMostra();
  if (msg) toast(msg);
}
// smette di leggere: la frase interrotta non fa più niente quando finisce (VC.dice), cosa viene dopo si decide qui
function vcZitto() { VC.dice++; clearInterval(VC.timer); try { speechSynthesis.cancel(); } catch { /* senza voce */ } nvZitto(); if (VC.stato === 'parlo') VC.stato = ''; }
/* un riepilogo confermato, lasciato o annullato con un tocco mentre si parla a mani libere: la domanda «Confermi?» è
   superata. Si smette di leggere (o di aspettare la risposta), si dice com'è andata e si torna ad ascoltare */
function vcEsito(testo) {
  if (!VC.on || AS.busy || !testo) return;
  vcZitto();
  const r = VC.rec; VC.rec = null; vcCampo(''); try { r?.abort(); } catch { /* già fermo */ }
  vcDi(vcParlato(testo), vcDopo);
}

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
  const t = vcParlato(vcPulito(testo));
  if (t) vcDi(t, vcDopo); else vcDopo();
}
function vcDopo() { if (!VC.on) return; if (VC.manuale) vcTocca(); else vcAscolta(false); }
function vcDi(t, poi) {
  let finito = false;
  const g = ++VC.dice;   // una lettura nuova: quella di prima, se finisce adesso, non fa più niente
  const fine = () => { if (finito || g !== VC.dice) return; finito = true; if (VC.stato === 'parlo') VC.stato = ''; vcMostra(); poi?.(); };
  VC.stato = 'parlo'; vcMostra();
  const nv = voceNeurale();
  if (nv) { nvDi(nv, t, {vel: voceCfg().vel, fine, errore: resto => vcDiTelefono(resto, fine)}); return; }   // se non parte, il resto con la voce del telefono
  vcDiTelefono(t, fine);
}
// la voce del telefono (anche fuori dalle mani libere: la prova della voce)
function vcDiTelefono(t, fine = () => {}) {
  let fatto = false, iv = 0;
  const basta = () => { if (fatto) return; fatto = true; clearInterval(iv); fine(); };
  try {
    speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(t), v = vcVoce();
    u.lang = 'it-IT'; if (v) u.voice = v;
    u.rate = voceCfg().vel;
    u.onend = basta; u.onerror = basta;
    speechSynthesis.speak(u);
    // su alcuni telefoni la fine della lettura non arriva: si guarda ogni tanto se sta ancora parlando
    const t0 = Date.now(); let sentita = false;
    clearInterval(VC.timer);
    VC.timer = iv = setInterval(() => { if (speechSynthesis.speaking) sentita = true; else if (sentita || Date.now() - t0 > 3000) basta(); }, 400);
  } catch { basta(); }
}
function vcVoce() {   // una voce italiana, se il telefono ne ha una
  if (VC.voce !== undefined && VC.voce) return VC.voce;
  try { const vs = speechSynthesis.getVoices().filter(v => /^it([-_]|$)/i.test(v.lang)); VC.voce = vs.find(v => v.localService) || vs[0] || null; } catch { VC.voce = null; }
  return VC.voce;
}
/* come si legge a voce: unità, euro, date e sigle a parole («2 kg» → «2 chili», «28/11/2026» → «28 novembre 2026») */
const VC_MESI = ['gennaio', 'febbraio', 'marzo', 'aprile', 'maggio', 'giugno', 'luglio', 'agosto', 'settembre', 'ottobre', 'novembre', 'dicembre'];
const VC_UNITA = {kg: ['chilo', 'chili'], g: ['grammo', 'grammi'], gr: ['grammo', 'grammi'], l: ['litro', 'litri'], lt: ['litro', 'litri'], ml: ['millilitro', 'millilitri'], cl: ['centilitro', 'centilitri'], pz: ['pezzo', 'pezzi']};
function vcParlato(s) {
  const data = (d, m, y) => (+m >= 1 && +m <= 12 && +d >= 1 && +d <= 31 ? `${+d === 1 ? 'primo' : +d} ${VC_MESI[+m - 1]}${y ? ' ' + y : ''}` : null);
  const soldi = (n, c) => `${n.replace(/\./g, '')} euro${c && c !== '00' ? ' e ' + c : ''}`;
  return String(s || '')
    .replace(/\b(\d{4})-(\d{2})-(\d{2})\b/g, (x, y, m, d) => data(d, m, y) || x)
    .replace(/\b(\d{1,2})\/(\d{1,2})\/(\d{4})\b/g, (x, d, m, y) => data(d, m, y) || x)
    .replace(/\b(\d{2})\/(\d{2})\b(?!\/)/g, (x, d, m) => data(d, m) || x)
    .replace(/\b(\d{1,2})°(?=\s+[a-z])/g, (x, d) => (+d === 1 ? 'primo' : x))
    .replace(/(\d{1,3}(?:\.\d{3})*|\d+),(\d{2})\s?€/g, (x, n, c) => soldi(n, c)).replace(/€\s?(\d{1,3}(?:\.\d{3})*|\d+)(?:,(\d{2}))?/g, (x, n, c) => soldi(n, c))
    .replace(/(\d)\s?€/g, '$1 euro').replace(/€/g, ' euro').replace(/\bEUR\b/g, 'euro')
    .replace(/\s?\/\s?(kg|l|lt|pz)\b/gi, (x, u) => ` al ${VC_UNITA[u.toLowerCase()][0]}`).replace(/\bal (kg|l|lt|pz)\b/gi, (x, u) => `al ${VC_UNITA[u.toLowerCase()][0]}`)
    .replace(/(\d+(?:,\d+)?)\s?(kg|gr|g|lt|l|ml|cl|pz)\b\.?/gi, (x, n, u) => {
      const [uno, tanti] = VC_UNITA[u.toLowerCase()];
      if (n === '1') return `un ${uno}`;
      if (/^\d+,5$/.test(n) && ['chilo', 'litro'].includes(uno)) { const i = n.slice(0, -2); return i === '0' ? `mezzo ${uno}` : `${i === '1' ? 'un ' + uno : i + ' ' + tanti} e mezzo`; }
      return `${n} ${tanti}`;
    })
    .replace(/(\d)\s?°C\b/g, '$1 gradi').replace(/(^|[\s(])-(\d)/g, '$1meno $2').replace(/(\d)\s?%/g, '$1 per cento')
    .replace(/\bn[r]?\.\s?(?=[\w\d])/gi, 'numero ').replace(/\bP\.\s?IVA\b/gi, 'partita IVA').replace(/\bDDT\b/g, 'di di ti').replace(/\bHACCP\b/g, 'acca a ci ci pi')
    .replace(/\becc\./g, 'eccetera').replace(/\s?[×]\s?/g, ' per ').replace(/\s{2,}/g, ' ').trim();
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
