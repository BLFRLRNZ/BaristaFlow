"""Gli zip delle fatture, come li mandano commercialisti e portali: zip dentro zip (anche più livelli), cartelle, .p7m,
PDF (un DDT e un ordine), un DDT in XML che non è una fattura elettronica, ricevute dello SDI, file che non sono
documenti, un file protetto da password e uno compresso in un modo che il browser non apre, troppi zip uno dentro
l'altro, lo ZIP64, lo zip con qualcosa davanti (autoestraente) e quello scritto «a flusso» (misure dopo i dati).
Caricati a mano in «Importa fatture» e arrivati per mail: niente sparisce in silenzio."""
import base64, functools, http.server, io, json, pathlib, re, socket, struct, sys, threading, zipfile
from urllib.parse import urlparse, parse_qs
from reportlab.lib.pagesizes import A4
from reportlab.pdfgen import canvas
from playwright.sync_api import sync_playwright
sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))
from archivio import archivio, ATTIVO, ponte_attivo
from fatture_prova import fattura, p7m_der

ROOT = pathlib.Path(__file__).resolve().parent.parent
DIR = ROOT / "test" / "screenshot" / "zip"; DIR.mkdir(parents=True, exist_ok=True)
fails, errors = [], []
def check(c, m):
    print(("OK   " if c else "FAIL ") + m)
    if not c: fails.append(m)
T = lambda s: " ".join(re.sub(r"[  ]", " ", s or "").split())

# ---------- i documenti ----------
f1 = fattura("1301", "2026-11-20", "Latteria Val Verde S.r.l.", "11111111111", [{"codice": "BUR1", "descr": "BURRO PANETTO 1KG", "qta": 6, "um": "PZ", "prezzo": 9.45, "totale": 56.70}])
f2 = fattura("1302", "2026-11-27", "Latteria Val Verde S.r.l.", "11111111111", [{"codice": "LAT1", "descr": "LATTE INTERO FRESCO LT 1", "qta": 12, "um": "LT", "prezzo": 1.29, "totale": 15.48}])
f3 = fattura("D-7", "2026-12-01", "Dolciaria Rossi S.r.l.", "55555555555", [{"descr": "ZUCCHERO SEMOLATO 1KG", "qta": 10, "um": "PZ", "prezzo": 1.15, "totale": 11.50}])
f4 = fattura("A-12", "2026-12-02", "Acque del Pollino S.p.A.", "66666666666", [{"descr": "ACQUA NATURALE 0,5L CT 24", "qta": 3, "um": "CT", "prezzo": 5.76, "totale": 17.28}])
f5 = fattura("Z-64", "2026-12-02", "Caffè Zeta S.r.l.", "77777777777", [{"descr": "CAFFE IN GRANI 1KG", "qta": 2, "um": "KG", "prezzo": 21.9, "totale": 43.8}])
f6 = fattura("S-1", "2026-12-03", "Surgelati Sila S.r.l.", "88888888888", [{"descr": "CORNETTI SURGELATI CT 50", "qta": 1, "um": "CT", "prezzo": 19.5, "totale": 19.5}])
f7 = fattura("F-9", "2026-12-03", "Forno Aspromonte S.n.c.", "99999999999", [{"descr": "PANE CASERECCIO 1KG", "qta": 5, "um": "PZ", "prezzo": 2.2, "totale": 11}])
META = b'<?xml version="1.0" encoding="UTF-8"?><ns2:FileMetadati xmlns:ns2="http://ivaservizi.agenziaentrate.gov.it/docs/xsd/fatture/messaggi/v1.0"><IdentificativoSdI>9</IdentificativoSdI></ns2:FileMetadati>'
RICEVUTA = b'<?xml version="1.0" encoding="UTF-8"?><ns3:RicevutaConsegna xmlns:ns3="http://ivaservizi.agenziaentrate.gov.it/docs/xsd/messaggi/v1.0"><IdentificativoSdI>9</IdentificativoSdI></ns3:RicevutaConsegna>'
DDT_XML = b'<?xml version="1.0" encoding="UTF-8"?><DocumentoDiTrasporto><Numero>901</Numero><Data>2026-11-26</Data><Mittente>Latteria Val Verde</Mittente><Riga>BURRO PANETTO 1KG 6 PZ</Riga></DocumentoDiTrasporto>'
def pdf(lines):
    b = io.BytesIO(); c = canvas.Canvas(b, pagesize=A4); y = 800
    for l in lines:
        if isinstance(l, tuple):
            for x, t, r in l: (c.drawRightString if r else c.drawString)(x, y, t)
        else: c.drawString(40, y, l)
        y -= 16
    c.save(); return b.getvalue()
COLS = ((40, "Codice", 0), (110, "Descrizione", 0), (380, "Q.tà", 1), (450, "Prezzo", 1), (530, "Importo", 1))
RIGA = ((40, "BUR1", 0), (110, "BURRO PANETTO 1KG", 0), (380, "6", 1), (450, "9,45", 1), (530, "56,70", 1))
DDT_PDF = pdf(["LATTERIA VAL VERDE S.R.L.", "P.IVA 11111111111", "Spett.le BAR DI PROVA - P.IVA 01234567890", "DOCUMENTO DI TRASPORTO N. 900 del 24/11/2026", "", COLS, RIGA])
ORD_PDF = pdf(["BAR DI PROVA", "P.IVA 01234567890", "Spett.le LATTERIA VAL VERDE S.R.L. - P.IVA 11111111111", "ORDINE N. 4512 del 01/12/2026", "", COLS, RIGA, "", ((300, "Totale imponibile", 0), (530, "56,70", 1))])

# ---------- gli zip ----------
def z(files, metodo=zipfile.ZIP_DEFLATED):
    b = io.BytesIO()
    with zipfile.ZipFile(b, "w", metodo) as zz:
        for n, d in files: zz.writestr(n, d)
    return b.getvalue()
def protetto(zb, nome):   # zipfile non scrive zip con password: si accende il bit «cifrato» del file nelle due intestazioni
    b = bytearray(zb)
    for sig, off in ((b"PK\x03\x04", 6), (b"PK\x01\x02", 8)):
        i = 0
        while (i := b.find(sig, i)) >= 0:
            nl, start = (struct.unpack_from("<H", b, i + 26)[0], i + 30) if sig == b"PK\x03\x04" else (struct.unpack_from("<H", b, i + 28)[0], i + 46)
            if bytes(b[start:start + nl]).decode() == nome: struct.pack_into("<H", b, i + off, struct.unpack_from("<H", b, i + off)[0] | 1)
            i += 4
    return bytes(b)
def zip64(zb):   # la fine della directory in formato ZIP64, come la scrivono certi programmi anche per zip piccoli
    e = zb.rfind(b"PK\x05\x06"); n, dim, cd = struct.unpack_from("<HII", zb, e + 10)[0], struct.unpack_from("<I", zb, e + 12)[0], struct.unpack_from("<I", zb, e + 16)[0]
    rec = struct.pack("<IQHHIIQQQQ", 0x06064b50, 44, 45, 45, 0, 0, n, n, dim, cd)
    loc = struct.pack("<IIQI", 0x07064b50, 0, e, 1)
    eocd = struct.pack("<IHHHHIIH", 0x06054b50, 0, 0, 0xffff, 0xffff, 0xffffffff, 0xffffffff, 0)
    return zb[:e] + rec + loc + eocd
class AFlusso(io.RawIOBase):   # senza seek: zipfile scrive le misure dopo i dati (bit 3)
    def __init__(self): self.b = bytearray()
    def writable(self): return True
    def write(self, d): self.b += d; return len(d)
def a_flusso(files):
    s = AFlusso()
    with zipfile.ZipFile(s, "w", zipfile.ZIP_DEFLATED) as zz:
        for n, d in files: zz.writestr(n, d)
    return bytes(s.b)
assert any(struct.unpack_from("<H", a_flusso([("x.xml", f1)]), 6)[0] & 8 for _ in [0]), "zip a flusso senza bit 3"

nov = z([("IT11111111111_1301.xml", f1), ("IT11111111111_1301_MT_001.xml", META), ("IT11111111111_1302.xml", f2), ("IT11111111111_1302_RC_001.xml", RICEVUTA)])
profondo = z([("p6.xml", f1)])
for k in range(6): profondo = z([(f"livello{k}.zip", profondo)])
raro = z([("IT77777777777_Z64.xml", f5)], zipfile.ZIP_BZIP2)
annuale = protetto(z([
    ("novembre/fatture_novembre.zip", nov),                       # uno zip dentro lo zip
    ("dicembre/IT55555555555_D7.xml.p7m", p7m_der(f3)),            # firmata
    ("dicembre/IT11111111111_1301.xml", f1),                       # la stessa fattura due volte: una voce sola
    ("ddt/ddt_900.pdf", DDT_PDF), ("ddt/DDT_901.xml", DDT_XML),    # un DDT in PDF e uno in XML
    ("ordini/ordine_4512.pdf", ORD_PDF),
    ("leggimi.txt", b"Fatture del 2026"), ("logo.png", b"\x89PNG\r\n\x1a\n" + b"\0" * 40),
    ("__MACOSX/dicembre/._IT55555555555_D7.xml.p7m", b"\0\5\26\7"), (".DS_Store", b"\0"),
    ("segreta/IT66666666666_A12.xml", f4),                        # protetta da password
    ("raro.zip", raro),                                            # dentro: compressa in bzip2
    ("profondo.zip", profondo),                                    # zip dentro sei zip
]), "segreta/IT66666666666_A12.xml")
(DIR / "annuale.zip").write_bytes(annuale)
(DIR / "zip64.zip").write_bytes(zip64(z([("IT88888888888_S1.xml", f6)])))
(DIR / "autoestraente.exe.zip").write_bytes(b"MZ" + b"\x90" * 2046 + z([("IT99999999999_F9.xml", f7)]))
(DIR / "a_flusso.zip").write_bytes(a_flusso([("IT55555555555_D7.xml.p7m", p7m_der(f3))]))
(DIR / "rovinato.zip").write_bytes(b"PK\x03\x04" + b"\0" * 200)

# ---------- Google finto: la posta del bar con lo zip allegato ----------
NOW = 1796202000000
STATE = {"mail": [], "chiave": "Ab3dEf6hIj9kLm2nOp5qRs8t"}
class Google(http.server.BaseHTTPRequestHandler):
    def log_message(self, *a): pass
    def out(self, code, body=b"", extra=()):
        self.send_response(code); self.send_header("Access-Control-Allow-Origin", "*"); self.send_header("Content-Type", "application/json")
        for k, v in extra: self.send_header(k, v)
        self.send_header("Content-Length", str(len(body))); self.end_headers(); self.wfile.write(body)
    def do_GET(self):
        u = urlparse(self.path); q = {k: v[0] for k, v in parse_qs(u.query).items()}
        if u.path == "/macros/s/POSTA/exec": return self.out(302, extra=[("Location", "/macros/s/POSTA/echo?" + u.query)])
        if u.path != "/macros/s/POSTA/echo": return self.out(404)
        if q.get("k") != STATE["chiave"]: r = {"ok": False, "errore": "chiave"}
        elif q.get("op") == "file":
            mid, i = (q.get("id", "") + ":").split(":")[:2]
            m = next((m for m in STATE["mail"] if m["id"] == mid), None); a = m["att"][int(i)] if m else None
            r = {"ok": True, "nome": a[0], "b64": base64.b64encode(a[1]).decode()} if a else {"ok": False, "errore": "allegato non trovato"}
        else: r = {"ok": True, "casella": "fatture.bar@gmail.com", "adesso": NOW, "file": [{"id": f"{m['id']}:{i}", "nome": n, "data": m["t"], "da": m["da"], "oggetto": m["ogg"], "byte": len(b)} for m in STATE["mail"] for i, (n, b) in enumerate(m["att"])]}
        self.out(200, json.dumps(r).encode())
def serve(handler):
    s = socket.socket(); s.bind(("127.0.0.1", 0)); port = s.getsockname()[1]; s.close()
    srv = http.server.ThreadingHTTPServer(("127.0.0.1", port), handler); threading.Thread(target=srv.serve_forever, daemon=True).start(); return srv, port
class Quiet(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass
_, APORT = serve(functools.partial(Quiet, directory=str(ROOT)))
_, GPORT = serve(Google)
URL = f"http://127.0.0.1:{APORT}/index.html"
SEED = json.loads((ROOT / "test" / "dati-test.json").read_text(encoding="utf-8"))
SEED["impostazioni"] = {"generale": {"nome": "Bar di prova", "registrato": 1, "piva": "01234567890"}, "claude": ATTIVO}
def newpage(br, seed):
    ctx = br.new_context(viewport={"width": 390, "height": 844}, device_scale_factor=2, timezone_id="Europe/Rome", locale="it-IT", has_touch=True)
    ponte_attivo(ctx)
    pg = ctx.new_page(); pg.clock.set_fixed_time("2026-12-04T10:00:00+01:00")
    pg.add_init_script("if (!localStorage.getItem('barista-flow-v1') && !localStorage.getItem('bf-archivio')) localStorage.setItem('barista-flow-v1', %s);" % json.dumps(json.dumps(seed)))
    pg.on("pageerror", lambda e: errors.append(f"pageerror: {e}"))
    pg.on("console", lambda m: errors.append(f"console.{m.type}: {m.text}") if m.type in ("error", "warning") and "favicon" not in m.text else None)
    return ctx, pg
def righe(pg):
    out = []
    for r in pg.locator(".sheet-wrap").first.locator(".list .row").all():
        out.append((T(r.locator("b").inner_text()), T(r.locator(".chip").inner_text()) if r.locator(".chip").count() else "", T(r.locator(".m").inner_text())))
    return out
def di(rs, titolo): return next((r for r in rs if r[0] == titolo), None)

with sync_playwright() as p:
    br = p.chromium.launch(executable_path="/usr/bin/google-chrome", headless=True, args=["--no-sandbox"])

    # 1. caricato a mano: lo zip «annuale» con tutto dentro
    ctx, pg = newpage(br, SEED)
    pg.goto(URL + "#acquisti"); pg.wait_for_selector("#v-acquisti"); pg.wait_for_timeout(1200)
    pg.locator("main .btn:visible", has_text="Importa fatture").first.click(); pg.wait_for_timeout(300)
    pg.set_input_files(".sheet input[data-file=fe]", [str(DIR / "annuale.zip")]); pg.wait_for_selector(".sheet .list .row"); pg.wait_for_timeout(1200)
    rs = righe(pg)
    titoli = [r[0] for r in rs]
    check("Fattura n. 1301 del 20/11/2026" in titoli and "Fattura n. 1302 del 27/11/2026" in titoli, f"le fatture dello zip dentro lo zip ({titoli})")
    check(titoli.count("Fattura n. 1301 del 20/11/2026") == 1, "la stessa fattura in due posti: una voce sola")
    check("Fattura n. D-7 del 01/12/2026" in titoli, "la fattura firmata (.p7m) nella cartella")
    ddt = di(rs, "DDT n. 900 del 24/11/2026"); ordine = di(rs, "Ordine n. 4512 del 01/12/2026")
    check(ddt and ddt[1].startswith("Sembra un DDT") and ordine and ordine[1].startswith("Sembra un ordine"), "il DDT e l’ordine in PDF: riconosciuti, non si caricano come fatture")
    x = di(rs, "DDT_901.xml")
    check(x and x[1] == "Non è una fattura elettronica: non si carica" and "Nello zip annuale.zip · XML, forse un DDT o un ordine" in x[2], f"il DDT in XML: una riga che dice cos’è e da quale zip ({x})")
    s = di(rs, "IT66666666666_A12.xml")
    check(s and s[1] == "Protetto da password" and "Nello zip annuale.zip" in s[2], f"il file protetto da password: lo dice ({s})")
    r = di(rs, "IT77777777777_Z64.xml")
    check(r and r[1] == "Compresso in un modo che l’app non sa aprire" and "Nello zip annuale.zip › raro.zip" in r[2], f"il file compresso in modo raro, nello zip dentro lo zip ({r})")
    pz = [r for r in rs if r[1] == "Zip dentro troppi altri zip: aprilo a mano"]
    check(len(pz) == 1 and "annuale.zip › profondo.zip › livello5.zip" in pz[0][2], f"zip dentro troppi zip: si ferma e lo dice ({pz})")
    altri = T(pg.locator("#fe-altri").inner_text()) if pg.locator("#fe-altri").count() else ""
    check(altri == "Negli zip c’erano anche 2 file che non sono fatture: leggimi.txt, logo.png.", f"i file che non sono documenti: nominati, senza righe ({altri})")
    check("2 file senza fattura (ricevute e metadati del Sistema di Interscambio) sono stati saltati." in T(pg.locator(".sheet-wrap").first.inner_text()), "le ricevute dello SDI: saltate e contate")
    check(not any("MACOSX" in t or "DS_Store" in t for t in titoli), "i file del Mac non compaiono")
    pg.screenshot(path=str(DIR / "01-annuale.png"), full_page=True)
    pg.locator(".sheet-wrap").first.locator(".row", has_text="Fattura n. 1302").click(); pg.wait_for_timeout(500)
    check("Dallo zip annuale.zip › novembre/fatture_novembre.zip." in T(pg.locator(".sheet-wrap").last.inner_text()) or "Dallo zip annuale.zip › fatture_novembre.zip." in T(pg.locator(".sheet-wrap").last.inner_text()),
          "aperta la fattura: dice da quale zip viene")
    pg.keyboard.press("Escape"); pg.wait_for_timeout(300)

    # 2. gli zip fatti in altri modi
    pg.set_input_files(".sheet input[data-file=fe]", [str(DIR / n) for n in ("zip64.zip", "autoestraente.exe.zip", "a_flusso.zip", "rovinato.zip")]); pg.wait_for_timeout(1500)
    rs = righe(pg); titoli = [r[0] for r in rs]
    check("Fattura n. S-1 del 03/12/2026" in titoli, "ZIP64: letto")
    check("Fattura n. F-9 del 03/12/2026" in titoli, "zip con qualcosa davanti (autoestraente): letto")
    check(titoli.count("Fattura n. D-7 del 01/12/2026") == 1, "zip scritto a flusso: letto (e la fattura D-7 già c’era: una voce sola)")
    rov = di(rs, "rovinato.zip")
    check(rov and rov[1].startswith("Questo zip non si apre"), f"lo zip rovinato: lo dice ({rov})")
    ctx.close()

    # 3. dalla posta: lo zip allegato a una mail
    STATE["mail"] = [{"id": "m1", "t": NOW - 3600e3, "da": "Studio Contabile <studio@example.it>", "ogg": "Fatture di novembre", "att": [("fatture_novembre.zip", nov)]}]
    seed = json.loads(json.dumps(SEED))
    seed["impostazioni"]["posta"] = {"url": f"http://127.0.0.1:{GPORT}/macros/s/POSTA/exec", "chiave": STATE["chiave"], "casella": "fatture.bar@gmail.com", "dal": NOW - 7 * 864e5, "visti": {}, "coda": [], "controllata": 0, "errore": ""}
    ctx, pg = newpage(br, seed)
    pg.goto(URL); pg.wait_for_selector("#v-oggi")
    pg.wait_for_function("() => /dalla posta/.test(document.querySelector('#v-oggi').textContent)", timeout=15000)
    pg.locator("#v-oggi [data-act=fe-import]").click(); pg.wait_for_selector(".sheet .list .row"); pg.wait_for_timeout(1500)
    rs = righe(pg); titoli = [r[0] for r in rs]
    check("Fattura n. 1301 del 20/11/2026" in titoli and "Fattura n. 1302 del 27/11/2026" in titoli and len(titoli) == 2, f"dalla mail: lo zip si apre e le due fatture ci sono, una riga ciascuna ({titoli})")
    pg.locator(".sheet-wrap").first.locator(".row", has_text="Fattura n. 1301").click(); pg.wait_for_timeout(500)
    x = T(pg.locator(".sheet-wrap").last.inner_text())
    check("Dallo zip fatture_novembre.zip." in x, "aperta: dallo zip della mail")
    pg.screenshot(path=str(DIR / "02-posta.png"))
    ctx.close(); br.close()

print("\n".join(errors) or "Nessun errore in console")
print(f"\n{len(fails)} controlli falliti, {len(errors)} errori nella pagina")
sys.exit(1 if fails or errors else 0)
