// Ambiente Google finto per eseguire lo script di Hestia fuori da Google:
// Gmail, Drive, proprietà dello script, lucchetto, attivatori, UrlFetchApp e Utilities (con la crittografia di Node).
const vm = require('vm'), crypto = require('crypto');

const signed = b => [...b].map(x => (x > 127 ? x - 256 : x));
const buf = a => Buffer.from([...a].map(x => x & 255));
const b64u = b => Buffer.from(b).toString('base64url');
const unb64u = s => Buffer.from(String(s), 'base64url');
const att = (name, data) => { const b = Buffer.isBuffer(data) ? data : Buffer.from(String(data)); return {getName: () => name, getSize: () => b.length, getBytes: () => signed(b)}; };
const msg = (id, t, atts, subj, from) => ({getId: () => id, getDate: () => new Date(t), getFrom: () => from || 'Fatture <noreply@servizio.example>', getSubject: () => subj || 'Copia fattura ' + id, getAttachments: () => atts});

// un Google Drive in memoria: cartelle, file di testo o binari (foto e PDF), cestino, e se serve un limite di spazio (o.limite, in byte);
// con d.rotto il Drive non risponde
function driveFinto(o = {}) {
  const d = {cartelle: new Map(), file: new Map(), n: 0, scritture: 0, letture: 0, limite: o.limite || Infinity};
  const peso = f => f.bytes ? f.bytes.length : Buffer.byteLength(f.testo);
  const usato = () => [...d.file.values()].reduce((t, f) => t + peso(f), 0);   // anche il cestino occupa spazio, come su Google
  const spazio = extra => { if (usato() + extra > d.limite) throw new Error('Spazio di archiviazione esaurito.'); };
  const iter = xs => { let i = 0; return {hasNext: () => i < xs.length, next: () => xs[i++]}; };
  const file = f => ({
    getId: () => f.id, getName: () => f.nome, getSize: () => peso(f), isTrashed: () => f.trashed, setTrashed: b => { f.trashed = !!b; return file(f); },
    getDescription: () => f.descrizione || '', setDescription: x => { f.descrizione = String(x); return file(f); },
    getBlob: () => ({getDataAsString: () => { d.letture++; return f.bytes ? f.bytes.toString('utf8') : f.testo; }, getBytes: () => { d.letture++; return signed(f.bytes || Buffer.from(f.testo)); }, getContentType: () => f.mime || 'application/octet-stream', getName: () => f.nome}),
    setContent: t => { spazio(Buffer.byteLength(String(t)) - Buffer.byteLength(f.testo)); f.testo = String(t); d.scritture++; return file(f); },
    getUrl: () => 'https://drive.google.com/file/d/' + f.id
  });
  const cartella = c => ({
    getId: () => c.id, getName: () => c.nome, setName: n => { c.nome = String(n); return cartella(c); }, isTrashed: () => c.trashed, setTrashed: b => { c.trashed = !!b; return cartella(c); },
    getUrl: () => 'https://drive.google.com/drive/folders/' + c.id,
    createFolder: nome => nuovaCartella(nome, c.id),
    createFile: (nome, testo, mime) => {
      if (nome && typeof nome === 'object' && nome._bytes) { const bl = nome; spazio(bl._bytes.length); const f = {id: 'f' + (++d.n), nome: bl._nome || 'file', testo: '', bytes: Buffer.from(bl._bytes), mime: bl._tipo, padre: c.id, trashed: false}; d.file.set(f.id, f); d.scritture++; return file(f); }
      spazio(Buffer.byteLength(String(testo))); const f = {id: 'f' + (++d.n), nome, testo: String(testo), mime, padre: c.id, trashed: false}; d.file.set(f.id, f); d.scritture++; return file(f); },
    getFiles: () => iter([...d.file.values()].filter(f => f.padre === c.id).map(file)),
    getFilesByName: nome => iter([...d.file.values()].filter(f => f.padre === c.id && f.nome === nome).map(file))
  });
  const nuovaCartella = (nome, padre) => { const c = {id: 'c' + (++d.n), nome, padre, trashed: false}; d.cartelle.set(c.id, c); return cartella(c); };
  const radice = {id: 'radice', nome: 'Il mio Drive', padre: null, trashed: false}; d.cartelle.set('radice', radice);
  d.app = {
    getStorageUsed: () => usato(), getStorageLimit: () => (isFinite(d.limite) ? d.limite : 15 * 1024 ** 3),   // solo il Drive, come Google
    getRootFolder: () => { if (d.rotto) throw new Error('Service error: Drive'); return cartella(radice); },
    createFolder: nome => nuovaCartella(nome, 'radice'),
    getFolderById: id => { const c = d.cartelle.get(id); if (!c) throw new Error('No item with the given ID could be found.'); return cartella(c); },
    getFileById: id => { if (d.rotto) throw new Error('Service error: Drive'); const f = d.file.get(id); if (!f) throw new Error('No item with the given ID could be found.'); return file(f); }
  };
  // per le prove: il contenuto dei file, cercati per nome (e cartella)
  d.trova = (nome, nomeCartella) => [...d.file.values()].filter(f => !f.trashed && (nome instanceof RegExp ? nome.test(f.nome) : f.nome === nome) && (!nomeCartella || d.cartelle.get(f.padre)?.nome === nomeCartella));
  d.usato = usato;
  return d;
}

function crea(src, o = {}) {
  const now = o.now || (() => Date.now()), mails = o.mails || (() => []);
  const props = o.props || new Map(), triggers = o.triggers || [], fetches = [], codes = o.codes || {}, drive = o.drive || driveFinto();
  const s = {
    Date: class extends Date { constructor(...a) { if (a.length) super(...a); else super(now()); } static now() { return now(); } },
    queries: [],
    GmailApp: {
      search: q => { s.queries.push(q); const m = mails(); return [{getMessages: () => m.slice(0, 2)}, {getMessages: () => m.slice(2)}]; },
      getMessageById: id => mails().find(m => m.getId() === id) || null
    },
    // chi apre la pagina: con «Esegui come: Io» Google lo dice solo quando è il proprietario (o.attivo); vuoto per tutti gli altri
    Session: {getEffectiveUser: () => ({getEmail: () => o.email || 'fatture.bar@gmail.com'}),
      getActiveUser: () => ({getEmail: () => (typeof o.attivo === 'function' ? o.attivo() : o.attivo) || ''})},
    Utilities: {
      DigestAlgorithm: {SHA_256: 'sha256'},
      computeDigest: (alg, b) => signed(crypto.createHash('sha256').update(buf(b)).digest()),
      computeHmacSha256Signature: (v, k) => signed(crypto.createHmac('sha256', buf(k)).update(buf(v)).digest()),
      base64Encode: b => buf(b).toString('base64'),
      base64EncodeWebSafe: b => buf(b).toString('base64').replace(/\+/g, '-').replace(/\//g, '_'),
      base64Decode: str => { if (/[^A-Za-z0-9+/=]/.test(str)) throw new Error('base64'); return signed(Buffer.from(str, 'base64')); },
      getUuid: () => crypto.randomUUID(),
      newBlob: (bytes, tipo, nome) => ({_bytes: buf(bytes), _tipo: tipo, _nome: nome, getBytes: () => signed(buf(bytes)), getContentType: () => tipo, getName: () => nome}),
      formatDate: (d, tz, f) => {
        const p = Object.fromEntries(new Intl.DateTimeFormat('en-GB', {timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23'}).formatToParts(d).map(x => [x.type, x.value]));
        return f === 'yyyy-MM-dd' ? `${p.year}-${p.month}-${p.day}` : `${p.hour}:${p.minute}`;
      }
    },
    PropertiesService: {getScriptProperties: () => ({
      getProperty: k => (props.has(k) ? props.get(k) : null),
      setProperty: (k, v) => { if (Buffer.byteLength(String(v)) > 9 * 1024) throw new Error('valore troppo lungo: ' + k); props.set(k, String(v)); },
      deleteProperty: k => { props.delete(k); }
    })},
    LockService: {getScriptLock: () => ({waitLock() {}, releaseLock() {}})},
    ScriptApp: {
      getOAuthToken: () => 'token-finto',
      getProjectTriggers: () => triggers.map(f => ({getHandlerFunction: () => f.fn, _t: f})),
      deleteTrigger: t => { const i = triggers.indexOf(t && t._t); if (i >= 0) triggers.splice(i, 1); },
      newTrigger: fn => ({timeBased: () => ({
        everyMinutes: m => ({create: () => triggers.push({fn, m})}),
        everyDays: d => ({atHour: h => ({inTimezone: tz => ({create: () => triggers.push({fn, d, h, tz})})})})
      })})
    },
    MailApp: {sendEmail: m => { s.inviate.push(m); }},
    DriveApp: drive.app, drive,
    inviate: [],
    // l'API del Drive per lo spazio di tutto l'account (s.quota: null = non risponde); il resto sono le notifiche push
    UrlFetchApp: {fetch: (url, opt) => {
      if (/^https:\/\/www\.googleapis\.com\/drive\/v3\/about/.test(url)) { s.aboutChiesto = (s.aboutChiesto || 0) + 1; const q = s.quota; return {getResponseCode: () => (q ? 200 : 403), getContentText: () => JSON.stringify(q ? {storageQuota: q} : {error: {message: 'Drive API non attiva'}})}; }
      // le pagine che la prova serve (s.servi: indirizzo senza ?… → {testo, code}, oppure un Error: la rete non va)
      const base = String(url).split('?')[0];
      if (s.servi && Object.prototype.hasOwnProperty.call(s.servi, base)) {
        const x = s.servi[base]; s.serviti = (s.serviti || 0) + 1;
        if (x instanceof Error || (x && x.errore)) throw new Error(x.message || x.errore);
        return {getResponseCode: () => x.code || 200, getContentText: () => String(x.testo == null ? '' : x.testo)};
      }
      fetches.push({url, o: opt}); return {getResponseCode: () => codes[url] || 201};
    }},
    // la cache di Google: al massimo 100 KB per valore, come quella vera
    CacheService: {getScriptCache: () => ({
      get: k => (s.cache.has(k) ? s.cache.get(k) : null),
      getAll: ks => Object.fromEntries(ks.filter(k => s.cache.has(k)).map(k => [k, s.cache.get(k)])),
      put: (k, v) => { if (Buffer.byteLength(String(v)) > 102400) throw new Error('Argument too large: value'); s.cache.set(k, String(v)); },
      putAll: o => { for (const k of Object.keys(o)) if (Buffer.byteLength(String(o[k])) > 102400) throw new Error('Argument too large: value'); for (const k of Object.keys(o)) s.cache.set(k, String(o[k])); },
      remove: k => { s.cache.delete(k); }})},
    cache: new Map(),
    ContentService: {MimeType: {JSON: 'json'}, createTextOutput: t => ({t, mime: '', setMimeType(m) { this.mime = m; return this; }})},
    HtmlService: {createHtmlOutput: html => ({html: String(html), title: '', metas: {}, w: 0, h: 0,
      setTitle(x) { this.title = x; return this; }, addMetaTag(n, c) { this.metas[n] = c; return this; },
      setWidth(x) { this.w = x; return this; }, setHeight(x) { this.h = x; return this; }, getContent() { return this.html; }})},
    Logger: {lines: [], log(x) { this.lines.push(String(x)); }},
    props, triggers, fetches, codes, quota: o.quota === undefined ? {limit: String(15 * 1024 ** 3), usage: '1200000000', usageInDrive: '300000000'} : o.quota
  };
  if (o.SpreadsheetApp) s.SpreadsheetApp = o.SpreadsheetApp;   // il foglio del ponte di Claude
  if (o.UrlFetchApp) s.UrlFetchApp = o.UrlFetchApp;            // risposte su misura (per esempio l'API di Claude)
  vm.createContext(s);
  vm.runInContext(src, s);
  return s;
}

// il telefono: la sua coppia di chiavi e il segreto di autenticazione, come nell'iscrizione alle notifiche
function nuovoTelefono(ep) {
  const ecdh = crypto.createECDH('prime256v1'); ecdh.generateKeys();
  const auth = crypto.randomBytes(16);
  return {ecdh, auth, sub: {endpoint: ep, keys: {p256dh: b64u(ecdh.getPublicKey()), auth: b64u(auth)}}};
}
// decifra come un telefono (RFC 8291) con la crittografia di Node
function decifra(body, tel) {
  const salt = body.subarray(0, 16), idlen = body[20], as = body.subarray(21, 21 + idlen), ct = body.subarray(21 + idlen);
  const ecdh = tel.ecdh.computeSecret(as), ua = tel.ecdh.getPublicKey();
  const ikm = Buffer.from(crypto.hkdfSync('sha256', ecdh, tel.auth, Buffer.concat([Buffer.from('WebPush: info\0'), ua, as]), 32));
  const cek = Buffer.from(crypto.hkdfSync('sha256', ikm, salt, Buffer.from('Content-Encoding: aes128gcm\0'), 16));
  const nonce = Buffer.from(crypto.hkdfSync('sha256', ikm, salt, Buffer.from('Content-Encoding: nonce\0'), 12));
  const d = crypto.createDecipheriv('aes-128-gcm', cek, nonce); d.setAuthTag(ct.subarray(ct.length - 16));
  const pt = Buffer.concat([d.update(ct.subarray(0, ct.length - 16)), d.final()]);
  if (pt[pt.length - 1] !== 2) throw new Error('delimitatore mancante');
  return JSON.parse(pt.subarray(0, pt.length - 1).toString('utf8'));
}
// verifica la firma VAPID con la crittografia di Node
function verificaJwt(jwt, pubB64) {
  const [h, p, sg] = jwt.split('.'), pub = unb64u(pubB64);
  const key = crypto.createPublicKey({key: {kty: 'EC', crv: 'P-256', x: b64u(pub.subarray(1, 33)), y: b64u(pub.subarray(33))}, format: 'jwk'});
  const ok = crypto.verify('sha256', Buffer.from(h + '.' + p), {key, dsaEncoding: 'ieee-p1363'}, unb64u(sg));
  return {ok, head: JSON.parse(unb64u(h)), claims: JSON.parse(unb64u(p))};
}

// un foglio di calcolo in memoria (il foglio del ponte di Claude): come Google, setValues vuole le dimensioni giuste
function foglioFinto(ui) {
  const sheets = {};
  const mk = name => {
    const rows = [];
    const sh = {
      rows, frozen: 0,
      getDataRange: () => ({getValues: () => rows.map(r => r.slice())}),
      getLastRow: () => rows.length,
      appendRow: r => { rows.push(r.slice()); },
      getRange: (r, c, nr = 1, nc = 1) => ({
        setValues: vs => {
          if (vs.length !== nr || vs.some(x => x.length !== nc)) throw new Error(`setValues: servono ${nr}×${nc} valori`);
          for (let i = 0; i < nr; i++) { rows[r - 1 + i] = rows[r - 1 + i] || []; for (let j = 0; j < nc; j++) rows[r - 1 + i][c - 1 + j] = vs[i][j]; }
        },
        getValues: () => Array.from({length: nr}, (_, i) => Array.from({length: nc}, (_, j) => { const v = (rows[r - 1 + i] || [])[c - 1 + j]; return v === undefined ? '' : v; })),
        setFontWeight() { return this; }
      }),
      setFrozenRows: n => { sh.frozen = n; },
      deleteRow: r => { if (r < 2 || r > rows.length) throw new Error('deleteRow: riga ' + r); rows.splice(r - 1, 1); }
    };
    sheets[name] = sh; return sh;
  };
  return {sheets, app: {getActiveSpreadsheet: () => ({getSheetByName: n => sheets[n] || null, insertSheet: n => mk(n), getSpreadsheetTimeZone: () => 'Europe/Rome'}),
    getUi: () => { if (ui) return ui; throw new Error('niente interfaccia nelle prove'); }}};
}

module.exports = {crea, driveFinto, foglioFinto, nuovoTelefono, decifra, verificaJwt, att, msg, signed, buf, b64u, unb64u};
