/*
 * Hestia · script di Google
 *
 * - passa a Hestia le fatture che arrivano come allegato (XML, P7M, ZIP o PDF)
 *   nella casella Gmail dell'account con cui crei questo script;
 * - manda sul telefono le notifiche di Hestia (scadenze, scorte, fatture arrivate),
 *   anche quando l'app è chiusa;
 * - tiene insieme i dispositivi del bar (telefono, computer, tablet): le modifiche fatte su uno passano da qui
 *   agli altri, e ogni notte una copia di tutti i dati va nel tuo Google Drive, nella cartella «Hestia» (fino alla versione 5 «Barista Flow»: la rinomina da solo);
 * - passa da un dispositivo all'altro le foto e i PDF dei documenti HACCP, tenendoli nel Drive (cartella «Barista
 *   Flow/File»), con un tetto: lo spazio gratuito di Google (15 GB per posta, Drive e Foto insieme) serve alle fatture;
 * - si aggiorna da solo (dalla versione 5): quando Hestia ne ha una versione più nuova, lo script la scarica dal
 *   repository di Hestia su GitHub (BaristaFlow, il nome di prima) e la usa al posto di questa, con la stessa chiave e lo stesso indirizzo.
 * Come si installa: in Hestia, Impostazioni → Fatture dalla posta.
 */

// La sceglie l'app: lo script copiato da Hestia la contiene già.
var CHIAVE = '__CHIAVE__';

// Quali mail guardare, con la ricerca di Gmail. Con una casella usata solo per le fatture va bene così;
// altrimenti limita al mittente, per esempio: 'from:fatture@servizio.it has:attachment'
var RICERCA = 'has:attachment';

var ALLEGATI = /\.(xml|p7m|zip|pdf)$/i;
var GIORNI = 60;   // non si guarda più indietro di così
var VERSIONE = 6;
// Permessi di Google e funzioni degli attivatori: una versione con BASE più alta non si installa da sola, va copiata a mano
var BASE = 1;

// La prima volta premi «Esegui» con questa funzione: Google chiede i permessi (Gmail, Drive, notifiche, controllo
// ogni 15 minuti) e nel registro compaiono gli allegati che lo script passerebbe all'app.
function prova() {
  installa();
  var r = elenco(0);
  Logger.log('Casella ' + r.casella + ': ' + r.file.length + ' allegati negli ultimi ' + GIORNI + ' giorni');
  r.file.forEach(function (f) { Logger.log(new Date(f.data).toLocaleString() + '  ' + f.nome + '  da ' + f.da); });
  Logger.log('Dispositivi iscritti alle notifiche: ' + (leggi('iscrizioni') || []).length);
  var x = leggi('sincro');
  Logger.log(x ? 'Dispositivi sincronizzati: ' + Object.keys(x.dispositivi || {}).length + (x.copia ? '; ultima copia nel Drive del ' + x.copia : '') : 'Drive raggiungibile: ' + DriveApp.getRootFolder().getName());
}

/* ---------- richieste dell'app ---------- */
// GET ?k=chiave&dal=… elenca gli allegati; ?op=file&id=… ne scarica uno; ?op=vapid dà la chiave pubblica delle notifiche.
// POST (testo JSON con k e op): iscrivi, disiscrivi, stato (riepilogo di scadenze e scorte), prova-notifica;
// per i dispositivi del bar sincro (manda e riceve modifiche), istantanea (tutti i dati, a pagine), sincro-stato, copia-ora;
// per le foto e i PDF dei documenti HACCP file-su (ne carica uno), file-giu (ne scarica uno), file-quali (quali ci sono).
function doGet(e) {
  var n = nuova();   // c'è una versione più nuova, scaricata con «aggiorna»: risponde lei
  if (n) { try { return n.doGet(e); } catch (err) { falla(err); throw err; } }
  return rispondi((e && e.parameter) || {});
}
function doPost(e) {
  var n = nuova();
  if (n) { try { return n.doPost(e); } catch (err) { falla(err); throw err; } }
  var p = {};
  try { p = JSON.parse((e && e.postData && e.postData.contents) || '{}') || {}; } catch (err) { p = {}; }
  if (!p.k && e && e.parameter && e.parameter.k) p.k = e.parameter.k;
  return rispondi(p);
}
function rispondi(p) {
  if (String(CHIAVE).length < 16 || p.k !== CHIAVE) return risposta({ok: false, errore: 'chiave', versione: VERSIONE});
  var out;
  try {
    if (p.op === 'file') out = file(p.id);
    else if (p.op === 'vapid') out = {ok: true, pub: vapid().pub};
    else if (p.op === 'iscrivi') out = iscrivi(p);
    else if (p.op === 'disiscrivi') out = disiscrivi(p);
    else if (p.op === 'stato') out = salvaStato(p);
    else if (p.op === 'prova-notifica') out = provaNotifica();
    else if (p.op === 'sincro') out = sincro(p);
    else if (p.op === 'istantanea') out = istantanea(p);
    else if (p.op === 'sincro-stato') out = sincroStato();
    else if (p.op === 'copia-ora') out = copiaOra();
    else if (p.op === 'file-su') out = conLock(function () { return fileSu(p); });
    else if (p.op === 'file-giu') out = fileGiu(p);
    else if (p.op === 'file-quali') out = fileQuali(p);
    else if (p.op === 'aggiorna') out = conLock(function () { return aggiornaScript(); });
    else { out = elenco(Number(p.dal) || 0); out.spazio = spazio(false); }
  } catch (err) {
    out = {ok: false, errore: String((err && err.message) || err)};
  }
  out.versione = VERSIONE;
  return risposta(out);
}
function risposta(o) {
  return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON);
}

/* ---------- aggiornamenti a distanza (dalla versione 5) ----------
   L'app chiede «aggiorna» quando conosce una versione più nuova di questa. Lo script la scarica sempre dagli stessi
   indirizzi (il repository di Hestia su GitHub: chi chiama può solo far partire l'aggiornamento, non mandare
   codice), controlla che sia lo script del bar, più nuovo, con la stessa BASE, e che parta; poi la tiene nel Drive
   (cartella «Hestia») con la sua impronta. Da lì ogni richiesta e ogni controllo la eseguono al posto di questa:
   dentro una funzione sua, con le sue variabili, la stessa chiave e lo stesso indirizzo. Se il file sparisce o non torna
   con l'impronta, risponde di nuovo questa versione (e l'app la fa riscaricare). Se non parte o si rompe, resta questa e
   quella versione non si reinstalla. Una versione che chiede permessi nuovi (BASE più alta) si copia a mano. */
var AGGIORNA_DA = ['https://raw.githubusercontent.com/BLFRLRNZ/BaristaFlow/main/apps-script/fatture-dalla-posta.gs',
  'https://blfrlrnz.github.io/BaristaFlow/apps-script/fatture-dalla-posta.gs'];
var NUOVA;   // in questa esecuzione: la versione più nuova caricata (null se non c'è, undefined se non ancora guardato)
// la versione copiata a mano nel progetto (quella che ha dato i permessi): dentro una versione caricata la passa questa
function installata() { return typeof INSTALLATA === 'object' && INSTALLATA ? INSTALLATA : {versione: VERSIONE, base: BASE}; }
function nuova() {
  if (NUOVA !== undefined) return NUOVA;
  NUOVA = null;
  var a = leggi('aggiornamento');
  if (!a || !(a.v > VERSIONE) || a.rotto) return null;
  var codice = codiceNuovo(a);
  if (!codice) return null;
  try { NUOVA = carica(codice); } catch (err) { NUOVA = null; rotta(err); }
  return NUOVA;
}
// il codice gira dentro una funzione: le sue variabili e le sue funzioni restano sue e non toccano queste
function carica(codice) {
  var m = new Function('INSTALLATA', codice + '\n;return {doGet: doGet, doPost: doPost, controllo: controllo, VERSIONE: VERSIONE, BASE: BASE};')(installata());
  if (typeof m.doGet !== 'function' || typeof m.doPost !== 'function' || typeof m.controllo !== 'function') throw new Error('mancano le funzioni dello script');
  return m;
}
// la versione nuova si rompe rispondendo (non dovrebbe mai: le risposte hanno i loro errori). Una volta può essere Google
// (il lucchetto che non arriva); tre volte in dieci minuti è lei: si torna a questa
function falla(err) {
  var n = 0; try { var c = CacheService.getScriptCache(); n = Number(c.get('agg-falle') || 0) + 1; c.put('agg-falle', String(n), 600); } catch (e2) { n = 3; }
  if (n >= 3) rotta(err);
}
function rotta(err) {   // la versione nuova non parte o si rompe: si torna a questa, e quella non si reinstalla
  NUOVA = null;
  var a = leggi('aggiornamento'); if (!a || a.rotto) return;
  a.rotto = String((err && err.message) || err).slice(0, 200); a.rottaT = Date.now(); scrivi('aggiornamento', a);
}
function impronta(s) { return sha256(utf8(s)).map(function (b) { return ('0' + b.toString(16)).slice(-2); }).join(''); }
var PEZZO = 30000;   // la cache di Google tiene al massimo 100 KB per valore: 30.000 caratteri ci stanno sempre
function inCache(a, s) {
  try { var o = {}; for (var i = 0; i * PEZZO < s.length; i++) o['agg|' + a.v + '|' + i] = s.slice(i * PEZZO, (i + 1) * PEZZO); CacheService.getScriptCache().putAll(o, 21600); }
  catch (err) { /* senza cache si rilegge dal Drive */ }
}
function codiceNuovo(a) {   // dalla cache (sei ore) o dal Drive; buono solo se torna con l'impronta
  var n = Math.ceil((a.lung || 0) / PEZZO), chiavi = [], s = '', i;
  for (i = 0; i < n; i++) chiavi.push('agg|' + a.v + '|' + i);
  var c = {}; try { c = n ? CacheService.getScriptCache().getAll(chiavi) || {} : {}; } catch (err) { c = {}; }
  for (i = 0; i < n && s !== null; i++) s = c[chiavi[i]] == null ? null : s + c[chiavi[i]];
  if (s === null || !n) {
    try { var f = DriveApp.getFileById(a.file); s = f.isTrashed() ? '' : f.getBlob().getDataAsString(); } catch (err) { s = ''; }
    if (!s || impronta(s) !== a.sha) return null;   // sparito o cambiato: risponde questa versione
    inCache(a, s);
    return s;
  }
  return s.length === a.lung ? s : null;   // la cache la scrive solo lo script, dopo averla controllata
}
function aggiornaScript() {
  var inst = installata(), testo = '', errori = [], segnaposto = "var CHIAVE = '__" + "CHIAVE__';";
  for (var i = 0; i < AGGIORNA_DA.length && !testo; i++) {
    try {
      var r = UrlFetchApp.fetch(AGGIORNA_DA[i] + '?t=' + Date.now(), {muteHttpExceptions: true});
      if (r.getResponseCode() === 200) testo = r.getContentText(); else errori.push(r.getResponseCode());
    } catch (err) { errori.push(String((err && err.message) || err).slice(0, 80)); }
  }
  if (!testo) return {ok: false, errore: 'aggiornamento', motivo: 'scaricare', dettagli: errori.join(', '), installata: inst.versione};
  var v = Number((testo.match(/^var VERSIONE = (\d+);/m) || [])[1]), base = Number((testo.match(/^var BASE = (\d+);/m) || [])[1]);
  if (!(v > 0) || !(base > 0) || testo.indexOf(segnaposto) < 0) return {ok: false, errore: 'aggiornamento', motivo: 'non è lo script', installata: inst.versione};
  if (v <= VERSIONE) return {ok: true, gia: true, installata: inst.versione};   // VERSIONE: quella che risponde adesso
  if (base > inst.base) return {ok: false, errore: 'aggiornamento', motivo: 'a mano', nuova: v, installata: inst.versione};
  var a0 = leggi('aggiornamento');
  if (a0 && a0.v === v && a0.rotto) return {ok: false, errore: 'aggiornamento', motivo: 'rotta', nuova: v, dettagli: a0.rotto, installata: inst.versione};
  var codice = testo.replace(segnaposto, 'var CHIAVE = ' + JSON.stringify(CHIAVE) + ';'), m;
  try { m = carica(codice); } catch (err) { return {ok: false, errore: 'aggiornamento', motivo: 'non parte', nuova: v, dettagli: String((err && err.message) || err).slice(0, 200), installata: inst.versione}; }
  if (m.VERSIONE !== v) return {ok: false, errore: 'aggiornamento', motivo: 'non parte', nuova: v, installata: inst.versione};
  var x = leggi('sincro') || {}, cart = cartellaApp(x.cartella || (a0 && a0.cartella));
  var f = cart.createFile('Script del bar, versione ' + v + ' (non cancellare)', codice, 'text/plain');
  var a = {v: v, file: f.getId(), sha: impronta(codice), lung: codice.length, t: Date.now(), da: VERSIONE, cartella: cart.getId()};
  inCache(a, codice);
  scrivi('aggiornamento', a);
  if (a0 && a0.file && a0.file !== a.file) { try { DriveApp.getFileById(a0.file).setTrashed(true); } catch (err) { /* già via */ } }
  return {ok: true, nuova: v, prima: VERSIONE, installata: inst.versione};
}

/* ---------- fatture dalla posta ---------- */
// allegati delle mail arrivate dopo «dal», con un giorno di margine: i doppioni li scarta l'app
function elenco(dal) {
  var da = Math.max(dal - 864e5, Date.now() - GIORNI * 864e5);
  var fili = GmailApp.search(RICERCA + ' after:' + Math.floor(da / 1000), 0, 200);
  var out = [];
  fili.forEach(function (filo) {
    filo.getMessages().forEach(function (m) {
      var t = m.getDate().getTime();
      if (t < da) return;
      m.getAttachments({includeInlineImages: false}).forEach(function (a, i) {
        if (ALLEGATI.test(a.getName())) out.push({id: m.getId() + ':' + i, nome: a.getName(), data: t, da: m.getFrom(), oggetto: m.getSubject(), byte: a.getSize()});
      });
    });
  });
  out.sort(function (a, b) { return a.data - b.data; });
  return {ok: true, casella: Session.getEffectiveUser().getEmail(), adesso: Date.now(), file: out.slice(0, 300)};
}
function file(id) {
  var parti = String(id || '').split(':');
  var m = parti[0] ? GmailApp.getMessageById(parti[0]) : null;
  var a = m ? m.getAttachments({includeInlineImages: false})[Number(parti[1])] : null;
  if (!a) return {ok: false, errore: 'allegato non trovato'};
  return {ok: true, nome: a.getName(), b64: Utilities.base64Encode(a.getBytes())};
}

/* ---------- notifiche: iscrizioni e riepilogo ---------- */
function iscrivi(p) {
  var s = p.sub || {}, k = s.keys || {}, ep = String(s.endpoint || '');
  if (!/^https:\/\/\S+$/.test(ep) && !/^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?\/\S*$/.test(ep)) return {ok: false, errore: 'iscrizione non valida'};
  if (deb64u(k.p256dh || '').length !== 65 || deb64u(k.auth || '').length !== 16) return {ok: false, errore: 'iscrizione non valida'};
  return conLock(function () {
    var subs = (leggi('iscrizioni') || []).filter(function (x) { return x.endpoint !== ep; });
    subs.push({endpoint: ep, p256dh: k.p256dh, auth: k.auth, quando: Date.now(), da: String(p.da || '').slice(0, 80)});
    scrivi('iscrizioni', subs.slice(-20));
    var n = impostaNotifiche(leggi('notifiche') || {}, p);
    if (!n.fattureDal) n.fattureDal = Date.now();   // le fatture già arrivate non si notificano
    scrivi('notifiche', n);
    installa();
    return {ok: true, dispositivi: subs.length};
  });
}
function disiscrivi(p) {
  return conLock(function () {
    var subs = (leggi('iscrizioni') || []).filter(function (x) { return x.endpoint !== String(p.endpoint || ''); });
    scrivi('iscrizioni', subs);
    return {ok: true, dispositivi: subs.length};
  });
}
function salvaStato(p) {
  var st = p.stato || {};
  return conLock(function () {
    scrivi('stato', {lotti: (st.lotti || []).slice(0, 400), vetrina: (st.vetrina || []).slice(0, 200), scorte: (st.scorte || []).slice(0, 200), giorni: Number(st.giorni) >= 0 ? Number(st.giorni) : 3, quando: Date.now()});
    scrivi('notifiche', impostaNotifiche(leggi('notifiche') || {}, p));
    return {ok: true};
  });
}
function impostaNotifiche(n, p) {
  if (/^\d\d:\d\d$/.test(String(p.ora || ''))) n.ora = p.ora;
  if (p.fuso) n.fuso = String(p.fuso).slice(0, 60);
  if (p.temi) n.temi = {scadenze: p.temi.scadenze !== false, scorte: p.temi.scorte !== false, fatture: p.temi.fatture !== false};
  if (p.origine) n.origine = String(p.origine).slice(0, 200);
  return n;
}
function provaNotifica() {
  var esiti = inviaATutti({title: 'Hestia', body: 'Le notifiche funzionano: ogni giorno qui trovi scadenze e scorte da controllare.', tag: 'prova', url: './#impostazioni'});
  if (!esiti.length) return {ok: false, errore: 'nessun dispositivo iscritto'};
  return {ok: true, inviate: esiti.filter(function (c) { return c >= 200 && c < 300; }).length, esiti: esiti};
}

/* ---------- controllo ogni 15 minuti ---------- */
function installa() {
  var c = ScriptApp.getProjectTriggers().some(function (t) { return t.getHandlerFunction() === 'controllo'; });
  if (!c) ScriptApp.newTrigger('controllo').timeBased().everyMinutes(15).create();
}
function controllo() {
  var v = nuova(); if (v) return v.controllo();   // la versione più nuova, se c'è
  if (leggi('sincro')) notte();   // di notte, la copia di tutti i dati nel Drive
  if (!(leggi('iscrizioni') || []).length) return;
  var n = leggi('notifiche') || {}, temi = n.temi || {}, fuso = n.fuso || 'Europe/Rome', ora = new Date();
  var oggi = Utilities.formatDate(ora, fuso, 'yyyy-MM-dd'), hm = Utilities.formatDate(ora, fuso, 'HH:mm');
  // fatture arrivate dall'ultimo controllo
  if (temi.fatture !== false) {
    var dal = n.fattureDal || Date.now(), nuove = {}, ultimo = dal;
    if (n.fattureDal) elenco(dal).file.forEach(function (f) { if (f.data > dal) { nuove[f.id.split(':')[0]] = f.oggetto || f.nome; ultimo = Math.max(ultimo, f.data); } });
    var ogg = Object.keys(nuove).map(function (k) { return nuove[k]; });
    aggiorna(function (m) { m.fattureDal = ultimo; });
    if (ogg.length) inviaATutti({title: 'Hestia', body: ogg.length === 1 ? 'È arrivata una fattura dalla posta: ' + String(ogg[0]).slice(0, 80) : 'Sono arrivate ' + ogg.length + ' fatture dalla posta.', tag: 'fatture', url: './#acquisti'});
  }
  // avvisi del giorno, una volta sola, dall'ora scelta in poi
  if (n.inviata === oggi || hm < (n.ora || '08:00')) return;
  aggiorna(function (m) { m.inviata = oggi; });
  var msg = avvisi(leggi('stato'), oggi, temi);
  if (msg) inviaATutti(msg);
}
function aggiorna(fn) { conLock(function () { var m = leggi('notifiche') || {}; fn(m); scrivi('notifiche', m); }); }

// il testo della notifica: lotti scaduti, che scadono oggi o a breve, articoli da riordinare
function avvisi(st, oggi, temi) {
  if (!st) return null;
  var righe = [], lotti = st.lotti || [], fine = piuGiorni(oggi, st.giorni >= 0 ? st.giorni : 3);
  // i lotti in vetrina (scarico delle vendite spento) si avvisano solo prima: scaduti vanno in archivio
  var vetrina = (st.vetrina || []).filter(function (l) { return l.s >= oggi; }), tutti = lotti.concat(vetrina);
  if (temi.scadenze !== false) {
    var scaduti = lotti.filter(function (l) { return l.s < oggi; }), oggiL = tutti.filter(function (l) { return l.s === oggi; });
    var presto = tutti.filter(function (l) { return l.s > oggi && l.s <= fine; }).sort(function (a, b) { return a.s < b.s ? -1 : a.s > b.s ? 1 : 0; });
    if (scaduti.length) righe.push((scaduti.length === 1 ? '1 lotto scaduto' : scaduti.length + ' lotti scaduti') + ' da smaltire: ' + nomi(scaduti));
    if (oggiL.length) righe.push('Scade oggi: ' + nomi(oggiL));
    if (presto.length) righe.push('In scadenza: ' + nomi(presto, true));
  }
  if (temi.scorte !== false && (st.scorte || []).length) righe.push('Da riordinare: ' + nomi(st.scorte));
  if (!righe.length) return null;
  return {title: 'Hestia', body: righe.join('\n'), tag: 'avvisi-' + oggi, url: './#oggi'};
}
function nomi(xs, conData) {
  var u = [];
  xs.forEach(function (x) { var t = String(x.n || '') + (conData && x.s ? ' (' + x.s.slice(8, 10) + '/' + x.s.slice(5, 7) + ')' : ''); if (t && u.indexOf(t) < 0) u.push(t); });
  return u.slice(0, 3).join(', ') + (u.length > 3 ? ' e altri ' + (u.length - 3) : '');
}
function piuGiorni(iso, g) {
  var d = new Date(Date.UTC(+iso.slice(0, 4), +iso.slice(5, 7) - 1, +iso.slice(8, 10) + g));
  return d.toISOString().slice(0, 10);
}

/* ---------- invio delle notifiche (Web Push: RFC 8030, 8291, 8292) ---------- */
function inviaATutti(msg) {
  var subs = leggi('iscrizioni') || [], esiti = [], via = [];
  subs.forEach(function (s) {
    var c;
    try { c = inviaPush(s, msg); } catch (err) { c = 0; }
    esiti.push(c);
    if (c === 404 || c === 410) via.push(s.endpoint);   // il dispositivo ha tolto il permesso o reinstallato l'app
  });
  if (via.length) conLock(function () { scrivi('iscrizioni', (leggi('iscrizioni') || []).filter(function (x) { return via.indexOf(x.endpoint) < 0; })); });
  aggiorna(function (m) { m.esito = {quando: Date.now(), codici: esiti}; });
  return esiti;
}
function inviaPush(sub, msg) {
  var v = vapid(), aud = sub.endpoint.match(/^https?:\/\/[^\/]+/)[0];
  var mail = Session.getEffectiveUser().getEmail(), n = leggi('notifiche') || {};
  var claims = {aud: aud, exp: Math.floor(Date.now() / 1000) + 12 * 3600, sub: mail ? 'mailto:' + mail : (n.origine || 'mailto:barista-flow@example.com')};
  var r = UrlFetchApp.fetch(sub.endpoint, {method: 'post', contentType: 'application/octet-stream', payload: s8(cifra(JSON.stringify(msg), sub.p256dh, sub.auth)), muteHttpExceptions: true,
    headers: {'TTL': '43200', 'Urgency': 'normal', 'Content-Encoding': 'aes128gcm', 'Authorization': 'vapid t=' + firmaJwt(claims, v) + ', k=' + v.pub}});
  return r.getResponseCode();
}
// coppia di chiavi VAPID dello script: la privata resta qui, la pubblica va all'app
function vapid() {
  var v = leggi('vapid');
  if (v && v.d && v.pub) return v;
  return conLock(function () {
    var w = leggi('vapid'); if (w && w.d && w.pub) return w;
    var d = scalareCasuale();
    w = {d: d.toString(16), pub: b64u(puntoBytes(ecMul(d, EC.G)))};
    scrivi('vapid', w);
    return w;
  });
}
function firmaJwt(claims, v) {
  var input = b64u(utf8(JSON.stringify({typ: 'JWT', alg: 'ES256'}))) + '.' + b64u(utf8(JSON.stringify(claims)));
  return input + '.' + b64u(firmaES256(utf8(input), BigInt('0x' + v.d)));
}
// RFC 8291: cifratura del messaggio per il dispositivo (ECDH P-256, HKDF-SHA-256, AES-128-GCM)
function cifra(testo, p256dh, auth, fissi) {   // fissi: chiave effimera e sale fissi, solo per le prove
  var ua = deb64u(p256dh), sec = deb64u(auth), Q = puntoDa(ua);
  var d = fissi ? fissi.d : scalareCasuale(), as = puntoBytes(ecMul(d, EC.G));
  var ecdh = by(ecMul(d, Q)[0], 32);
  var ikm = hkdf(sec, ecdh, cat(utf8('WebPush: info'), [0], ua, as), 32);
  var sale = fissi ? fissi.sale : casuali(16);
  var cek = hkdf(sale, ikm, cat(utf8('Content-Encoding: aes128gcm'), [0]), 16);
  var nonce = hkdf(sale, ikm, cat(utf8('Content-Encoding: nonce'), [0]), 12);
  return cat(sale, [0, 0, 16, 0], [65], as, gcm(cek, nonce, cat(utf8(testo), [2])));
}

/* ---------- dispositivi del bar: le modifiche passano da qui, e ogni notte una copia nel Drive ---------- */
// Nel Drive, la cartella «Hestia»: in «Sincronizzazione» tutti i dati (archivio.json, rifatto ogni notte) e il
// registro delle modifiche degli ultimi 30 giorni, a pezzi; in «Copie» una copia al giorno nel formato del backup
// dell'app, che si importa in Impostazioni → Importa backup. Ogni dispositivo tiene tutti i dati: lo script li mette
// in fila. Per ogni elemento vince la modifica più recente (a parità di ora, quella del dispositivo con il nome dopo).
var SINC = {pezzo: 250000, risposta: 800000, pagina: 2000, registroGiorni: 30, cancellatiGiorni: 400, copieGiorni: 30, copieMesi: 12, ora: '03:00'};

function indiceSinc() {
  var x = leggi('sincro');
  return x && x.epoca ? x : nuovoIndice(x);
}
// un indice nuovo (la prima volta, o se i file nel Drive non ci sono più): con un'epoca nuova i dispositivi rimandano tutto
function nuovoIndice(vecchio) {
  var v = vecchio || {};
  // i file rimasti dell'epoca vecchia non servono più
  (v.pezzi || []).map(function (p) { return p.id; }).concat(v.archivio ? [v.archivio] : []).forEach(function (id) {
    try { DriveApp.getFileById(id).setTrashed(true); } catch (err) { /* già via */ }
  });
  return {epoca: Utilities.getUuid().replace(/-/g, '').slice(0, 12), seq: 0, base: 0, archivio: '', n: 0, byte: 0, pezzi: [],
    dispositivi: v.dispositivi || {}, cartella: v.cartella || '', dati: v.dati || '', copie: v.copie || '', copia: v.copia || '', copiaT: v.copiaT || 0, copiaByte: v.copiaByte || 0, cartFile: v.cartFile || ''};
}
function perso() { return Object.assign(new Error('perso'), {perso: true}); }
function leggiJson(id) {
  var f;
  try { f = DriveApp.getFileById(id); } catch (err) { throw perso(); }
  if (f.isTrashed()) throw perso();
  return JSON.parse(f.getBlob().getDataAsString() || 'null');
}
function cartellaIn(id, nome, dentro) {
  if (id) { try { var f = DriveApp.getFolderById(id); if (!f.isTrashed()) return f; } catch (err) { /* non c'è più */ } }
  return dentro ? dentro.createFolder(nome) : DriveApp.createFolder(nome);
}
// la cartella dell'app nel Drive si chiama «Hestia»; fino alla versione 5 «Barista Flow»: la prima volta che la usa la rinomina
function cartellaApp(id) {
  var f = cartellaIn(id, 'Hestia');
  try { if (f.getName() === 'Barista Flow') f.setName('Hestia'); } catch (err) { /* resta col nome di prima: funziona lo stesso */ }
  return f;
}
function cartelle(x) {
  var radice = cartellaApp(x.cartella); x.cartella = radice.getId();
  var dati = cartellaIn(x.dati, 'Sincronizzazione', radice); x.dati = dati.getId();
  var copie = cartellaIn(x.copie, 'Copie', radice); x.copie = copie.getId();
  return {radice: radice, dati: dati, copie: copie};
}
function dopo(t1, d1, t2, d2) { return t1 > t2 || (t1 === t2 && String(d1) > String(d2)); }
// una modifica dell'app: [raccolta, id, valore (null se cancellato), quando]
function modificaValida(c) {
  return Array.isArray(c) && typeof c[0] === 'string' && /^[a-z]{2,30}$/.test(c[0]) && typeof c[1] === 'string' && c[1].length > 0 && c[1].length <= 200
    && (c[2] === null || (typeof c[2] === 'object' && !Array.isArray(c[2]))) && typeof c[3] === 'number' && isFinite(c[3]);
}

// in fondo al registro, a pezzi di circa SINC.pezzo byte: [seq, raccolta, id, valore, quando, dispositivo]
function aggiungi(x, cambi, disp) {
  var ultimo = x.pezzi.length ? x.pezzi[x.pezzi.length - 1] : null, file = null, voci = [], byte = 0;
  if (ultimo && ultimo.byte < SINC.pezzo) {
    try { file = DriveApp.getFileById(ultimo.id); } catch (err) { throw perso(); }
    if (file.isTrashed()) throw perso();   // la cartella è finita nel cestino: si riparte
    voci = JSON.parse(file.getBlob().getDataAsString() || '[]') || []; byte = ultimo.byte;
  }
  var salva = function () {
    var testo = JSON.stringify(voci), a = voci[voci.length - 1][0];
    if (file) { file.setContent(testo); ultimo.a = a; ultimo.byte = testo.length; ultimo.t = Date.now(); return; }
    var f = cartelle(x).dati.createFile('modifiche-' + voci[0][0] + '.json', testo, 'application/json');
    x.pezzi.push({id: f.getId(), da: voci[0][0], a: a, byte: testo.length, t: Date.now()});
  };
  cambi.forEach(function (c) {
    var v = [x.seq + 1, c[0], c[1], c[2], c[3], disp], n = JSON.stringify(v).length + 1;
    if (voci.length && byte + n > SINC.pezzo) { salva(); file = null; ultimo = null; voci = []; byte = 0; }
    x.seq++; voci.push(v); byte += n;
  });
  if (voci.length) salva();
}
// le modifiche dopo «da», tranne quelle del dispositivo che chiede: al massimo SINC.risposta byte per volta
function dalRegistro(x, da, disp) {
  var out = [], byte = 0, fino = da;
  for (var i = 0; i < x.pezzi.length; i++) {
    if (x.pezzi[i].a <= da) continue;
    var voci = leggiJson(x.pezzi[i].id) || [];
    for (var j = 0; j < voci.length; j++) {
      var v = voci[j];
      if (v[0] <= da) continue;
      if (v[5] !== disp) {
        var n = JSON.stringify(v).length;
        if (out.length && byte + n > SINC.risposta) return {voci: out, fino: fino, altro: true};
        out.push(v); byte += n;
      }
      fino = v[0];
    }
  }
  return {voci: out, fino: x.seq, altro: false};
}

// manda le modifiche di un dispositivo e gli rende quelle degli altri
function sincro(p) {
  var disp = String(p.disp || '');
  if (!/^[A-Za-z0-9_-]{6,60}$/.test(disp)) return {ok: false, errore: 'dispositivo non valido'};
  var cambi = (Array.isArray(p.cambi) ? p.cambi : []).filter(modificaValida).slice(0, 5000);
  return conLock(function () {
    var x = indiceSinc(), primaVolta = !x.seq && !x.pezzi.length && !x.archivio;
    try { if (cambi.length) aggiungi(x, cambi, disp); }
    catch (err) { if (!err.perso) throw err; x = nuovoIndice(x); if (cambi.length) aggiungi(x, cambi, disp); }
    x.dispositivi[disp] = {nome: String(p.nome || '').slice(0, 40), visto: Date.now()};
    var tutti = Object.keys(x.dispositivi).sort(function (a, b) { return x.dispositivi[b].visto - x.dispositivi[a].visto; });
    tutti.slice(20).forEach(function (k) { delete x.dispositivi[k]; });   // restano i 20 visti più di recente
    var out = {ok: true, epoca: x.epoca, seq: x.seq, base: x.base, ora: Date.now(), presi: cambi.length, dispositivi: x.dispositivi, copia: x.copia || '', copiaT: x.copiaT || 0, spazio: spazio(false)};
    // un dispositivo rimasto a un'epoca vecchia riparte da capo (e rimanda tutto: lo decide l'app)
    var da = p.epoca === x.epoca ? Number(p.da) : 0;
    if (p.epoca && p.epoca !== x.epoca) out.nuovaEpoca = true;
    if (!(da >= 0)) da = 0;
    var primo = x.pezzi.length ? x.pezzi[0].da : x.seq + 1;
    if (da < x.seq && da + 1 < primo) { out.daCapo = true; out.fino = da; out.voci = []; }   // fermo da troppo: prima tutti i dati
    else {
      var r;
      try { r = dalRegistro(x, da, disp); }
      catch (err) { if (!err.perso) throw err; x = nuovoIndice(x); out.epoca = x.epoca; out.seq = 0; out.nuovaEpoca = true; r = {voci: [], fino: 0, altro: false}; }
      out.voci = r.voci; out.fino = r.fino; out.altro = r.altro;
    }
    scrivi('sincro', x);
    if (primaVolta) installa();   // la copia di ogni notte parte dal controllo ogni 15 minuti
    return out;
  });
}
// tutti i dati come erano a «base», a pagine: per un dispositivo nuovo o fermo da più di 30 giorni
function istantanea(p) {
  var x = indiceSinc();
  if (!x.archivio) return {ok: true, epoca: x.epoca, base: 0, pagina: 0, pagine: 0, voci: []};
  var a;
  try { a = leggiJson(x.archivio) || {voci: []}; } catch (err) { if (!err.perso) throw err; return {ok: true, epoca: x.epoca, base: 0, pagina: 0, pagine: 0, voci: [], perso: true}; }
  var pag = Math.max(0, Math.floor(Number(p.pagina) || 0)), n = SINC.pagina;
  return {ok: true, epoca: x.epoca, base: a.base, pagina: pag, pagine: Math.ceil(a.voci.length / n), voci: a.voci.slice(pag * n, (pag + 1) * n)};
}
function sincroStato() {
  var x = leggi('sincro');
  if (!x || !x.epoca) return {ok: true, epoca: '', seq: 0, base: 0, dispositivi: {}};
  var url = '';
  try { url = DriveApp.getFolderById(x.cartella).getUrl(); } catch (err) { url = ''; }
  return {ok: true, epoca: x.epoca, seq: x.seq, base: x.base, n: x.n, byte: x.byte, pezzi: x.pezzi.length, dispositivi: x.dispositivi,
    copia: x.copia || '', copiaT: x.copiaT || 0, copiaByte: x.copiaByte || 0, cartella: url, spazio: spazio(false), file: fileConto()};
}
function copiaOra() {
  conLock(function () { var x = indiceSinc(); notteFatta(x, true); scrivi('sincro', x); });
  return sincroStato();
}

/* --- di notte: tutti i dati in archivio.json, la copia del giorno, i pezzi vecchi del registro e le copie vecchie --- */
function notte() {
  conLock(function () { var x = leggi('sincro'); if (x && x.epoca && notteFatta(x, false)) scrivi('sincro', x); });
}
function notteFatta(x, subito) {
  var fuso = (leggi('notifiche') || {}).fuso || 'Europe/Rome', ora = new Date();
  var oggi = Utilities.formatDate(ora, fuso, 'yyyy-MM-dd'), hm = Utilities.formatDate(ora, fuso, 'HH:mm');
  if (!subito && (x.copia === oggi || hm < SINC.ora || !x.seq)) return false;
  var mappa;
  try { mappa = compatta(x); }
  catch (err) { if (!err.perso) throw err; var n = nuovoIndice(x); for (var k in n) x[k] = n[k]; return true; }   // i file non ci sono più: i dispositivi rimandano tutto
  copiaDelGiorno(x, oggi, mappa);
  pulisciCopie(x, fuso);
  pulisciFile(mappa);
  spazio(true);
  return true;
}
function compatta(x) {
  var mappa = {}, vivi = 0;
  if (x.archivio) ((leggiJson(x.archivio) || {}).voci || []).forEach(function (e) { mappa[e[0] + '\u0001' + e[1]] = e; });
  x.pezzi.forEach(function (p) {
    if (p.a <= x.base) return;
    (leggiJson(p.id) || []).forEach(function (v) {
      if (v[0] <= x.base) return;
      var k = v[1] + '\u0001' + v[2], e = mappa[k];
      if (!e || dopo(v[4], v[5], e[3], e[4])) mappa[k] = [v[1], v[2], v[3], v[4], v[5]];
    });
  });
  // dei cancellati resta il segno per più di un anno, perché un dispositivo fermo a lungo non li faccia ricomparire
  var limite = Date.now() - SINC.cancellatiGiorni * 864e5, voci = [];
  Object.keys(mappa).forEach(function (k) {
    var e = mappa[k];
    if (e[2] == null && e[3] < limite) { delete mappa[k]; return; }
    voci.push(e); if (e[2] != null) vivi++;
  });
  var testo = JSON.stringify({base: x.seq, t: Date.now(), voci: voci});
  var f = null;
  if (x.archivio) { try { f = DriveApp.getFileById(x.archivio); if (f.isTrashed()) f = null; } catch (err) { f = null; } }
  if (f) f.setContent(testo); else x.archivio = cartelle(x).dati.createFile('archivio.json', testo, 'application/json').getId();
  x.base = x.seq; x.n = vivi; x.byte = testo.length;
  // i pezzi del registro già dentro archivio.json, più vecchi di 30 giorni, vanno nel cestino
  var vecchio = Date.now() - SINC.registroGiorni * 864e5;
  x.pezzi = x.pezzi.filter(function (p) {
    if (p.a > x.base || p.t >= vecchio) return true;
    try { DriveApp.getFileById(p.id).setTrashed(true); } catch (err) { /* già via */ }
    return false;
  });
  return mappa;
}
// la copia nel formato del backup dell'app: {app, versione, esportato, dati: {raccolta: [elementi con id]}}
function copiaDelGiorno(x, oggi, mappa) {
  var dati = {};
  Object.keys(mappa).forEach(function (k) {
    var e = mappa[k];
    if (e[2] == null) return;
    var v = {}; for (var c in e[2]) v[c] = e[2][c]; v.id = e[1];
    (dati[e[0]] = dati[e[0]] || []).push(v);
  });
  var nome = 'Hestia ' + oggi + '.json', testo = JSON.stringify({app: 'barista-flow', versione: 1, esportato: new Date().toISOString(), copia: 'notte', dati: dati});   // senza spazi: occupa meno nel Drive
  var cartella = cartelle(x).copie, gia = cartella.getFilesByName(nome), f = null;
  while (!f && gia.hasNext()) { var g = gia.next(); if (!g.isTrashed()) f = g; }
  if (f) f.setContent(testo); else cartella.createFile(nome, testo, 'application/json');
  x.copia = oggi; x.copiaT = Date.now(); x.copiaByte = testo.length;
}
// restano le copie degli ultimi 30 giorni e, per un anno, la prima di ogni mese
function pulisciCopie(x, fuso) {
  var it = cartelle(x).copie.getFiles(), file = [];
  while (it.hasNext()) {
    var f = it.next(), m = /^(?:Hestia|Barista Flow) (\d{4}-\d{2}-\d{2})\.json$/.exec(f.getName());   // anche le copie col nome di prima
    if (m && !f.isTrashed()) file.push({f: f, d: m[1]});
  }
  file.sort(function (a, b) { return a.d < b.d ? -1 : a.d > b.d ? 1 : 0; });
  var primo = {};
  file.forEach(function (c) { var mese = c.d.slice(0, 7); if (!primo[mese]) primo[mese] = c.d; });
  var giorni = Utilities.formatDate(new Date(Date.now() - SINC.copieGiorni * 864e5), fuso, 'yyyy-MM-dd');
  var mesi = Utilities.formatDate(new Date(Date.now() - SINC.copieMesi * 31 * 864e5), fuso, 'yyyy-MM-dd').slice(0, 7);
  file.forEach(function (c) {
    if (c.d > giorni) return;
    if (primo[c.d.slice(0, 7)] === c.d && c.d.slice(0, 7) > mesi) return;
    c.f.setTrashed(true);
  });
}

/* ---------- foto e PDF dei documenti HACCP ----------
   Un dispositivo carica il file (file-su), gli altri lo scaricano quando lo aprono (file-giu) e lo tengono se vogliono.
   Nel Drive stanno nella cartella «Hestia/File», con il nome che hanno nell'app e il loro codice nella descrizione;
   nelle proprietà dello script la mappa codice → [file nel Drive, byte, quando]. Tetti: un file al massimo FILE.uno, tutti
   insieme al massimo FILE.max; e se lo spazio di Google (posta, Drive e Foto insieme) supera FILE.soglia del totale non se
   ne caricano altri, perché quando è pieno Gmail non riceve più le mail, cioè le fatture. Di notte quelli che nessun
   documento usa più vanno nel cestino (dopo un giorno). */
var FILE = {uno: 10 * 1024 * 1024, max: 2 * 1024 * 1024 * 1024, soglia: 0.9};

function cartellaFile() {
  var x = indiceSinc(), radice = cartellaApp(x.cartella), prima = x.cartella;
  x.cartella = radice.getId();
  var c = cartellaIn(x.cartFile, 'File', radice);
  if (x.cartFile !== c.getId() || prima !== x.cartella) { x.cartFile = c.getId(); scrivi('sincro', x); }
  return c;
}
function fileConto() {
  var m = leggi('file') || {}, n = 0, byte = 0;
  Object.keys(m).forEach(function (k) { n++; byte += Number(m[k][1]) || 0; });
  return {n: n, byte: byte};
}
function fileSu(p) {
  var id = String(p.id || ''), tipo = String(p.tipo || ''), nome = String(p.nome || '').replace(/[\u0000-\u001f\/\\]/g, ' ').trim().slice(0, 120) || id;
  if (!/^[A-Za-z0-9_-]{1,80}$/.test(id)) return {ok: false, errore: 'file non valido'};
  if (!/^(image\/(jpeg|png|webp)|application\/pdf)$/.test(tipo)) return {ok: false, errore: 'tipo di file non ammesso'};
  var m = leggi('file') || {};
  if (m[id]) return {ok: true, id: id, byte: m[id][1], gia: true};   // già caricato (per esempio da una prova di prima)
  var b;
  try { b = Utilities.base64Decode(String(p.b64 || '')); } catch (err) { return {ok: false, errore: 'file non valido'}; }
  if (!b.length) return {ok: false, errore: 'file vuoto'};
  if (b.length > FILE.uno) return {ok: false, errore: 'file troppo grande', max: FILE.uno};
  var conto = fileConto();
  if (conto.byte + b.length > FILE.max) return {ok: false, errore: 'spazio', motivo: 'file', file: conto, spazio: spazio(false)};
  var sp = spazio(true);
  if (sp && sp.limite > 0 && sp.usato + b.length > sp.limite * FILE.soglia) return {ok: false, errore: 'spazio', motivo: 'google', file: conto, spazio: sp};
  var f = cartellaFile().createFile(Utilities.newBlob(b, tipo, nome));
  f.setDescription(id);
  m = leggi('file') || {}; m[id] = [f.getId(), b.length, Date.now()]; scrivi('file', m);
  if (sp) { sp.usato += b.length; scrivi('spazio', sp); }
  return {ok: true, id: id, byte: b.length};
}
// il file nel Drive: il file, null se di sicuro non c'è più (nel cestino, o cancellato mentre il Drive risponde),
// undefined se il Drive adesso non risponde (allora non si tocca niente)
function fileNelDrive(idDrive) {
  try { var f = DriveApp.getFileById(idDrive); return f.isTrashed() ? null : f; }
  catch (err) { try { DriveApp.getRootFolder().getId(); return null; } catch (e2) { return undefined; } }
}
function fileGiu(p) {
  var id = String(p.id || ''), m = leggi('file') || {}, e = m[id], f = e ? fileNelDrive(e[0]) : null;
  if (f === undefined) return {ok: false, errore: 'drive'};   // si riprova
  if (!f) {
    if (e) conLock(function () { var mm = leggi('file') || {}; delete mm[id]; scrivi('file', mm); });   // sparito dal Drive: chi ce l'ha lo ricarica
    return {ok: false, errore: 'file non trovato'};
  }
  var bl = f.getBlob();
  return {ok: true, id: id, nome: f.getName(), tipo: bl.getContentType(), b64: Utilities.base64Encode(bl.getBytes())};
}
function fileQuali(p) {
  var ids = (Array.isArray(p.ids) ? p.ids : []).slice(0, 2000).map(String), m = leggi('file') || {}, incerto = false, spariti = [];
  // «controlla» (prima di togliere i file da un dispositivo): non basta la mappa, si guarda nel Drive file per file
  if (p.controlla) ids.forEach(function (id) {
    if (!m[id] || incerto) return;
    var f = fileNelDrive(m[id][0]);
    if (f === undefined) incerto = true; else if (!f) spariti.push(id);
  });
  if (spariti.length) m = conLock(function () { var mm = leggi('file') || {}; spariti.forEach(function (id) { delete mm[id]; }); scrivi('file', mm); return mm; });
  return {ok: true, ci: ids.filter(function (id) { return !!m[id]; }), incerto: incerto, file: fileConto(), spazio: spazio(false)};
}
// di notte: nel cestino i file che nessun documento usa più (caricati da più di un giorno)
function pulisciFile(mappa) {
  var m = leggi('file'); if (!m) return;
  var usati = {}, cambiato = false, prima = Date.now() - 864e5;
  Object.keys(mappa).forEach(function (k) {
    var e = mappa[k];
    if (e[0] !== 'dochaccp' || !e[2] || !Array.isArray(e[2].file)) return;
    e[2].file.forEach(function (f) { if (f && f.id) usati[f.id] = true; });
  });
  Object.keys(m).forEach(function (id) {
    if (usati[id] || m[id][2] > prima) return;
    try { DriveApp.getFileById(m[id][0]).setTrashed(true); } catch (err) { /* già via */ }
    delete m[id]; cambiato = true;
  });
  if (cambiato) scrivi('file', m);
}
// lo spazio di Google: dall'API del Drive tutto l'account (posta, Drive e Foto); se non risponde, almeno il Drive.
// Si rilegge al massimo una volta l'ora (ogni dieci minuti prima di caricare un file).
function spazio(fresco) {
  var c = leggi('spazio');
  if (c && Date.now() - c.t < (fresco ? 6e5 : 36e5)) return c;
  var s = null;
  try {
    var r = UrlFetchApp.fetch('https://www.googleapis.com/drive/v3/about?fields=storageQuota', {headers: {Authorization: 'Bearer ' + ScriptApp.getOAuthToken()}, muteHttpExceptions: true});
    if (r.getResponseCode() === 200) {
      var q = (JSON.parse(r.getContentText()) || {}).storageQuota || {};
      if (q.usage != null) s = {usato: Number(q.usage) || 0, limite: Number(q.limit) || 0, drive: Number(q.usageInDrive) || 0, tutto: true};
    }
  } catch (err) { s = null; }
  if (!s) { try { s = {usato: Number(DriveApp.getStorageUsed()) || 0, limite: Number(DriveApp.getStorageLimit()) || 0, tutto: false}; } catch (err) { s = null; } }
  if (!s) return c || null;
  s.t = Date.now();
  scrivi('spazio', s);
  return s;
}

/* ---------- archivio dello script ---------- */
function conLock(fn) {
  var l = LockService.getScriptLock(); l.waitLock(20000);
  try { return fn(); } finally { l.releaseLock(); }
}
// le proprietà dello script tengono al massimo 9 kB per voce: i valori lunghi si spezzano
function leggi(nome) {
  var P = PropertiesService.getScriptProperties(), n = Number(P.getProperty(nome + '#') || 0), s = '';
  if (!n) s = P.getProperty(nome) || '';
  for (var i = 0; i < n; i++) s += P.getProperty(nome + '#' + i) || '';
  try { return s ? JSON.parse(s) : null; } catch (err) { return null; }
}
function scrivi(nome, val) {
  var P = PropertiesService.getScriptProperties(), s = JSON.stringify(val), old = Number(P.getProperty(nome + '#') || 0);
  for (var i = 0; i < old; i++) P.deleteProperty(nome + '#' + i);
  P.deleteProperty(nome + '#'); P.deleteProperty(nome);
  if (s.length <= 3000) { P.setProperty(nome, s); return; }
  var parti = Math.ceil(s.length / 3000);
  for (var j = 0; j < parti; j++) P.setProperty(nome + '#' + j, s.slice(j * 3000, (j + 1) * 3000));
  P.setProperty(nome + '#', String(parti));
}

/* ---------- byte e codifiche ---------- */
function u8(a) { var o = []; for (var i = 0; i < a.length; i++) o.push(a[i] & 255); return o; }   // byte di Google (con segno) → 0-255
function s8(a) { return a.map(function (b) { return b > 127 ? b - 256 : b; }); }
function cat() { var o = []; for (var i = 0; i < arguments.length; i++) o = o.concat(arguments[i]); return o; }
function zeri(n, v) { var o = []; for (var i = 0; i < n; i++) o.push(v || 0); return o; }
function utf8(s) { var b = unescape(encodeURIComponent(s)), o = []; for (var i = 0; i < b.length; i++) o.push(b.charCodeAt(i)); return o; }
function b64u(bytes) { return Utilities.base64EncodeWebSafe(s8(bytes)).replace(/=+$/, ''); }
function deb64u(s) { s = String(s).replace(/-/g, '+').replace(/_/g, '/'); while (s.length % 4) s += '='; try { return u8(Utilities.base64Decode(s)); } catch (err) { return []; } }
function sha256(b) { return u8(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, s8(b))); }
function hmac(key, data) { return u8(Utilities.computeHmacSha256Signature(s8(data), s8(key))); }
function hkdf(sale, ikm, info, len) { return hmac(hmac(sale, ikm), cat(info, [1])).slice(0, len); }
// i numeri grandi (BigInt) senza i letterali 0n, 1n…: l'editor di Google non li accetta (Unexpected token ILLEGAL)
var B0 = BigInt(0), B1 = BigInt(1), B2 = BigInt(2), B3 = BigInt(3), B8 = BigInt(8), B255 = BigInt(255);
function bi(b) { var x = B0; for (var i = 0; i < b.length; i++) x = (x << B8) | BigInt(b[i]); return x; }
function by(x, len) { var o = zeri(len); for (var i = len - 1; i >= 0; i--) { o[i] = Number(x & B255); x >>= B8; } return o; }
function casuali(n) {   // UUID casuali di Google passati per SHA-256
  var o = [];
  while (o.length < n) o = o.concat(sha256(utf8(Utilities.getUuid() + Utilities.getUuid() + Date.now() + Math.random())));
  return o.slice(0, n);
}

/* ---------- curva P-256 ed ECDSA ---------- */
var EC = {
  p: BigInt('0xffffffff00000001000000000000000000000000ffffffffffffffffffffffff'),
  n: BigInt('0xffffffff00000000ffffffffffffffffbce6faada7179e84f3b9cac2fc632551'),
  b: BigInt('0x5ac635d8aa3a93e7b3ebbd55769886bc651d06b0cc53b0f63bce3c3e27d2604b'),
  G: [BigInt('0x6b17d1f2e12c4247f8bce6e563a440f277037d812deb33a0f4a13945d898c296'), BigInt('0x4fe342e2fe1a7f9b8ee7eb4a7c0f9e162bce33576b315ececbb6406837bf51f5')]
};
function mod(a, m) { var r = a % m; return r < B0 ? r + m : r; }
function inv(a, m) {   // inverso modulare, Euclide esteso
  var r0 = mod(a, m), r1 = m, s0 = B1, s1 = B0, q, t;
  while (r1) { q = r0 / r1; t = r0 - q * r1; r0 = r1; r1 = t; t = s0 - q * s1; s0 = s1; s1 = t; }
  return mod(s0, m);
}
function ecAdd(P, Q) {   // punti in coordinate affini; null è il punto all'infinito
  if (!P) return Q; if (!Q) return P;
  var p = EC.p, l;
  if (P[0] === Q[0]) {
    if (mod(P[1] + Q[1], p) === B0) return null;
    l = mod(B3 * P[0] * P[0] - B3, p) * inv(B2 * P[1], p) % p;
  } else l = mod(Q[1] - P[1], p) * inv(Q[0] - P[0], p) % p;
  var x = mod(l * l - P[0] - Q[0], p);
  return [x, mod(l * (P[0] - x) - P[1], p)];
}
function ecMul(k, P) { var R = null, A = P; while (k > B0) { if (k & B1) R = ecAdd(R, A); A = ecAdd(A, A); k >>= B1; } return R; }
function puntoBytes(Q) { return cat([4], by(Q[0], 32), by(Q[1], 32)); }
function puntoDa(b) {
  if (b.length !== 65 || b[0] !== 4) throw new Error('chiave del dispositivo non valida');
  var x = bi(b.slice(1, 33)), y = bi(b.slice(33)), p = EC.p;
  if (mod(y * y - (x * x * x - B3 * x + EC.b), p) !== B0) throw new Error('chiave del dispositivo non valida');
  return [x, y];
}
function scalareCasuale() { return mod(bi(casuali(32)), EC.n - B1) + B1; }
// RFC 6979: il numero segreto di ogni firma si ricava dalla chiave e dal messaggio, senza bisogno di caso
function kFirma(d, h1) {
  var x = by(d, 32), h = by(mod(bi(h1), EC.n), 32), V = zeri(32, 1), K = zeri(32, 0);
  K = hmac(K, cat(V, [0], x, h)); V = hmac(K, V);
  K = hmac(K, cat(V, [1], x, h)); V = hmac(K, V);
  for (var i = 0; i < 100; i++) {
    V = hmac(K, V);
    var k = bi(V);
    if (k > B0 && k < EC.n) return k;
    K = hmac(K, cat(V, [0])); V = hmac(K, V);
  }
  throw new Error('firma non riuscita');
}
function firmaES256(msg, d) {
  var h = sha256(msg), e = bi(h), k = kFirma(d, h), r = mod(ecMul(k, EC.G)[0], EC.n);
  var s = mod(inv(k, EC.n) * mod(e + r * d, EC.n), EC.n);
  return cat(by(r, 32), by(s, 32));
}

/* ---------- AES-128-GCM ---------- */
var SBOX = (function () {
  var s = zeri(256), p = 1, q = 1, r = function (x, k) { return ((x << k) | (x >> (8 - k))) & 255; };
  do {
    p = (p ^ (p << 1) ^ (p & 0x80 ? 0x1b : 0)) & 255;
    q = (q ^ (q << 1)) & 255; q = (q ^ (q << 2)) & 255; q = (q ^ (q << 4)) & 255; if (q & 0x80) q ^= 0x09;
    s[p] = q ^ r(q, 1) ^ r(q, 2) ^ r(q, 3) ^ r(q, 4) ^ 0x63;
  } while (p !== 1);
  s[0] = 0x63;
  return s;
})();
function xt(a) { return ((a << 1) ^ (a & 0x80 ? 0x1b : 0)) & 255; }
function aesChiavi(key) {
  var w = key.slice(), rc = 1;
  for (var i = 16; i < 176; i += 4) {
    var t = w.slice(i - 4, i);
    if (i % 16 === 0) { t = [SBOX[t[1]] ^ rc, SBOX[t[2]], SBOX[t[3]], SBOX[t[0]]]; rc = xt(rc); }
    for (var j = 0; j < 4; j++) w.push(w[i - 16 + j] ^ t[j]);
  }
  return w;
}
function aesBlocco(w, input) {
  var s = input.map(function (b, i) { return b ^ w[i]; });
  for (var r = 1; r <= 10; r++) {
    s = s.map(function (b) { return SBOX[b]; });
    s = [s[0], s[5], s[10], s[15], s[4], s[9], s[14], s[3], s[8], s[13], s[2], s[7], s[12], s[1], s[6], s[11]];
    if (r < 10) {
      var m = [];
      for (var c = 0; c < 4; c++) {
        var a0 = s[4 * c], a1 = s[4 * c + 1], a2 = s[4 * c + 2], a3 = s[4 * c + 3], t = a0 ^ a1 ^ a2 ^ a3;
        m.push(a0 ^ t ^ xt(a0 ^ a1), a1 ^ t ^ xt(a1 ^ a2), a2 ^ t ^ xt(a2 ^ a3), a3 ^ t ^ xt(a3 ^ a0));
      }
      s = m;
    }
    for (var i = 0; i < 16; i++) s[i] ^= w[16 * r + i];
  }
  return s;
}
function gcm(key, iv, testo) {   // senza dati aggiuntivi: testo cifrato seguito dall'etichetta di 16 byte
  var w = aesChiavi(key), H = bi(aesBlocco(w, zeri(16))), R = BigInt('0xe1') << BigInt(120), out = [], ctr = 2;
  var mul = function (X, Y) { var Z = B0, V = Y; for (var i = 127; i >= 0; i--) { if ((X >> BigInt(i)) & B1) Z ^= V; V = (V & B1) ? (V >> B1) ^ R : V >> B1; } return Z; };
  for (var o = 0; o < testo.length; o += 16) {
    var ks = aesBlocco(w, cat(iv, by(BigInt(ctr++), 4))), blk = testo.slice(o, o + 16);
    for (var i = 0; i < blk.length; i++) out.push(blk[i] ^ ks[i]);
  }
  var Y = B0;
  for (var j = 0; j < out.length; j += 16) { var b = out.slice(j, j + 16); while (b.length < 16) b.push(0); Y = mul(Y ^ bi(b), H); }
  Y = mul(Y ^ BigInt(out.length * 8), H);
  return out.concat(by(bi(aesBlocco(w, cat(iv, [0, 0, 0, 1]))) ^ Y, 16));
}
