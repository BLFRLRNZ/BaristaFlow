/* ---------- il servizio: attivazione e lettura con Claude (lotto e scadenza da una foto dell'etichetta) ----------
   Le foto non vanno a Claude direttamente: passano da un «ponte», uno script di Google nell'account di chi gestisce il
   servizio (repository Barista-administration-). Il ponte tiene la chiave API, riconosce il bar dal codice e conta le
   foto. Lo stesso indirizzo e lo stesso codice attivano il servizio (abbonamento, avvisi): vedi servizio.js. */
const CLAUDE = {note: new WeakMap(), busy: new WeakSet()};   // per riga del modulo: esito dell'ultima lettura, lettura in corso
const claudeCfg = () => S.data.impostazioni.get('claude') || null;
const claudeOk = () => S.mode === 'local';   // su claude.ai la pagina non può chiamare siti esterni
const claudeOn = () => { const c = claudeCfg(); return claudeOk() && !S.ro && !servLimitato() && !!(c && c.url && c.codice); };   // limitato o sospeso: ferma
const getPath = (o, path) => String(path || '').split('.').reduce((x, k) => (x == null ? x : x[k]), o);
const CLAUDE_LATO = 2000;   // lato lungo delle foto mandate: abbastanza per i timbri piccoli, leggere da spedire

async function claudeReq(c, body) {
  const u = new URL(c.url);
  if (!body) { u.searchParams.set('codice', c.codice); u.searchParams.set('app', appVersione()); }   // con la versione: chi gestisce il servizio vede chi va aggiornato
  const ctl = new AbortController(), t = setTimeout(() => ctl.abort(), 60000);
  let txt;
  try {   // GET o POST con un testo JSON: richieste «semplici», che lo script di Google accetta da un altro sito
    const r = await fetch(u.href, body ? {method: 'POST', body: JSON.stringify({...body, codice: c.codice}), signal: ctl.signal, cache: 'no-store'} : {signal: ctl.signal, cache: 'no-store'});
    if (!r.ok) throw Object.assign(new Error('http'), {code: 'risposta'});
    txt = await r.text();
  } finally { clearTimeout(t); }
  let j; try { j = JSON.parse(txt); } catch { throw Object.assign(new Error('json'), {code: 'risposta'}); }
  if (!j || j.ok !== true) throw Object.assign(new Error('ponte'), {code: String(j?.errore || 'risposta'), j});
  return j;
}
function claudeErr(e) {
  const c = e?.code, j = e?.j || {};
  if (c === 'codice') return 'Il codice del bar non è riconosciuto: controllalo in Impostazioni → Servizio e collegamenti.';
  if (c === 'sospeso') return 'La lettura con Claude è sospesa per questo bar: senti chi ti ha installato Barista Flow.';
  if (c === 'limitato') return 'La lettura con Claude è ferma per questo bar: trovi i dettagli in Oggi.';
  if (c === 'tetto') return `Le foto di questo mese sono finite${j.tetto ? ` (${j.tetto})` : ''}: ripartono il primo del mese. Lotto e scadenza si scrivono a mano.`;
  if (c === 'foto' || c === 'immagine') return 'Questa foto non si può leggere: rifalla, oppure scegli un’altra immagine.';
  if (c === 'chiave_api' || c === 'crediti') return 'Il servizio di lettura non è disponibile in questo momento: avvisa chi ti ha installato Barista Flow.';
  if (c === 'occupato') return 'Claude è molto occupato: riprova tra un minuto.';
  if (c === 'rifiuto') return 'Claude non ha letto questa foto: prova con una foto solo dell’etichetta.';
  if (e?.name === 'AbortError') return 'La lettura ci ha messo troppo: riprova.';
  if (!navigator.onLine) return 'Sei senza connessione: per leggere l’etichetta serve la rete.';
  if (!c || c === 'risposta') return 'Il servizio non risponde: controlla l’indirizzo in Impostazioni → Servizio e collegamenti.';
  return 'La lettura non è riuscita: riprova.';
}

/* --- la foto: rimpicciolita in JPEG, con l'orientamento giusto --- */
async function claudeFoto(file) {
  let bmp;
  try { bmp = await createImageBitmap(file); } catch { throw Object.assign(new Error('img'), {code: 'immagine'}); }
  const k = Math.min(1, CLAUDE_LATO / Math.max(bmp.width, bmp.height)), w = Math.max(1, Math.round(bmp.width * k)), h = Math.max(1, Math.round(bmp.height * k));
  const cv = document.createElement('canvas'); cv.width = w; cv.height = h;
  const cx = cv.getContext('2d'); cx.fillStyle = '#fff'; cx.fillRect(0, 0, w, h); cx.drawImage(bmp, 0, 0, w, h); bmp.close?.();
  const url = cv.toDataURL('image/jpeg', .85);
  return {tipo: 'image/jpeg', dati: url.slice(url.indexOf(',') + 1)};
}

/* --- nella riga di un acquisto: il pulsante e l'esito dell'ultima lettura --- */
// st: lo stato del modulo; i: la riga; lot e scad: dove scrivere; art e forn: dove sono articolo e fornitore nello stato
function claudeRiga(st, i, keys) {
  if (!claudeOn()) return '';
  const riga = st.righe[i], busy = CLAUDE.busy.has(riga), nota = CLAUDE.note.get(riga);
  return `<div class="leggi">${busy ? `<span class="btn sm" aria-busy="true">${IC.cam}Sto leggendo l’etichetta…</span>`
    : `<label class="btn sm">${IC.cam}${nota ? 'Leggi un’altra foto' : 'Leggi l’etichetta'}<input type="file" accept="image/*" multiple data-file="etichetta" data-lot="${esc(keys.lot)}" data-scad="${esc(keys.scad)}" data-art="${esc(keys.art)}" data-forn="${esc(keys.forn)}"></label>`}
    ${nota ? `<p class="note${nota.warn ? ' warn' : ''}">${nota.warn ? IC.alert : IC.check}<span>${nota.html}</span></p>` : ''}</div>`;
}
const claudeParole = s => norm(s).replace(/[^a-z0-9 ]/g, ' ').split(' ').filter(w => w.length > 3 && !['tipo', 'della', 'delle', 'dello', 'con', 'senza', 'gusto', 'confezione'].includes(w));
// l'etichetta è dell'articolo della riga? basta una parola in comune (anche solo l'inizio), altrimenti si avvisa
function claudeSimile(art, d) {
  const a = claudeParole(art?.nome), e = claudeParole(`${d.prodotto || ''} ${d.marca || ''}`);
  if (!a.length || !e.length) return true;
  return a.some(w => e.some(x => x === w || (w.length > 4 && x.length > 4 && (x.startsWith(w.slice(0, 5)) || w.startsWith(x.slice(0, 5))))));
}
function claudeNota(d, art, rimaste) {
  const out = [], dub = new Set(d.dubbi || []);
  let warn = false;
  if (d.leggibile === false) return {warn: true, html: 'In questa foto non riesco a leggere un’etichetta: rifalla più vicina, dritta e con più luce.'};
  if (d.lotto || d.scadenza) {
    const tipo = d.tipoScadenza === 'entro' ? ' (da consumarsi entro)' : d.tipoScadenza === 'preferibilmente' ? ' (preferibilmente entro)' : '';
    out.push(`Dall’etichetta: ${[d.lotto ? `lotto <b>${esc(d.lotto)}</b>` : 'lotto non trovato', d.scadenza ? `scadenza <b>${esc(fmtD(d.scadenza))}</b>${tipo}` : 'scadenza non trovata'].join(', ')}. Controlla prima di salvare.`);
  } else { warn = true; out.push('Non ho trovato né lotto né scadenza: fotografa il timbro, spesso è sul retro o sul fondo della confezione.'); }
  const dl = dub.has('lotto') && !!d.lotto, dsc = dub.has('scadenza') && !!d.scadenza;
  if (dl || dsc) { warn = true; out.push(`${dl && dsc ? 'Lotto e scadenza letti' : dl ? 'Lotto letto' : 'Scadenza letta'} con qualche dubbio: confronta con la confezione.`); }
  if (!d.scadenza && dub.has('scadenza') && d.lotto) { warn = true; out.push('La scadenza non si legge bene: scrivila tu.'); }
  if (art && !claudeSimile(art, d)) { warn = true; out.push(`L’etichetta sembra di «${esc(d.prodotto || d.marca)}», non di «${esc(art.nome)}»: controlla di aver fotografato la confezione giusta.`); }
  else if (!art && d.prodotto) out.push(`Prodotto: ${esc(d.prodotto)}.`);
  if (rimaste != null && rimaste <= 10) out.push(rimaste ? `Restano ${rimaste} foto questo mese.` : 'Le foto di questo mese sono finite.');
  return {warn, html: out.join(' ')};
}
async function claudeLeggi(o, ds, files) {
  const c = claudeCfg(), riga = getPath(o.st, String(ds.lot || '').replace(/\.[^.]+$/, ''));
  if (!claudeOn() || !riga || typeof riga !== 'object' || CLAUDE.busy.has(riga)) return;
  const fs = files.filter(f => !f.type || /^image\//.test(f.type)).slice(0, 3);
  if (!fs.length) { toast('Scegli una foto dell’etichetta.', true); return; }
  CLAUDE.busy.add(riga); CLAUDE.note.delete(riga); paintSheet(o);
  let nota;
  try {
    const foto = [];
    for (const f of fs) foto.push(await claudeFoto(f));
    const art = S.data.articoli.get(getPath(o.st, ds.art)), forn = S.data.fornitori.get(getPath(o.st, ds.forn));
    const j = await claudeReq(c, {cosa: 'lotto', foto, articolo: art?.nome || '', fornitore: forn?.nome || ''});
    const d = j.dati || {};
    if (d.leggibile !== false) {
      if (d.lotto) setPath(o.st, ds.lot, String(d.lotto).slice(0, 60));
      if (d.scadenza && validIso(d.scadenza)) setPath(o.st, ds.scad, d.scadenza);
      o.dirty = true;
    }
    nota = claudeNota(d, art, j.rimaste);
    claudeConta(j);
  } catch (e) {
    nota = {warn: true, html: esc(claudeErr(e))};
    if (e?.code === 'limitato' || e?.code === 'sospeso') servCheck(true);   // l'abbonamento è cambiato da poco: si aggiorna
    if (e?.j?.rimaste != null) claudeConta(e.j);
  } finally { CLAUDE.busy.delete(riga); }
  CLAUDE.note.set(riga, nota);
  if (stack.includes(o)) paintSheet(o);
}
/* --- in un articolo nuovo: «Fotografa l'etichetta» compila nome, unità, ingredienti, allergeni e conservazione ---
   Il ponte legge con cosa: 'articolo'. Le foto si sommano (il fronte per il nome, il retro per ingredienti e allergeni):
   quello che si legge riempie i campi che non hai cambiato a mano, e gli allergeni letti si aggiungono. Lotto e
   scadenza vanno nell'acquisto: con «Crea e continua», o nella riga da cui hai creato l'articolo. */
const ALG_PAROLE = {   // le parole che, fra gli ingredienti, indicano un allergene: si scrivono in maiuscolo
  glutine: ['grano', 'frumento', 'farro', 'kamut', 'orzo', 'segale', 'avena', 'glutine', 'malto'], crostacei: ['crostacei', 'gamberi', 'gamberetti', 'scampi', 'granchio', 'aragosta'],
  uova: ['uova', 'uovo', 'tuorlo', 'tuorli', 'albume'], pesce: ['pesce', 'tonno', 'acciughe', 'alici', 'salmone', 'merluzzo'], arachidi: ['arachidi', 'arachide'], soia: ['soia'],
  latte: ['latte', 'lattosio', 'burro', 'panna', 'formaggio', 'formaggi', 'siero', 'mascarpone', 'ricotta', 'yogurt', 'caseina', 'caseinato'],
  frutta_guscio: ['mandorle', 'mandorla', 'nocciole', 'nocciola', 'noci', 'noce', 'pistacchi', 'pistacchio', 'anacardi', 'pecan', 'macadamia'],
  sedano: ['sedano'], senape: ['senape'], sesamo: ['sesamo'], solfiti: ['solfiti', 'anidride solforosa', 'metabisolfito'], lupini: ['lupini', 'lupino'], molluschi: ['molluschi', 'cozze', 'vongole', 'calamari', 'polpo', 'seppie']};
function claudeMaiuscole(t, al) {
  for (const k of al) for (const w of ALG_PAROLE[k] || []) t = t.replace(new RegExp(`(^|[^\\p{L}])(${w})(?=$|[^\\p{L}])`, 'giu'), (m, a, b) => a + b.toUpperCase());
  return t;
}
const claudeNome = s => { s = String(s || '').replace(/\s+/g, ' ').trim().slice(0, 80); return /\p{Ll}/u.test(s) ? s : s.charAt(0) + s.slice(1).toLowerCase(); };   // TUTTO MAIUSCOLO → Maiuscola iniziale
function claudeCons(t) {   // il testo della conservazione → ambiente, frigo, congelatore (conta quello prima dell'apertura)
  t = norm(t).split(/dopo l.?apertura|una volta apert/)[0];
  if (!t.trim()) return '';
  if (/surgel|congel|freezer|-\s?18/.test(t)) return 'freezer';
  if (/frigo|refriger|[0-8]\s?°\s?c|tra 0 e|da 0 a/.test(t)) return 'frigo';
  return 'ambiente';
}
function claudeEtichettaArt(nome, ing, al) {   // il nome nell'elenco ingredienti: più ingredienti tra parentesi dopo il nome
  let t = String(ing || '').replace(/\s+/g, ' ').trim().replace(/^ingredienti\s*:?\s*/i, '').replace(/\.$/, '');
  if (!t) return '';
  t = claudeMaiuscole(t, al);
  if (/[,;]/.test(t) && nome) t = `${lc1(nome)} (${t})`;
  return t.slice(0, 300);
}
function claudeNoteArt(d) {
  const r = [];
  if (d.marca) r.push(`Marca: ${d.marca}`);
  if (d.ean) r.push(`EAN: ${d.ean}`);
  if (d.conservazione) r.push(`Conservazione: ${d.conservazione}`);
  return r.length ? ['Dall’etichetta:', ...r].join('\n') : '';
}
function claudeArticolo(st) {
  if (!claudeOn()) return '';
  const busy = CLAUDE.busy.has(st), nota = CLAUDE.note.get(st);
  return `<div class="leggi leggi-art">${busy ? `<span class="btn w" aria-busy="true">${IC.cam}Sto leggendo l’etichetta…</span>`
    : `<label class="btn w${nota ? '' : ' pri'}">${IC.cam}${nota ? 'Fotografa un’altra parte dell’etichetta' : 'Fotografa l’etichetta'}<input type="file" accept="image/*" multiple data-file="etichetta-art"></label>`}
    ${nota ? `<p class="note${nota.warn ? ' warn' : ''}">${nota.warn ? IC.alert : IC.check}<span>${nota.html}</span></p>`
      : '<p class="hint">Claude legge nome, contenuto, ingredienti, allergeni e conservazione e compila il modulo: poi controlli e salvi. Con il retro della confezione legge anche gli ingredienti.</p>'}</div>`;
}
// quello che la foto ha letto, sommato alle foto di prima, va nei campi che non hai cambiato a mano
function claudeCompilaArt(st, d, ctx) {
  const L = st._letto || (st._letto = {prodotto: '', marca: '', ean: '', quantita: 0, unita: '', ingredienti: '', allergeni: [], tracce: [], conservazione: '', lotto: '', scadenza: '', dubbi: []});
  for (const k of ['prodotto', 'marca', 'ean', 'unita', 'ingredienti', 'conservazione', 'lotto']) if (!L[k] && d[k]) L[k] = String(d[k]);
  if (!L.scadenza && validIso(d.scadenza)) L.scadenza = d.scadenza;
  if (!(L.quantita > 0) && +d.quantita > 0) L.quantita = +d.quantita;
  for (const k of ['allergeni', 'tracce', 'dubbi']) for (const x of d[k] || []) if (!L[k].includes(x) && (k === 'dubbi' || ALGN[x])) L[k].push(x);
  L.tracce = L.tracce.filter(x => !L.allergeni.includes(x));
  const nome = claudeNome(L.prodotto), al = algSort(L.allergeni);
  const c = ['kg', 'l', 'pz'].includes(L.unita) ? confComoda(+L.quantita, L.unita) : null;   // 0,5 kg si scrive 500 g
  const conf = c && !(ctx.locked && confBase(c.unita) !== st.unita), cq = conf ? fmtIn(c.qta) : '', cu = conf ? c.unita : '';
  const val = {nome, confQta: cq, confUnita: cu, etichetta: claudeEtichettaArt(nome || st.nome, L.ingredienti, al), allergeni: al, tracce: algSort(L.tracce), conservazione: claudeCons(L.conservazione), note: claudeNoteArt(L)};
  const ini = st._iniziali || {}, scritti = st._scritti || (st._scritti = {}), uguale = (a, b) => JSON.stringify(a) === JSON.stringify(b), fatti = [];
  const libero = k => uguale(st[k], ini[k]) || (k in scritti && uguale(st[k], scritti[k]));   // non l'hai cambiato a mano
  const confMano = !libero('confQta') || !libero('confUnita');   // la confezione si scrive intera, quanto e in che unità, o niente
  for (const [k, v] of Object.entries(val)) {
    if (!(Array.isArray(v) ? v.length : v)) continue;
    if (!libero(k) || (confMano && (k === 'confQta' || k === 'confUnita')) || uguale(st[k], v)) continue;
    st[k] = Array.isArray(v) ? [...v] : v; scritti[k] = Array.isArray(v) ? [...v] : v; fatti.push(k);
  }
  return fatti.filter(k => k !== 'confUnita' || !fatti.includes('confQta'));
}
function claudeNotaArt(st, d, fatti, ctx, rimaste) {
  if (d.leggibile === false) return {warn: true, html: 'In questa foto non riesco a leggere un’etichetta: rifalla più vicina, dritta e con più luce.'};
  const L = st._letto, out = [], NOMI = {nome: 'nome', confQta: 'confezione', confUnita: 'confezione', etichetta: 'nome negli ingredienti', allergeni: 'allergeni', tracce: 'tracce', conservazione: 'conservazione', note: 'note'};
  let warn = false;
  out.push(fatti.length ? `Compilati dall’etichetta: ${fatti.map(k => NOMI[k]).join(', ')}. Controlla prima di salvare.` : 'Niente di nuovo da questa foto: i campi erano già compilati.');
  if (L.ingredienti) out.push(L.allergeni.length ? `Allergeni: ${L.allergeni.map(k => ALGN[k].toLowerCase()).join(', ')}.` : 'Fra gli ingredienti nessuno dei 14 allergeni.');
  if (L.tracce.length) out.push(`Può contenere tracce di ${L.tracce.map(k => ALGN[k].toLowerCase()).join(', ')}: non sono ingredienti, vanno fra le tracce.`);
  else out.push('Per ingredienti e allergeni fotografa il retro della confezione.');
  const dub = L.dubbi.filter(x => ['prodotto', 'quantita', 'ingredienti', 'allergeni'].includes(x));
  if (dub.length) { warn = true; out.push('Qualche dato è letto con dubbio: confrontalo con la confezione.'); }
  const gia = st.nome.trim() && [...S.data.articoli.values()].find(a => norm(a.nome).trim() === norm(st.nome).trim());
  if (gia) { warn = true; out.push(`Fra gli articoli c’è già «${esc(gia.nome)}»: se è lo stesso prodotto, non serve crearne un altro.`); }
  if (L.lotto || L.scadenza) {
    const ls = [L.lotto ? `lotto <b>${esc(L.lotto)}</b>` : '', L.scadenza ? `scadenza <b>${esc(fmtD(L.scadenza))}</b>` : ''].filter(Boolean).join(', ');
    if (ctx.riga) out.push(`Anche ${ls}: vanno nella riga dell’acquisto quando crei l’articolo.`);
    else if (ctx.buy) out.push(`Anche ${ls}: scrivi le confezioni comprate e con «Crea e continua» li trovi già nell’acquisto.`);
  }
  if (rimaste != null && rimaste <= 10) out.push(rimaste ? `Restano ${rimaste} foto questo mese.` : 'Le foto di questo mese sono finite.');
  return {warn, html: out.join(' ')};
}
async function claudeLeggiArt(o, files) {
  const c = claudeCfg(), st = o.st;
  if (!claudeOn() || !st || CLAUDE.busy.has(st)) return;
  const fs = files.filter(f => !f.type || /^image\//.test(f.type)).slice(0, 3);
  if (!fs.length) { toast('Scegli una foto dell’etichetta.', true); return; }
  CLAUDE.busy.add(st); paintSheet(o);
  let nota;
  try {
    const foto = [];
    for (const f of fs) foto.push(await claudeFoto(f));
    const j = await claudeReq(c, {cosa: 'articolo', foto, articolo: st.nome.trim(), fornitore: S.data.fornitori.get(st.fornitoreId)?.nome || ''});
    const d = j.dati || {}, ctx = o.leggiCtx || {};
    const fatti = d.leggibile === false ? [] : claudeCompilaArt(st, d, ctx);
    if (fatti.length) o.dirty = true;
    nota = claudeNotaArt(st, d, fatti, ctx, j.rimaste);
    claudeConta(j);
  } catch (e) {
    nota = {warn: true, html: esc(claudeErr(e))};
    if (e?.code === 'limitato' || e?.code === 'sospeso') servCheck(true);
    if (e?.j?.rimaste != null) claudeConta(e.j);
  } finally { CLAUDE.busy.delete(st); }
  CLAUDE.note.set(st, nota);
  if (stack.includes(o)) paintSheet(o);
}

function claudeConta(j) {   // quante foto restano: si vede in Impostazioni
  const c = claudeCfg(); if (!c || j?.rimaste == null) return;
  put('impostazioni', 'claude', {...strip(c), rimaste: +j.rimaste, tetto: +j.tetto || c.tetto || null, aggiornato: Date.now()}, true);
}

/* --- Impostazioni → Servizio e collegamenti → Attivazione del servizio --- */
function claudeCard() {
  const head = '<div class="setgrp" id="attivazione"><h2>Attivazione del servizio</h2><div class="card">', end = '</div></div>';
  const cosa = 'Il servizio di Barista Flow si attiva con l’indirizzo e il codice che ti dà chi ti ha installato l’app: porta la lettura delle etichette con Claude e gli avvisi di chi gestisce il servizio.';
  if (!claudeOk()) return `${head}<p class="muted">${cosa} Si attiva dall’app pubblicata sul tuo sito (GitHub Pages): da qui la pagina non può collegarsi.</p>${end}`;
  const c = claudeCfg();
  if (!c?.url) return `${head}<p>${cosa}</p>
    ${daAttivare() ? `<p class="note bad">${IC.alert}<span>La prova è finita: senza attivazione Barista Flow resta in sola lettura.</span></p>` : countSample() ? '<p class="hint">Durante la prova con i dati di esempio non serve: si attiva quando registri il bar.</p>' : ''}
    <button type="button" class="btn pri" data-act="claude-setup">${IC.check}Attiva il servizio</button>${end}`;
  if (S.ro && !S.roServizio) return `${head}<p>Attivo${c.bar ? ` per <b>${esc(c.bar)}</b>` : ''}.</p>${end}`;
  if (S.roServizio) return `${head}${servRiga()}<div class="acts"><button type="button" class="btn" data-act="serv-check" ${SERV.busy ? 'disabled' : ''}>${SERV.busy ? 'Controllo…' : 'Controlla l’abbonamento'}</button><button type="button" class="btn" data-act="claude-setup">Cambia codice</button></div>${end}`;   // sospeso: si ricontrolla, o si mette il codice nuovo
  return `${head}<p><b>Attivo</b>${c.bar ? ` per <b>${esc(c.bar)}</b>` : ''}.</p>
    ${servRiga()}
    ${c.rimaste != null ? `<p>Lettura con Claude: <b>${esc(c.rimaste)}</b> foto disponibili questo mese${c.tetto ? ` su ${esc(c.tetto)}` : ''}${c.aggiornato ? `, al ${esc(fmtWhen(c.aggiornato))}` : ''}.</p>` : ''}
    <p class="hint">Negli acquisti, sotto lotto e scadenza di ogni riga, c’è «Leggi l’etichetta».</p>
    <div class="acts"><button type="button" class="btn" data-act="claude-prova">Controlla adesso</button><button type="button" class="btn" data-act="claude-setup">Cambia codice</button></div>${end}`;
}
// indirizzo e codice scritti dal bar: controllati, poi provati con il ponte. Torna {rec, j} oppure {errore}
async function claudeAttiva(url0, codice0) {
  const url = String(url0 || '').trim(), codice = String(codice0 || '').trim().toUpperCase();
  if (!/^https:\/\/\S+$/i.test(url) && !/^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?\/\S*$/i.test(url)) return {errore: 'Scrivi l’indirizzo del servizio: comincia con https:// e di solito finisce con /exec.'};
  try { new URL(url); } catch { return {errore: 'Questo indirizzo non è valido.'}; }
  if (!/^[A-Z0-9-]{6,40}$/.test(codice)) return {errore: 'Scrivi il codice del bar, per esempio BF-7KQ3-M9XT.'};
  let j;
  try { j = await claudeReq({url, codice}); } catch (e) { return {errore: claudeErr(e)}; }
  return {j, rec: {url, codice, bar: String(j.bar || '').slice(0, 80), tetto: +j.tetto || null, rimaste: j.rimaste != null ? +j.rimaste : null, aggiornato: Date.now()}};
}
const campiAttivazione = st => `<label class="fld"><span>Indirizzo del servizio</span><input type="url" data-k="url" value="${esc(st.url)}" placeholder="https://script.google.com/macros/s/…/exec" autocomplete="off" spellcheck="false"></label>
      <label class="fld"><span>Codice del bar</span><input type="text" data-k="codice" value="${esc(st.codice)}" placeholder="Es. BF-7KQ3-M9XT" autocomplete="off" autocapitalize="characters" spellcheck="false"></label>
      <p class="hint" style="margin-top:-6px">Indirizzo e codice te li dà chi ti ha installato Barista Flow. Il codice vale solo per il tuo bar: non condividerlo.</p>`;
function formClaude() {
  if (!(S.roServizio || guard()) || !claudeOk()) return;   // sospeso o da attivare: il codice si può sempre mettere
  const c = claudeCfg() || {}, st = {url: c.url || '', codice: c.codice || ''};
  openSheet({form: true, st, title: c.url ? 'Attivazione del servizio' : 'Attiva il servizio',
    body: () => `<p class="muted">Con il servizio attivo fotografi l’etichetta di una confezione e Claude legge lotto e scadenza, e in Oggi arrivano gli avvisi di chi gestisce il servizio. Le foto passano da un servizio di chi ti ha installato Barista Flow, che le manda a Claude: né l’app né il servizio le conservano.</p>
      ${campiAttivazione(st)}
      <p class="err" id="ferr" role="alert"></p>`,
    foot: () => foot(c.url ? 'Prova e salva' : 'Attiva'),
    onSave: async o => {
      const a = await claudeAttiva(st.url, st.codice);
      if (a.errore) return ferr(o, a.errore);
      if (!(await put('impostazioni', 'claude', a.rec))) return;
      o.dirty = false; closeSheet(); servSalva(a.j);
      if (servLimitato()) toast('Attivato, ma per questo bar il servizio è fermo: trovi i dettagli in Oggi.', true);
      else toast(`Servizio attivo${a.rec.bar ? ': ' + a.rec.bar : ''}${a.rec.rimaste != null ? `, ${a.rec.rimaste} foto disponibili questo mese` : ''}`);
    }});
}
async function claudeProva() {
  const c = claudeCfg(); if (!c) return;
  try {
    const j = await claudeReq(c); claudeConta(j); servSalva(j);   // insieme al collegamento si aggiorna l'abbonamento
    if (servLimitato()) toast(claudeErr({code: servStato()}), true);
    else toast(`Collegamento a posto${j.bar ? ' (' + j.bar + ')' : ''}: ${j.rimaste} foto disponibili questo mese.`);
  } catch (e) { if (e?.code === 'codice') servSalva(null); toast(claudeErr(e), true); }
}
