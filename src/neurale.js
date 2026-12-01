/* ---------- le voci neurali dell'assistente: Piper, dentro il browser (come in PhisiArc) ----------
   espeak-ng (in WebAssembly, vendor/espeak) trasforma il testo in fonemi come fa Piper, onnxruntime-web fa girare il
   modello della voce, il Web Audio lo suona. Motore e voce si scaricano una volta sola, quando si sceglie la voce, e
   restano sul dispositivo nella cache «barista-flow-voci» (il service worker non la tocca). Si legge una frase alla volta
   preparando intanto la successiva; se la voce neurale non parte (rete, memoria, cache svuotata dal telefono) legge la
   voce del telefono. Ogni voce ha la sua licenza: vedi NV_VOCI e il README. La scelta vale per questo dispositivo (bf-voce).
   Solo per i test: window.__bfVoce = {base, finto: true} prende i file da base e usa un motore finto; {base, muto: true}
   usa espeak vero e non suona (il modello lo finge window.ort); in tutti e due c'è __bfVoce.api per guardare dentro. */
const NV_ORT = 'https://cdn.jsdelivr.net/npm/onnxruntime-web@1.18.0/dist/';
// espeak-ng compilato con i soli dati dell'italiano (tools/espeak-wasm): le voci addestrate con Piper 1.5 o dopo vogliono
// i fonemi della sua versione (724808c: per esempio la r singola è ɾ); quelle di prima i fonemi del 2023 (rhasspy 8593723)
const NV_ESPEAK = ['724808c', '8593723'];
const nvEspeakDi = cfg => { const [a, b] = String(cfg?.piper_version || '0').split('.').map(n => parseInt(n, 10) || 0); return a > 1 || (a === 1 && b >= 5) ? NV_ESPEAK[0] : NV_ESPEAK[1]; };
const nvEspeakUrl = (k, est) => new URL(`vendor/espeak/espeak-it-${k}.${est}`, location.href).href;
const NV_RH = 'https://huggingface.co/rhasspy/piper-voices/resolve/main/it/it_IT/', NV_KI = 'https://huggingface.co/kirys79/piper_italiano/resolve/main/';
const NV_VOCI = [
  {id: 'serena', nome: 'Serena', chi: 'donna', mb: 63, nota: 'italiano standard, senza accento', onnx: NV_RH + 'serena/medium/it_IT-serena-medium.onnx'},
  {id: 'paola', nome: 'Paola', chi: 'donna', mb: 63, nota: 'prima versione', onnx: 'https://huggingface.co/rhasspy/piper-voices/resolve/v1.0.0/it/it_IT/paola/medium/it_IT-paola-medium.onnx'},
  {id: 'paola-nuova', nome: 'Paola, nuova versione', chi: 'donna', mb: 63, nota: 'riaddestrata nel 2026', onnx: NV_RH + 'paola/medium/it_IT-paola-medium.onnx'},
  {id: 'aurora', nome: 'Aurora', chi: 'donna', mb: 63, nota: 'accento marcato', onnx: NV_KI + 'Aurora/it_IT-aurora-medium.onnx'},
  {id: 'leonardo', nome: 'Leonardo', chi: 'uomo', mb: 63, nota: '', onnx: NV_KI + 'Leonardo/leonardo-epoch=2024-step=996300.onnx', cfg: NV_KI + 'Leonardo/leonardo-epoch=2024-step=996300.json'},
  {id: 'giorgio', nome: 'Giorgio', chi: 'uomo', mb: 63, nota: 'sperimentale', onnx: NV_KI + 'Giorgio/giorgio-epoch=5028-step=1098436.onnx', cfg: NV_KI + 'Giorgio/giorgio-epoch=5028-step=1098436.json'},
  {id: 'riccardo', nome: 'Riccardo', chi: 'uomo', mb: 28, nota: 'più leggera, meno naturale', onnx: NV_RH + 'riccardo/x_low/it_IT-riccardo-x_low.onnx'},
];
const NV_CREDITI = 'Voci di Piper (rhasspy/piper-voices): Serena (dati serena-synthetic-it di committa, CC BY 4.0), Paola (voce di Paola Persico, CC0), Riccardo (dati M-AILABS). Aurora, Leonardo e Giorgio: kirys79/piper_italiano (CC BY 4.0), da Multilingual LibriSpeech. Il testo diventa fonemi con espeak-ng (GPL-3.0), compilato per Barista Flow: sorgenti e istruzioni nel repository, in vendor/espeak; il modello gira con onnxruntime-web.';
const NV = {cache: 'barista-flow-voci', pronte: new Set(), controllate: false, ort: null, espeak: {}, voce: null, carica: null, ac: null, gen: 0, suona: null, timer: 0, scarichi: new Map()};
const nvTest = () => window.__bfVoce || null;
const nvUrl = u => { const t = nvTest(); return t && !u.startsWith(location.origin + '/') ? t.base + u.replace(/^https?:\/\/[^/]+\//, '').replace(/[^\w.=-]+/g, '_') : u; };
const nvCfgUrl = v => v.cfg || v.onnx + '.json';
const nvVoce = id => NV_VOCI.find(v => v.id === id) || null;

/* --- la scelta: quale voce e a che velocità, su questo dispositivo --- */
const VOCE_VEL = [[0.9, 'Calma'], [1, 'Normale'], [1.12, 'Svelta']];
function voceCfg() {
  let x = null; try { x = JSON.parse(lsGet('bf-voce') || 'null'); } catch { x = null; }
  return {voce: nvVoce(x?.voce) ? x.voce : '', vel: VOCE_VEL.some(([v]) => v === +x?.vel) ? +x.vel : 1};
}
const voceSalva = p => lsSet('bf-voce', JSON.stringify({...voceCfg(), ...p}));
// la voce neurale da usare adesso: scelta e scaricata (altrimenti si legge con la voce del telefono)
const voceNeurale = () => { const c = voceCfg(); return c.voce && NV.pronte.has(c.voce) ? nvVoce(c.voce) : null; };

/* --- la cache dei file grandi: si scaricano una volta, con l'avanzamento --- */
async function nvScarica(url, avanza) {
  url = nvUrl(url);
  let cache = null;
  try { cache = await caches.open(NV.cache); const c = await cache.match(url); if (c) return await c.arrayBuffer(); } catch { cache = null; }
  const r = await fetch(url);
  if (!r.ok) throw new Error('scaricamento ' + r.status);
  const tot = +(r.headers.get('Content-Length') || 0), lettore = r.body?.getReader?.();
  let buf;
  if (lettore) {
    const parti = []; let preso = 0;
    for (;;) { const {done, value} = await lettore.read(); if (done) break; parti.push(value); preso += value.length; avanza?.(preso, tot); }
    const u8 = new Uint8Array(preso); let o = 0; for (const p of parti) { u8.set(p, o); o += p.length; }
    buf = u8.buffer;
  } else buf = await r.arrayBuffer();
  try { await cache?.put(url, new Response(buf.slice(0), {headers: {'Content-Type': 'application/octet-stream'}})); } catch { /* spazio finito: la prossima volta si riscarica */ }
  return buf;
}
async function nvInCache(url) { try { return !!(await (await caches.open(NV.cache)).match(nvUrl(url))); } catch { return false; } }
// quali voci sono già sul dispositivo (all'avvio e quando si aprono le impostazioni della voce)
async function nvControlla() {
  const ok = await Promise.all(NV_VOCI.map(async v => (await nvInCache(v.onnx)) && (await nvInCache(nvCfgUrl(v)))));
  NV.pronte = new Set(NV_VOCI.filter((v, i) => ok[i]).map(v => v.id));
  NV.controllate = true;
  nvPulisci();
  return NV.pronte;
}
// i file che non servono più: il motore di prima (piper-wasm da jsDelivr, circa 18 MB) ed espeak di versioni passate
async function nvPulisci() {
  try {
    const c = await caches.open(NV.cache), tieni = new Set(NV_ESPEAK.flatMap(k => [nvEspeakUrl(k, 'js'), nvEspeakUrl(k, 'wasm')]));
    for (const r of await c.keys()) if (r.url.includes('/@diffusionstudio/piper-wasm@') || (r.url.includes('/vendor/espeak/') && !tieni.has(r.url))) await c.delete(r);
  } catch { /* niente cache */ }
}
async function nvTogli(v) {
  try { const c = await caches.open(NV.cache); await c.delete(nvUrl(v.onnx)); await c.delete(nvUrl(nvCfgUrl(v))); } catch { /* niente cache */ }
  NV.pronte.delete(v.id);
  if (NV.voce?.id === v.id) { try { NV.voce.sessione?.release?.(); } catch { /* già libera */ } NV.voce = null; }
}

/* --- i motori: onnxruntime-web (da jsDelivr) ed espeak-ng (da vendor/espeak) --- */
function nvScript(src, nome) {
  return new Promise((ok, ko) => {
    const s = document.createElement('script'); s.src = src; s.async = true;
    s.onload = () => (window[nome] ? ok(window[nome]) : ko(new Error(nome)));
    s.onerror = () => { s.remove(); ko(new Error(nome)); };
    document.head.append(s);
  });
}
const nvOrt = () => window.ort ? Promise.resolve(window.ort) : (NV.ort ||= nvScript(NV_ORT + 'ort.wasm.min.js', 'ort').then(ort => {
  ort.env.wasm.wasmPaths = NV_ORT; ort.env.wasm.numThreads = 1; return ort;
}).catch(e => { NV.ort = null; throw e; }));
// espeak-ng della versione k, pronto: si scarica una volta (circa 1,5 MB) e parte una volta sola, con i dati in memoria
function nvEspeak(k, avanza) {
  return (NV.espeak[k] ||= (async () => {
    const [js, wasm] = await Promise.all([nvScarica(nvEspeakUrl(k, 'js')), nvScarica(nvEspeakUrl(k, 'wasm'), avanza)]);
    const nome = 'creaEspeak' + k;
    if (!window[nome]) { const u = URL.createObjectURL(new Blob([js], {type: 'text/javascript'})); try { await nvScript(u, nome); } finally { URL.revokeObjectURL(u); } }
    const err = [], m = await window[nome]({wasmBinary: wasm, print: () => {}, printErr: x => { if (err.length < 20) err.push(x); }});
    const d = m.stringToNewUTF8('/espeak-ng-data'), rc = m._bf_avvia(d); m._free(d);
    if (rc <= 0) throw new Error('espeak non parte: ' + err.join(' '));
    m.bfLingua = '';
    return m;
  })().catch(e => { delete NV.espeak[k]; throw e; }));
}
// il testo in frasi di fonemi, come Piper 1.5 (phonemize_espeak.py; le voci di prima, con piper-phonemize, uguale): per
// ogni proposizione via le parentesi delle parole in un'altra lingua, poi la sua punteggiatura (dopo , : ; uno spazio);
// i fonemi sono i caratteri dopo la NFD (gli accenti a parte); con i vowel_clusters della voce i dittonghi si uniscono
const NV_PUNTI = {[40 | 0x80000]: '.', [40 | 0x2000 | 0x80000]: '?', [45 | 0x3000 | 0x80000]: '!', [20 | 0x1000 | 0x40000]: ',', [30 | 0x40000]: ':', [30 | 0x1000 | 0x40000]: ';'};
function nvFrasi(m, testo, lingua, gruppi) {
  if (m.bfLingua !== lingua) {
    const p = m.stringToNewUTF8(lingua), rc = m._bf_voce(p); m._free(p);
    if (rc) throw new Error('espeak: manca la lingua ' + lingua);
    m.bfLingua = lingua;
  }
  const p = m.stringToNewUTF8(String(testo || '')), r = m._bf_fonemi(p); m._free(p);
  if (!r) throw new Error('espeak: memoria finita');
  const frasi = []; let f = [];
  for (const pezzo of m.UTF8ToString(r).split('\x1e')) {   // «fonemi \x1f terminatore» per proposizione (tools/espeak-wasm/ponte.c)
    const i = pezzo.lastIndexOf('\x1f'); if (i < 0) continue;
    const t = +pezzo.slice(i + 1) & 0xFFFFF, punto = NV_PUNTI[t] || '';
    for (const ch of (pezzo.slice(0, i).replace(/\([^)]+\)/g, '') + punto + (punto === ',' || punto === ':' || punto === ';' ? ' ' : '')).normalize('NFD')) f.push(ch);
    if (t & 0x80000) { frasi.push(f); f = []; }   // fine della frase
  }
  if (f.length) frasi.push(f);
  if (frasi.length && !frasi[frasi.length - 1].length) frasi.pop();
  return Array.isArray(gruppi) && gruppi.length ? frasi.map(x => nvGruppi(x, gruppi)) : frasi;
}
// i vowel_clusters (per esempio [["a","ɪ"]]): i fonemi vicini che ne formano uno diventano uno solo, il più lungo per primo
function nvGruppi(f, gruppi) {
  const tutti = new Set(gruppi.map(g => g.join('\u0000'))), max = Math.max(...gruppi.map(g => g.length)), out = [];
  for (let i = 0; i < f.length;) {
    let n = Math.min(max, f.length - i);
    while (n > 1 && !tutti.has(f.slice(i, i + n).join('\u0000'))) n--;
    if (n > 1) { out.push(f.slice(i, i + n).join('')); i += n; } else out.push(f[i++]);
  }
  return out;
}
// gli id di una frase per il modello, con la mappa della voce: ^ _ e dopo ogni fonema _, in fondo $ (chi non c'è si salta)
function nvIds(frase, mappa) {
  const id = k => (Array.isArray(mappa?.[k]) ? mappa[k] : null), pad = id('_') || [];
  const ids = [...(id('^') || []), ...pad];
  for (const p of frase) { const x = id(p); if (x) ids.push(...x, ...pad); }
  ids.push(...(id('$') || []));
  return ids;
}
// la voce pronta per parlare: {id, cfg, sessione, ort, espeak}. avanza(preso, tot) segue lo scaricamento del modello
async function nvCarica(v, avanza) {
  if (NV.voce?.id === v.id) return NV.voce;
  const g = NV.scarichi.get(v.id); if (g) { if (avanza) g.fns.add(avanza); return g.p; }
  const fns = new Set(avanza ? [avanza] : []), x = {fns, ultimo: null};
  const segui = (preso, tot) => { x.ultimo = [preso, tot]; for (const f of fns) f(preso, tot); };
  try { navigator.storage?.persist?.().catch(() => {}); } catch { /* non c'è */ }
  x.p = (async () => {
    if (nvTest()?.finto) {   // nei test: si scaricano i file veri dal server di prova, il motore è finto
      const [cfg] = await Promise.all([nvScarica(nvCfgUrl(v)), nvScarica(v.onnx, segui)]);
      return {id: v.id, cfg: JSON.parse(new TextDecoder().decode(cfg)), finto: true};
    }
    const cfg = JSON.parse(new TextDecoder().decode(await nvScarica(nvCfgUrl(v))));   // dice quale espeak vuole la voce
    if (!cfg.phoneme_id_map) throw new Error('la voce non ha la mappa dei fonemi');
    const parti = {m: [0, 0], d: [0, 0]}, somma = () => segui(parti.m[0] + parti.d[0], parti.m[1] + parti.d[1]);   // il modello e, la prima volta, espeak
    const [ort, modello, espeak] = await Promise.all([nvOrt(), nvScarica(v.onnx, (a, b) => { parti.m = [a, b]; somma(); }), nvEspeak(nvEspeakDi(cfg), (a, b) => { parti.d = [a, b]; somma(); })]);
    const sessione = await ort.InferenceSession.create(modello, {executionProviders: ['wasm']});
    return {id: v.id, cfg, sessione, ort, espeak};
  })();
  NV.scarichi.set(v.id, x);
  try {
    const pronta = await x.p;
    NV.pronte.add(v.id);
    if (NV.voce && NV.voce.id !== pronta.id) { try { NV.voce.sessione?.release?.(); } catch { /* già libera */ } }
    NV.voce = pronta;
    return pronta;
  } finally { if (NV.scarichi.get(v.id) === x) NV.scarichi.delete(v.id); }
}
// uno scaricamento in corso: chi riapre le impostazioni ne segue l'avanzamento
const nvInCorso = id => { const x = NV.scarichi.get(id); return x ? {p: x.p, segui: f => { x.fns.add(f); if (x.ultimo) f(...x.ultimo); }} : null; };

// testo → campioni audio: come Piper, il modello gira una volta per frase
async function nvSintesi(v, testo, vel = 1) {
  const x = await nvCarica(v);
  if (x.finto) { const t = nvTest(); (t.sintesi ||= []).push(testo); if (t.rompi) throw new Error('motore finto rotto'); return {pcm: new Float32Array(2205), sampleRate: 22050}; }
  const c = x.cfg, inf = c.inference || {}, T = x.ort.Tensor, parti = [];
  for (const frase of nvFrasi(x.espeak, testo, c.espeak?.voice || 'it', c.vowel_clusters)) {
    const ids = nvIds(frase, c.phoneme_id_map);
    if (ids.length < 4) continue;   // niente fonemi
    const feeds = {
      input: new T('int64', BigInt64Array.from(ids.map(BigInt)), [1, ids.length]),
      input_lengths: new T('int64', BigInt64Array.from([BigInt(ids.length)]), [1]),
      scales: new T('float32', Float32Array.from([inf.noise_scale ?? 0.667, (inf.length_scale ?? 1) / vel, inf.noise_w ?? 0.8]), [3]),
    };
    if (c.num_speakers > 1) feeds.sid = new T('int64', BigInt64Array.from([0n]), [1]);
    const out = await x.sessione.run(feeds);
    parti.push(out[x.sessione.outputNames?.[0] || 'output'].data);
  }
  const pcm = new Float32Array(parti.reduce((n, p) => n + p.length, 0));
  let o = 0; for (const p of parti) { pcm.set(p, o); o += p.length; }
  return {pcm, sampleRate: c.audio?.sample_rate || 22050};
}

/* --- suonare: il contesto audio si sveglia dentro un tocco (su iPhone l'audio parte solo così) --- */
function nvSveglia() {
  try { NV.ac ||= new (window.AudioContext || window.webkitAudioContext)(); if (NV.ac.state === 'suspended') NV.ac.resume().catch(() => {}); } catch { NV.ac = null; }
}
async function nvSuona({pcm, sampleRate}) {
  const t = nvTest();
  if (t?.finto || t?.muto) {   // nei test: finisce da sola dopo un attimo, o quando la si ferma
    let fine; const fatto = new Promise(ok => { fine = ok; }), tm = setTimeout(fine, t.ms ?? 60);
    return {fatto, ferma: () => { clearTimeout(tm); (t.fermate = (t.fermate || 0) + 1); fine(); }};
  }
  nvSveglia();
  const ctx = NV.ac;
  if (!ctx) throw new Error('audio');
  if (ctx.state !== 'running') { try { await Promise.race([ctx.resume(), sleep(800)]); } catch { /* resta sospeso */ } }
  if (ctx.state !== 'running') throw new Error('audio sospeso');   // allora legge la voce del telefono
  const buf = ctx.createBuffer(1, Math.max(1, pcm.length), sampleRate);
  buf.copyToChannel(pcm instanceof Float32Array ? pcm : Float32Array.from(pcm), 0);
  const src = ctx.createBufferSource(); src.buffer = buf;
  // un compressore leggero: il volume resta uniforme, e al bar si sente meglio
  const comp = ctx.createDynamicsCompressor(); comp.threshold.value = -20; comp.ratio.value = 3;
  const vol = ctx.createGain(); vol.gain.value = 1;
  src.connect(comp).connect(vol).connect(ctx.destination);
  let ferma;
  const fatto = new Promise(ok => {
    const tm = setTimeout(ok, pcm.length / sampleRate * 1000 + 1500);   // se la fine non arriva, si va avanti lo stesso
    src.onended = () => { clearTimeout(tm); ok(); };
    ferma = () => { clearTimeout(tm); try { src.stop(); } catch { /* già finita */ } ok(); };
  });
  src.start();
  return {fatto, ferma};
}

/* --- leggere un testo a pezzi: mentre suona un pezzo si prepara il successivo, fra i due la pausa della
   punteggiatura. fine() quando ha finito; errore(resto) se la voce non va, con il testo ancora da leggere --- */
const NV_PAUSA = {'.': 420, '!': 420, '?': 480, '…': 480, ':': 300, ';': 260, ',': 160};
function nvPezzi(s) {
  const out = [];
  for (let f of String(s || '').match(/[^.!?…]+(?:[.!?…]+|$)/g) || []) {
    f = f.trim(); if (!/[\p{L}\d]/u.test(f)) continue;
    const grezzi = f.length > 80 ? f.split(/(?<=[:;,])\s+/u) : [f], parti = [];   // le frasi lunghe alle virgole, senza pezzetti troppo corti
    for (const r of grezzi) { if (parti.length && (parti[parti.length - 1].length < 28 || r.length < 18)) parti[parti.length - 1] += ' ' + r; else parti.push(r); }
    for (const p of parti) if (/[\p{L}\d]/u.test(p)) out.push({t: p.trim(), pausa: NV_PAUSA[p.trim().slice(-1)] ?? 250});
  }
  return out;
}
async function nvDi(v, testo, {vel = 1, fine, errore} = {}) {
  nvZitto();
  const mio = NV.gen, pezzi = nvPezzi(testo);
  if (!pezzi.length) { fine?.(); return; }
  let i = 0;
  try {
    let prossimo = nvSintesi(v, pezzi[0].t, vel);
    for (; i < pezzi.length; i++) {
      const cur = await prossimo;
      if (mio !== NV.gen) return;
      prossimo = i + 1 < pezzi.length ? nvSintesi(v, pezzi[i + 1].t, vel) : null;
      prossimo?.catch(() => {});   // se la si interrompe, il pezzo dopo non serve più
      const s = await nvSuona(cur);
      if (mio !== NV.gen) { s.ferma(); return; }
      NV.suona = s;
      await s.fatto;
      NV.suona = null;
      if (mio !== NV.gen) return;
      if (i + 1 < pezzi.length) await new Promise(ok => { NV.timer = setTimeout(ok, pezzi[i].pausa); });
      if (mio !== NV.gen) return;
    }
    fine?.();
  } catch (e) {
    if (mio !== NV.gen) return;
    console.warn('voce neurale non disponibile:', e);
    if (!NV.scarichi.has(v.id) && !(await nvInCache(v.onnx))) NV.pronte.delete(v.id);   // il telefono ha svuotato la cache: va riscaricata
    if (mio !== NV.gen) return;
    errore?.(pezzi.slice(i).map(p => p.t).join(' '));
  }
}
function nvZitto() {
  NV.gen++; clearTimeout(NV.timer);
  if (NV.suona) { const s = NV.suona; NV.suona = null; s.ferma(); }
}

/* ---------- la scelta della voce: in Impostazioni → Voce dell'assistente, e dalla chat ---------- */
const nvMb = n => `${NF.format(n)} MB`;
const VOCE_PROVA = 'Ciao, sono {nome}. Ti leggo le risposte dell’assistente: per esempio, «Ho registrato 1,5 kg di biscotti al burro, lotto BIS-0112. Confermi?»';
function voceRiga(v, c) {
  const pronta = NV.pronte.has(v.id), usa = c.voce === v.id, g = nvInCorso(v.id);
  const sub = [v.chi === 'uomo' ? 'voce maschile' : 'voce femminile', v.nota, nvMb(v.mb)].filter(Boolean).join(' · ');
  const stato = g ? '<span class="nv-st" id="nv-s-' + v.id + '">Scarico…</span><progress id="nv-p-' + v.id + '" max="1" value="0"></progress>'
    : pronta ? `<span class="nv-st">${usa ? 'In uso' : 'Scaricata'}</span>` : '<span class="nv-st">Da scaricare</span>';
  const az = g ? '' : pronta
    ? `<button type="button" class="btn sm" data-act="voce-prova" data-v="${v.id}">Prova</button>${usa ? '' : `<button type="button" class="btn sm pri" data-act="voce-usa" data-v="${v.id}">Usa</button>`}<button type="button" class="lnk" data-act="voce-togli" data-v="${v.id}">Togli</button>`
    : `<button type="button" class="btn sm${c.voce === v.id ? ' pri' : ''}" data-act="voce-scarica" data-v="${v.id}">Scarica</button>`;
  return `<div class="nv${usa ? ' on' : ''}" data-voce="${v.id}">${av(IC.voce, usa ? 'good' : 'tint')}<span class="m"><b>${esc(v.nome)}</b><span>${esc(sub)}</span>${stato}</span><span class="nv-az">${az}</span></div>`;
}
function voceCorpo() {
  const c = voceCfg(), tel = !c.voce, ok = !!window.speechSynthesis;
  return `<p class="muted">A mani libere l’assistente ti risponde a voce. Le voci neurali sono voci vere, ricreate da un modello che gira sul telefono: si scaricano una volta e poi funzionano anche senza rete, senza costi. Scegli quella che ti piace di più: si sente con «Prova».</p>
    <div class="nv-list">
      <div class="nv${tel ? ' on' : ''}" data-voce="">${av(IC.phone, tel ? 'good' : 'tint')}<span class="m"><b>Voce del telefono</b><span>Non scarica niente, ma spesso suona robotica</span><span class="nv-st">${tel ? 'In uso' : ok ? 'Sempre pronta' : 'Non c’è su questo dispositivo'}</span></span><span class="nv-az"><button type="button" class="btn sm" data-act="voce-prova" data-v="">Prova</button>${tel ? '' : '<button type="button" class="btn sm pri" data-act="voce-usa" data-v="">Usa</button>'}</span></div>
      <p class="nv-gr">Voci femminili</p>${NV_VOCI.filter(v => v.chi === 'donna').map(v => voceRiga(v, c)).join('')}
      <p class="nv-gr">Voci maschili</p>${NV_VOCI.filter(v => v.chi === 'uomo').map(v => voceRiga(v, c)).join('')}
    </div>
    <div class="fld" style="margin-top:14px"><span>Velocità</span><div class="seg seg-w" role="group" aria-label="Velocità della voce">${VOCE_VEL.map(([x, t]) => `<button type="button" data-act="voce-vel" data-v="${x}" aria-pressed="${c.vel === x}">${t}</button>`).join('')}</div></div>
    <p class="hint">La prima voce scarica anche il motore che la fa parlare (circa 12 MB); ogni voce circa ${nvMb(63)}, Riccardo ${nvMb(28)}: meglio con il Wi-Fi. Ogni dispositivo ha le sue voci, e si tolgono con «Togli».</p>
    <p class="hint nv-cred">${esc(NV_CREDITI)}</p>`;
}
const impVoce = () => `<div class="setgrp"><h2>Voce dell’assistente</h2><div class="card" id="voce-card">${voceCorpo()}</div></div>`;
function sheetVoce() {
  openSheet({title: 'Voce dell’assistente', live: true, tall: true, voce: true, body: voceCorpo});
  if (!NV.controllate) nvControlla().then(voceRidisegna);
}
function voceRidisegna() {   // la scheda (in Impostazioni o nel foglio) com'è adesso
  const card = $('#voce-card'); if (card) card.innerHTML = voceCorpo();
  refreshSheets();
}
const voceRiassunto = () => { const c = voceCfg(), v = nvVoce(c.voce); return !v ? 'Voce del telefono' : NV.controllate && !NV.pronte.has(v.id) ? `${v.nome}: da scaricare` : v.nome; };

// la frase di prova, con la voce scelta (id vuoto: quella del telefono)
function voceProva(id) {
  nvSveglia(); vcZitto();
  const v = nvVoce(id), t = vcParlato(VOCE_PROVA.replace('{nome}', v ? v.nome.split(',')[0] : 'la voce del telefono'));
  if (v && NV.pronte.has(v.id)) nvDi(v, t, {vel: voceCfg().vel, errore: resto => { vcDiTelefono(resto); toast(`${v.nome} non è partita: ho letto con la voce del telefono.`, true); }});
  else vcDiTelefono(t);
}
async function voceScarica(id) {
  const v = nvVoce(id); if (!v || nvInCorso(v.id)) return;
  nvSveglia();
  const segui = (preso, tot) => {
    const p = $('#nv-p-' + v.id), s = $('#nv-s-' + v.id);
    if (p && tot) p.value = preso / tot;
    if (s) s.textContent = !tot ? 'Scarico…' : preso >= tot ? 'Preparo la voce…' : `Scarico… ${Math.round(preso / tot * 100)}%`;
  };
  const p = nvCarica(v, segui);
  voceRidisegna();
  try {
    await p;
    voceSalva({voce: v.id});
    voceRidisegna(); voceProva(v.id);
  } catch (e) {
    console.warn(e);
    voceRidisegna();
    toast(navigator.onLine ? `${v.nome} non si è scaricata: riprova tra poco.` : 'Sei senza connessione: la voce si scarica con la rete.', true);
  }
}
function voceUsa(id) {
  const v = nvVoce(id);
  if (v && !NV.pronte.has(v.id)) { voceScarica(v.id); return; }
  voceSalva({voce: v ? v.id : ''}); voceRidisegna(); voceProva(v ? v.id : '');
}
async function voceTogli(id) {
  const v = nvVoce(id); if (!v) return;
  if (!(await ask(`Togli ${v.nome} da questo dispositivo? Libera ${nvMb(v.mb)}; la puoi scaricare di nuovo quando vuoi.`, 'Togli'))) return;
  nvZitto(); await nvTogli(v);
  if (voceCfg().voce === v.id) voceSalva({voce: ''});
  voceRidisegna();
}
function voceVel(x) { voceSalva({vel: +x}); voceRidisegna(); voceProva(voceCfg().voce); }

// solo nei test (window.__bfVoce): espeak e la preparazione dei fonemi, da guardare dal browser
if (nvTest()) nvTest().api = {
  frasi: async (testo, cfg) => nvFrasi(await nvEspeak(nvEspeakDi(cfg)), testo, cfg.espeak?.voice || 'it', cfg.vowel_clusters),
  ids: nvIds, pezzi: nvPezzi, di: (id, testo, vel) => new Promise(ok => nvDi(nvVoce(id), testo, {vel, fine: () => ok('fine'), errore: r => ok('errore: ' + r)})),
};
