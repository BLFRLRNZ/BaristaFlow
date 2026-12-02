/* ---------- Documenti HACCP: attestati, analisi, disinfestazione, manutenzioni, con le scadenze ----------
   Raccolta «dochaccp»: categoria, titolo, persona (per gli attestati), ente o ditta, data, scadenza (un giorno preciso,
   oppure ogni quanti mesi si rifà: la prossima volta si conta dalla data) e i file, foto o PDF. Quando si rinnova, il
   nuovo prende il posto del vecchio, che resta nello storico (sostituito). In Oggi quelli scaduti e in scadenza; per i
   controlli l'elenco in PDF. I file fuori da claude.ai stanno nella tabella «file» di questo dispositivo (core.js), fuori
   dalla memoria e dalla sincronizzazione dei dati, e vanno nel backup completo. Con i dispositivi sincronizzati e lo script
   del bar dalla versione 5 passano dal Drive del bar: chi li aggiunge li carica, gli altri li scaricano quando li aprono (o
   tutti, se lo vogliono) e possono togliere da sé quelli che sono nel Drive. Su claude.ai sono allegati della pagina. */
const DH_CAT = [
  {k: 'attestato', t: 'Attestati del personale', uno: 'Attestato', ic: 'medal', avviso: 30, scad: 'data', data: 'Rilasciato il',
    titoli: ['Attestato HACCP', 'Aggiornamento HACCP', 'Attestato antincendio', 'Attestato di primo soccorso', 'Formazione sulla sicurezza']},
  {k: 'analisi', t: 'Analisi e tamponi', uno: 'Analisi', ic: 'flask', avviso: 30, scad: 'ripete', mesi: 12, data: 'Data del prelievo',
    titoli: ['Analisi dell’acqua', 'Tampone delle superfici', 'Analisi microbiologiche dei prodotti']},
  {k: 'disinfestazione', t: 'Disinfestazione', uno: 'Disinfestazione', ic: 'bug', avviso: 7, scad: 'ripete', mesi: 1, data: 'Data dell’intervento',
    titoli: ['Disinfestazione e derattizzazione', 'Monitoraggio degli infestanti']},
  {k: 'manutenzione', t: 'Manutenzioni', uno: 'Manutenzione', ic: 'wrench', avviso: 14, scad: 'ripete', mesi: 12, data: 'Data dell’intervento',
    titoli: ['Manutenzione dei frigoriferi', 'Manutenzione della macchina del caffè', 'Pulizia della cappa', 'Controllo degli estintori', 'Sanificazione del condizionatore']},
  {k: 'autorizzazione', t: 'Autorizzazioni', uno: 'Autorizzazione', ic: 'doc', avviso: 30, scad: 'nessuna', data: 'Data',
    titoli: ['SCIA', 'Registrazione sanitaria', 'Autorizzazione per il dehors']},
  {k: 'manuale', t: 'Manuale e procedure', uno: 'Manuale', ic: 'reg', avviso: 30, scad: 'nessuna', data: 'Data della revisione',
    titoli: ['Manuale HACCP', 'Piano di autocontrollo', 'Procedura di ritiro e richiamo']},
  {k: 'altro', t: 'Altri documenti', uno: 'Documento', ic: 'doc', avviso: 15, scad: 'nessuna', data: 'Data', titoli: []}
];
const DH_C = Object.fromEntries(DH_CAT.map(c => [c.k, c]));
const DH_MESI = [[1, 'Ogni mese'], [2, 'Ogni 2 mesi'], [3, 'Ogni 3 mesi'], [4, 'Ogni 4 mesi'], [6, 'Ogni 6 mesi'], [12, 'Ogni anno'], [24, 'Ogni 2 anni'], [36, 'Ogni 3 anni'], [60, 'Ogni 5 anni']];
const DH_MAX = 10 * 1024 * 1024;   // un file: al massimo 10 MB, come nel Drive del bar (le foto si rimpiccioliscono prima)
const DH = {url: new Map(), storico: false, su: false, giu: new Map(), errore: '', erroreT: 0, verificaT: 0, no: new Set(), nel: null};
const DH_QUI = 'bf-dh-qui';   // su questo dispositivo: tenere tutti i file dei documenti (anche senza rete)

const dhCat = x => DH_C[x?.categoria] || DH_C.altro;
const dhT = (s, n) => String(s ?? '').replace(/\s+/g, ' ').trim().slice(0, n);
const dhNome = x => `${dhT(x.titolo, 120) || dhCat(x).uno}${x.persona ? ` di ${x.persona}` : ''}`;
/* un giorno più n mesi; il 31 gennaio più un mese è il 28 (o 29) febbraio */
function dhPiuMesi(iso, n) {
  const d = parseIso(iso), y = d.getUTCFullYear(), m = d.getUTCMonth() + n, g = d.getUTCDate();
  const fine = new Date(Date.UTC(y, m + 1, 0)).getUTCDate();
  return new Date(Date.UTC(y, m, Math.min(g, fine))).toISOString().slice(0, 10);
}
/* la scadenza: quella scritta, o la data più i mesi dopo cui si rifà */
const dhScad = x => validIso(x?.scadenza) ? x.scadenza : +x?.mesi > 0 && validIso(x?.data) ? dhPiuMesi(x.data, +x.mesi) : '';
const dhRipete = x => !validIso(x?.scadenza) && +x?.mesi > 0;
function dhStato(x, t = today()) {
  if (x.sostituito) return {k: 'rinnovato', t: 'Rinnovato', c: ''};
  const s = dhScad(x); if (!s) return {k: 'senza', t: 'Senza scadenza', c: ''};
  const g = daysBetween(t, s), rip = dhRipete(x);
  if (g < 0) return {k: 'scaduto', t: rip ? (g === -1 ? 'Da rifare: in ritardo di un giorno' : `Da rifare: in ritardo di ${-g} giorni`) : g === -1 ? 'Scaduto ieri' : `Scaduto da ${-g} giorni`, c: 'red', g, s};
  if (g === 0) return {k: 'scade', t: rip ? 'Da rifare oggi' : 'Scade oggi', c: 'red', g, s};
  if (g <= dhCat(x).avviso) return {k: 'scade', t: rip ? (g === 1 ? 'Da rifare entro domani' : `Da rifare entro ${g} giorni`) : g === 1 ? 'Scade domani' : `Scade tra ${g} giorni`, c: 'amb', g, s};
  return {k: 'valido', t: rip ? `Prossimo entro il ${fmtD(s)}` : `Valido fino al ${fmtD(s)}`, c: 'good', g, s};
}
const dhAttivi = () => [...S.data.dochaccp.values()].filter(x => !x.sostituito);
/* in Oggi e nell'elenco in alto: scaduti e in scadenza, dal più urgente */
const dhDaRinnovare = () => dhAttivi().map(x => ({x, s: dhStato(x)})).filter(({s}) => s.k === 'scaduto' || s.k === 'scade').sort((a, b) => a.s.g - b.s.g || dhNome(a.x).localeCompare(dhNome(b.x), 'it'));
const dhPersone = () => [...new Set([...(hcfg()?.persone || []), ...[...S.data.dochaccp.values()].map(x => x.persona)].map(s => dhT(s, 60)).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'it'));

/* ---------- i file: su questo dispositivo (IndexedDB) o, su claude.ai, allegati della pagina ---------- */
const dhFileQui = () => !!S.db?.file;
const dhFileOn = () => dhFileQui() || !!S.assets;
async function dhFoto(file) {   // le foto grandi si rimpiccioliscono (lato lungo 2000 punti, JPEG): bastano per leggerle
  let bmp; try { bmp = await createImageBitmap(file); } catch { return null; }
  const k = Math.min(1, 2000 / Math.max(bmp.width, bmp.height)), w = Math.max(1, Math.round(bmp.width * k)), h = Math.max(1, Math.round(bmp.height * k));
  const cv = document.createElement('canvas'); cv.width = w; cv.height = h;
  const cx = cv.getContext('2d'); cx.fillStyle = '#fff'; cx.fillRect(0, 0, w, h); cx.drawImage(bmp, 0, 0, w, h); bmp.close?.();
  return new Promise(ok => cv.toBlob(b => ok(b), 'image/jpeg', .85));
}
async function dhAggiungiFile(o, files) {
  if (!dhFileOn() || o.carica) return;
  o.carica = true; paintSheet(o);
  for (const f of files) {
    const n = dhT(f.name, 120) || 'File', pdf = f.type === 'application/pdf' || /\.pdf$/i.test(n), img = /^image\//.test(f.type) || /\.(jpe?g|png|webp|heic)$/i.test(n);
    if (!pdf && !img) { toast(`${n}: si possono aggiungere solo foto o PDF.`, true); continue; }
    try {
      let blob = f, tipo = pdf ? 'application/pdf' : f.type || 'image/jpeg', nome = n;
      if (img) { const b = await dhFoto(f); if (!b) { toast(`${n}: questa foto non si apre. Prova con una JPG o PNG.`, true); continue; } blob = b; tipo = 'image/jpeg'; nome = n.replace(/\.(heic|png|webp|jpe?g)$/i, '') + '.jpg'; }
      if (blob.size > DH_MAX) { toast(`${n}: è troppo grande (al massimo 10 MB).`, true); continue; }
      let id;
      if (dhFileQui()) { id = 'f' + uid(); await S.db.file.put(id, {nome, tipo, byte: blob.size, dati: await blob.arrayBuffer(), creato: Date.now()}); }
      else { const r = await S.assets.upload(new File([blob], nome, {type: tipo}), {type: tipo}); id = r.id; }
      o.st.file.push({id, nome, tipo, byte: blob.size, ...(dhFileQui() ? {} : {pagina: true})}); o.dirty = true;
    } catch (e) { toast(e?.code === 'quota_exceeded' ? 'Lo spazio del dispositivo è finito: libera spazio e riprova.' : `${n}: non sono riuscito a salvarlo.`, true); }
  }
  o.carica = false;
  if (stack.includes(o)) paintSheet(o);
}
/* il file come Blob: se non è su questo dispositivo, dal Drive del bar (e da lì in poi resta qui) */
async function dhBlob(a) {
  if (a.pagina || !dhFileQui()) return null;
  let r = null;
  try { r = await S.db.file.get(a.id); } catch { r = null; }
  if (!r && dhDriveOn() && navigator.onLine) r = await dhScarica(a.id, a.byte);
  return r ? new Blob([r.dati], {type: r.tipo || a.tipo}) : null;
}

/* ---------- il passaggio dal Drive del bar (script dalla versione 5) ----------
   Ogni dispositivo segna in DH_DRIVE quali file sa già nel Drive, così a ogni giro trova quelli da caricare senza rileggerli
   tutti. All'apertura e ogni sei ore lo richiede allo script (file-quali), che rifà l'elenco se il browser l'ha perso e dice
   se un file non c'è più (cartella cancellata, file tolto a mano): chi ce l'ha lo ricarica. Prima di togliere i file da un
   dispositivo («Libera spazio») lo script li guarda nel Drive uno per uno: si toglie solo quello che di sicuro c'è. */
const DH_DRIVE = 'bf-dh-drive';
const dhDriveOn = () => dhFileQui() && typeof sincroOn === 'function' && sincroOn() && (+sincCfg().versione || 0) >= FILE_VERSIONE;
const dhQui = () => { try { return localStorage.getItem(DH_QUI) === '1'; } catch { return false; } };
function dhB64(buf) { const b = new Uint8Array(buf); let s = ''; for (let i = 0; i < b.length; i += 32768) s += String.fromCharCode(...b.subarray(i, i + 32768)); return btoa(s); }
const dhNFile = (n, byte) => (n ? `${n === 1 ? '1 file' : NF.format(n) + ' file'}, ${fmtGB(byte || 0)}` : 'nessun file');
const dhUsati = () => new Map([...S.data.dochaccp.values()].flatMap(x => (x.file || []).filter(f => !f.pagina).map(f => [f.id, +f.byte || 0])));   // id → byte
const dhAttesa = byte => 45000 + (+byte || 0) / 1e6 * 15000;   // per un file grande su una rete lenta: 15 secondi a MB in più
function dhNelDrive() {
  if (!DH.nel) { try { DH.nel = new Set(JSON.parse(localStorage.getItem(DH_DRIVE) || '[]')); } catch { DH.nel = new Set(); } }
  return DH.nel;
}
function dhSegna(ids, si) {
  const s = dhNelDrive();
  for (const id of [].concat(ids)) { if (si) s.add(id); else s.delete(id); }
  try { localStorage.setItem(DH_DRIVE, JSON.stringify([...s])); } catch { /* resta in memoria */ }
}
const dhQuiUsati = async () => { const u = dhUsati(); return (await S.db.file.chiavi().catch(() => [])).filter(id => u.has(id)); };   // i file dei documenti che sono qui
/* quali dei file di qui sono nel Drive (con «controlla» lo script li guarda uno per uno), e quanti ce ne sono in tutto */
async function dhVerifica(controlla) {
  const qui = await dhQuiUsati();
  const j = await postaReq(postaCfg(), null, {op: 'file-quali', ids: qui, ...(controlla ? {controlla: true} : {})}, 45000 + (controlla ? qui.length * 1000 : 0));
  const ci = new Set(j.ci || []), s = dhNelDrive();
  const si = qui.filter(id => ci.has(id) && !s.has(id)), no = qui.filter(id => !ci.has(id) && s.has(id));
  if (si.length) dhSegna(si, true);
  if (no.length && !j.incerto) dhSegna(no, false);
  DH.verificaT = Date.now();
  if (j.file) await S.db.sinc.salva({fileDrive: j.file});
  return {...j, qui, ci};
}
/* uno alla volta: le richieste per lo stesso file aspettano quella già partita */
function dhScarica(id, byte) {
  if (DH.giu.has(id)) return DH.giu.get(id);
  const pr = (async () => {
    try {
      const j = await postaReq(postaCfg(), null, {op: 'file-giu', id}, dhAttesa(byte));
      const s = atob(j.b64), b = Uint8Array.from(s, c => c.charCodeAt(0));
      const r = {nome: dhT(j.nome, 120) || 'File', tipo: /^(image\/[a-z+.-]+|application\/pdf)$/.test(j.tipo) ? j.tipo : 'application/octet-stream', byte: b.length, dati: b.buffer, creato: Date.now()};
      await S.db.file.put(id, r);
      dhSegna(id, true);
      return r;
    } catch { return null; }
    finally { DH.giu.delete(id); }
  })();
  DH.giu.set(id, pr);
  return pr;
}
/* i file aggiunti qui vanno nel Drive del bar; se lo spazio di Google è quasi pieno restano qui (le fatture prima di tutto) */
async function dhCaricaInDrive() {
  if (!dhDriveOn() || DH.su || !navigator.onLine) return;
  if (DH.errore && Date.now() - DH.erroreT < 36e5) return;   // spazio finito: si riprova fra un'ora
  DH.su = true;
  try {
    if (Date.now() - DH.verificaT > 6 * 36e5) await dhVerifica(false);
    const s = dhNelDrive();
    for (const id of (await dhQuiUsati()).filter(k => !s.has(k) && !DH.no.has(k))) {
      const r = await S.db.file.get(id); if (!r) continue;   // uno alla volta: in memoria c'è un file solo
      try { await postaReq(postaCfg(), null, {op: 'file-su', id, nome: r.nome, tipo: r.tipo, b64: dhB64(r.dati)}, dhAttesa(r.byte)); }
      catch (e) {
        if (e?.code === 'spazio') {
          DH.errore = e.j?.motivo === 'file' ? 'Le foto e i PDF dei documenti hanno riempito i 2 GB che lo script tiene per loro nel Drive: quelli nuovi restano su questo dispositivo.'
            : 'Lo spazio di Google è quasi pieno (oltre il 90%): le foto e i PDF nuovi restano su questo dispositivo, perché le mail con le fatture devono poter arrivare.';
          DH.erroreT = Date.now();
          break;
        }
        if (/^(file troppo grande|tipo di file non ammesso|file vuoto|file non valido)$/.test(e?.code || '')) { DH.no.add(id); continue; }   // non passerà mai: resta solo qui
        break;   // la rete o lo script: al prossimo giro
      }
      dhSegna(id, true); DH.errore = '';
    }
  } catch { /* al prossimo giro */ }
  finally { DH.su = false; bump(); }
}
/* «Tieni qui tutti i file»: scarica quelli che mancano */
async function dhScaricaTutti() {
  if (!dhDriveOn() || !dhQui() || DH.tutti || !navigator.onLine) return;
  DH.tutti = true;
  try {
    const qui = new Set(await S.db.file.chiavi());
    for (const [id, byte] of dhUsati()) if (!qui.has(id)) { if (!(await dhScarica(id, byte))) break; }
  } catch { /* al prossimo giro */ }
  finally { DH.tutti = false; bump(); }
}
const dhDopoGiro = () => { if (!dhDriveOn()) return; dhCaricaInDrive().then(() => dhScaricaTutti()); };
/* su questo dispositivo: quanti file e quanto pesano, quanti sono anche nel Drive e quanti aspettano di andarci */
async function dhQuiConto() {
  const out = {n: 0, byte: 0, drive: 0, attesa: 0};
  if (!dhFileQui()) return out;
  const u = dhUsati(), s = dhNelDrive();
  for (const id of await dhQuiUsati()) { out.n++; out.byte += u.get(id) || 0; if (s.has(id)) out.drive++; else if (!DH.no.has(id)) out.attesa++; }
  return out;
}
/* «Libera spazio»: via da qui i file che lo script ha appena trovato nel Drive del bar; si riscaricano quando servono */
async function dhLiberaSpazio() {
  if (!dhDriveOn() || DH.libera) return;
  if (!navigator.onLine) { toast('Serve la rete: prima controllo che i file siano nel Drive del bar.', true); return; }
  DH.libera = true; toast('Controllo i file nel Drive del bar…');
  let v;
  try { v = await dhVerifica(true); } catch { v = null; }
  finally { DH.libera = false; }
  if (!v || v.incerto) { toast('Il Drive adesso non risponde: non tolgo niente. Riprova più tardi.', true); return; }
  const via = v.qui.filter(id => v.ci.has(id)), restano = v.qui.length - via.length;
  if (!via.length) { toast(v.qui.length ? 'I file di questo dispositivo non sono ancora nel Drive del bar: restano qui.' : 'Su questo dispositivo non ci sono file dei documenti.'); bump(); return; }
  const n = via.length === 1 ? 'il file' : `i ${via.length} file`;
  if (!(await ask(`Tolgo da questo dispositivo ${n} che ${via.length === 1 ? 'è' : 'sono'} nel Drive del bar? Si riscaricano quando apri il documento.${restano ? ` ${restano === 1 ? 'Uno non è' : restano + ' non sono'} ancora nel Drive: ${restano === 1 ? 'resta' : 'restano'} qui.` : ''}`, 'Togli da qui'))) return;
  await S.db.file.del(via);
  for (const id of via) { const u = DH.url.get(id); if (u) { URL.revokeObjectURL(u); DH.url.delete(id); } }
  try { localStorage.removeItem(DH_QUI); } catch { /* niente */ }
  toast(via.length === 1 ? 'Tolto 1 file da questo dispositivo.' : `Tolti ${via.length} file da questo dispositivo.`);
  bump();
}
function dhQuiImposta(si) {
  try { si ? localStorage.setItem(DH_QUI, '1') : localStorage.removeItem(DH_QUI); } catch { /* niente */ }
  if (si) { toast('Scarico qui le foto e i PDF dei documenti che mancano.'); dhScaricaTutti().then(() => dhContoQui()); }
}
/* in Impostazioni → Dispositivi del bar */
function dhFileCard() {
  if (S.mode !== 'local' || !dhFileQui() || !postaOn() || !sincCfg().attiva) return '';
  const c = sincCfg(), v5 = (+c.versione || 0) >= FILE_VERSIONE, sp = spazioGoogle(), fd = c.fileDrive;
  const spazio = sp ? `<p class="${sp.quota >= .85 ? 'note warn' : 'muted'}">${sp.quota >= .85 ? IC.alert : ''}<span>Spazio di Google${sp.tutto ? ' (posta, Drive e Foto)' : ' (solo il Drive)'}: ${esc(fmtGB(sp.usato))} su ${esc(fmtGB(sp.limite))}. Quando è pieno le mail con le fatture non arrivano più: oltre il 90% le foto restano sui dispositivi.</span></p>` : '';
  if (!v5) return `<div class="setgrp" id="dh-file"><h2>Foto e PDF dei documenti</h2><div class="card"><p class="muted">Le foto e i PDF dei documenti HACCP restano sul dispositivo dove si aggiungono. Con lo script del bar aggiornato (dalla versione 5) passano agli altri dispositivi dal tuo Google Drive: aggiornalo da Impostazioni → Servizio e collegamenti → Script del bar.</p>${spazio}</div></div>`;
  return `<div class="setgrp" id="dh-file"><h2>Foto e PDF dei documenti</h2><div class="card">
    <p class="muted">Passano dal tuo Google Drive (cartella Barista Flow → File): il dispositivo dove li aggiungi li carica, gli altri li scaricano quando apri il documento.</p>
    <p id="dh-conto" class="dh-conto">${fd ? `Nel Drive: ${esc(dhNFile(fd.n, fd.byte))}. ` : ''}<span class="muted">Su questo dispositivo…</span></p>
    ${DH.errore ? `<p class="note warn">${IC.alert}<span>${esc(DH.errore)}</span></p>` : ''}${spazio}
    <label class="chk"><input type="checkbox" data-dhqui ${dhQui() ? 'checked' : ''}>Tieni qui tutti i file (si vedono anche senza rete)</label>
    <div class="acts"><button type="button" class="btn" data-act="dh-libera">Libera spazio su questo dispositivo</button></div></div></div>${(setTimeout(dhContoQui, 0), '')}`;
}
/* dopo che la scheda è disegnata: i conti di questo dispositivo (dall'archivio, un momento dopo) e del Drive (dallo script) */
async function dhContoQui() {
  if (!$('#dh-conto')) return;
  const scrivi = (fd, c) => {
    const el = $('#dh-conto'); if (!el) return;
    el.textContent = `${fd ? `Nel Drive: ${dhNFile(fd.n, fd.byte)}. ` : ''}Su questo dispositivo: ${dhNFile(c.n, c.byte)}${c.attesa ? `; ${c.attesa === 1 ? 'uno da caricare' : c.attesa + ' da caricare'} nel Drive` : ''}.`;
  };
  scrivi(sincCfg().fileDrive, await dhQuiConto());
  if (!dhDriveOn() || !navigator.onLine || Date.now() - (DH.contoT || 0) < 3e4) return;   // dallo script: non più di due volte al minuto
  DH.contoT = Date.now();
  try { const v = await dhVerifica(false); scrivi(v.file || sincCfg().fileDrive, await dhQuiConto()); } catch { /* restano quelli di prima */ }
}
async function dhUrl(a) {
  if (a.pagina) return '/_blob/' + encodeURIComponent(a.id);
  if (DH.url.has(a.id)) return DH.url.get(a.id);
  const b = await dhBlob(a); if (!b) return '';
  const u = URL.createObjectURL(b); DH.url.set(a.id, u); return u;
}
async function dhApriFile(a) {
  if (a.pagina) { window.open('/_blob/' + encodeURIComponent(a.id), '_blank', 'noopener'); return; }
  const b = await dhBlob(a);
  if (!b) { toast(dhDriveOn() ? 'Non riesco a scaricarlo dal Drive del bar: controlla la rete e riprova.' : 'Questo file non è su questo dispositivo: è su quello dove è stato aggiunto (o nel suo backup).', true); return; }
  for (const img of $$(`img[data-dhfile="${CSS.escape(a.id)}"]`)) if (!img.src) dhUrl(a).then(u => { if (u) { img.src = u; img.closest('.dh-th')?.classList.remove('nonscaricato', 'manca'); } });   // la miniatura che non c'era
  if (/^image\//.test(b.type)) { dhVediFoto(a); return; }
  await saveFile(a.nome || 'Documento.pdf', new Uint8Array(await b.arrayBuffer()));   // il PDF: si scarica (sul telefono dal foglio di condivisione)
}
function dhVediFoto(a) {
  openSheet({title: a.nome || 'Foto', tall: true, body: () => `<div class="dh-foto"><img data-dhfile="${esc(a.id)}" alt="${esc(a.nome || 'Foto del documento')}"></div>`, after: dhCaricaImg});
}
/* le immagini dei file nel foglio: si caricano dopo, dal dispositivo */
function dhCaricaImg(o) {
  for (const img of $$('img[data-dhfile]', o.el)) {
    if (img.src) continue;
    const a = (o.fileDi?.() || []).find(f => f.id === img.dataset.dhfile) || {id: img.dataset.dhfile};
    if (dhDriveOn()) img.closest('.dh-th')?.classList.add('carica');
    dhUrl(a).then(u => { const th = img.closest('.dh-th'); th?.classList.remove('carica'); if (u) img.src = u; else th?.classList.add(dhDriveOn() ? 'nonscaricato' : 'manca'); });
  }
}
/* i file che nessun documento usa più (documento eliminato, modulo lasciato a metà): si tolgono il giorno dopo */
async function dhPulisciFile() {
  if (!dhFileQui() || !allLoaded()) return;
  try {
    const usati = new Set([...S.data.dochaccp.values()].flatMap(x => (x.file || []).map(f => f.id)));
    const via = [];
    for (const id of await S.db.file.chiavi()) {
      if (usati.has(id)) continue;
      const r = await S.db.file.get(id);
      if (!r || !(Date.now() - (+r.creato || 0) < 864e5)) via.push(id);
    }
    if (via.length) await S.db.file.del(via);
  } catch { /* alla prossima apertura */ }
}
/* nel backup completo: i file dei documenti, in base64 */
async function dhFileBackup() {
  if (!dhFileQui()) return [];
  const out = [], ids = new Set([...S.data.dochaccp.values()].flatMap(x => (x.file || []).filter(f => !f.pagina).map(f => f.id)));
  for (const id of ids) {
    const r = await S.db.file.get(id).catch(() => null); if (!r) continue;
    const b = new Uint8Array(r.dati); let s = '';
    for (let i = 0; i < b.length; i += 32768) s += String.fromCharCode(...b.subarray(i, i + 32768));
    out.push({id, nome: r.nome, tipo: r.tipo, creato: r.creato || 0, dati: btoa(s)});
  }
  return out;
}
async function dhFileRipristina(lista) {
  if (!dhFileQui() || !Array.isArray(lista)) return 0;
  let n = 0;
  for (const f of lista) {
    if (!f || typeof f.id !== 'string' || !/^[A-Za-z0-9_-]{1,80}$/.test(f.id) || typeof f.dati !== 'string') continue;
    try { const s = atob(f.dati), b = Uint8Array.from(s, c => c.charCodeAt(0)); await S.db.file.put(f.id, {nome: dhT(f.nome, 120) || 'File', tipo: /^(image\/[a-z+.-]+|application\/pdf)$/.test(f.tipo) ? f.tipo : 'application/octet-stream', byte: b.length, dati: b.buffer, creato: +f.creato || Date.now()}); n++; }
    catch { /* il prossimo */ }
  }
  return n;
}

/* ---------- la pagina ---------- */
const hcNav = cur => navSeg(cur, [['haccp', 'Registro'], ['dochaccp', 'Documenti']]);
function dhRiga(x) {
  const c = dhCat(x), s = dhStato(x), nf = (x.file || []).length;
  const sotto = [x.persona && c.k !== 'attestato' ? x.persona : '', x.ente, validIso(x.data) ? fmtD(x.data) : ''].filter(Boolean).join(' · ');
  return rigaAz('dh', x.id, 'open-dh', `${av(IC[c.ic] || IC.doc, s.c === 'red' ? 'red' : s.c === 'amb' ? 'amb' : '')}<span class="m"><b>${esc(dhNome(x))}</b>${sotto ? `<span>${esc(sotto)}</span>` : ''}<span class="mc"><span class="chip ${s.c}">${esc(s.t)}</span>${nf ? `<span class="chip">${IC.clip}${nf === 1 ? '1 file' : nf + ' file'}</span>` : ''}</span></span>`, dhNome(x));
}
function vDocHaccp() {
  const head = `<section id="v-dochaccp"><div class="ph"><div><h1>Documenti HACCP</h1><p>Attestati del personale, analisi, disinfestazione e manutenzioni, con le scadenze: l’app avvisa prima. Per i controlli c’è l’elenco in PDF.</p></div>
    <div class="acts w"><button type="button" class="btn pri" data-act="new-dh">${IC.plus}Documento</button><button type="button" class="btn dl" data-act="dh-pdf">${IC.down}Elenco in PDF</button></div></div>
    <div class="subnav">${hcNav('dochaccp')}</div>`;
  const tutti = [...S.data.dochaccp.values()], attivi = tutti.filter(x => !x.sostituito), vecchi = tutti.filter(x => x.sostituito);
  if (!tutti.length) return head + empty('Nessun documento ancora. Aggiungi gli attestati HACCP del personale, l’ultima analisi dell’acqua e il rapporto della disinfestazione: con la scadenza, l’app ti avvisa in Oggi prima che scadano.', IC.reg) + '</section>';
  const urg = dhDaRinnovare(), ordina = xs => xs.sort((a, b) => (dhScad(a) || '9999').localeCompare(dhScad(b) || '9999') || dhNome(a).localeCompare(dhNome(b), 'it'));
  const finding = urg.length ? `${urg.length === 1 ? 'Un documento è' : urg.length + ' documenti sono'} da rinnovare.` : `${attivi.length === 1 ? 'Un documento, in regola' : attivi.length + ' documenti, tutti in regola'}.`;
  const gruppi = DH_CAT.map(c => { const xs = ordina(attivi.filter(x => dhCat(x).k === c.k)); return xs.length ? `<div class="grp"><div class="grp-h"><b>${esc(c.t)}</b><span class="muted">${xs.length}</span></div><div class="list">${xs.map(dhRiga).join('')}</div></div>` : ''; }).join('');
  return head + `<p class="finding">${esc(finding)}</p>
    ${urg.length ? `<div class="grp dh-urg"><div class="grp-h"><b>Da rinnovare</b><span class="muted">${urg.length}</span></div><div class="list">${urg.map(({x}) => dhRiga(x)).join('')}</div></div>` : ''}
    ${gruppi}
    ${vecchi.length ? `<p class="dh-storico"><button type="button" class="lnk" data-act="dh-storico">${DH.storico ? 'Nascondi' : 'Mostra'} lo storico (${vecchi.length === 1 ? '1 documento rinnovato' : vecchi.length + ' documenti rinnovati'})</button></p>
      ${DH.storico ? `<div class="grp"><div class="grp-h"><b>Storico</b></div><div class="list">${vecchi.sort((a, b) => String(b.data || '').localeCompare(String(a.data || ''))).map(dhRiga).join('')}</div></div>` : ''}` : ''}
    ${!dhFileQui() ? '' : dhDriveOn() ? '<p class="hint dh-nota">Le foto e i PDF passano dal Google Drive del bar: gli altri dispositivi li scaricano quando apri il documento. Quanti tenerne su ogni dispositivo si sceglie in Impostazioni → Dispositivi del bar.</p>' : '<p class="hint dh-nota">Le foto e i PDF restano su questo dispositivo, non passano agli altri del bar: sono anche nel backup completo (Impostazioni → Dati e backup).</p>'}</section>`;
}
/* in Oggi: scaduti e in scadenza */
function dhOggiRighe() {
  return dhDaRinnovare().map(({x, s}) => `<div class="row has-act"><button type="button" class="row-main" data-act="open-dh" data-id="${esc(x.id)}">${av(IC[dhCat(x).ic] || IC.doc, s.c)}<span class="m"><b>${esc(dhNome(x))}</b><span>${esc(s.t)}${s.s ? ` · ${fmtD(s.s)}` : ''}</span></span></button>${S.ro ? '' : `<button type="button" class="btn sm w" data-act="dh-rinnova" data-id="${esc(x.id)}">Rinnova</button>`}</div>`);
}

/* ---------- un documento: la scheda, con i file grandi ---------- */
function sheetDh(id) {
  const x0 = S.data.dochaccp.get(id); if (!x0) return;
  const o = {live: true, title: () => dhNome(S.data.dochaccp.get(id) || x0), fileDi: () => (S.data.dochaccp.get(id) || x0).file || [],
    body: () => {
      const x = S.data.dochaccp.get(id); if (!x) return '<p class="muted">Documento eliminato.</p>';
      const c = dhCat(x), s = dhStato(x), sc = dhScad(x);
      const kv = [['Tipo', c.uno], x.persona ? ['Persona', x.persona] : null, x.ente ? [c.k === 'attestato' ? 'Rilasciato da' : c.k === 'analisi' ? 'Laboratorio' : c.k === 'disinfestazione' || c.k === 'manutenzione' ? 'Ditta' : 'Ente', x.ente] : null,
        validIso(x.data) ? [c.data, fmtD(x.data)] : null, sc ? [dhRipete(x) ? 'Prossimo entro' : 'Scadenza', fmtD(sc)] : null, dhRipete(x) ? ['Si rifà', (DH_MESI.find(([m]) => m === +x.mesi)?.[1] || `ogni ${x.mesi} mesi`).toLowerCase()] : null].filter(Boolean);
      const fs = x.file || [];
      const nuovo = x.sostituito ? S.data.dochaccp.get(x.sostituito) : null;
      return `<p><span class="chip ${s.c}">${esc(s.t)}</span></p>
        ${nuovo ? `<p class="note">${IC.info}<span>Rinnovato: il documento nuovo è <button type="button" class="lnk" data-act="open-dh" data-id="${esc(nuovo.id)}">${esc(dhNome(nuovo))}</button>${validIso(nuovo.data) ? ` del ${fmtD(nuovo.data)}` : ''}.</span></p>` : ''}
        <div class="kv dh-kv">${kv.map(([k, v]) => `<div><small>${esc(k)}</small><b>${esc(v)}</b></div>`).join('')}</div>
        ${fs.length ? `<h3>File</h3><div class="dh-files">${fs.map(f => /^image\//.test(f.tipo) ? `<button type="button" class="dh-th" data-act="dh-file" data-id="${esc(id)}" data-f="${esc(f.id)}" aria-label="Apri ${esc(f.nome)}"><img data-dhfile="${esc(f.id)}" alt=""><span>${esc(f.nome)}</span></button>`
          : `<button type="button" class="dh-th pdf" data-act="dh-file" data-id="${esc(id)}" data-f="${esc(f.id)}">${IC.doc}<span>${esc(f.nome)}</span></button>`).join('')}</div>` : `<p class="muted">${dhFileOn() ? 'Nessuna foto o PDF: aggiungili con Modifica.' : 'Nessun file.'}</p>`}
        ${x.note ? `<h3>Note</h3><p class="dh-note">${esc(x.note)}</p>` : ''}`;
    },
    foot: () => { const x = S.data.dochaccp.get(id); return !x || S.ro ? '' : `<button type="button" class="btn" data-act="dh-modifica" data-id="${esc(id)}">${IC.pen}Modifica</button>${x.sostituito ? '' : `<button type="button" class="btn pri" data-act="dh-rinnova" data-id="${esc(id)}">Rinnova</button>`}`; },
    after: dhCaricaImg};
  return openSheet(o);
}

/* ---------- il modulo: nuovo, modifica o rinnovo ---------- */
function formDh(id, rinnova) {
  const ex = id ? S.data.dochaccp.get(id) : null, da = rinnova ? S.data.dochaccp.get(rinnova) : null, base = ex || da;
  const modoDi = x => validIso(x.scadenza) ? 'data' : +x.mesi > 0 ? 'ripete' : 'nessuna';
  const st = base
    ? {categoria: dhCat(base).k, titolo: base.titolo || '', persona: base.persona || '', ente: base.ente || '', data: ex ? base.data || '' : today(), modo: modoDi(base),
      scadenza: ex ? base.scadenza || '' : '', mesi: String(+base.mesi || dhCat(base).mesi || 12), note: ex ? base.note || '' : '', file: ex ? clone(base.file || []) : []}
    : {categoria: 'attestato', titolo: '', persona: '', ente: '', data: today(), modo: DH_C.attestato.scad, scadenza: '', mesi: '12', note: '', file: []};
  const prossimo = () => st.modo === 'ripete' && validIso(st.data) ? dhPiuMesi(st.data, +st.mesi || 12) : '';
  const o = {form: true, st, ex, isDh: true,
    title: () => ex ? 'Modifica documento' : da ? `Rinnova ${lc1(dhCat(da).uno)}` : 'Nuovo documento',
    body: () => {
      const c = DH_C[st.categoria] || DH_C.altro, att = c.k === 'attestato';
      const sv = da ? dhStato(da) : null;
      return `${da ? `<p class="note">${IC.info}<span>${esc(dhNome(da))}${sv?.s ? ` (${esc(lc1(sv.t))})` : ''} resta nello storico: da qui in poi conta questo. Aggiungi la foto o il PDF nuovi.</span></p>` : ''}
      <label class="fld"><span>Tipo</span><select data-k="categoria">${DH_CAT.map(x => opt(x.k, x.uno, st.categoria)).join('')}</select></label>
      <label class="fld"><span>Documento</span><input type="text" data-k="titolo" value="${esc(st.titolo)}" list="dh-titoli" placeholder="${esc(c.titoli[0] ? 'Es. ' + c.titoli[0] : 'Es. Contratto di manutenzione')}" autocomplete="off"><datalist id="dh-titoli">${c.titoli.map(t => `<option value="${esc(t)}">`).join('')}</datalist></label>
      ${att ? `<label class="fld"><span>Di chi è</span><input type="text" data-k="persona" value="${esc(st.persona)}" list="dh-persone" placeholder="Nome e cognome" autocomplete="off"><datalist id="dh-persone">${dhPersone().map(t => `<option value="${esc(t)}">`).join('')}</datalist></label>` : ''}
      <label class="fld"><span>${att ? 'Rilasciato da' : c.k === 'analisi' ? 'Laboratorio' : c.k === 'disinfestazione' || c.k === 'manutenzione' ? 'Ditta' : 'Ente o ditta'} <small class="muted">facoltativo</small></span><input type="text" data-k="ente" value="${esc(st.ente)}" autocomplete="off"></label>
      ${dateFld('data', c.data, st.data)}
      <div class="fld"><span>Scadenza</span>${fseg('modo', st.modo, [['nessuna', 'Nessuna'], ['data', 'Un giorno'], ['ripete', 'Si rifà']])}</div>
      ${st.modo === 'data' ? `<label class="fld"><span>${att ? 'Valido fino al' : 'Scade il'}</span><input type="date" data-k="scadenza" value="${esc(st.scadenza)}"></label>` : ''}
      ${st.modo === 'ripete' ? `<label class="fld"><span>Quanto spesso</span><select data-k="mesi">${DH_MESI.map(([m, t]) => opt(String(m), t, st.mesi)).join('')}</select><small class="hint" id="dh-prossimo">${prossimo() ? `La prossima volta entro il ${fmtD(prossimo())}.` : 'Scrivi la data qui sopra.'}</small></label>` : ''}
      <h3>Foto o PDF</h3>
      ${st.file.length ? `<div class="att">${st.file.map((f, i) => `<span class="chip">${esc(f.nome)}<button type="button" class="attx" data-act="dh-file-via" data-i="${i}" aria-label="Togli ${esc(f.nome)}">${IC.x}</button></span>`).join('')}</div>` : ''}
      ${dhFileOn() ? `<label class="btn${o.carica ? ' dis' : ''}">${IC.cam}${o.carica ? 'Salvo il file…' : st.file.length ? 'Aggiungi un’altra foto o PDF' : 'Fotografa o scegli il file'}<input type="file" accept="image/*,application/pdf" multiple data-file="dh"${o.carica ? ' disabled' : ''}></label>
        ${!dhFileQui() ? '' : dhDriveOn() ? '<p class="hint">Le foto si rimpiccioliscono per stare nel telefono. Vanno anche nel Drive del bar, da dove gli altri dispositivi le prendono quando servono.</p>' : '<p class="hint">Le foto si rimpiccioliscono per stare nel telefono. Restano su questo dispositivo e nel backup completo.</p>'}` : '<p class="hint">Qui i file non si possono salvare.</p>'}
      <label class="fld" style="margin-top:14px"><span>Note</span><textarea data-k="note" rows="2" placeholder="Facoltative">${esc(st.note)}</textarea></label>
      <p class="err" id="ferr" role="alert"></p>`;
    },
    foot: () => foot(ex ? 'Salva' : da ? 'Salva il rinnovo' : 'Salva documento'),
    onField: (k, oo) => {
      if (k === 'categoria') {   // un tipo nuovo propone la sua scadenza (se il documento è nuovo)
        const c = DH_C[st.categoria] || DH_C.altro;
        if (!ex && !da) { st.modo = c.scad; if (c.mesi) st.mesi = String(c.mesi); }
        if (c.k !== 'attestato') st.persona = '';
        paintSheet(oo); return;
      }
      if (k === 'modo') { paintSheet(oo); return; }
      if (k === 'data' || k === 'mesi') { const h = $('#dh-prossimo', oo.el); if (h) h.textContent = prossimo() ? `La prossima volta entro il ${fmtD(prossimo())}.` : 'Scrivi la data qui sopra.'; }
    },
    onSave: async oo => {
      if (!guard()) return;
      if (oo.carica) return ferr(oo, 'Aspetta che il file sia salvato.');
      const c = DH_C[st.categoria] || DH_C.altro, titolo = dhT(st.titolo, 120);
      if (!titolo) return ferr(oo, 'Scrivi che documento è.');
      if (st.data && !validIso(st.data)) return ferr(oo, 'La data non va bene.');
      if (st.data > today()) return ferr(oo, `${c.data}: la data è nel futuro.`);
      if (st.modo === 'data' && !validIso(st.scadenza)) return ferr(oo, 'Scrivi la data di scadenza, oppure scegli «Nessuna».');
      if (st.modo === 'data' && validIso(st.data) && st.scadenza < st.data) return ferr(oo, 'La scadenza viene prima della data del documento: controllala.');
      if (st.modo === 'ripete' && !validIso(st.data)) return ferr(oo, 'Per sapere quando rifarlo serve la data qui sopra.');
      const doc = {categoria: c.k, titolo, ...(c.k === 'attestato' && dhT(st.persona, 60) ? {persona: dhT(st.persona, 60)} : {}), ente: dhT(st.ente, 80), data: st.data || '',
        ...(st.modo === 'data' ? {scadenza: st.scadenza} : {}), ...(st.modo === 'ripete' ? {mesi: +st.mesi || 12} : {}), file: st.file.slice(0, 20), note: String(st.note || '').trim().slice(0, 500),
        ...(ex?.sostituito ? {sostituito: ex.sostituito} : {}), t: Date.now(), creato: ex?.creato || Date.now()};
      const nid = ex?.id || uid();
      if (!(await put('dochaccp', nid, doc))) return;
      if (da && !da.sostituito) await put('dochaccp', da.id, {...strip(da), sostituito: nid, t: Date.now()}, true);
      oo.dirty = false; closeSheet(); buzz();
      toast(ex ? 'Documento salvato' : da ? `Rinnovato: ${dhNome(doc)}` : `Salvato: ${dhNome(doc)}`);
      if (doc.file.length) setTimeout(() => dhCaricaInDrive(), 2500);   // dopo che il documento è partito verso gli altri
    }};
  return openSheet(o);
}
async function dhElimina(id) {
  if (!guard()) return;
  const x = S.data.dochaccp.get(id); if (!x) return;
  if (!(await ask(`Elimino «${dhNome(x)}» dai documenti HACCP?${(x.file || []).length ? ' Anche le sue foto e i PDF.' : ''}`, 'Elimina', true))) return;
  // chi lo aveva rinnovato con questo torna a contare
  const prima = [...S.data.dochaccp.values()].filter(y => y.sostituito === id);
  if (!(await del('dochaccp', id))) return;
  for (const y of prima) { const {sostituito, ...r} = strip(y); await put('dochaccp', y.id, {...r, t: Date.now()}, true); }
  toast('Documento eliminato', false, {label: 'Annulla', fn: async () => {
    if (!(await put('dochaccp', id, strip(x)))) return;
    for (const y of prima) await put('dochaccp', y.id, {...strip(y), sostituito: id}, true);
    toast('Rimesso com’era');
  }});
}

/* ---------- l'elenco in PDF, per i controlli ---------- */
function dhPdf() {
  const d = pdfDoc(), c = cfg(), t = today(), attivi = dhAttivi();
  d.page();
  d.para(c.nome || 'Documenti HACCP', 17, {bold: true});
  d.para([c.indirizzo, c.piva ? 'P. IVA ' + c.piva : ''].filter(Boolean).join(' · ') || ' ', 9.5, {gray: .35});
  d.y += 6; d.para(`Documenti HACCP · situazione al ${fmtD(t)}`, 12, {bold: true});
  const urg = dhDaRinnovare();
  d.para(urg.length ? `${urg.length === 1 ? 'Un documento è' : urg.length + ' documenti sono'} da rinnovare.` : 'Tutti i documenti con una scadenza sono in regola.', 10, {gray: .3});
  const cols = [{t: 'Documento', w: d.CW * .34}, {t: 'Persona o ente', w: d.CW * .22}, {t: 'Data', w: d.CW * .12}, {t: 'Scadenza', w: d.CW * .12}, {t: 'Stato', w: d.CW * .2}];
  for (const cat of DH_CAT) {
    const xs = attivi.filter(x => dhCat(x).k === cat.k).sort((a, b) => (dhScad(a) || '9999').localeCompare(dhScad(b) || '9999') || dhNome(a).localeCompare(dhNome(b), 'it'));
    if (!xs.length) continue;
    d.section(cat.t);
    d.table(cols, xs.map(x => { const s = dhStato(x, t), f = (x.file || []).length; return {cells: [dhT(x.titolo, 120) + (f ? ` (${f === 1 ? '1 file' : f + ' file'})` : ''), [x.persona, x.ente].filter(Boolean).join(' · '), validIso(x.data) ? fmtD(x.data) : '', dhScad(x) ? fmtD(dhScad(x)) + (dhRipete(x) ? ' (si rifà)' : '') : '—', s.k === 'valido' ? 'In regola' : s.t]}; }));
  }
  if (!attivi.length) { d.y += 10; d.para('Nessun documento registrato.', 10, {gray: .4}); }
  d.y += 16; d.para('Le copie dei documenti sono nell’app Barista Flow (foto e PDF) e in originale presso il locale.', 8.5, {gray: .45});
  return d.out(`Documenti HACCP ${c.nome || ''}`.trim(), `${c.nome ? c.nome + ' · ' : ''}Documenti HACCP · ${fmtD(t)}`);
}
