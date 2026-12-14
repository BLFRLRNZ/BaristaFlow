/* ---------- costanti ---------- */
const COLS = ['fornitori', 'articoli', 'documenti', 'ricette', 'produzioni', 'movimenti', 'impostazioni', 'haccp', 'incassi', 'spese', 'dochaccp'];   // haccp: un giorno del registro di autocontrollo; incassi e spese: la Prima nota; dochaccp: attestati, analisi e gli altri documenti HACCP
const ALG = [['glutine', 'Glutine'], ['crostacei', 'Crostacei'], ['uova', 'Uova'], ['pesce', 'Pesce'], ['arachidi', 'Arachidi'], ['soia', 'Soia'], ['latte', 'Latte'], ['frutta_guscio', 'Frutta a guscio'], ['sedano', 'Sedano'], ['senape', 'Senape'], ['sesamo', 'Sesamo'], ['solfiti', 'Solfiti'], ['lupini', 'Lupini'], ['molluschi', 'Molluschi']];
const ALGN = Object.fromEntries(ALG);
const CAT = {materia: 'Materia prima', rivendita: 'Rivendita', imballaggio: 'Imballaggio'};
const CONS = {ambiente: 'Ambiente', frigo: 'Frigorifero', freezer: 'Congelatore'};
const TIPI = {fattura: 'Fattura', ddt: 'DDT', scontrino: 'Scontrino', ordine: 'Ordine', inventario: 'Inventario iniziale'};
const MOV = {vendita: 'Venduto', scarto: 'Scartato', uso: 'Uso interno', rettifica: 'Rettifica inventario'};
const U = {kg: {f: 'm', k: 1}, g: {f: 'm', k: 0.001}, l: {f: 'v', k: 1}, ml: {f: 'v', k: 0.001}, pz: {f: 'p', k: 1}};
const EPS = 1e-6;
const svg = p => `<svg class="i" viewBox="0 0 24 24" aria-hidden="true">${p}</svg>`;
const IC = {
  plus: svg('<path d="M12 5v14M5 12h14"/>'),
  x: svg('<path d="M6 6l12 12M18 6 6 18"/>'),
  mail: svg('<rect x="3.5" y="5.5" width="17" height="13" rx="2.5"/><path d="m4.5 7.5 7.5 5.5 7.5-5.5"/>'),
  cam: svg('<path d="M4.5 8.5h3l1.5-2.5h6l1.5 2.5h3a1 1 0 0 1 1 1v8.5a1 1 0 0 1-1 1h-15a1 1 0 0 1-1-1V9.5a1 1 0 0 1 1-1z"/><circle cx="12" cy="13.5" r="3.5"/>'),
  copy: svg('<rect x="8.5" y="8.5" width="11" height="11" rx="2.5"/><path d="M15.5 8.5V6a1.5 1.5 0 0 0-1.5-1.5H6A1.5 1.5 0 0 0 4.5 6v8A1.5 1.5 0 0 0 6 15.5h2.5"/>'),
  down: svg('<path d="M12 4v11M7 10l5 5 5-5M5 20h14"/>'),
  search: svg('<circle cx="11" cy="11" r="7"/><path d="m20 20-3.6-3.6"/>'),
  left: svg('<path d="m14.5 6-6 6 6 6"/>'),
  right: svg('<path d="m9.5 6 6 6-6 6"/>'),
  alert: svg('<path d="M12 4 2.8 19.5h18.4z"/><path d="M12 10v4.5M12 17.2v.3"/>'),
  clock: svg('<circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/>'),
  cal: svg('<rect x="3.5" y="5" width="17" height="15.5" rx="2.5"/><path d="M3.5 10h17M8 3v4M16 3v4"/>'),
  box: svg('<path d="m3.5 7.5 8.5-4 8.5 4v9l-8.5 4-8.5-4z"/><path d="m3.5 7.5 8.5 4 8.5-4M12 11.5v9"/>'),
  trend: svg('<path d="m4 16 5.5-5.5 4 4L20 8"/><path d="M15 8h5v5"/>'),
  chef: svg('<path d="M7 17.5h10V21H7z"/><path d="M7 17.5v-4a4 4 0 1 1 1.8-7.6 4 4 0 0 1 6.4 0A4 4 0 1 1 17 13.5v4"/>'),
  doc: svg('<path d="M6 3h9l4 4v14H6z"/><path d="M14.5 3v4.5H19M9 12h7M9 16h5"/>'),
  receipt: svg('<path d="M6 3h12v18l-3-2-3 2-3-2-3 2z"/><path d="M9 8h6M9 12h6M9 16h3"/>'),
  truck: svg('<path d="M3 6.5h11v9H3zM14 9.5h4l3 3v3h-7"/><circle cx="7" cy="17.5" r="1.8"/><circle cx="17" cy="17.5" r="1.8"/>'),
  minus: svg('<path d="M5 12h14"/>'),
  tag: svg('<path d="M3.5 12.5V4.5h8l9 9-8 8z"/><circle cx="8" cy="9" r="1.4"/>'),
  bottle: svg('<path d="M10 3h4v3l1.5 2.5V20a1 1 0 0 1-1 1h-5a1 1 0 0 1-1-1V8.5L10 6z"/><path d="M8.5 12h7"/>'),
  bag: svg('<path d="M5 8h14l-1 12.5H6z"/><path d="M9 8V6.5a3 3 0 0 1 6 0V8"/>'),
  wheat: svg('<path d="M12 21V9"/><path d="M12 13c-2.5 0-4-1.5-4-4 2.5 0 4 1.5 4 4zM12 13c2.5 0 4-1.5 4-4-2.5 0-4 1.5-4 4zM12 9c-2 0-3.2-1.2-3.2-3.2C10.8 5.8 12 7 12 9zM12 9c2 0 3.2-1.2 3.2-3.2C13.2 5.8 12 7 12 9z"/>'),
  check: svg('<path d="m5 12.5 4.5 4.5L19 7.5"/>'),
  qr: svg('<rect x="4" y="4" width="6.5" height="6.5" rx="1.2"/><rect x="13.5" y="4" width="6.5" height="6.5" rx="1.2"/><rect x="4" y="13.5" width="6.5" height="6.5" rx="1.2"/><path d="M13.5 13.5h2.5v2.5h-2.5zM17.5 17.5H20V20h-2.5zM13.5 20h1.5M20 13.5v1.5"/>'),
  disp: svg('<rect x="3" y="4" width="12.5" height="16" rx="2"/><path d="M8 17h2.5"/><rect x="14.5" y="9" width="6.5" height="11" rx="1.5"/>'),
  phone: svg('<path d="M7 3.5h2.6l1.6 4.2-2.1 1.5a11.5 11.5 0 0 0 5.7 5.7l1.5-2.1 4.2 1.6V17a2 2 0 0 1-2 2A15.5 15.5 0 0 1 5 5.5a2 2 0 0 1 2-2z"/>'),
  chat: svg('<path d="M5 4.5h14a1.5 1.5 0 0 1 1.5 1.5v9.5a1.5 1.5 0 0 1-1.5 1.5H10l-4.5 3.5V17H5a1.5 1.5 0 0 1-1.5-1.5V6A1.5 1.5 0 0 1 5 4.5z"/><path d="m12 7.6.9 2 2 .9-2 .9-.9 2-.9-2-2-.9 2-.9z"/>'),
  mic: svg('<rect x="9" y="3" width="6" height="11.5" rx="3"/><path d="M5.5 11a6.5 6.5 0 0 0 13 0M12 17.5V21"/>'),
  voce: svg('<path d="M4 9.5h3.5L12 5.5v13l-4.5-4H4z"/><path d="M15.5 9a4 4 0 0 1 0 6M18 6.5a7.5 7.5 0 0 1 0 11"/>'),
  send: svg('<path d="M12 19V5.5M6.5 11 12 5.5l5.5 5.5"/>'),
  dots: svg('<circle cx="12" cy="5.5" r="1.6" fill="currentColor" stroke="none"/><circle cx="12" cy="12" r="1.6" fill="currentColor" stroke="none"/><circle cx="12" cy="18.5" r="1.6" fill="currentColor" stroke="none"/>'),
  pen: svg('<path d="M4.5 19.5h4l10-10a2.8 2.8 0 0 0-4-4l-10 10z"/><path d="m13 7 4 4"/>'),
  arch: svg('<rect x="3.5" y="4.5" width="17" height="4.5" rx="1"/><path d="M5 9v9.5a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1V9M10 13h4"/>'),
  trash: svg('<path d="M4.5 7h15M9.5 7V4.5h5V7M6.5 7l1 13h9l1-13"/>'),
  sell: svg('<path d="M4 7h16l-1.5 10.5h-13z"/><path d="M9 11v3M15 11v3"/>'),
  info: svg('<circle cx="12" cy="12" r="8.5"/><path d="M12 11v5M12 8v.2"/>'),
  shop: svg('<path d="M4 9.5 5.5 4h13L20 9.5"/><path d="M4 9.5a2.7 2.7 0 0 0 5.3 0 2.7 2.7 0 0 0 5.4 0 2.7 2.7 0 0 0 5.3 0"/><path d="M5.5 12.5V20h13v-7.5M10 20v-4.5h4V20"/>'),
  banco: svg('<path d="M3.5 12.5h17M5 12.5V20h14v-7.5M5 16.2h14"/><path d="M8.6 5.8h5.6v1.7a2.8 2.8 0 0 1-5.6 0z"/><path d="M14.2 6.4h.9a1.2 1.2 0 0 1 0 2.4h-1.1"/>'),
  thermo: svg('<path d="M10 13.8V5.5a2 2 0 1 1 4 0v8.3a4 4 0 1 1-4 0z"/><path d="M12 9.5v7"/>'),
  clean: svg('<path d="M11 3.5l1.7 4.3 4.3 1.7-4.3 1.7L11 15.5l-1.7-4.3L5 9.5l4.3-1.7z"/><path d="M17.5 14.5l.8 2 2 .8-2 .8-.8 2-.8-2-2-.8 2-.8z"/>'),
  link: svg('<path d="M10.2 13.8a4 4 0 0 0 5.66 0l3.3-3.3a4 4 0 0 0-5.66-5.66l-1.2 1.2"/><path d="M13.8 10.2a4 4 0 0 0-5.66 0l-3.3 3.3a4 4 0 0 0 5.66 5.66l1.2-1.2"/>'),
  db: svg('<ellipse cx="12" cy="6" rx="7" ry="2.7"/><path d="M5 6v12c0 1.5 3.1 2.7 7 2.7s7-1.2 7-2.7V6M5 12c0 1.5 3.1 2.7 7 2.7s7-1.2 7-2.7"/>'),
  tema: svg('<circle cx="12" cy="12" r="8.5"/><path d="M12 3.5a8.5 8.5 0 0 1 0 17z" fill="currentColor" stroke="none"/>'),
  reg: svg('<path d="M9 5H7.2a1.7 1.7 0 0 0-1.7 1.7v12.6A1.7 1.7 0 0 0 7.2 21h9.6a1.7 1.7 0 0 0 1.7-1.7V6.7A1.7 1.7 0 0 0 16.8 5H15"/><rect x="9" y="3.2" width="6" height="3.6" rx="1"/><path d="m9 13.8 2.1 2.1 4-4.3"/>'),
  euro: svg('<circle cx="12" cy="12" r="8.5"/><path d="M15.4 8.7a4.3 4.3 0 1 0 0 6.6M7.6 10.9h5.6M7.6 13.3h4.8"/>'),
  bolt: svg('<path d="M13 3.5 5.5 13.2h5.6L10 20.5l8.5-10.2h-5.7z"/>'),
  user: svg('<circle cx="12" cy="8.3" r="3.8"/><path d="M4.8 20c.9-3.7 3.7-5.6 7.2-5.6s6.3 1.9 7.2 5.6"/>'),
  wrench: svg('<path d="M14.6 4.2a4.6 4.6 0 0 0-5.3 6.1l-5.6 5.6a1.9 1.9 0 0 0 2.7 2.7l5.6-5.6a4.6 4.6 0 0 0 6.1-5.3l-2.8 2.8-2.6-.7-.7-2.6z"/>'),
  card: svg('<rect x="3" y="5.5" width="18" height="13" rx="2.2"/><path d="M3 9.5h18M6.5 15h4"/>'),
  bug: svg('<path d="M9 7.5a3 3 0 0 1 6 0M8 10.5c0-1.7 1.8-3 4-3s4 1.3 4 3v3.5a4 4 0 0 1-8 0zM12 9v9M8 12H4.5M19.5 12H16M8.5 16.5 5.5 19M15.5 16.5l3 2.5M8.6 9 6 6.5M15.4 9 18 6.5"/>'),
  medal: svg('<circle cx="12" cy="9" r="5"/><path d="m9 13.2-1.5 7.3L12 18l4.5 2.5-1.5-7.3"/>'),
  flask: svg('<path d="M9.5 3.5h5M10.5 3.5v5.2L5.4 17.6a1.9 1.9 0 0 0 1.6 2.9h10a1.9 1.9 0 0 0 1.6-2.9l-5.1-8.9V3.5M7.6 14h8.8"/>'),
  clip: svg('<path d="m20 11.5-7.6 7.6a4.8 4.8 0 0 1-6.8-6.8l7.9-7.9a3.2 3.2 0 0 1 4.5 4.5l-7.8 7.8a1.6 1.6 0 0 1-2.3-2.3l7.1-7.1"/>')
};
const LOGO = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 9.8c-1.48 0 -2.53 -1.1 -2.53 -2.53 0 -1.48 1.1 -2.36 1.73 -3.5 .17 .68 .55 1.1 1.01 1.31 .08 -1.1 .38 -2.07 .21 -2.87 1.39 1.01 2.11 2.62 2.11 4.26 0 1.98 -1.06 3.34 -2.53 3.34z"/><path d="M6.5 21V12M17.5 21V12M6.5 16.5h11"/></svg>`;   // Hestia: la H con la fiamma sopra

/* ---------- utilità ---------- */
const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[c]));
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
const clone = o => JSON.parse(JSON.stringify(o ?? null));
const r6 = x => Math.round(x * 1e6) / 1e6;
const pad = n => String(n).padStart(2, '0');
const isoOf = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const today = () => isoOf(new Date());
const parseIso = s => { const [y, m, d] = String(s).split('-').map(Number); return new Date(Date.UTC(y, m - 1, d)); };
const validIso = s => /^\d{4}-\d{2}-\d{2}$/.test(s || '') && !isNaN(parseIso(s)) && parseIso(s).toISOString().slice(0, 10) === s;
const addDays = (s, n) => { const d = parseIso(s); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
const daysBetween = (a, b) => Math.round((parseIso(b) - parseIso(a)) / 864e5);
const fmtD = s => validIso(s) ? `${s.slice(8, 10)}/${s.slice(5, 7)}/${s.slice(0, 4)}` : '—';
const fmtDs = s => !validIso(s) ? '—' : s.slice(0, 4) === today().slice(0, 4) ? `${s.slice(8, 10)}/${s.slice(5, 7)}` : `${s.slice(8, 10)}/${s.slice(5, 7)}/${s.slice(2, 4)}`;
const NF = new Intl.NumberFormat('it-IT', {maximumFractionDigits: 3});
const num = n => NF.format(Math.round(n * 1000) / 1000);
const unitOk = u => (U[u] ? u : '');
const fmtQ = (q, u) => {
  if (q == null || isNaN(q)) return '—';
  u = unitOk(u); const a = Math.abs(q);
  if (u === 'kg' && a > EPS && a < 1) return `${num(q * 1000)} g`;
  if (u === 'l' && a > EPS && a < 1) return `${num(q * 1000)} ml`;
  if (a < EPS) q = 0;
  return u ? `${num(q)} ${u}` : num(q);
};
const EUR = v => (v == null || !isFinite(v)) ? '—' : new Intl.NumberFormat('it-IT', {style: 'currency', currency: 'EUR', minimumFractionDigits: 2, maximumFractionDigits: Math.abs(v) < 1 && v !== 0 ? 3 : 2}).format(v);
const pnum = v => {
  if (typeof v === 'number') return v;
  const s = String(v ?? '').trim().replace(/\s/g, '').replace(',', '.');
  return s === '' ? NaN : Number(s);
};
const fmtIn = x => (x == null || isNaN(x)) ? '' : String(r6(x)).replace('.', ',');
const cap = s => s.charAt(0).toUpperCase() + s.slice(1);
const lc1 = s => /^\p{Lu}{2,}/u.test(s) ? s : s.charAt(0).toLowerCase() + s.slice(1);
const sleep = ms => new Promise(r => setTimeout(r, ms));
const byName = (a, b) => String(a.nome || '').localeCompare(String(b.nome || ''), 'it');
const algSort = arr => ALG.map(a => a[0]).filter(k => arr.includes(k));
const lsGet = k => { try { return localStorage.getItem(k); } catch { return null; } };
const lsSet = (k, v) => { try { localStorage.setItem(k, v); } catch { /* non disponibile */ } };

function conv(q, from, to, pesoPz) {
  const a = U[from], b = U[to];
  if (!a || !b || isNaN(q)) return NaN;
  if (a.f === b.f) return q * a.k / b.k;
  if (b.f === 'p' && a.f === 'm' && pesoPz > 0) return q * a.k * 1000 / pesoPz;
  if (b.f === 'm' && a.f === 'p' && pesoPz > 0) return q * pesoPz / 1000 / b.k;
  return NaN;
}
const grams = (q, u, pesoPz) => { const x = U[u]; if (!x || isNaN(q)) return 0; return x.f === 'p' ? (pesoPz > 0 ? q * pesoPz : 0) : q * x.k * 1000; };
const unitOpts = (base, pesoPz) => base === 'kg' ? ['g', 'kg'] : base === 'l' ? ['ml', 'l'] : (pesoPz > 0 ? ['pz', 'g'] : ['pz']);
const buyUnits = base => base === 'kg' ? ['kg', 'g'] : base === 'l' ? ['l', 'ml'] : ['pz'];

/* ---------- stato ---------- */
const S = {db: null, mode: 'loading', ro: false, roServizio: false, assets: null, downloads: null, user: null, got: new Set(), fresh: new Set(), slow: false, ver: 0, errShown: false, data: Object.fromEntries(COLS.map(c => [c, new Map()]))};
const UI = {q: {banco: ''}, prodF: 'attivi', schCat: '', schArch: false, magSeg: 'acq', magCat: 'tutti', prezziP: '3m', todoAll: false, todoF: '', bancoCat: '', pag: {}, pnF: '', pnMese: ''};
const cfg = () => {
  const c = S.data.impostazioni.get('generale') || {};
  const g = Math.round(pnum(c.giorniAvviso)), iva = pnum(c.iva), sr = pnum(c.sogliaRincaro);
  return {nome: c.nome || '', indirizzo: c.indirizzo || '', piva: c.piva || '', ragione: c.ragione || '', referente: c.referente || '', telefono: c.telefono || '', email: c.email || '', giorniAvviso: g >= 0 ? g : 3, iva: iva >= 0 ? iva : 10, sogliaRincaro: sr >= 0 ? sr : 5, vendite: c.scaricoVendite !== false, lotti: lotCfg(c.lotti)};
};
/* scarico delle vendite: con il Banco (di partenza) i prodotti venduti escono dal magazzino; spento, dei lotti di
   produzione si seguono solo le scadenze e la rivendita resta negli acquisti e nei prezzi */
const vendite = () => cfg().vendite;
const soloAcquisti = a => a?.categoria === 'rivendita' && !vendite();

/* ---------- archivio locale: fuori da claude.ai i dati stanno sul dispositivo ----------
   I dati si tengono in memoria, come li vuole l'app (raccolte → documenti), e ogni modifica si salva subito:
   in IndexedDB, il database del browser, un documento alla volta; dove IndexedDB non c'è, nel localStorage
   (al massimo 5 MB, riscritto tutto a ogni modifica); in prova, da nessuna parte. */
const ARCHIVIO = {tipo: '', persistente: null, pieno: false, sincro: null, dopoScrittura: null};   // dove sta l'archivio, se il browser lo protegge, se lo spazio è finito, la sincronizzazione
const errSpazio = e => (e?.name === 'QuotaExceededError' || e?.code === 22 || e?.code === 1014) ? Object.assign(new Error('archivio pieno'), {code: 'quota_exceeded'}) : e;
function memDB(store, salva, nuovi) {
  const subs = {};
  const snap = c => {
    const docs = Object.entries(store[c] || {}).map(([id, v]) => ({id, exists: true, data: () => v, metadata: {fromCache: false, hasPendingWrites: false}}));
    return {docs, size: docs.length, empty: !docs.length, docChanges: () => [], metadata: {fromCache: false, hasPendingWrites: false}};
  };
  const emit = c => setTimeout(() => (subs[c] || []).forEach(f => f(snap(c))), 0);
  const metti = (c, id, v) => { if (v === undefined) { if (store[c]) delete store[c][id]; } else (store[c] ||= {})[id] = v; };
  /* la memoria cambia subito e il salvataggio parte nello stesso momento. Se non riesce (spazio finito) si torna a quello
     che c'è davvero nell'archivio, così l'app non mostra dati che alla prossima apertura non ci sarebbero più */
  async function scrivi(ops) {
    const prima = ops.map(([c, id]) => store[c]?.[id]);
    const dopo = ops.map(([c, id, v]) => { const x = v == null ? undefined : clone(v); metti(c, id, x); return x; });
    const cols = [...new Set(ops.map(o => o[0]))];
    cols.forEach(emit);
    try { await salva(ops.map(([c, id], i) => [c, id, dopo[i] ?? null]), prima); }
    catch (e) {
      ops.forEach(([c, id], i) => { if (store[c]?.[id] === dopo[i]) metti(c, id, prima[i]); });   // se nel frattempo non l'ha già cambiato un'altra modifica
      cols.forEach(emit);
      if (e?.code === 'quota_exceeded' && !ARCHIVIO.pieno) { ARCHIVIO.pieno = true; bump(); }
      throw e;
    }
    if (ARCHIVIO.pieno) { ARCHIVIO.pieno = false; bump(); }
  }
  const cambia = cambi => { cambi.forEach(([c, id, v]) => metti(c, id, v ?? undefined)); [...new Set(cambi.map(o => o[0]))].forEach(emit); };
  // modifiche fatte in un'altra scheda dello stesso browser
  nuovi?.(cambia);
  return {
    collection(c) {
      return {
        onSnapshot(next) { (subs[c] ||= []).push(next); emit(c); return () => { subs[c] = subs[c].filter(f => f !== next); }; },
        doc(id) {
          return {
            set: async v => scrivi([[c, id, v]]),
            delete: async () => scrivi([[c, id, null]]),
            async get() { const v = store[c]?.[id]; return {id, exists: !!v, data: () => v}; }
          };
        }
      };
    },
    /* tante scritture insieme, salvate in un colpo solo */
    bulk: async ops => scrivi(ops),
    /* modifiche arrivate dagli altri dispositivi, già nell'archivio: un elemento cambiato qui nel frattempo resta com'è,
       perché la modifica fatta qui è più recente (rif: com'era in memoria prima di salvarle) */
    fuori(cambi, rif) { cambia(rif ? cambi.filter(([c, id]) => store[c]?.[id] === rif.get(c + '\u0001' + id)) : cambi); },
    rif: keys => new Map(keys.map(([c, id]) => [c + '\u0001' + id, store[c]?.[id]])),
    tutto(nuovo) { for (const c of Object.keys(store)) delete store[c]; Object.assign(store, nuovo); for (const c of COLS) emit(c); },
    leggi: (c, id) => store[c]?.[id],
    store: () => store
  };
}
/* nel localStorage (key) o solo in memoria (null). Il localStorage pieno ora si fa sentire, invece di perdere i dati in silenzio */
function localDB(key) {
  let store = {};
  if (key) { try { store = JSON.parse(lsGet(key) || '{}') || {}; } catch { store = {}; } }
  return memDB(store, async () => { if (!key) return; try { localStorage.setItem(key, JSON.stringify(store)); } catch (e) { throw errSpazio(e); } });
}

/* --- IndexedDB: l'archivio «barista-flow». Nella tabella «dati» gli elementi, con chiave [raccolta, id] (in «_meta» i
   segni dell'archivio stesso); nella tabella «sinc», per la sincronizzazione, di ogni elemento quando è cambiato
   (t, ora dello script), su quale dispositivo (d) e se è ancora da mandare (inv: 0) --- */
const IDB_NOME = 'barista-flow', IDB_TAB = 'dati', IDB_SINC = 'sinc', IDB_META = '_meta', IDB_FILE = 'file';   // file: foto e PDF dei documenti HACCP, letti solo quando servono
function idbApri(versione) {
  return new Promise((ok, ko) => {
    let r;
    try { r = versione ? indexedDB.open(IDB_NOME, versione) : indexedDB.open(IDB_NOME); } catch (e) { ko(e); return; }
    r.onupgradeneeded = () => {
      const d = r.result;
      if (!d.objectStoreNames.contains(IDB_TAB)) d.createObjectStore(IDB_TAB);
      if (!d.objectStoreNames.contains(IDB_SINC)) d.createObjectStore(IDB_SINC).createIndex('inv', 'inv');
      if (!d.objectStoreNames.contains(IDB_FILE)) d.createObjectStore(IDB_FILE);
    };
    r.onsuccess = () => {
      const db = r.result;
      ARCHIVIO.aspetta = false;
      // manca una tabella (archivio di una versione precedente, o con quel nome ma creato a metà): si aggiunge con la versione dopo
      if (![IDB_TAB, IDB_SINC, IDB_FILE].every(n => db.objectStoreNames.contains(n))) { const v = db.version + 1; db.close(); idbApri(v).then(ok, ko); return; }
      ok(db);
    };
    r.onerror = () => ko(r.error || new Error('indexedDB'));
    // l'archivio si aggiorna ma è aperto altrove (un'altra scheda, una finestra rimasta indietro): si aspetta, dicendolo
    r.onblocked = () => { ARCHIVIO.aspetta = true; try { renderMain(); } catch { /* la pagina non c'è ancora */ } };
  });
}
/* la connessione si può perdere (su iPhone succede dopo tanto tempo in sottofondo): alla prima scrittura che non va si riapre */
function idbConn(db) {
  let cur = null, apre = null;
  const segui = d => { d.onversionchange = () => { d.close(); if (cur === d) cur = null; }; d.onclose = () => { if (cur === d) cur = null; }; return (cur = d); };
  segui(db);
  return {
    db: () => cur || (apre ||= idbApri().then(segui).finally(() => { apre = null; })),
    perdi: () => { try { cur?.close(); } catch { /* già chiusa */ } cur = null; }
  };
}
const idbFine = (t, ko) => { t.onerror = t.onabort = () => ko(errSpazio(t.error || new Error('indexedDB'))); };
function idbTutto(db) {
  return new Promise((ok, ko) => {
    const t = db.transaction(IDB_TAB, 'readonly'), s = t.objectStore(IDB_TAB), kk = s.getAllKeys(), vv = s.getAll();
    t.oncomplete = () => { const out = {}; kk.result.forEach((k, i) => { (out[k[0]] ||= {})[k[1]] = vv.result[i]; }); ok(out); };
    idbFine(t, ko);
  });
}
function idbLeggi(db, keys) {   // solo alcuni documenti: quelli cambiati in un'altra scheda
  return new Promise((ok, ko) => {
    const t = db.transaction(IDB_TAB, 'readonly'), s = t.objectStore(IDB_TAB), rr = keys.map(k => s.get(k));
    t.oncomplete = () => ok(keys.map((k, i) => [k[0], k[1], rr[i].result ?? null]));
    idbFine(t, ko);
  });
}
function idbScrivi(db, ops, meta = []) {   // tutto o niente: una sola transazione, finita quando è sul disco
  return new Promise((ok, ko) => {
    let t;
    try {
      t = db.transaction(meta.length ? [IDB_TAB, IDB_SINC] : IDB_TAB, 'readwrite', {durability: 'strict'});
      const s = t.objectStore(IDB_TAB);
      for (const [c, id, v] of ops) v == null ? s.delete([c, id]) : s.put(v, [c, id]);
      // la versione nuova di un elemento viene sempre dopo quella che c'era, anche se l'orologio è tornato indietro
      if (meta.length) { const m = t.objectStore(IDB_SINC); for (const [c, id, x] of meta) { const g = m.get([c, id]); g.onsuccess = () => { const p = g.result; m.put(p && p.t >= x.t ? {...x, t: p.t + 1} : x, [c, id]); }; } }
    } catch (e) { try { t?.abort(); } catch { /* già chiusa */ } ko(errSpazio(e)); return; }
    t.oncomplete = () => ok();
    idbFine(t, ko);
  });
}

/* --- sincronizzazione con gli altri dispositivi del bar (sincro.js): le operazioni sull'archivio --- */
const sincLocale = (c, id) => c === 'impostazioni' && id === 'posta';   // il collegamento allo script e la posta: di questo dispositivo
const sincDaMandare = (c, id, v, prima) => !sincLocale(c, id) && !v?.esempio && !(v == null && prima?.esempio);   // gli esempi restano qui
const dopoSinc = (t1, d1, t2, d2) => t1 > t2 || (t1 === t2 && String(d1) > String(d2));   // la modifica più recente; a pari ora, il dispositivo con il nome dopo
function idbTx(db, tabelle, modo, fn) {
  return new Promise((ok, ko) => {
    let t, out;
    try { t = db.transaction(tabelle, modo); out = fn(...[].concat(tabelle).map(n => t.objectStore(n))); }
    catch (e) { try { t?.abort(); } catch { /* già chiusa */ } ko(errSpazio(e)); return; }
    t.oncomplete = () => ok(typeof out === 'function' ? out() : out);
    idbFine(t, ko);
  });
}
// le modifiche fatte qui e non ancora mandate (al massimo n), con il valore che hanno adesso: [c, id, v, t, d]
const idbInAttesa = (db, n) => idbTx(db, [IDB_TAB, IDB_SINC], 'readonly', (dati, sinc) => {
  const rr = [], q = sinc.index('inv').getAllKeys(0, n);
  q.onsuccess = () => { for (const k of q.result) rr.push([k, dati.get(k), sinc.get(k)]); };
  return () => rr.map(([k, a, b]) => [k[0], k[1], a.result ?? null, b.result?.t || 0, b.result?.d || '']);
});
const idbContaAttesa = db => idbTx(db, IDB_SINC, 'readonly', sinc => { const q = sinc.index('inv').count(0); return () => q.result; });
// mandate: non più da mandare, a meno che nel frattempo non siano cambiate di nuovo
const idbInviati = (db, lista) => idbTx(db, IDB_SINC, 'readwrite', sinc => {
  for (const [c, id, , t, d] of lista) { const g = sinc.get([c, id]); g.onsuccess = () => { const m = g.result; if (m && m.inv === 0 && m.t === t && m.d === d) sinc.put({...m, inv: 1}, [c, id]); }; }
});
// modifiche degli altri dispositivi [c, id, v, t, d]: entrano quelle più recenti di quello che c'è qui; rende quelle entrate
const idbRemoti = (db, voci) => idbTx(db, [IDB_TAB, IDB_SINC], 'readwrite', (dati, sinc) => {
  const prese = [];
  for (const e of voci) {
    const [c, id, v, t, d] = e;
    if (sincLocale(c, id) || !COLS.includes(c)) continue;
    const g = sinc.get([c, id]);
    g.onsuccess = () => {
      const m = g.result;
      if (m && !dopoSinc(t, d, m.t, m.d)) return;
      if (v == null) dati.delete([c, id]); else dati.put(v, [c, id]);
      sinc.put({t, d, inv: 1}, [c, id]); prese.push(e);
    };
  }
  return () => prese;
});
// tutti i dati del bar al posto di quelli di qui (restano gli elementi di questo dispositivo: tieni)
const idbSostituisci = (db, voci, tieni) => idbTx(db, [IDB_TAB, IDB_SINC], 'readwrite', (dati, sinc) => {
  for (const c of COLS) dati.delete(IDBKeyRange.bound([c], [c, []]));
  sinc.clear();
  for (const [c, id, v] of tieni) dati.put(v, [c, id]);
  for (const [c, id, v, t, d] of voci) {
    if (sincLocale(c, id) || !COLS.includes(c)) continue;
    if (v != null) dati.put(v, [c, id]);
    sinc.put({t, d, inv: 1}, [c, id]);
  }
});
// da mandare tutti insieme (la prima volta, o quando lo script è ripartito da capo), con l'ora che hanno, o 0 se non si sa
const idbSegna = (db, chiavi, disp) => idbTx(db, IDB_SINC, 'readwrite', sinc => {
  for (const [c, id] of chiavi) { const g = sinc.get([c, id]); g.onsuccess = () => sinc.put({t: g.result?.t || 0, d: disp, inv: 0}, [c, id]); }
});
// gli elementi cancellati di cui resta il segno: per rimandarli come cancellati
const idbCancellati = db => idbTx(db, [IDB_TAB, IDB_SINC], 'readonly', (dati, sinc) => {
  const out = [], q = sinc.getAllKeys();
  q.onsuccess = () => { for (const k of q.result) { const g = dati.getKey(k); g.onsuccess = () => { if (g.result === undefined) out.push(k); }; } };
  return () => out;
});
const idbMeta = (db, nome, valore) => idbScrivi(db, [[IDB_META, nome, valore]]);

const entro = (p, ms) => new Promise((ok, ko) => { const t = setTimeout(() => ko(new Error('tempo scaduto')), ms); p.then(v => { clearTimeout(t); ok(v); }, e => { clearTimeout(t); ko(e); }); });
/* apre l'archivio del dispositivo. La prima volta porta in IndexedDB i dati del vecchio archivio nel localStorage,
   li rilegge per controllare che ci siano tutti e solo allora libera il localStorage. Se IndexedDB non va, resta il localStorage. */
async function apriArchivio(key) {
  const altrove = () => {
    // il browser non lascia salvare niente (per esempio Safari con «Blocca tutti i cookie»): si prova l'app in memoria
    try { localStorage.getItem(key); } catch { ARCHIVIO.tipo = 'bloccato'; return localDB(null); }
    // l'archivio era già passato in IndexedDB, che ora non si apre: il localStorage è vuoto, e partire da vuoto
    // farebbe credere che i dati non ci sono più (e perdere quello che si inserisce): meglio dirlo
    if (lsGet('bf-archivio') === 'idb' && !lsGet(key)) { ARCHIVIO.tipo = 'errore'; return localDB(null); }
    ARCHIVIO.tipo = 'ls'; return localDB(key);
  };
  let c = null;
  try { c = typeof indexedDB === 'undefined' ? null : indexedDB; } catch { c = null; }   // anche solo nominarlo può essere vietato
  if (!c) return altrove();
  const apre = idbApri().then(async d => { try { return [d, await idbTutto(d)]; } catch (e) { d.close(); throw e; } });
  let db, st;
  try { [db, st] = await entro(apre, 10000); }
  catch { apre.then(([d]) => d.close(), () => {}); return altrove(); }
  if (!st[IDB_META]?.archivio) {
    let vecchio = {};
    try { vecchio = JSON.parse(lsGet(key) || '{}') || {}; } catch { vecchio = {}; }
    const ops = Object.entries(vecchio).filter(([c, v]) => c !== IDB_META && v && typeof v === 'object')
      .flatMap(([c, v]) => Object.entries(v).filter(([, d]) => d && typeof d === 'object').map(([id, d]) => [c, id, d]));
    try {
      await idbScrivi(db, [...ops, [IDB_META, 'archivio', {versione: 1, creato: Date.now(), dalBrowser: ops.length}]]);
      st = await idbTutto(db);
      if (!st[IDB_META]?.archivio || !ops.every(([c, id]) => st[c] && id in st[c])) throw new Error('copia incompleta');
    } catch { db.close(); return altrove(); }   // qualcosa non torna: si resta nel localStorage, dove i dati ci sono ancora
  }
  // da qui il vecchio archivio non serve più, e non va riletto (lo riscriverebbe solo una versione vecchia dell'app)
  try { localStorage.removeItem(key); } catch { /* niente */ }
  lsSet('bf-archivio', 'idb');
  ARCHIVIO.tipo = 'idb';
  ARCHIVIO.sincro = st[IDB_META]?.sincro || null;
  delete st[IDB_META];
  const cx = idbConn(db), bc = typeof BroadcastChannel === 'function' ? new BroadcastChannel('barista-flow-archivio') : null;
  const conn = async () => { let d = cx.db(); if (d.then) d = await d; return d; };
  const avvisa = msg => { try { bc?.postMessage(msg); } catch { /* le altre schede si aggiornano alla prossima apertura */ } };
  const m = memDB(st, async (ops, prima) => {
    // con la sincronizzazione accesa (o in pausa) ogni modifica fatta qui si segna da mandare, con l'ora dello script
    const sx = ARCHIVIO.sincro, meta = sx?.traccia ? ops.flatMap(([c, id, v], i) => sincDaMandare(c, id, v, prima[i]) ? [[c, id, {t: oraSinc(), d: sx.disp, inv: 0}]] : []) : [];
    for (let t = 0; ; t++) {
      try { await idbScrivi(await conn(), ops, meta); break; }
      catch (e) { if (t || e?.code === 'quota_exceeded') throw e; cx.perdi(); }   // connessione persa: si riapre e si riprova una volta
    }
    avvisa(ops.map(([c, id]) => [c, id]));
    if (meta.length) ARCHIVIO.dopoScrittura?.();
  });
  if (bc) bc.onmessage = async e => {
    try {
      if (e.data?.tutto) { const nuovo = await idbTutto(await conn()); ARCHIVIO.sincro = nuovo[IDB_META]?.sincro || ARCHIVIO.sincro; delete nuovo[IDB_META]; m.tutto(nuovo); return; }
      if (e.data?.sincro) { ARCHIVIO.sincro = e.data.sincro; bump(); return; }
      const kk = (Array.isArray(e.data) ? e.data : []).filter(k => Array.isArray(k) && k.length === 2 && k[0] !== IDB_META);
      if (kk.length) m.fuori(await idbLeggi(await conn(), kk));
    } catch { /* alla prossima apertura */ }
  };
  // per sincro.js: le operazioni sull'archivio, ciascuna in una transazione, e poi la memoria e le altre schede
  m.sinc = {
    inAttesa: async n => idbInAttesa(await conn(), n),
    contaAttesa: async () => idbContaAttesa(await conn()),
    inviati: async lista => idbInviati(await conn(), lista),
    async remoti(voci) {
      if (!voci.length) return [];
      const rif = m.rif(voci), prese = await idbRemoti(await conn(), voci);
      m.fuori(prese, rif); avvisa(prese.map(([c, id]) => [c, id]));
      return prese;
    },
    async sostituisci(voci) {
      const tieni = [...Object.entries(st)].flatMap(([c, v]) => Object.entries(v || {}).filter(([id]) => sincLocale(c, id)).map(([id, d]) => [c, id, d]));
      await idbSostituisci(await conn(), voci, tieni);
      const nuovo = {};
      for (const [c, id, d] of tieni) (nuovo[c] ||= {})[id] = d;
      for (const [c, id, v] of voci) if (v != null && !sincLocale(c, id) && COLS.includes(c)) (nuovo[c] ||= {})[id] = v;
      m.tutto(nuovo); avvisa({tutto: 1});
    },
    async segnaTutti(salta) {   // salta: chiavi uguali allo script, che non serve rimandare
      const chiavi = [];
      for (const [c, v] of Object.entries(st)) for (const [id, d] of Object.entries(v || {})) if (sincDaMandare(c, id, d) && !salta?.has(c + '\u0001' + id)) chiavi.push([c, id]);
      const d = await conn();
      for (const k of await idbCancellati(d)) if (!salta?.has(k[0] + '\u0001' + k[1])) chiavi.push(k);
      await idbSegna(d, chiavi, ARCHIVIO.sincro?.disp || '');
      return chiavi.length;
    },
    async salva(patch) {   // lo stato della sincronizzazione di questo dispositivo, in «_meta», per tutte le schede
      ARCHIVIO.sincro = {...(ARCHIVIO.sincro || {}), ...patch};
      await idbMeta(await conn(), 'sincro', ARCHIVIO.sincro);
      avvisa({sincro: ARCHIVIO.sincro});
      return ARCHIVIO.sincro;
    },
    async rileggi() { const t = await idbTx(await conn(), IDB_TAB, 'readonly', s => { const g = s.get([IDB_META, 'sincro']); return () => g.result; }); if (t) ARCHIVIO.sincro = t; return ARCHIVIO.sincro; }
  };
  // i file dei documenti (foto e PDF): una tabella a parte, fuori dalla memoria e dalla sincronizzazione
  const conFile = async fn => { try { return await fn(await conn()); } catch (e) { if (e?.code === 'quota_exceeded') throw e; cx.perdi(); return fn(await conn()); } };
  m.file = {
    put: (id, rec) => conFile(d => idbTx(d, IDB_FILE, 'readwrite', s => { s.put(rec, id); })),
    get: id => conFile(d => idbTx(d, IDB_FILE, 'readonly', s => { const g = s.get(id); return () => g.result || null; })),
    del: ids => conFile(d => idbTx(d, IDB_FILE, 'readwrite', s => { for (const id of [].concat(ids)) s.delete(id); })),
    chiavi: () => conFile(d => idbTx(d, IDB_FILE, 'readonly', s => { const g = s.getAllKeys(); return () => g.result || []; })),
  };
  return m;
}
const oraSinc = () => Date.now() + (+ARCHIVIO.sincro?.scarto || 0);   // l'ora dello script, così i dispositivi si confrontano con lo stesso orologio
/* chiede al browser di non cancellare l'archivio quando gli serve spazio: da sola una volta al mese, oppure dal pulsante */
async function archivioProtetto(chiedi) {
  const sto = navigator.storage;
  if (S.mode !== 'local' || ARCHIVIO.tipo === 'errore' || ARCHIVIO.tipo === 'bloccato' || !sto?.persisted) return false;
  try {
    let p = await sto.persisted();
    const mese = new Date().toISOString().slice(0, 7);
    if (!p && sto.persist && (chiedi || (registered() && lsGet('bf-protezione') !== mese))) { if (!chiedi) lsSet('bf-protezione', mese); p = await sto.persist(); }
    if (ARCHIVIO.persistente !== p) { ARCHIVIO.persistente = p; bump(); }
    return p;
  } catch { return false; }
}
/* app aperta nel browser invece che installata: su iPhone e iPad, e in Safari sul Mac, i dati di un sito
   che non si apre per 7 giorni si possono cancellare; l'app sulla schermata Home no */
const appInstallata = () => navigator.standalone === true || matchMedia('(display-mode: standalone)').matches;
const rischioSafari = () => S.mode !== 'local' || ARCHIVIO.tipo === 'errore' || ARCHIVIO.tipo === 'bloccato' || appInstallata() ? '' : notifIos() ? 'ios' : /^Apple/.test(navigator.vendor || '') && /Macintosh/.test(navigator.userAgent) ? 'mac' : '';

/* ---------- scrittura ---------- */
async function put(col, id, doc, quiet) {
  if (S.roServizio && col !== 'impostazioni') { if (!quiet) guard(); return false; }   // abbonamento sospeso: sola lettura
  doc = clone(doc); delete doc.id;
  if (col !== 'impostazioni' && !doc.esempio && !S.data[col].has(id) && countSample()) doc.esempio = true;   // durante la prova anche quello che crei è di prova
  S.data[col].set(id, {...doc, id}); bump();
  for (let tent = 0; tent < 2; tent++) {
    try { await S.db.collection(col).doc(id).set(doc); if (col === 'impostazioni' && id === 'generale') anaPresto(); return true; }
    catch (e) {
      if (tent === 0 && (e?.code === 'unavailable' || e?.code === 'resource_exhausted')) { await sleep(700 + Math.random() * 900); continue; }
      if (!quiet) dbErr(e);
      return false;
    }
  }
  return false;
}
async function del(col, id, quiet) {
  if (S.roServizio && col !== 'impostazioni') { if (!quiet) guard(); return false; }
  S.data[col].delete(id); bump();
  try { await S.db.collection(col).doc(id).delete(); return true; }
  catch (e) { if (!quiet) dbErr(e); return false; }
}
function dbErr(e) {
  const c = e?.code;
  if (c === 'invalid_argument') toast('Salvataggio rifiutato: probabilmente hai solo accesso in lettura.', true);
  else if (c === 'quota_exceeded') toast(S.mode !== 'local' ? "L'archivio è pieno: esporta un backup ed elimina dati vecchi."
    : ARCHIVIO.tipo === 'idb' ? 'Lo spazio sul dispositivo è finito: la modifica non è stata salvata. Libera spazio (foto, video, app che non usi) e riprova.'
    : "L'archivio del browser è pieno (tiene al massimo 5 MB): la modifica non è stata salvata. Esporta un backup ed elimina dati vecchi.", true);
  else if (c === 'resource_exhausted') toast('Troppe operazioni ravvicinate: riprova tra qualche secondo.', true);
  else if (c === 'revoked') toast("L'accesso ai dati è stato ritirato.", true);
  else toast(S.mode === 'local' ? 'Salvataggio non riuscito: riprova, e se succede ancora chiudi e riapri l’app.' : 'Salvataggio non riuscito. Controlla la connessione e riprova.', true);
}
async function pool(items, n, fn) {
  let i = 0;
  const run = async () => { while (i < items.length) { const it = items[i++]; await fn(it); } };
  await Promise.all(Array.from({length: Math.min(n, items.length)}, run));
}

/* ---------- dati derivati: lotti, giacenze, costi ---------- */
let D = null, Dver = -1, Dday = '';
/* si ricalcola quando cambiano i dati e quando cambia il giorno (le scadenze dipendono da oggi) */
function drv() { const t = today(); if (Dver !== S.ver || Dday !== t) { D = derive(); Dver = S.ver; Dday = t; } return D; }
function derive() {
  const A = S.data.articoli, R = S.data.ricette;
  const acq = new Map(), prod = new Map(), artLots = new Map(), ricLots = new Map(), lastCost = new Map(), prices = new Map(), invCost = new Map();
  const push = (m, k, v) => { if (!m.has(k)) m.set(k, []); m.get(k).push(v); };
  const docs = [...S.data.documenti.values()].sort((a, b) => String(a.data || '').localeCompare(String(b.data || '')) || (a.creato || 0) - (b.creato || 0));
  // un ordine resta segnato e basta: la merce e il prezzo pagato arrivano con il DDT o la fattura
  for (const doc of docs) for (const r of (doc.tipo !== 'ordine' && Array.isArray(doc.righe) ? doc.righe : [])) {
    const q = +r.qta || 0, imp = (r.importo == null || r.importo === '') ? null : +r.importo;
    const costU = (q > 0 && imp != null && imp >= 0) ? imp / q : null;
    if (costU != null) {
      if (doc.tipo === 'inventario') invCost.set(r.articoloId, costU);
      else { push(prices, r.articoloId, {date: doc.data || '', p: costU, q, imp, forn: doc.fornitoreId || '', docId: doc.id, rigaId: r.id}); lastCost.set(r.articoloId, costU); }
    }
    if (doc.soloPrezzi) continue;
    const lot = {kind: 'acq', key: `${doc.id}:${r.id}`, doc, riga: r, itemId: r.articoloId, item: A.get(r.articoloId), qta: q, scad: validIso(r.scadenza) ? r.scadenza : '', data: doc.data || '', lottoF: String(r.lotto || ''), costU, used: [], mov: [], usedQ: 0, movQ: 0, res: 0};
    acq.set(lot.key, lot); push(artLots, r.articoloId, lot);
  }
  for (const [k, v] of invCost) if (!lastCost.has(k)) lastCost.set(k, v);
  for (const p of S.data.produzioni.values()) {
    const lot = {kind: 'prod', key: p.id, p, itemId: p.ricettaId, item: R.get(p.ricettaId), qta: +p.qta || 0, scad: validIso(p.scadenza) ? p.scadenza : '', data: p.data || '', used: [], mov: [], usedQ: 0, movQ: 0, res: 0};
    prod.set(p.id, lot); push(ricLots, p.ricettaId, lot);
  }
  for (const p of S.data.produzioni.values()) for (const c of (Array.isArray(p.consumi) ? p.consumi : [])) {
    if (!c.lotId) continue;
    const lot = (c.tipo === 'ric' ? prod : acq).get(c.lotId);
    if (lot) { lot.used.push({prodId: p.id, qta: +c.qta || 0}); lot.usedQ += +c.qta || 0; }
  }
  for (const m of S.data.movimenti.values()) {
    const lot = (m.lotKind === 'prod' ? prod : acq).get(m.lotId);
    if (lot) { lot.mov.push(m); lot.movQ += +m.delta || 0; }
  }
  for (const l of acq.values()) l.res = r6(l.qta - l.usedQ + l.movQ);
  for (const l of prod.values()) l.res = r6(l.qta - l.usedQ + l.movQ);
  // scarico delle vendite spento: i prodotti venduti non escono uno per uno. Un lotto di produzione (non i
  // semilavorati, che si consumano nelle produzioni) resta in vetrina fino alla scadenza e poi va in archivio,
  // senza «da smaltire»; i lotti della rivendita restano solo negli acquisti e nei prezzi
  if (!vendite()) {
    const t = today();
    for (const l of prod.values()) if (!l.item?.semilavorato) { l.vetrina = true; l.res = l.scad && l.scad < t ? 0 : r6(Math.max(0, l.qta - l.usedQ)); }
    for (const l of acq.values()) if (l.item?.categoria === 'rivendita') { l.fuori = true; l.res = 0; }
  }
  const byExp = (a, b) => (a.scad || '9999').localeCompare(b.scad || '9999') || a.data.localeCompare(b.data);
  for (const arr of artLots.values()) arr.sort(byExp);
  for (const arr of ricLots.values()) arr.sort(byExp);
  return {acq, prod, artLots, ricLots, lastCost, prices, costMemo: new Map()};
}
const byScad = (a, b) => (a.scad || '9999').localeCompare(b.scad || '9999');
const itemOf = (tipo, id) => tipo === 'ric' ? S.data.ricette.get(id) : S.data.articoli.get(id);
const baseOf = (tipo, it) => tipo === 'ric' ? (unitOk(it?.resaUnita) || 'pz') : (unitOk(it?.unita) || 'kg');
const lotUnit = l => l.kind === 'prod' ? unitOk(l.p.unita || l.item?.resaUnita) : unitOk(l.item?.unita);
const lotName = l => l.kind === 'prod' ? (l.p.ricettaNome || l.item?.nome || 'Prodotto') : (l.item?.nome || 'Articolo eliminato');

function st(l) {
  if (l.fuori) return {c: '', t: 'Solo acquisti e prezzi', n: Infinity};
  if (l.vetrina && l.scad && l.scad < today()) return {c: '', t: 'In archivio', n: Infinity};
  if (l.res <= EPS) return {c: '', t: 'Esaurito', n: Infinity};
  if (!l.scad) return {c: '', t: 'Senza scadenza', n: Infinity};
  const n = daysBetween(today(), l.scad), w = cfg().giorniAvviso;
  if (n < 0) return {c: 'red', t: n === -1 ? 'Scaduto ieri' : `Scaduto da ${-n} giorni`, n};
  if (n === 0) return {c: 'amb', t: 'Scade oggi', n};
  if (n <= w) return {c: 'amb', t: n === 1 ? 'Scade domani' : `Scade tra ${n} giorni`, n};
  return {c: '', t: `Scade il ${fmtD(l.scad)}`, n};
}
function stockOf(lots) {
  const t = today(); let usable = 0, expired = 0, next = null, n = 0;
  for (const l of lots || []) if (l.res > EPS) {
    n++;
    if (l.scad && l.scad < t) expired += l.res;
    else { usable += l.res; if (l.scad && (!next || l.scad < next)) next = l.scad; }
  }
  return {usable: r6(usable), expired: r6(expired), next, n};
}
const artStock = id => stockOf(drv().artLots.get(id));
const ricStock = id => stockOf(drv().ricLots.get(id));

/* allergeni, elenco ingredienti, costi (anche su bozze di schede) */
function recAllergensOf(r, path = []) {
  const out = new Set();
  for (const g of (r?.ingredienti || [])) {
    if (g.tipo === 'ric') {
      if (path.includes(g.refId)) continue;
      const s = S.data.ricette.get(g.refId);
      if (s) recAllergensOf(s, [...path, g.refId]).forEach(a => out.add(a));
    } else (S.data.articoli.get(g.refId)?.allergeni || []).forEach(a => out.add(a));
  }
  return out;
}
function recTracceOf(r, path = []) {   // quelle del laboratorio (sulla scheda) e quelle in etichetta degli ingredienti
  const out = new Set(Array.isArray(r?.tracce) ? r.tracce : []);
  for (const g of (r?.ingredienti || [])) {
    if (g.tipo === 'ric') {
      if (path.includes(g.refId)) continue;
      const s = S.data.ricette.get(g.refId);
      if (s) recTracceOf(s, [...path, g.refId]).forEach(a => out.add(a));
    } else (S.data.articoli.get(g.refId)?.tracce || []).forEach(a => out.add(a));
  }
  return out;
}
const curPrice = id => drv().lastCost.get(id) ?? null;
function recCostOf(r, path = [], pf = curPrice) {
  let tot = 0; const miss = new Set();
  for (const g of (r?.ingredienti || [])) {
    const it = itemOf(g.tipo, g.refId);
    if (!it) { miss.add('ingrediente eliminato'); continue; }
    const qb = conv(+g.qta, g.unita, baseOf(g.tipo, it), +it.pesoPz || 0);
    if (!(qb >= 0)) { miss.add(it.nome); continue; }
    if (g.tipo === 'ric') {
      if (path.includes(g.refId) || !(+it.resaQta > 0)) { miss.add(it.nome); continue; }
      const sub = recCostOf(it, [...path, g.refId], pf);
      sub.miss.forEach(m => miss.add(m));
      tot += qb * sub.tot / +it.resaQta;
    } else {
      const c = pf(g.refId);
      if (c == null) { miss.add(it.nome); continue; }
      tot += qb * c;
    }
  }
  return {tot, miss: [...miss]};
}
function lineCost(g, path) {
  const it = itemOf(g.tipo, g.refId); if (!it) return null;
  const qb = conv(+g.qta, g.unita, baseOf(g.tipo, it), +it.pesoPz || 0);
  if (!(qb >= 0)) return null;
  if (g.tipo === 'ric') { if (!(+it.resaQta > 0) || path.includes(g.refId)) return null; const s = recCostOf(it, [...path, g.refId]); return s.miss.length ? null : qb * s.tot / +it.resaQta; }
  const c = drv().lastCost.get(g.refId); return c == null ? null : qb * c;
}
const HASCAPS = /(^|[^\p{L}])\p{Lu}{2,}(?=$|[^\p{L}])/u;
const emph = h => h.replace(/(^|[^\p{L}])(\p{Lu}{2,})(?=$|[^\p{L}])/gu, '$1<b>$2</b>');
function artLabel(a) {
  let t = String(a.etichetta || '').trim();
  if (!t) t = lc1(String(a.nome || '').trim());
  const al = algSort(a.allergeni || []);
  if (al.length && !HASCAPS.test(t)) t += ` (${al.map(k => ALGN[k].toUpperCase()).join(', ')})`;
  return t;
}
function ingListOf(r, path = []) {
  return (r?.ingredienti || []).map(g => {
    const it = itemOf(g.tipo, g.refId); if (!it) return null;
    const gr = grams(+g.qta, g.unita, +it.pesoPz || 0);
    if (g.tipo === 'ric') {
      const nm = lc1(String(it.etichetta || it.nome || '').trim());
      if (path.includes(g.refId)) return {gr, t: nm};
      const sub = ingListOf(it, [...path, g.refId]);
      return {gr, t: sub.length ? `${nm} (${sub.map(s => s.t).join(', ')})` : nm};
    }
    return {gr, t: artLabel(it)};
  }).filter(Boolean).sort((a, b) => b.gr - a.gr);
}
function labelInfo(r, path) {
  const al = algSort([...recAllergensOf(r, path)]);
  const tr = algSort([...recTracceOf(r, path)].filter(x => !al.includes(x)));
  return {ing: ingListOf(r, path).map(x => x.t).join(', '), al, tr};
}
function labelPlain(r, path) {
  const x = labelInfo(r, path);
  return [`Ingredienti: ${x.ing || '—'}.`, `Allergeni: ${x.al.length ? x.al.map(k => ALGN[k].toLowerCase()).join(', ') : 'nessuno dei 14 allergeni principali'}.`, x.tr.length ? `Può contenere tracce di: ${x.tr.map(k => ALGN[k].toLowerCase()).join(', ')}.` : ''].filter(Boolean).join('\n');
}
function usesRec(id, target, seen = new Set()) {
  if (id === target) return true;
  const r = S.data.ricette.get(id); if (!r || seen.has(id)) return false; seen.add(id);
  return (r.ingredienti || []).some(g => g.tipo === 'ric' && usesRec(g.refId, target, seen));
}
function lotCost(prodId, stack = []) {
  const Dd = drv();
  if (Dd.costMemo.has(prodId)) return Dd.costMemo.get(prodId);
  const p = S.data.produzioni.get(prodId);
  if (!p || stack.includes(prodId)) return {tot: 0, partial: true};
  let tot = 0, partial = false;
  for (const c of (p.consumi || [])) {
    const q = +c.qta || 0; let u = null;
    if (c.lotId) {
      if (c.tipo === 'ric') { const lp = Dd.prod.get(c.lotId); if (lp && lp.qta > 0) { const sc = lotCost(c.lotId, [...stack, prodId]); u = sc.tot / lp.qta; if (sc.partial) partial = true; } }
      else { const la = Dd.acq.get(c.lotId); if (la) u = la.costU; }
    }
    if (u == null) {
      partial = true;
      if (c.tipo === 'ric') { const r = S.data.ricette.get(c.refId); if (r && +r.resaQta > 0) { const rc = recCostOf(r, [r.id]); if (!rc.miss.length) u = rc.tot / +r.resaQta; } }
      else u = Dd.lastCost.get(c.refId) ?? null;
    }
    if (u != null) tot += q * u;
  }
  const res = {tot, partial};
  Dd.costMemo.set(prodId, res);
  return res;
}
/* ---------- codice dei lotti di produzione ----------
   Come si scrive lo sceglie il bar in Impostazioni: lettere fisse (es. L), la sigla del prodotto, una parte di data e il
   numero. Di partenza è come è sempre stato: sigla, giorno-mese-anno e numero del giorno (CRO-261126-1).
   Il numero va avanti dal più alto già usato con lo stesso inizio: non si ripete e non riprende i numeri dei lotti
   eliminati. «Parti da» serve a continuare una numerazione tenuta prima a mano; con «anno» vale solo per l'anno in cui
   è stato scritto. */
const NUMERAZIONI = ['data', 'giuliana', 'anno', 'progressivo'];
const SEPARATORI = ['-', '/', '.', ''];
const lotLettere = s => String(s || '').normalize('NFD').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6);
function lotCfg(x) {
  x = x && typeof x === 'object' ? x : {};
  const cifre = Math.round(+x.cifre), da = Math.round(+x.partiDa);
  return {lettere: lotLettere(x.lettere), sigla: x.sigla !== false, numero: NUMERAZIONI.includes(x.numero) ? x.numero : 'data',
    cifre: cifre >= 1 && cifre <= 5 ? cifre : 1, sep: SEPARATORI.includes(x.sep) ? x.sep : '-',
    partiDa: da >= 1 && da <= 999999 ? da : 1, partiDaAnno: /^\d{4}$/.test(x.partiDaAnno) ? x.partiDaAnno : ''};
}
/* la parte di data: 261126 (giorno, mese, anno), 26330 (anno e giorno dell'anno), 26 (anno) o niente */
function lotPeriodo(numero, iso) {
  if (numero === 'data') return iso.slice(8, 10) + iso.slice(5, 7) + iso.slice(2, 4);
  if (numero === 'anno') return iso.slice(2, 4);
  if (numero === 'giuliana') return iso.slice(2, 4) + String(Math.round((parseIso(iso) - parseIso(iso.slice(0, 4) + '-01-01')) / 864e5) + 1).padStart(3, '0');
  return '';
}
const reEsc = s => String(s).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
/* il prossimo codice per un prodotto (la scheda r) prodotto il giorno iso; lc e codes servono all'anteprima */
function lotCode(r, iso, lc = cfg().lotti, codes = null) {
  const sig = lc.sigla ? (r?.sigla || autoSigla(r?.nome)) : '';
  const pre = [lc.lettere, sig, lotPeriodo(lc.numero, iso)].filter(Boolean).map(s => s + lc.sep).join('');
  const all = codes || new Set([...S.data.produzioni.values()].map(p => String(p.lotto || '')));
  const re = new RegExp('^' + reEsc(pre) + '(\\d+)$');
  let n = 0;
  for (const c of all) { const m = re.exec(c); if (m) n = Math.max(n, +m[1]); }
  n++;
  if (lc.partiDa > n && (lc.numero === 'progressivo' || (lc.numero === 'anno' && lc.partiDaAnno === iso.slice(0, 4)))) n = lc.partiDa;
  const code = k => pre + String(k).padStart(lc.cifre, '0');
  while (all.has(code(n))) n++;
  return code(n);
}
const autoSigla = nome => String(nome || '').normalize('NFD').replace(/[^A-Za-z]/g, '').slice(0, 3).toUpperCase() || 'LOT';
function docName(d) {
  if (!d) return 'Documento eliminato';
  const t = TIPI[d.tipo] || 'Documento';
  if (d.tipo === 'inventario') return `${t} del ${fmtD(d.data)}`;
  return `${t}${d.numero ? ' n. ' + d.numero : ''} del ${fmtD(d.data)}`;
}
// documenti che non caricano merce: quelli solo per lo storico dei prezzi e gli ordini
const docSenzaMerce = d => !!d?.soloPrezzi || d?.tipo === 'ordine';
/* la fattura che ha chiuso un DDT (differita): «fattura n. 312 del 24/11/2026» */
const fattDi = d => d?.tipo === 'ddt' && String(d.fatturaRif || '').trim() ? 'fattura ' + String(d.fatturaRif).trim() : '';
const docTot = d => (d.righe || []).reduce((s, r) => s + (r.importo == null || r.importo === '' ? 0 : +r.importo || 0), 0);
const fornName = id => S.data.fornitori.get(id)?.nome || '';
const shelfTxt = r => { const n = Math.round(+r.shelfLife || 0); return n === 0 ? 'in giornata' : n === 1 ? '1 giorno' : `${n} giorni`; };
const scadLabel = t => t === 'entro' ? 'Da consumarsi entro' : 'Da consumarsi preferibilmente entro';
const countSample = () => COLS.reduce((s, c) => s + [...S.data[c].values()].filter(v => v.esempio).length, 0);

/* ---------- analisi prezzi d'acquisto ---------- */
const PERIODI = {'3m': ['3 mesi', 3], '6m': ['6 mesi', 6], '12m': ['12 mesi', 12], 'tutto': ['Tutto', 0]};
function periodStart(k) {
  const n = (PERIODI[k] || PERIODI['3m'])[1];
  if (!n) return '0000-01-01';
  const d = parseIso(today()), day = d.getUTCDate();
  d.setUTCDate(1); d.setUTCMonth(d.getUTCMonth() - n);
  const last = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate();
  d.setUTCDate(Math.min(day, last));
  return d.toISOString().slice(0, 10);
}
const priceList = id => drv().prices.get(id) || [];
function priceAt(id, iso) {
  const s = priceList(id); if (!s.length) return null;
  let v = null; for (const x of s) { if (x.date <= iso) v = x.p; else break; }
  return v ?? s[0].p;
}
function priceStats(id, start) {
  const s = priceList(id); if (!s.length) return null;
  const last = s[s.length - 1], prev = s.length > 1 ? s[s.length - 2] : null;
  let before = null; for (const x of s) if (x.date < start) before = x;
  const inP = s.filter(x => x.date >= start);
  const ref = before ? before.p : (inP[0] ? inP[0].p : last.p);
  const extra = inP.reduce((t, x) => t + (x.p - ref) * x.q, 0);
  const chg = ref > 0 ? (last.p - ref) / ref : null, chgPrev = prev && prev.p > 0 ? (last.p - prev.p) / prev.p : null;
  let min = s[0], max = s[0], sq = 0, si = 0;
  for (const x of s) { if (x.p < min.p) min = x; if (x.p > max.p) max = x; sq += x.q; si += x.imp; }
  return {s, last, prev, before, inP, ref, refDate: before ? before.date : inP[0]?.date, extra: r6(extra), chg, chgPrev, min, max, avg: sq > 0 ? si / sq : null};
}
const pct = x => (x == null || !isFinite(x)) ? '—' : `${x > 0 ? '+' : x < 0 ? '−' : ''}${num(Math.abs(Math.round(x * 1000) / 10))}%`;
const numP = v => new Intl.NumberFormat('it-IT', {minimumFractionDigits: 2, maximumFractionDigits: Math.abs(v) < 1 ? 3 : 2}).format(v);
const perU = u => u === 'pz' ? 'al pezzo' : u === 'l' ? 'al litro' : 'al kg';
