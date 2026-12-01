/* ---------- codice QR: per collegare un altro dispositivo inquadrandolo con la fotocamera ----------
   Testo in byte (UTF-8), correzione degli errori M (si legge anche con un 15% di moduli rovinati), la versione più
   piccola che basta e la maschera con meno penalità, come vuole la norma ISO/IEC 18004. Disegnato in SVG. */
const QR_EC = {   // codici di correzione per blocco, per versione (1-40; lo 0 non si usa)
  L: [-1, 7, 10, 15, 20, 26, 18, 20, 24, 30, 18, 20, 24, 26, 30, 22, 24, 28, 30, 28, 28, 28, 28, 30, 30, 26, 28, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30],
  M: [-1, 10, 16, 26, 18, 24, 16, 18, 22, 22, 26, 30, 22, 22, 24, 24, 28, 28, 26, 26, 26, 26, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28],
  Q: [-1, 13, 22, 18, 26, 18, 24, 18, 22, 20, 24, 28, 26, 24, 20, 30, 24, 28, 28, 26, 30, 28, 30, 30, 30, 30, 28, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30],
  H: [-1, 17, 28, 22, 16, 22, 28, 26, 26, 24, 28, 24, 28, 22, 24, 24, 30, 28, 28, 26, 28, 30, 24, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30]
};
const QR_BLOCCHI = {   // blocchi di correzione, per versione
  L: [-1, 1, 1, 1, 1, 1, 2, 2, 2, 2, 4, 4, 4, 4, 4, 6, 6, 6, 6, 7, 8, 8, 9, 9, 10, 12, 12, 12, 13, 14, 15, 16, 17, 18, 19, 19, 20, 21, 22, 24, 25],
  M: [-1, 1, 1, 1, 2, 2, 4, 4, 4, 5, 5, 5, 8, 9, 9, 10, 10, 11, 13, 14, 16, 17, 17, 18, 20, 21, 23, 25, 26, 28, 29, 31, 33, 35, 37, 38, 40, 43, 45, 47, 49],
  Q: [-1, 1, 1, 2, 2, 4, 4, 6, 6, 8, 8, 8, 10, 12, 16, 12, 17, 16, 18, 21, 20, 23, 23, 25, 27, 29, 34, 34, 35, 38, 40, 43, 45, 48, 51, 53, 56, 59, 62, 65, 68],
  H: [-1, 1, 1, 2, 4, 4, 4, 5, 6, 8, 8, 11, 11, 16, 16, 18, 16, 19, 21, 25, 25, 25, 34, 30, 32, 35, 37, 40, 42, 45, 48, 51, 54, 57, 60, 63, 66, 70, 74, 77, 81]
};
const QR_LIVELLO = {L: 1, M: 0, Q: 3, H: 2};   // i due bit del livello nel formato
const QR_MASCHERE = [(x, y) => (x + y) % 2 === 0, (x, y) => y % 2 === 0, x => x % 3 === 0, (x, y) => (x + y) % 3 === 0,
  (x, y) => (Math.floor(x / 3) + Math.floor(y / 2)) % 2 === 0, (x, y) => x * y % 2 + x * y % 3 === 0,
  (x, y) => (x * y % 2 + x * y % 3) % 2 === 0, (x, y) => ((x + y) % 2 + x * y % 3) % 2 === 0];
// moduli per i dati (tutto tranne i disegni fissi) e quanti byte di dati ci stanno
const qrModuli = v => { let r = (16 * v + 128) * v + 64; if (v >= 2) { const a = Math.floor(v / 7) + 2; r -= (25 * a - 10) * a - 55; if (v >= 7) r -= 36; } return r; };
const qrCapienza = (v, l) => Math.floor(qrModuli(v) / 8) - QR_EC[l][v] * QR_BLOCCHI[l][v];
// Reed-Solomon nel campo GF(256) con il polinomio 0x11D
function qrPer(x, y) { let z = 0; for (let i = 7; i >= 0; i--) { z = (z << 1) ^ ((z >>> 7) * 0x11d); z ^= ((y >>> i) & 1) * x; } return z; }
function qrDivisore(grado) {
  const r = new Array(grado - 1).fill(0).concat([1]);
  for (let i = 0, radice = 1; i < grado; i++, radice = qrPer(radice, 2)) for (let j = 0; j < r.length; j++) { r[j] = qrPer(r[j], radice); if (j + 1 < r.length) r[j] ^= r[j + 1]; }
  return r;
}
function qrResto(dati, div) {
  const r = div.map(() => 0);
  for (const b of dati) { const f = b ^ r.shift(); r.push(0); div.forEach((c, i) => { r[i] ^= qrPer(c, f); }); }
  return r;
}
// penalità di una matrice: file lunghe dello stesso colore, quadrati 2×2, motivi simili ai mirini, troppo scuro o troppo chiaro
function qrPenalita(m) {
  const n = m.length; let p = 0;
  const linee = get => {
    for (let a = 0; a < n; a++) {
      for (let b = 1, fila = 1; b <= n; b++) {
        if (b < n && get(a, b) === get(a, b - 1)) fila++;
        else { if (fila >= 5) p += fila - 2; fila = 1; }
      }
      for (let b = 0; b + 11 <= n; b++) {
        let s = ''; for (let k = 0; k < 11; k++) s += get(a, b + k) ? 1 : 0;
        if (s === '10111010000' || s === '00001011101') p += 40;
      }
    }
  };
  linee((a, b) => m[a][b]); linee((a, b) => m[b][a]);
  for (let y = 0; y + 1 < n; y++) for (let x = 0; x + 1 < n; x++) { const c = m[y][x]; if (c === m[y][x + 1] && c === m[y + 1][x] && c === m[y + 1][x + 1]) p += 3; }
  let scuri = 0; for (const r of m) for (const c of r) if (c) scuri++;
  return p + Math.max(0, Math.ceil(Math.abs(scuri * 20 - n * n * 10) / (n * n)) - 1) * 10;
}
/* i pezzi della norma che servono sia per disegnare sia per leggere (qrleggi.js) */
// i blocchi della correzione: quanti, byte di correzione per blocco, quanti blocchi corti, lunghezza di un blocco lungo
function qrStruttura(v, l) {
  const nb = QR_BLOCCHI[l][v], ec = QR_EC[l][v], grezzi = Math.floor(qrModuli(v) / 8);
  return {nb, ec, grezzi, corti: nb - grezzi % nb, lungo: Math.floor(grezzi / nb)};
}
// i 15 bit del formato (livello e maschera, con il loro codice di controllo) e i 18 della versione, dalla 7
function qrFormatoBit(l, k) {
  const d = QR_LIVELLO[l] << 3 | k; let r = d;
  for (let i = 0; i < 10; i++) r = (r << 1) ^ ((r >>> 9) * 0x537);
  return (d << 10 | r) ^ 0x5412;
}
function qrVersioneBit(v) { let r = v; for (let i = 0; i < 12; i++) r = (r << 1) ^ ((r >>> 11) * 0x1f25); return v << 12 | r; }
// dove stanno i bit, nelle due copie: [x, y] del bit 0, 1, 2…
function qrFormatoPos(n) {
  const a = [], b = [];
  for (let i = 0; i <= 5; i++) a.push([8, i]);
  a.push([8, 7], [8, 8], [7, 8]);
  for (let i = 9; i < 15; i++) a.push([14 - i, 8]);
  for (let i = 0; i < 8; i++) b.push([n - 1 - i, 8]);
  for (let i = 8; i < 15; i++) b.push([8, n - 15 + i]);
  return [a, b];
}
function qrVersionePos(n) {
  const a = [], b = [];
  for (let i = 0; i < 18; i++) { const p = n - 11 + i % 3, c = Math.floor(i / 3); a.push([p, c]); b.push([c, p]); }
  return [a, b];
}
// i centri degli allineamenti, sulle righe e sulle colonne
function qrAllineamenti(v) {
  if (v < 2) return [];
  const n = v * 4 + 17, quanti = Math.floor(v / 7) + 2, passo = v === 32 ? 26 : Math.ceil((v * 4 + 4) / (quanti * 2 - 2)) * 2, al = [6];
  for (let pos = n - 7; al.length < quanti; pos -= passo) al.splice(1, 0, pos);
  return al;
}
// i disegni fissi: righe di sincronia, i tre mirini, gli allineamenti, i posti di formato e versione
function qrFissi(v) {
  const n = v * 4 + 17, m = Array.from({length: n}, () => new Array(n).fill(false)), fisso = Array.from({length: n}, () => new Array(n).fill(false));
  const fm = (x, y, scuro) => { m[y][x] = scuro; fisso[y][x] = true; };
  for (let i = 0; i < n; i++) { fm(6, i, i % 2 === 0); fm(i, 6, i % 2 === 0); }
  for (const [cx, cy] of [[3, 3], [n - 4, 3], [3, n - 4]]) for (let dy = -4; dy <= 4; dy++) for (let dx = -4; dx <= 4; dx++) {
    const d = Math.max(Math.abs(dx), Math.abs(dy)), x = cx + dx, y = cy + dy;
    if (x >= 0 && x < n && y >= 0 && y < n) fm(x, y, d !== 2 && d !== 4);
  }
  const al = qrAllineamenti(v);
  al.forEach((a, i) => al.forEach((b, j) => {
    if ((i === 0 && j === 0) || (i === 0 && j === al.length - 1) || (i === al.length - 1 && j === 0)) return;   // dove ci sono i mirini
    for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) fm(a + dx, b + dy, Math.max(Math.abs(dx), Math.abs(dy)) !== 1);
  }));
  for (const copia of qrFormatoPos(n)) for (const [x, y] of copia) fm(x, y, false);   // i bit veri li scrive chi disegna
  fm(8, n - 8, true);   // il modulo sempre scuro
  if (v >= 7) { const b = qrVersioneBit(v); for (const copia of qrVersionePos(n)) copia.forEach(([x, y], i) => fm(x, y, ((b >>> i) & 1) === 1)); }
  return {n, m, fisso};
}
// l'ordine dei moduli dei dati: a zigzag dal basso a destra, due colonne per volta, saltando i disegni fissi
function qrOrdine(n, fisso) {
  const pos = [];
  for (let destra = n - 1; destra >= 1; destra -= 2) {
    if (destra === 6) destra = 5;
    for (let vert = 0; vert < n; vert++) for (let j = 0; j < 2; j++) {
      const x = destra - j, y = ((destra + 1) & 2) === 0 ? n - 1 - vert : vert;
      if (!fisso[y][x]) pos.push([x, y]);
    }
  }
  return pos;
}
/* la matrice di moduli (true = scuro), senza il margine. livello e maschera si possono scegliere (per le prove) */
function qrMatrice(testo, livello = 'M', maschera = -1) {
  const l = QR_LIVELLO[livello] == null ? 'M' : livello, byte = [...new TextEncoder().encode(String(testo))];
  let v = 1;
  while (v <= 40 && 4 + (v < 10 ? 8 : 16) + byte.length * 8 > qrCapienza(v, l) * 8) v++;
  if (v > 40) throw new Error('testo troppo lungo per un codice QR');
  // i bit: modo «byte», lunghezza, i byte, la fine, il riempimento
  const bit = [], metti = (x, quanti) => { for (let i = quanti - 1; i >= 0; i--) bit.push((x >>> i) & 1); }, cap = qrCapienza(v, l) * 8;
  metti(4, 4); metti(byte.length, v < 10 ? 8 : 16); byte.forEach(b => metti(b, 8));
  metti(0, Math.min(4, cap - bit.length)); metti(0, (8 - bit.length % 8) % 8);
  for (let pad = 0xec; bit.length < cap; pad ^= 0xec ^ 0x11) metti(pad, 8);
  const dati = []; for (let i = 0; i < bit.length; i += 8) dati.push(bit.slice(i, i + 8).reduce((a, b) => a << 1 | b, 0));
  // la correzione degli errori, blocco per blocco, poi i blocchi intrecciati
  const {nb, ec, corti, lungo} = qrStruttura(v, l), div = qrDivisore(ec), blocchi = [];
  for (let i = 0, k = 0; i < nb; i++) {
    const d = dati.slice(k, k + lungo - ec + (i < corti ? 0 : 1)); k += d.length;
    const r = qrResto(d, div); if (i < corti) d.push(0);
    blocchi.push(d.concat(r));
  }
  const parole = [];
  for (let i = 0; i < blocchi[0].length; i++) blocchi.forEach((b, j) => { if (i !== lungo - ec || j >= corti) parole.push(b[i]); });
  // i disegni fissi, poi i dati
  const {n, m, fisso} = qrFissi(v);
  const formato = k => { const b = qrFormatoBit(l, k); for (const copia of qrFormatoPos(n)) copia.forEach(([x, y], i) => { m[y][x] = ((b >>> i) & 1) === 1; }); };
  qrOrdine(n, fisso).forEach(([x, y], i) => { if (i < parole.length * 8) m[y][x] = ((parole[i >>> 3] >>> (7 - (i & 7))) & 1) === 1; });
  // la maschera: quella chiesta, o quella con meno penalità
  const applica = k => { for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (!fisso[y][x] && QR_MASCHERE[k](x, y)) m[y][x] = !m[y][x]; };
  let scelta = maschera;
  if (!(scelta >= 0 && scelta <= 7)) {
    let minimo = Infinity;
    for (let k = 0; k < 8; k++) { applica(k); formato(k); const p = qrPenalita(m); if (p < minimo) { minimo = p; scelta = k; } applica(k); }
  }
  applica(scelta); formato(scelta);
  return m;
}
/* in SVG, nero su bianco (anche con il tema scuro: i lettori vogliono così) e con il margine di 4 moduli */
function qrSvg(testo, etichetta = 'Codice QR') {
  const m = qrMatrice(testo), n = m.length, q = 4, t = n + q * 2;
  let d = '';
  m.forEach((r, y) => { for (let x = 0; x < n; x++) { if (!r[x]) continue; let k = x; while (k + 1 < n && r[k + 1]) k++; d += `M${x + q} ${y + q}h${k - x + 1}v1h-${k - x + 1}z`; x = k; } });
  return `<svg viewBox="0 0 ${t} ${t}" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="${esc(etichetta)}" shape-rendering="crispEdges"><rect width="${t}" height="${t}" fill="#fff"/><path d="${d}" fill="#000"/></svg>`;
}
