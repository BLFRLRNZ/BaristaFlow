/* ---------- lettura dei codici QR dalla fotocamera: per collegare un dispositivo inquadrando il QR di un altro ----------
   Safari su iPhone e iPad non ha un lettore di codici per le pagine web, quindi lo fa l'app, come i lettori classici:
   soglia adattiva sul grigio, i tre mirini (1:1:3:1:1), l'allineamento in basso a destra, la griglia campionata in
   prospettiva, poi formato, maschera, blocchi e correzione degli errori Reed-Solomon. Usa i pezzi della norma di qr.js. */

// la luce di ogni pixel, poi scuro o chiaro con una soglia che segue la luce della zona (blocchi di 8×8)
function qrlBinario(img) {
  const {data, width: w, height: h} = img, g = new Uint8Array(w * h);
  for (let i = 0, j = 0; i < g.length; i++, j += 4) g[i] = (data[j] * 77 + data[j + 1] * 150 + data[j + 2] * 29) >> 8;
  const B = 8, bw = Math.ceil(w / B), bh = Math.ceil(h / B), media = new Float32Array(bw * bh);
  for (let by = 0; by < bh; by++) for (let bx = 0; bx < bw; bx++) {
    let min = 255, max = 0, somma = 0, n = 0;
    for (let y = by * B, ym = Math.min(h, y + B); y < ym; y++) for (let x = bx * B, xm = Math.min(w, x + B), r = y * w; x < xm; x++) {
      const v = g[r + x]; somma += v; n++; if (v < min) min = v; if (v > max) max = v;
    }
    let m = somma / n;
    if (max - min <= 24) {   // zona senza contrasto: è sfondo chiaro, a meno che i vicini già visti dicano di no
      m = min / 2;
      if (by > 0 && bx > 0) { const v = (media[(by - 1) * bw + bx] + 2 * media[by * bw + bx - 1] + media[(by - 1) * bw + bx - 1]) / 4; if (min < v) m = v; }
    }
    media[by * bw + bx] = m;
  }
  const bin = new Uint8Array(w * h), lim = (v, a) => v < 0 ? 0 : v > a ? a : v;
  for (let by = 0; by < bh; by++) for (let bx = 0; bx < bw; bx++) {
    let s = 0;
    for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) s += media[lim(by + dy, bh - 1) * bw + lim(bx + dx, bw - 1)];
    const soglia = s / 25;
    for (let y = by * B, ym = Math.min(h, y + B); y < ym; y++) for (let x = bx * B, xm = Math.min(w, x + B), r = y * w; x < xm; x++) bin[r + x] = g[r + x] <= soglia ? 1 : 0;
  }
  return bin;
}

/* --- i mirini: scuro, chiaro, scuro largo tre, chiaro, scuro (1:1:3:1:1) sulle righe, confermato in verticale,
   in orizzontale e in diagonale. Ogni mirino vero si trova su più righe: «n» conta quante volte --- */
function qrlCroce(st, tolleranza = 2) {
  const tot = st[0] + st[1] + st[2] + st[3] + st[4];
  if (tot < 7 || !st[0] || !st[1] || !st[2] || !st[3] || !st[4]) return false;
  const m = tot / 7, v = Math.max(m / tolleranza, 1.2);   // con moduli di 2-3 pixel, un pixel di scarto
  return Math.abs(m - st[0]) < v && Math.abs(m - st[1]) < v && Math.abs(3 * m - st[2]) < 3 * v && Math.abs(m - st[3]) < v && Math.abs(m - st[4]) < v;
}
// conta dal centro verso i due lati lungo una direzione (dx, dy): {c: il centro ritrovato, tot}, o null
function qrlConferma(bin, w, h, x0, y0, dx, dy, max, totale) {
  const st = [0, 0, 0, 0, 0], at = k => { const x = x0 + dx * k, y = y0 + dy * k; return x >= 0 && y >= 0 && x < w && y < h ? bin[y * w + x] : -1; };
  let k = 0;
  while (at(k) === 1) { st[2]++; k--; }
  if (at(k) < 0) return null;
  while (at(k) === 0 && st[1] <= max) { st[1]++; k--; }
  if (at(k) < 0 || st[1] > max) return null;
  while (at(k) === 1 && st[0] <= max) { st[0]++; k--; }
  if (st[0] > max) return null;
  k = 1;
  while (at(k) === 1) { st[2]++; k++; }
  if (at(k) < 0) return null;
  while (at(k) === 0 && st[3] < max) { st[3]++; k++; }
  if (at(k) < 0 || st[3] >= max) return null;
  while (at(k) === 1 && st[4] < max) { st[4]++; k++; }
  if (st[4] >= max) return null;
  const tot = st[0] + st[1] + st[2] + st[3] + st[4];
  if (5 * Math.abs(tot - totale) >= 2 * totale || !qrlCroce(st)) return null;
  return {c: k - st[4] - st[3] - st[2] / 2, tot};
}
function qrlDiagonale(bin, w, h, x, y) {
  const st = [0, 0, 0, 0, 0], at = k => { const a = x + k, b = y + k; return a >= 0 && b >= 0 && a < w && b < h ? bin[b * w + a] : -1; };
  let k = 0;
  while (at(k) === 1) { st[2]++; k--; }
  while (at(k) === 0) { st[1]++; k--; }
  while (at(k) === 1) { st[0]++; k--; }
  k = 1;
  while (at(k) === 1) { st[2]++; k++; }
  while (at(k) === 0) { st[3]++; k++; }
  while (at(k) === 1) { st[4]++; k++; }
  return qrlCroce(st, 1.333);
}
function qrlMirini(bin, w, h) {
  const centri = [], st = [0, 0, 0, 0, 0];
  const aggiungi = (x, y, s) => {
    for (const c of centri) if (Math.abs(c.x - x) <= s && Math.abs(c.y - y) <= s && (Math.abs(c.s - s) <= 1 || Math.abs(c.s - s) <= c.s)) {
      const n = c.n + 1; c.x = (c.x * c.n + x) / n; c.y = (c.y * c.n + y) / n; c.s = (c.s * c.n + s) / n; c.n = n; return;
    }
    centri.push({x, y, s, n: 1});
  };
  const prova = (x, y) => {   // x: la colonna dopo il quinto tratto
    const tot = st[0] + st[1] + st[2] + st[3] + st[4], cx = Math.floor(x - st[4] - st[3] - st[2] / 2);
    const v = qrlConferma(bin, w, h, cx, y, 0, 1, st[2], tot); if (!v) return false;
    const cy = Math.floor(y + v.c), o = qrlConferma(bin, w, h, cx, cy, 1, 0, st[2], tot); if (!o) return false;
    const fx = cx + o.c;
    if (!qrlDiagonale(bin, w, h, Math.floor(fx), cy)) return false;
    aggiungi(fx, y + v.c, (o.tot + v.tot) / 14);   // coordinate continue: il pixel i va da i a i+1
    return true;
  };
  const passo = Math.max(2, Math.floor(3 * h / (4 * 97)));
  for (let y = passo - 1; y < h; y += passo) {
    st.fill(0); let k = 0;
    for (let x = 0, r = y * w; x < w; x++) {
      if (bin[r + x]) { if (k & 1) k++; st[k]++; }
      else if (k & 1) st[k]++;
      else if (k === 4) {
        if (qrlCroce(st) && prova(x, y)) { st.fill(0); k = 0; continue; }
        st[0] = st[2]; st[1] = st[3]; st[2] = st[4]; st[3] = 1; st[4] = 0; k = 3;
      } else st[++k]++;
    }
    if (k === 4 && qrlCroce(st)) prova(w, y);
  }
  return centri;
}
const qrlDist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
// le terne che sembrano i tre mirini di un QR: un triangolo rettangolo isoscele, moduli della stessa grandezza
function qrlTerne(centri) {
  let c = centri.filter(x => x.n >= 2), sicuri = c.length >= 3;
  if (!sicuri) c = centri.slice();   // moduli piccoli: un mirino vero può comparire su una riga sola
  if (c.length > 12) c = c.sort((a, b) => b.n - a.n).slice(0, 12);
  c.sort((a, b) => a.s - b.s);
  const terne = [];
  for (let i = 0; i < c.length - 2; i++) for (let j = i + 1; j < c.length - 1; j++) for (let k = j + 1; k < c.length; k++) {
    if (c[k].s > c[i].s * 1.6) continue;
    const [a, b, d] = [qrlDist(c[i], c[j]) ** 2, qrlDist(c[j], c[k]) ** 2, qrlDist(c[i], c[k]) ** 2].sort((x, y) => x - y);
    if (a < (10 * c[i].s) ** 2) continue;   // i centri dei mirini distano almeno 14 moduli
    terne.push({p: [c[i], c[j], c[k]], d: (Math.abs(d - 2 * b) + Math.abs(d - 2 * a)) / d});
  }
  const out = [];
  for (const t of terne.filter(t => t.d < 1.4).sort((x, y) => x.d - y.d).slice(0, sicuri ? 4 : 2)) {
    const l = [qrlDist(t.p[1], t.p[2]), qrlDist(t.p[0], t.p[2]), qrlDist(t.p[0], t.p[1])].sort((a, b) => b - a);
    out.push(qrlOrdina(t.p));
    // con molta prospettiva il triangolo è quasi equilatero: anche gli altri vertici possono essere l'angolo in alto a sinistra
    if (sicuri && l[1] > l[0] * .85) out.push(qrlOrdina(t.p, 1));
    if (sicuri && l[2] > l[0] * .85) out.push(qrlOrdina(t.p, 2));
  }
  return out;
}
// in alto a sinistra il vertice opposto al lato più lungo (quale = 1, 2: al secondo, al terzo); gli altri due dal verso del triangolo
function qrlOrdina(p, quale = 0) {
  const t = [[qrlDist(p[1], p[2]), 0], [qrlDist(p[0], p[2]), 1], [qrlDist(p[0], p[1]), 2]].sort((a, b) => b[0] - a[0])[quale][1], B = p[t];
  let [A, C] = p.filter((_, i) => i !== t);
  if ((C.x - B.x) * (A.y - B.y) - (C.y - B.y) * (A.x - B.x) < 0) [A, C] = [C, A];
  return {bl: A, tl: B, tr: C};
}

/* --- la grandezza di un modulo dal centro di un mirino verso un altro: scuro, chiaro, scuro sono 3,5 moduli per parte --- */
function qrlCorsa(bin, w, h, x0, y0, x1, y1) {
  const ripido = Math.abs(y1 - y0) > Math.abs(x1 - x0);
  if (ripido) [x0, y0, x1, y1] = [y0, x0, y1, x1];
  const dx = Math.abs(x1 - x0), dy = Math.abs(y1 - y0), sx = x0 < x1 ? 1 : -1, sy = y0 < y1 ? 1 : -1;
  let err = -dx >> 1, stato = 0;
  for (let x = x0, y = y0; x !== x1 + sx; x += sx) {
    const rx = ripido ? y : x, ry = ripido ? x : y;
    if (rx < 0 || ry < 0 || rx >= w || ry >= h) break;
    if ((stato === 1) === (bin[ry * w + rx] === 1)) { if (stato === 2) return Math.hypot(x - x0, y - y0); stato++; }
    err += dy;
    if (err > 0) { if (y === y1) break; y += sy; err -= dx; }
  }
  return stato === 2 ? Math.hypot(x1 + sx - x0, y1 - y0) : NaN;
}
function qrlCorsaDoppia(bin, w, h, a, b) {
  const x0 = Math.floor(a.x), y0 = Math.floor(a.y), x1 = Math.floor(b.x), y1 = Math.floor(b.y);
  let r = qrlCorsa(bin, w, h, x0, y0, x1, y1), sc = 1, ox = x0 - (x1 - x0);
  if (ox < 0) { sc = x0 / (x0 - ox); ox = 0; } else if (ox >= w) { sc = (w - 1 - x0) / (ox - x0); ox = w - 1; }
  let oy = Math.floor(y0 - (y1 - y0) * sc); sc = 1;
  if (oy < 0) { sc = y0 / (y0 - oy); oy = 0; } else if (oy >= h) { sc = (h - 1 - y0) / (oy - y0); oy = h - 1; }
  ox = Math.floor(x0 + (ox - x0) * sc);
  r += qrlCorsa(bin, w, h, x0, y0, ox, oy);
  return r - 1;
}
function qrlModulo(bin, w, h, {tl, tr, bl}) {
  const verso = (a, b) => {
    const e1 = qrlCorsaDoppia(bin, w, h, a, b), e2 = qrlCorsaDoppia(bin, w, h, b, a);
    return isNaN(e1) ? e2 / 7 : isNaN(e2) ? e1 / 7 : (e1 + e2) / 14;
  };
  const a = verso(tl, tr), b = verso(tl, bl);
  return isNaN(a) ? b : isNaN(b) ? a : (a + b) / 2;
}

/* --- l'allineamento in basso a destra: dove la griglia 5×5 di moduli somiglia di più al disegno (scuro, anello chiaro, punto scuro) --- */
function qrlAllinea(bin, w, h, ex, ey, ux, uy, r, ms) {
  const punti = [];
  for (let j = -2; j <= 2; j++) for (let i = -2; i <= 2; i++) punti.push([i * ux.x + j * uy.x, i * ux.y + j * uy.y, Math.max(Math.abs(i), Math.abs(j)) === 1 ? 0 : 1]);
  const voto = (x, y) => {
    let s = 0;
    for (const [dx, dy, atteso] of punti) {
      const px = Math.floor(x + .5 + dx), py = Math.floor(y + .5 + dy);
      if (px >= 0 && py >= 0 && px < w && py < h && bin[py * w + px] === atteso) s++;
    }
    return s;
  };
  const x0 = Math.max(0, Math.floor(ex - r)), x1 = Math.min(w - 1, Math.ceil(ex + r)), y0 = Math.max(0, Math.floor(ey - r)), y1 = Math.min(h - 1, Math.ceil(ey + r));
  // prima a passi di mezzo modulo, poi pixel per pixel intorno al punto migliore
  const passo = Math.max(1, Math.floor(ms / 2));
  let best = 0, bx = 0, by = 0, bd = Infinity;
  for (let y = y0; y <= y1; y += passo) for (let x = x0; x <= x1; x += passo) {
    const s = voto(x, y), d = Math.hypot(x - ex, y - ey);
    if (s > best || (s === best && d < bd)) { best = s; bx = x; by = y; bd = d; }
  }
  if (best < 20) return null;
  const m = Math.ceil(ms), buoni = []; best = 0;
  for (let y = Math.max(0, by - m); y <= Math.min(h - 1, by + m); y++) for (let x = Math.max(0, bx - m); x <= Math.min(w - 1, bx + m); x++) {
    const s = voto(x, y);
    if (s > best) { best = s; buoni.length = 0; }
    if (s === best) buoni.push([x + .5, y + .5]);
  }
  if (best < 22) return null;
  let sx = 0, sy = 0;
  for (const [x, y] of buoni) { sx += x; sy += y; }
  return {x: sx / buoni.length, y: sy / buoni.length};
}

/* --- la prospettiva: l'omografia che porta quattro punti della griglia sui quattro punti dell'immagine --- */
function qrlOmografia(da, a) {
  const A = [];
  for (let i = 0; i < 4; i++) {
    const [x, y] = da[i], [X, Y] = a[i];
    A.push([x, y, 1, 0, 0, 0, -x * X, -y * X, X], [0, 0, 0, x, y, 1, -x * Y, -y * Y, Y]);
  }
  for (let c = 0; c < 8; c++) {   // Gauss con il pivot più grande
    let p = c; for (let r = c + 1; r < 8; r++) if (Math.abs(A[r][c]) > Math.abs(A[p][c])) p = r;
    if (Math.abs(A[p][c]) < 1e-12) return null;
    [A[c], A[p]] = [A[p], A[c]];
    for (let r = 0; r < 8; r++) if (r !== c) { const f = A[r][c] / A[c][c]; for (let k = c; k < 9; k++) A[r][k] -= f * A[c][k]; }
  }
  return A.map((r, i) => r[8] / r[i]);
}
function qrlCampiona(bin, w, h, H, n) {
  const mat = new Uint8Array(n * n);
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const gx = x + .5, gy = y + .5, d = H[6] * gx + H[7] * gy + 1;
    const px = Math.floor((H[0] * gx + H[1] * gy + H[2]) / d), py = Math.floor((H[3] * gx + H[4] * gy + H[5]) / d);
    if (!(px >= -2 && py >= -2 && px <= w + 1 && py <= h + 1)) return null;
    mat[y * n + x] = bin[Math.min(h - 1, Math.max(0, py)) * w + Math.min(w - 1, Math.max(0, px))];
  }
  return mat;
}

/* --- dalla matrice al testo --- */
const QRL_EXP = new Uint8Array(512), QRL_LOG = new Uint8Array(256);
for (let i = 0, x = 1; i < 255; i++) { QRL_EXP[i] = x; QRL_LOG[x] = i; x <<= 1; if (x & 0x100) x ^= 0x11d; }
for (let i = 255; i < 512; i++) QRL_EXP[i] = QRL_EXP[i - 255];
const qrlPer = (a, b) => a && b ? QRL_EXP[QRL_LOG[a] + QRL_LOG[b]] : 0;
const qrlDiv = (a, b) => a ? QRL_EXP[QRL_LOG[a] + 255 - QRL_LOG[b]] : 0;
const qrlBit = x => { let n = 0; for (; x; x &= x - 1) n++; return n; };
/* Reed-Solomon: corregge fino a ec/2 byte sbagliati di un blocco (Berlekamp-Massey, Chien, Forney); null se non si può */
function qrlRS(cw, ec) {
  const n = cw.length, S = new Array(ec);
  let tutti0 = true;
  for (let j = 0; j < ec; j++) { let s = 0; const a = QRL_EXP[j]; for (let i = 0; i < n; i++) s = qrlPer(s, a) ^ cw[i]; S[j] = s; if (s) tutti0 = false; }
  if (tutti0) return cw;
  let C = [1], B = [1], L = 0, m = 1, b = 1;
  for (let k = 0; k < ec; k++) {
    let d = S[k];
    for (let i = 1; i <= L; i++) d ^= qrlPer(C[i] || 0, S[k - i]);
    if (!d) { m++; continue; }
    const T = C.slice(), f = qrlDiv(d, b);
    while (C.length < B.length + m) C.push(0);
    for (let i = 0; i < B.length; i++) C[i + m] ^= qrlPer(f, B[i]);
    if (2 * L <= k) { L = k + 1 - L; B = T; b = d; m = 1; } else m++;
  }
  if (2 * L > ec) return null;
  const pos = [];
  for (let p = 0; p < n; p++) {
    const inv = QRL_EXP[(255 - (n - 1 - p) % 255) % 255];
    let v = 0; for (let k = C.length - 1; k >= 0; k--) v = qrlPer(v, inv) ^ C[k];
    if (!v) pos.push(p);
  }
  if (pos.length !== L) return null;
  const O = new Array(ec).fill(0);
  for (let i = 0; i < ec; i++) for (let k = 0; k <= i && k < C.length; k++) O[i] ^= qrlPer(C[k], S[i - k]);
  const out = Array.from(cw);
  for (const p of pos) {
    const e = (n - 1 - p) % 255, X = QRL_EXP[e], inv = QRL_EXP[(255 - e) % 255];
    let num = 0; for (let k = ec - 1; k >= 0; k--) num = qrlPer(num, inv) ^ O[k];
    let den = 0; for (let k = 1; k < C.length; k += 2) { let t = C[k]; for (let q = 0; q < k - 1; q++) t = qrlPer(t, inv); den ^= t; }
    if (!den) return null;
    out[p] ^= qrlPer(X, qrlDiv(num, den));
  }
  for (let j = 0; j < ec; j++) { let s = 0; const a = QRL_EXP[j]; for (let i = 0; i < n; i++) s = qrlPer(s, a) ^ out[i]; if (s) return null; }
  return out;
}
// i segmenti: numeri, lettere e cifre, byte (UTF-8), con l'eventuale ECI che si salta
function qrlSegmenti(byte, v) {
  const tot = byte.length * 8, out = [];
  let pos = 0;
  const leggi = n => { let r = 0; for (let i = 0; i < n; i++, pos++) r = r * 2 + ((byte[pos >> 3] >> (7 - (pos & 7))) & 1); return r; };
  const conta = {1: [10, 12, 14], 2: [9, 11, 13], 4: [8, 16, 16]}, fascia = v < 10 ? 0 : v < 27 ? 1 : 2, AN = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ $%*+-./:';
  while (pos + 4 <= tot) {
    const modo = leggi(4);
    if (modo === 0) break;
    if (modo === 7) { const b = leggi(8); if (b & 0x80) leggi((b & 0x40) ? 16 : 8); continue; }
    if (!conta[modo]) return null;   // kanji e simili: non servono qui
    let n = leggi(conta[modo][fascia]);
    if (modo === 4) { if (pos + n * 8 > tot) return null; while (n--) out.push(leggi(8)); }
    else if (modo === 1) {
      for (; n >= 3; n -= 3) { const x = leggi(10); if (x > 999) return null; out.push(...String(x).padStart(3, '0').split('').map(c => c.charCodeAt(0))); }
      if (n === 2) { const x = leggi(7); if (x > 99) return null; out.push(...String(x).padStart(2, '0').split('').map(c => c.charCodeAt(0))); }
      else if (n === 1) { const x = leggi(4); if (x > 9) return null; out.push(48 + x); }
    } else {
      for (; n >= 2; n -= 2) { const x = leggi(11); if (x >= 45 * 45) return null; out.push(AN.charCodeAt(Math.floor(x / 45)), AN.charCodeAt(x % 45)); }
      if (n === 1) { const x = leggi(6); if (x >= 45) return null; out.push(AN.charCodeAt(x)); }
    }
    if (pos > tot) return null;
  }
  try { return new TextDecoder('utf-8', {fatal: true}).decode(new Uint8Array(out)); }
  catch { return String.fromCharCode(...out); }   // ISO-8859-1, come dice la norma senza ECI
}
const QRL_ORDINE = new Map();   // l'ordine dei moduli dei dati, per versione: si calcola una volta
// la matrice campionata (n×n, 1 = scuro): il testo, {versione} se il codice dice un'altra grandezza, o null
function qrlDecodifica(mat, n) {
  const v = (n - 17) / 4, leggi = pos => pos.reduce((b, [x, y], i) => b | (mat[y * n + x] << i), 0);
  let fmt = null, df = 4;
  for (const copia of qrFormatoPos(n)) {
    const f = leggi(copia);
    for (const l of ['L', 'M', 'Q', 'H']) for (let k = 0; k < 8; k++) { const d = qrlBit(f ^ qrFormatoBit(l, k)); if (d < df) { df = d; fmt = {l, k}; } }
  }
  if (!fmt) return null;
  if (v >= 7) {
    let vv = 0, dv = 4;
    for (const copia of qrVersionePos(n)) { const x = leggi(copia); for (let k = 7; k <= 40; k++) { const d = qrlBit(x ^ qrVersioneBit(k)); if (d < dv) { dv = d; vv = k; } } }
    if (vv && vv !== v) return {versione: vv};
  }
  if (!QRL_ORDINE.has(v)) QRL_ORDINE.set(v, qrOrdine(n, qrFissi(v).fisso));
  const ordine = QRL_ORDINE.get(v), mk = QR_MASCHERE[fmt.k], {nb, ec, grezzi, corti, lungo} = qrStruttura(v, fmt.l);
  const parole = new Uint8Array(grezzi);
  for (let i = 0; i < grezzi * 8; i++) { const [x, y] = ordine[i]; parole[i >> 3] |= ((mat[y * n + x] ^ (mk(x, y) ? 1 : 0)) & 1) << (7 - (i & 7)); }
  const blocchi = Array.from({length: nb}, () => []), corto = lungo - ec;
  let p = 0;
  for (let i = 0; i <= corto; i++) for (let j = 0; j < nb; j++) if (i < corto || j >= corti) blocchi[j].push(parole[p++]);
  const lunghi = blocchi.map(b => b.length);
  for (let i = 0; i < ec; i++) for (let j = 0; j < nb; j++) blocchi[j].push(parole[p++]);
  const dati = [];
  for (let j = 0; j < nb; j++) { const r = qrlRS(blocchi[j], ec); if (!r) return null; for (let i = 0; i < lunghi[j]; i++) dati.push(r[i]); }
  return qrlSegmenti(dati, v);
}

/* --- tutto insieme: un'immagine ({data, width, height} RGBA, come getImageData) → il testo del QR, o null --- */
function qrLeggi(img, tempo = Infinity) {   // tempo: millisecondi al massimo, poi si passa al fotogramma dopo
  const {width: w, height: h} = img, fine = Date.now() + tempo;
  if (!(w >= 21 && h >= 21)) return null;
  const bin = qrlBinario(img);
  for (const t of qrlTerne(qrlMirini(bin, w, h))) {
    if (Date.now() > fine) return null;
    const ms = qrlModulo(bin, w, h, t);
    if (!(ms >= 1)) continue;
    const stima = (qrlDist(t.tl, t.tr) + qrlDist(t.tl, t.bl)) / 2 / ms + 7, prove = [], fatte = new Set();
    for (let n = 21; n <= 177; n += 4) if (Math.abs(n - stima) <= 8) prove.push(n);
    prove.sort((a, b) => Math.abs(a - stima) - Math.abs(b - stima));
    while (prove.length && Date.now() <= fine) {
      const n = prove.shift(); if (fatte.has(n)) continue; fatte.add(n);
      const r = qrlGriglia(bin, w, h, t, n, ms);
      if (typeof r === 'string') return r;
      if (r?.versione && !fatte.has(17 + 4 * r.versione)) prove.unshift(17 + 4 * r.versione);   // la grandezza scritta nel codice
    }
  }
  return null;
}
function qrlGriglia(bin, w, h, {tl, tr, bl}, n, ms) {
  const quarto = {x: tr.x - tl.x + bl.x, y: tr.y - tl.y + bl.y}, angoli = [];
  if (n > 21) {   // dalla versione 2 c'è l'allineamento in basso a destra, 3 moduli più in dentro dell'angolo
    const k = 1 - 3 / (n - 7), ex = tl.x + k * (quarto.x - tl.x), ey = tl.y + k * (quarto.y - tl.y);
    const ux = {x: (tr.x - tl.x) / (n - 7), y: (tr.y - tl.y) / (n - 7)}, uy = {x: (bl.x - tl.x) / (n - 7), y: (bl.y - tl.y) / (n - 7)};
    for (const f of [4, 8, 16]) { const a = qrlAllinea(bin, w, h, ex, ey, ux, uy, f * ms, ms); if (a) { angoli.push([a, n - 6.5]); break; } }
  }
  angoli.push([quarto, n - 3.5]);   // e, se non basta, il quarto angolo del parallelogramma
  let esito = null;
  for (const [br, s] of angoli) {
    const H = qrlOmografia([[3.5, 3.5], [n - 3.5, 3.5], [s, s], [3.5, n - 3.5]], [[tl.x, tl.y], [tr.x, tr.y], [br.x, br.y], [bl.x, bl.y]]);
    const mat = H && qrlCampiona(bin, w, h, H, n);
    if (!mat) continue;
    const r = qrlDecodifica(mat, n);
    if (typeof r === 'string') return r;
    esito = esito || r;
  }
  return esito;
}
