/* ---------- file Excel (.xlsx) senza librerie ----------
   Un .xlsx è uno zip di file XML (Office Open XML). Qui si scrive quello che serve per un foglio pulito: intestazione
   in grassetto con i filtri e ferma in alto, larghezza delle colonne, date vere, importi in euro e righe dei totali con
   le formule (SUBTOTALE: con un filtro sommano solo le righe che si vedono). Lo zip è senza compressione: i file sono
   piccoli e così basta il CRC32. Le stringhe stanno nelle celle (inlineStr): niente tabella delle stringhe condivise.

   xlsx([{nome, colonne: [{titolo, larghezza, tipo}], righe: [[...]], totali: {etichetta, colonne: [indici]}, dopo: tot => [[...]], filtri}])
   dopo: le righe da aggiungere in fondo, date da una funzione che riceve la riga dei totali (contata da 0: in Excel è tot + 1).
   filtri: false per un foglio senza i filtri dell'intestazione. Stampato, ogni foglio sta largo in una pagina e ripete l'intestazione.
   tipo: 'testo' (di partenza), 'data' (AAAA-MM-GG), 'euro', 'numero', 'pct'. Una cella può essere anche {f: 'formula', v}
   o {t: 'testo', s: 'b'} per il grassetto. Rende un Uint8Array. */
const XL_STILE = {testo: 0, intesta: 1, data: 2, euro: 3, numero: 4, pct: 5, totEt: 6, totEuro: 7, totNum: 8, grassetto: 9, titolo: 10, nota: 11};
const xlEsc = s => String(s ?? '').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f￾￿]/g, '').replace(/[&<>"]/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;'}[c]));
const xlCol = n => { let s = ''; n++; while (n > 0) { const m = (n - 1) % 26; s = String.fromCharCode(65 + m) + s; n = Math.floor((n - 1) / 26); } return s; };
const xlRif = (c, r) => xlCol(c) + (r + 1);
const xlSerie = iso => (Date.UTC(+iso.slice(0, 4), +iso.slice(5, 7) - 1, +iso.slice(8, 10)) - Date.UTC(1899, 11, 30)) / 864e5;   // giorni dal 30/12/1899, come conta Excel
const xlNome = s => String(s || 'Foglio').replace(/[\[\]:*?/\\]/g, ' ').replace(/^'+|'+$/g, '').trim().slice(0, 31) || 'Foglio';

function xlCella(v, tipo, c, r) {
  const ref = xlRif(c, r);
  if (v == null || v === '' || (typeof v === 'number' && !isFinite(v))) return '';
  if (typeof v === 'object' && v.f) {   // formula, con il valore già calcolato (lo mostra anche chi non ricalcola)
    const s = v.s != null ? v.s : XL_STILE[tipo] ?? 0;
    return `<c r="${ref}" s="${s}"><f>${xlEsc(v.f)}</f>${v.v != null && isFinite(v.v) ? `<v>${+v.v}</v>` : ''}</c>`;
  }
  if (typeof v === 'object' && v.t != null) {   // testo con uno stile: {t, s: 'b' | 'titolo' | 'nota'}
    const s = v.s === 'b' ? XL_STILE.grassetto : XL_STILE[v.s] ?? 0;
    return `<c r="${ref}" s="${s}" t="inlineStr"><is><t xml:space="preserve">${xlEsc(v.t)}</t></is></c>`;
  }
  if (tipo === 'data' && validIso(String(v))) return `<c r="${ref}" s="${XL_STILE.data}"><v>${xlSerie(String(v))}</v></c>`;
  if (typeof v === 'number') return `<c r="${ref}" s="${XL_STILE[tipo] ?? XL_STILE.numero}"><v>${Math.round(v * 1e6) / 1e6}</v></c>`;
  return `<c r="${ref}" s="0" t="inlineStr"><is><t xml:space="preserve">${xlEsc(v)}</t></is></c>`;
}
function xlFoglio(f) {
  const cols = f.colonne, nc = cols.length, righe = f.righe || [], prima = 1, ultima = righe.length;   // dati dalla riga 2
  const out = [`<row r="1">${cols.map((c, i) => `<c r="${xlRif(i, 0)}" s="${XL_STILE.intesta}" t="inlineStr"><is><t xml:space="preserve">${xlEsc(c.titolo)}</t></is></c>`).join('')}</row>`];
  righe.forEach((rg, j) => { out.push(`<row r="${j + 2}">${rg.map((v, i) => xlCella(v, cols[i]?.tipo || 'testo', i, j + 1)).join('')}</row>`); });
  let r = righe.length + 1;
  if (f.totali && righe.length) {   // la riga dei totali, con SUBTOTALE: con un filtro somma solo quello che si vede
    const somme = new Set(f.totali.colonne);
    const celle = cols.map((c, i) => {
      if (i === 0) return `<c r="${xlRif(i, r)}" s="${XL_STILE.totEt}" t="inlineStr"><is><t>${xlEsc(f.totali.etichetta || 'Totale')}</t></is></c>`;
      if (!somme.has(i)) return `<c r="${xlRif(i, r)}" s="${XL_STILE.totEt}"/>`;
      const v = righe.reduce((t, rg) => t + (typeof rg[i] === 'number' && isFinite(rg[i]) ? rg[i] : typeof rg[i] === 'object' && rg[i]?.v != null ? +rg[i].v : 0), 0);
      return `<c r="${xlRif(i, r)}" s="${c.tipo === 'euro' ? XL_STILE.totEuro : XL_STILE.totNum}"><f>SUBTOTAL(9,${xlRif(i, prima)}:${xlRif(i, ultima)})</f><v>${Math.round(v * 100) / 100}</v></c>`;
    });
    out.push(`<row r="${r + 1}">${celle.join('')}</row>`);
    f._tot = r; r++;
  }
  for (const rg of f.dopo?.(f._tot) || []) { r++; out.push(`<row r="${r}">${rg.map((v, i) => xlCella(v, cols[i]?.tipo || 'testo', i, r - 1)).join('')}</row>`); }
  const fine = xlRif(nc - 1, Math.max(1, righe.length));
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">`
    + `<sheetPr><pageSetUpPr fitToPage="1"/></sheetPr><sheetViews><sheetView workbookViewId="0"${f.zoom ? ` zoomScale="${f.zoom}"` : ''}>${righe.length ? '<pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/><selection pane="bottomLeft" activeCell="A2" sqref="A2"/>' : ''}</sheetView></sheetViews>`
    + `<sheetFormatPr defaultRowHeight="15"/><cols>${cols.map((c, i) => `<col min="${i + 1}" max="${i + 1}" width="${c.larghezza || 14}" customWidth="1"/>`).join('')}</cols>`
    + `<sheetData>${out.join('')}</sheetData>${f.filtri !== false && righe.length ? `<autoFilter ref="A1:${fine}"/>` : ''}`
    + `<pageMargins left="0.5" right="0.5" top="0.6" bottom="0.6" header="0.3" footer="0.3"/><pageSetup paperSize="9" orientation="landscape" fitToWidth="1" fitToHeight="0"/></worksheet>`;
}
const XL_STILI = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">`
  + '<numFmts count="4"><numFmt numFmtId="164" formatCode="#,##0.00\\ &quot;€&quot;"/><numFmt numFmtId="165" formatCode="dd/mm/yyyy"/><numFmt numFmtId="166" formatCode="#,##0.###"/><numFmt numFmtId="167" formatCode="0.0%"/></numFmts>'
  + '<fonts count="4"><font><sz val="11"/><name val="Calibri"/><family val="2"/></font><font><b/><sz val="11"/><name val="Calibri"/><family val="2"/></font><font><b/><sz val="14"/><name val="Calibri"/><family val="2"/></font><font><i/><sz val="10"/><color rgb="FF595959"/><name val="Calibri"/><family val="2"/></font></fonts>'
  + '<fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FFE8EEEA"/><bgColor indexed="64"/></patternFill></fill></fills>'
  + '<borders count="3"><border><left/><right/><top/><bottom/><diagonal/></border><border><left/><right/><top/><bottom style="thin"><color rgb="FF8EA096"/></bottom><diagonal/></border><border><left/><right/><top style="thin"><color rgb="FF333333"/></top><bottom/><diagonal/></border></borders>'
  + '<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>'
  + '<cellXfs count="12">'
  + '<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>'                                                         // 0 testo
  + '<xf numFmtId="0" fontId="1" fillId="2" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1"><alignment vertical="center" wrapText="1"/></xf>'   // 1 intestazione
  + '<xf numFmtId="165" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"><alignment horizontal="left"/></xf>'        // 2 data
  + '<xf numFmtId="164" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>'                                // 3 euro
  + '<xf numFmtId="166" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>'                                // 4 numero
  + '<xf numFmtId="167" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>'                                // 5 percentuale
  + '<xf numFmtId="0" fontId="1" fillId="0" borderId="2" xfId="0" applyFont="1" applyBorder="1"/>'                          // 6 totale: etichetta
  + '<xf numFmtId="164" fontId="1" fillId="0" borderId="2" xfId="0" applyNumberFormat="1" applyFont="1" applyBorder="1"/>'  // 7 totale: euro
  + '<xf numFmtId="166" fontId="1" fillId="0" borderId="2" xfId="0" applyNumberFormat="1" applyFont="1" applyBorder="1"/>'  // 8 totale: numero
  + '<xf numFmtId="0" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1"/>'                                          // 9 grassetto
  + '<xf numFmtId="0" fontId="2" fillId="0" borderId="0" xfId="0" applyFont="1"/>'                                          // 10 titolo
  + '<xf numFmtId="0" fontId="3" fillId="0" borderId="0" xfId="0" applyFont="1"><alignment wrapText="0"/></xf>'               // 11 nota
  + '</cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>';

function xlsx(fogli, meta = {}) {
  fogli = fogli.map((f, i) => ({...f, nome: xlNome(f.nome || `Foglio ${i + 1}`)}));
  const nomi = new Set(); for (const f of fogli) { let n = f.nome, k = 2; while (nomi.has(n.toLowerCase())) n = xlNome(`${f.nome.slice(0, 27)} (${k++})`); f.nome = n; nomi.add(n.toLowerCase()); }
  const quota = n => `'${n.replace(/'/g, "''")}'`;
  const filtri = fogli.map((f, i) => (f.filtri !== false && (f.righe || []).length ? `<definedName name="_xlnm._FilterDatabase" localSheetId="${i}" hidden="1">${xlEsc(quota(f.nome))}!$A$1:$${xlCol(f.colonne.length - 1)}$${(f.righe || []).length + 1}</definedName>` : '')
    + `<definedName name="_xlnm.Print_Titles" localSheetId="${i}">${xlEsc(quota(f.nome))}!$1:$1</definedName>`).join('');   // in stampa l'intestazione si ripete su ogni pagina
  const adesso = new Date().toISOString().replace(/\.\d+Z$/, 'Z');
  const files = [
    ['[Content_Types].xml', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>${fogli.map((f, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join('')}<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/><Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/><Override PartName="/docProps/app.xml" ContentType="application/vnd.openxmlformats-officedocument.extended-properties+xml"/></Types>`],
    ['_rels/.rels', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/><Relationship Id="rId3" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/extended-properties" Target="docProps/app.xml"/></Relationships>`],
    ['docProps/core.xml', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:dcterms="http://purl.org/dc/terms/" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"><dc:title>${xlEsc(meta.titolo || '')}</dc:title><dc:creator>Barista Flow</dc:creator><dcterms:created xsi:type="dcterms:W3CDTF">${adesso}</dcterms:created><dcterms:modified xsi:type="dcterms:W3CDTF">${adesso}</dcterms:modified></cp:coreProperties>`],
    ['docProps/app.xml', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Properties xmlns="http://schemas.openxmlformats.org/officeDocument/2006/extended-properties"><Application>Barista Flow</Application></Properties>`],
    ['xl/workbook.xml', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><bookViews><workbookView activeTab="0"/></bookViews><sheets>${fogli.map((f, i) => `<sheet name="${xlEsc(f.nome)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join('')}</sheets>${filtri ? `<definedNames>${filtri}</definedNames>` : ''}<calcPr calcId="191029" fullCalcOnLoad="1"/></workbook>`],
    ['xl/_rels/workbook.xml.rels', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${fogli.map((f, i) => `<Relationship Id="rId${i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join('')}<Relationship Id="rId${fogli.length + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>`],
    ['xl/styles.xml', XL_STILI],
    ...fogli.map((f, i) => [`xl/worksheets/sheet${i + 1}.xml`, xlFoglio(f)])
  ];
  return zipStore(files.map(([nome, testo]) => [nome, new TextEncoder().encode(testo)]));
}

/* --- zip senza compressione (metodo 0): intestazioni locali, indice centrale e chiusura --- */
let CRC_T = null;
function crc32(b) {
  if (!CRC_T) { CRC_T = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; CRC_T[n] = c >>> 0; } }
  let c = 0xffffffff; for (let i = 0; i < b.length; i++) c = CRC_T[(c ^ b[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
function zipStore(files, quando = new Date()) {
  const dosT = (quando.getHours() << 11) | (quando.getMinutes() << 5) | (quando.getSeconds() >> 1), dosD = ((quando.getFullYear() - 1980) << 9) | ((quando.getMonth() + 1) << 5) | quando.getDate();
  const parti = [], centrale = []; let off = 0;
  for (const [nome, dati] of files) {
    const n = new TextEncoder().encode(nome), crc = crc32(dati);
    const h = new DataView(new ArrayBuffer(30));
    h.setUint32(0, 0x04034b50, true); h.setUint16(4, 20, true); h.setUint16(6, 0x0800, true); h.setUint16(8, 0, true);
    h.setUint16(10, dosT, true); h.setUint16(12, dosD, true); h.setUint32(14, crc, true); h.setUint32(18, dati.length, true); h.setUint32(22, dati.length, true);
    h.setUint16(26, n.length, true); h.setUint16(28, 0, true);
    const c = new DataView(new ArrayBuffer(46));
    c.setUint32(0, 0x02014b50, true); c.setUint16(4, 20, true); c.setUint16(6, 20, true); c.setUint16(8, 0x0800, true); c.setUint16(10, 0, true);
    c.setUint16(12, dosT, true); c.setUint16(14, dosD, true); c.setUint32(16, crc, true); c.setUint32(20, dati.length, true); c.setUint32(24, dati.length, true);
    c.setUint16(28, n.length, true); c.setUint16(30, 0, true); c.setUint16(32, 0, true); c.setUint16(34, 0, true); c.setUint16(36, 0, true); c.setUint32(38, 0, true); c.setUint32(42, off, true);
    parti.push(new Uint8Array(h.buffer), n, dati); centrale.push(new Uint8Array(c.buffer), n);
    off += 30 + n.length + dati.length;
  }
  const lc = centrale.reduce((t, x) => t + x.length, 0), fine = new DataView(new ArrayBuffer(22));
  fine.setUint32(0, 0x06054b50, true); fine.setUint16(8, files.length, true); fine.setUint16(10, files.length, true); fine.setUint32(12, lc, true); fine.setUint32(16, off, true);
  const tutto = [...parti, ...centrale, new Uint8Array(fine.buffer)], out = new Uint8Array(tutto.reduce((t, x) => t + x.length, 0));
  let i = 0; for (const x of tutto) { out.set(x, i); i += x.length; }
  return out;
}
