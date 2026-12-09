"""Un ordine non è una fattura. PDF di ordini, conferme d'ordine, preventivi e fatture che citano l'ordine:
1. con il ponte di prima (versione 13) l'app li riconosce da come si presentano: «Sembra un ordine», con il numero
   dell'ordine a parte (non diventa il numero di una fattura); si apre e, se è una fattura, «È una fattura»;
2. con il ponte 14 Claude dice che documento è ogni PDF: un ordine senza titolo riconoscibile diventa «È un ordine», una
   fattura che l'app credeva un ordine torna fattura (con il suo numero, e le righe chieste dopo), quello che l'app
   riconosce già costa solo una domanda breve (testo, senza righe né articoli); riaprendo, le risposte restano;
3. dalla posta: un PDF che sembra un ordine resta fra le fatture arrivate finché Claude non ha risposto, poi esce."""
import base64, functools, http.server, json, pathlib, re, socket, sys, threading, time, uuid
from urllib.parse import urlparse, parse_qs
from reportlab.lib.pagesizes import A4
from reportlab.pdfgen import canvas
from playwright.sync_api import sync_playwright
sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))
from archivio import archivio

ROOT = pathlib.Path(__file__).resolve().parent.parent
SHOTS = ROOT / "test" / "screenshot" / "ordini_pdf"; SHOTS.mkdir(parents=True, exist_ok=True)
fails, errors = [], []
def check(c, m):
    print(("OK   " if c else "FAIL ") + m)
    if not c: fails.append(m)
T = lambda s: " ".join(re.sub(r"[  ]", " ", s or "").split())

# ---------- i PDF ----------
def pdf(nome, lines):
    path = SHOTS / nome; c = canvas.Canvas(str(path), pagesize=A4); y = 800
    for l in lines:
        if isinstance(l, tuple):
            for x, t, r in l: (c.drawRightString if r else c.drawString)(x, y, t)
        else: c.drawString(40, y, l)
        y -= 16
    c.save(); return path.read_bytes()
COLS = ((40, "Codice", 0), (110, "Descrizione", 0), (380, "Q.tà", 1), (450, "Prezzo", 1), (530, "Importo", 1))
def riga(cod, d, q, p, imp): return ((40, cod, 0), (110, d, 0), (380, q, 1), (450, p, 1), (530, imp, 1))
FARINA = riga("F00-25", "FARINA 00 SACCO 25KG", "4", "18,50", "74,00")
MANITOBA = riga("MAN-10", "FARINA MANITOBA SACCO 10KG", "2", "14,90", "29,80")
BAR = ["BAR DI PROVA", "Via Roma 1 - 89022 Cittanova (RC) - P.IVA 01234567890"]
MOLINO = ["MOLINO ESEMPIO S.R.L.", "Via dei Mulini 4 - Taurianova (RC) - P.IVA 90000000011"]
PDF = {
    "ordine_4512.pdf": pdf("ordine_4512.pdf", BAR + ["Spett.le MOLINO ESEMPIO S.R.L. - P.IVA 90000000011", "ORDINE N. 4512 del 01/12/2026", "", COLS, FARINA, MANITOBA, "",
                                                  ((300, "Totale imponibile", 0), (530, "103,80", 1)), "Consegna entro il 05/12/2026"]),
    "fattura_90.pdf": pdf("fattura_90.pdf", MOLINO + ["Spett.le BAR DI PROVA - P.IVA 01234567890", "FATTURA N. 90 del 02/12/2026", "Rif. Vs. ordine n. 4512 del 01/12/2026", "", COLS, FARINA, MANITOBA, "",
                                                     ((300, "Totale imponibile", 0), (530, "103,80", 1)), ((300, "IVA 4%", 0), (530, "4,15", 1)), ((300, "Totale documento", 0), (530, "107,95", 1))]),
    "conferma_77.pdf": pdf("conferma_77.pdf", ["DOLCIARIA ROSSI SRL", "P.IVA 44444444444", "Spett.le BAR DI PROVA - P.IVA 01234567890", "CONFERMA D'ORDINE N. 77 del 28/11/2026", "", COLS,
                                               riga("ZUC1", "ZUCCHERO SEMOLATO 1KG", "10", "1,15", "11,50"), "", ((300, "Totale imponibile", 0), (530, "11,50", 1))]),
    "preventivo_12.pdf": pdf("preventivo_12.pdf", MOLINO + ["Spett.le BAR DI PROVA - P.IVA 01234567890", "PREVENTIVO N. 12 del 30/11/2026", "", COLS, FARINA, "",
                                                           ((300, "Totale imponibile", 0), (530, "74,00", 1)), "Validità 30 giorni"]),
    # un ordine senza la parola «ordine» nel titolo: l'app non lo riconosce, Claude sì
    "documento_88.pdf": pdf("documento_88.pdf", BAR + ["Spett.le MOLINO ESEMPIO S.R.L. - P.IVA 90000000011", "Documento n. 88 del 01/12/2026", "Merce da consegnare entro venerdì", "", COLS,
                                                    riga("F00-25", "FARINA 00 SACCO 25KG", "3", "18,50", "55,50"), "", ((300, "Totale imponibile", 0), (530, "55,50", 1))]),
    # una fattura senza la parola «fattura», con la colonna «N. Ordine»: l'app la crede un ordine, Claude no
    "fattura_315.pdf": pdf("fattura_315.pdf", MOLINO + ["Spett.le BAR DI PROVA - P.IVA 01234567890", "Documento n. 315 del 02/12/2026", "N. Ordine  4512  del 01/12/2026", "", COLS, FARINA, "",
                                                     ((300, "Totale imponibile", 0), (530, "74,00", 1)), ((300, "Totale documento", 0), (530, "76,96", 1))]),
}

# ---------- Google finto: lo script del bar (la posta) e il ponte di Claude, con i rinvii di script.google.com ----------
DAY = 864e5
NOW = 1796202000000   # 2026-12-02 10:00 ora italiana, come l'orologio della pagina
STATE = {"versione": 13, "calls": [], "risposte": {}, "lento": 0, "mail": [], "chiave": "Ab3dEf6hIj9kLm2nOp5qRs8t"}
TIPI = [("ORDINE N. 4512", "ordine", "4512", "2026-12-01", "Ordine del bar al Molino Esempio"), ("Documento n. 88", "ordine", "88", "2026-12-01", "Ordine del bar: merce da consegnare"),
        ("CONFERMA D'ORDINE", "ordine", "77", "2026-11-28", "Conferma d'ordine della Dolciaria Rossi"), ("PREVENTIVO N. 12", "preventivo", "12", "2026-11-30", "Preventivo del Molino Esempio"),
        ("FATTURA N. 90", "fattura", "90", "2026-12-02", ""), ("Documento n. 315", "fattura", "315", "2026-12-02", "")]
def claude(body):
    testo = "\n".join(body.get("testo") or [])
    doc = {"merce": True, "nota": ""}
    if body.get("testo"):
        for k, tipo, num, data, nota in TIPI:
            if k in testo: doc.update(tipo=tipo, numero=num, data=data, nota=nota, merce=tipo == "fattura"); break
    nuovo = {"nome": "Farina", "categoria": "materia", "unita": "kg", "confQta": 25, "confUnita": "kg", "conservazione": "ambiente", "allergeni": ["glutine"]}
    righe = [{"i": r["i"], "tipo": "nuovo", "articolo": "", "nuovo": nuovo, "fattore": 25, "lotto": "", "scadenza": "", "nota": "", "sicuro": False} for r in body.get("righe") or []]
    if doc.get("tipo") not in (None, "fattura"): righe = []
    return {"ok": True, "documento": doc, "righe": righe}
class Google(http.server.BaseHTTPRequestHandler):
    def log_message(self, *a): pass
    def out(self, code, body=b"", extra=()):
        self.send_response(code); self.send_header("Access-Control-Allow-Origin", "*"); self.send_header("Content-Type", "application/json")
        for k, v in extra: self.send_header(k, v)
        self.send_header("Content-Length", str(len(body))); self.end_headers(); self.wfile.write(body)
    def do_GET(self):
        u = urlparse(self.path); q = {k: v[0] for k, v in parse_qs(u.query).items()}
        if u.path in ("/macros/s/POSTA/exec", "/macros/s/PONTE/exec"): return self.out(302, extra=[("Location", u.path.replace("/exec", "/echo") + "?" + u.query)])
        if u.path == "/macros/s/PONTE/echo":
            if "t" in q: return self.out(200, json.dumps(STATE["risposte"].pop(q["t"], {"ok": False})).encode())
            r = {"ok": True, "bar": "Bar di prova", "tetto": 200, "usate": 0, "rimaste": 200, "versione": STATE["versione"], "lettura": True, "fatture": True,
                 "servizio": {"stato": "attivo", "fase": "libero"}, "avvisi": [], "contatto": ""}
            return self.out(200, json.dumps(r).encode())
        if u.path != "/macros/s/POSTA/echo": return self.out(404)
        if q.get("k") != STATE["chiave"]: r = {"ok": False, "errore": "chiave"}
        elif q.get("op") == "file":
            mid, i = (q.get("id", "") + ":").split(":")[:2]
            m = next((m for m in STATE["mail"] if m["id"] == mid), None)
            a = m["att"][int(i)] if m and i.isdigit() and int(i) < len(m["att"]) else None
            r = {"ok": True, "nome": a[0], "b64": base64.b64encode(a[1]).decode()} if a else {"ok": False, "errore": "allegato non trovato"}
        else:
            files = [{"id": f"{m['id']}:{i}", "nome": n, "data": m["t"], "da": m["da"], "oggetto": m["ogg"], "byte": len(b)} for m in STATE["mail"] for i, (n, b) in enumerate(m["att"])]
            r = {"ok": True, "casella": "fatture.bar@gmail.com", "adesso": NOW, "file": files}
        r["versione"] = 4
        self.out(200, json.dumps(r).encode())
    def do_POST(self):
        u = urlparse(self.path)
        if u.path != "/macros/s/PONTE/exec": return self.out(404)
        body = json.loads(self.rfile.read(int(self.headers.get("Content-Length", 0))) or b"{}")
        STATE["calls"].append(body)
        if STATE["lento"]: time.sleep(STATE["lento"])
        t = uuid.uuid4().hex; STATE["risposte"][t] = claude(body) if body.get("cosa") == "fatture" else {"ok": False, "errore": "richiesta"}
        self.out(302, extra=[("Location", "/macros/s/PONTE/echo?t=" + t)])
def serve(handler):
    s = socket.socket(); s.bind(("127.0.0.1", 0)); port = s.getsockname()[1]; s.close()
    srv = http.server.ThreadingHTTPServer(("127.0.0.1", port), handler)
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    return srv, port
class Quiet(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass
app, APORT = serve(functools.partial(Quiet, directory=str(ROOT)))
goo, GPORT = serve(Google)
URL = f"http://127.0.0.1:{APORT}/index.html"
PONTE, POSTA = f"http://127.0.0.1:{GPORT}/macros/s/PONTE/exec", f"http://127.0.0.1:{GPORT}/macros/s/POSTA/exec"

SEED = json.loads((ROOT / "test" / "dati-test.json").read_text(encoding="utf-8"))
SEED["impostazioni"] = {"generale": {"nome": "Bar di prova", "registrato": 1, "piva": "01234567890"}, "claude": {"url": PONTE, "codice": "BF-7KQ3-M9XT"}}
def init(seed): return "if (!localStorage.getItem('barista-flow-v1') && !localStorage.getItem('bf-archivio')) localStorage.setItem('barista-flow-v1', %s);" % json.dumps(json.dumps(seed))

def newpage(br, seed=SEED):
    ctx = br.new_context(viewport={"width": 390, "height": 844}, device_scale_factor=2, timezone_id="Europe/Rome", locale="it-IT", has_touch=True)
    pg = ctx.new_page(); pg.clock.set_fixed_time("2026-12-02T10:00:00+01:00")
    pg.add_init_script(init(seed))
    pg.on("pageerror", lambda e: errors.append(f"pageerror: {e}"))
    pg.on("console", lambda m: errors.append(f"console.{m.type}: {m.text}") if m.type in ("error", "warning") and "favicon" not in m.text else None)
    return ctx, pg
top = lambda pg: pg.locator(".sheet-wrap").last
def importa(pg, files):
    pg.goto(URL + "#acquisti"); pg.wait_for_selector("#v-acquisti"); pg.wait_for_timeout(1200)   # il ponte dice che versione è
    pg.locator("main .btn", has_text="Importa fatture").click(); pg.wait_for_timeout(300)
    pg.set_input_files(".sheet input[data-file=fe]", [str(SHOTS / n) for n in files]); pg.wait_for_selector(".sheet .list .row"); pg.wait_for_timeout(400)
def stati(pg):
    xs = [(T(r.locator("b").inner_text()), T(r.locator(".chip").inner_text())) for r in pg.locator(".sheet-wrap").first.locator(".list .row").all()]
    if len({k for k, _ in xs}) != len(xs): fails.append(f"due voci con lo stesso titolo: {xs}"); print(f"FAIL due voci con lo stesso titolo: {xs}")
    return dict(xs)
def attendi(pg, n, timeout=20000):   # le chiamate al ponte, e che nessun PDF sia più in mano a Claude
    for _ in range(timeout // 100):
        if len(STATE["calls"]) >= n: break
        pg.wait_for_timeout(100)
    pg.wait_for_function("![...document.querySelectorAll('.sheet-wrap .list .row .chip')].some(c => /Claude/.test(c.textContent) && /controlla|rilegge/.test(c.textContent))", timeout=timeout)
    pg.wait_for_timeout(400)
def chiamate(pg, da): return [c for c in STATE["calls"][da:] if c.get("cosa") == "fatture"]
def di(calls, k): return [c for c in calls if any(k in x for x in (c.get("testo") or []))]

with sync_playwright() as p:
    br = p.chromium.launch(executable_path="/usr/bin/google-chrome", headless=True, args=["--no-sandbox"])

    # 1. ponte di prima (13): l'app riconosce ordini e preventivi da come si presentano
    STATE["versione"] = 13
    ctx, pg = newpage(br)
    n0 = len(STATE["calls"])
    importa(pg, ["ordine_4512.pdf", "fattura_90.pdf", "conferma_77.pdf", "preventivo_12.pdf"]); attendi(pg, n0 + 1)
    s = stati(pg)
    check(s.get("Ordine n. 4512 del 01/12/2026") == "Sembra un ordine, non una fattura: aprilo per importarlo come ordine, senza merce", f"l’ordine del bar: «Ordine n. 4512», non «Fattura n. 4512» ({s})")
    check("Fattura n. 90 del 02/12/2026" in s and not s["Fattura n. 90 del 02/12/2026"].startswith("Sembra"), "la fattura che cita «Vs. ordine n. 4512»: resta la fattura n. 90")
    check(s.get("Ordine n. 77 del 28/11/2026") == "Sembra un ordine, non una fattura: aprilo per importarlo come ordine, senza merce", "la conferma d’ordine del fornitore: un ordine")
    check(s.get("Preventivo n. 12 del 30/11/2026") == "Sembra un preventivo, non una fattura: non si carica", "il preventivo: non si carica")
    cs = chiamate(pg, n0)
    check(len(cs) == 1 and cs[0]["modo"] == "righe" and "testo" not in cs[0] and cs[0]["fornitore"]["piva"] == "90000000011", f"con il ponte 13 a Claude vanno solo le righe della fattura 90: niente testo, niente ordini ({[(c['modo'], len(c.get('righe') or []), 'testo' in c) for c in cs]})")
    pg.screenshot(path=str(SHOTS / "01-elenco-ponte13.png"))
    # l'ordine si apre: cosa è, e «È una fattura» se l'app si sbaglia
    pg.locator(".sheet-wrap").first.locator(".row", has_text="Ordine n. 4512").click(); pg.wait_for_timeout(400)
    t = top(pg); x = T(t.inner_text())
    check("Ordine n. 4512 del 01/12/2026 (PDF)" in x and "Sembra un ordine, non una fattura: aprilo per importarlo come ordine, senza merce. L’app lo capisce da come il PDF si presenta." in x and "Il numero 4512 è dell’ordine: non è il numero di una fattura." in x,
          f"aperto: cos’è e di chi è il numero ({x[:260]})")
    check(t.locator("[data-act=fe-fattura]").count() == 1 and t.locator("[data-act=save]").count() == 0, "si può dire «È una fattura», non importarlo così")
    pg.screenshot(path=str(SHOTS / "02-ordine.png"))
    t.locator("[data-act=fe-fattura]").click(); pg.wait_for_timeout(500)
    t = top(pg)
    check(t.locator('[data-k="numero"]').count() == 1 and t.locator('[data-k="numero"]').input_value() == "" and t.locator("[data-act=save]").count() == 1, "«È una fattura»: diventa una fattura da controllare, con il numero da scrivere (4512 era dell’ordine)")
    t.locator('[data-act=save]').click(); pg.wait_for_timeout(300)
    check("Scrivi il numero della fattura" in T(t.locator("#ferr").inner_text()), "senza il numero della fattura non si importa")
    pg.keyboard.press("Escape"); pg.wait_for_timeout(400)
    ctx.close()

    # 2. ponte 14: Claude dice che documento è ogni PDF
    STATE["versione"] = 14
    ctx, pg = newpage(br)
    n0 = len(STATE["calls"])
    importa(pg, list(PDF)); attendi(pg, n0 + 7)
    s = stati(pg)
    check(s.get("Ordine n. 4512 del 01/12/2026") == "È un ordine, non una fattura: aprilo per importarlo come ordine, senza merce", f"l’ordine: per Claude «È un ordine» ({s})")
    check(s.get("Ordine n. 88 del 01/12/2026") == "È un ordine, non una fattura: aprilo per importarlo come ordine, senza merce", "l’ordine senza titolo riconoscibile («Documento n. 88»): lo riconosce Claude")
    check(s.get("Ordine n. 77 del 28/11/2026") == "È un ordine, non una fattura: aprilo per importarlo come ordine, senza merce" and s.get("Preventivo n. 12 del 30/11/2026") == "È un preventivo, non una fattura: non si carica", "conferma d’ordine e preventivo: confermati da Claude")
    f90, f315 = s.get("Fattura n. 90 del 02/12/2026", ""), s.get("Fattura n. 315 del 02/12/2026", "")
    check(f90 and "ordine" not in f90.lower(), f"la fattura 90 resta fattura ({f90})")
    check(f315 and "ordine" not in f315.lower(), f"la fattura che l’app credeva un ordine (colonna «N. Ordine»): per Claude è la fattura n. 315 del 02/12/2026 ({f315})")
    cs = chiamate(pg, n0)
    c4512, c90, c88, c315 = di(cs, "ORDINE N. 4512"), di(cs, "FATTURA N. 90"), di(cs, "Documento n. 88"), di(cs, "Documento n. 315")
    check(len(c4512) == 1 and c4512[0]["modo"] == "righe" and c4512[0]["righe"] == [] and c4512[0]["articoli"] == [], "per l’ordine che l’app riconosce già: una domanda breve, solo il testo (né righe né articoli)")
    check(len(c90) == 1 and c90[0]["modo"] in ("righe", "pdf") and (c90[0]["modo"] == "pdf" or len(c90[0]["righe"]) == 2) and len(c90[0]["articoli"]) > 0, f"per la fattura 90: righe e testo insieme, una domanda sola ({[(c['modo'], len(c.get('righe') or [])) for c in c90]})")
    check(len(c88) == 1 and len(c88[0]["articoli"]) > 0, "per il «Documento n. 88», che l’app credeva una fattura: righe e testo insieme")
    altre315 = [c for c in cs if c.get("fornitore", {}).get("piva") == "90000000011" and "testo" not in c and len(c.get("righe") or []) == 1]
    check(len(c315) == 1 and c315[0]["righe"] == [] and len(altre315) >= 1, f"la fattura 315: prima che documento è (solo testo), poi le righe, senza testo ({len(c315)} + {len(altre315)})")
    pg.screenshot(path=str(SHOTS / "03-elenco-ponte14.png"))
    pg.locator(".sheet-wrap").first.locator(".row", has_text="Ordine n. 88").click(); pg.wait_for_timeout(400)
    x = T(top(pg).inner_text())
    check("È un ordine, non una fattura: aprilo per importarlo come ordine, senza merce. Lo dice Claude, che ha letto il PDF. Ordine del bar: merce da consegnare" in x and "Il numero 88 è dell’ordine" in x, f"aperto: lo dice Claude, con la sua nota ({x[:240]})")
    pg.screenshot(path=str(SHOTS / "04-ordine-claude.png"))
    pg.keyboard.press("Escape"); pg.wait_for_timeout(300)
    pg.locator(".sheet-wrap").first.locator(".row", has_text="Fattura n. 315").click(); pg.wait_for_timeout(400)
    t = top(pg)
    check(t.locator('[data-k="numero"]').input_value() == "315" and t.locator('[data-k="data"]').input_value() == "2026-12-02", "la fattura 315 si apre con il numero e la data della fattura, non dell’ordine")
    pg.keyboard.press("Escape"); pg.wait_for_timeout(300)
    # riaprendo l'app le risposte di Claude restano: niente nuove domande
    n1 = len(STATE["calls"])
    pg.keyboard.press("Escape"); pg.wait_for_timeout(300); pg.reload(); pg.wait_for_selector("#v-acquisti"); pg.wait_for_timeout(1200)
    pg.locator("main .btn", has_text="Importa fatture").click(); pg.wait_for_timeout(300)
    pg.set_input_files(".sheet input[data-file=fe]", [str(SHOTS / n) for n in PDF]); pg.wait_for_selector(".sheet .list .row"); pg.wait_for_timeout(1500)
    s2 = stati(pg)
    check(len(STATE["calls"]) == n1 and s2.get("Ordine n. 88 del 01/12/2026") == s.get("Ordine n. 88 del 01/12/2026") and "Fattura n. 315 del 02/12/2026" in s2, f"riaprendo: stesse risposte, nessuna domanda nuova ({len(STATE['calls']) - n1} domande; {s2})")
    ctx.close()

    # 3. dalla posta: un PDF che sembra un ordine esce dalle fatture arrivate solo dopo la risposta di Claude
    STATE["mail"] = [{"id": "m1", "t": NOW - 30 * 60e3, "da": "Bar di prova <bar@example.it>", "ogg": "Ordine per il Molino", "att": [("ordine_4512.pdf", PDF["ordine_4512.pdf"])]}]
    STATE["lento"] = 4
    seed = json.loads(json.dumps(SEED))
    seed["impostazioni"]["posta"] = {"url": POSTA, "chiave": STATE["chiave"], "casella": "fatture.bar@gmail.com", "dal": NOW - 7 * DAY, "visti": {}, "coda": [], "controllata": 0, "errore": ""}
    ctx, pg = newpage(br, seed)
    n0 = len(STATE["calls"])
    pg.goto(URL); pg.wait_for_selector("#v-oggi")
    pg.wait_for_function("() => /dalla posta/.test(document.querySelector('#v-oggi').textContent)", timeout=15000)
    coda = lambda: (archivio(pg).get("impostazioni") or {}).get("posta", {}).get("coda", [])
    check(len(coda()) == 1, "l’ordine arriva dalla posta, fra le fatture arrivate")
    pg.locator("#v-oggi [data-act=fe-import]").click(); pg.wait_for_selector(".sheet .list .row"); pg.wait_for_timeout(800)
    s = stati(pg)
    check(s.get("Ordine n. 4512 del 01/12/2026", "").startswith("Sembra un ordine, non una fattura") and "Claude lo controlla" in s.get("Ordine n. 4512 del 01/12/2026", ""), f"nell’elenco: «Sembra un ordine… (Claude lo controlla…)» ({s})")
    pg.keyboard.press("Escape"); pg.wait_for_timeout(600)
    check(len(coda()) == 1, "chiuso l’elenco prima della risposta di Claude: resta fra le fatture arrivate")
    for _ in range(100):
        if len(STATE["calls"]) > n0 and not STATE["risposte"] and len(STATE["calls"]) - n0 >= 1: break
        pg.wait_for_timeout(100)
    pg.wait_for_timeout(5000)
    pg.locator("#v-oggi [data-act=fe-import]").click() if pg.locator("#v-oggi [data-act=fe-import]").count() else (pg.goto(URL + "#acquisti"), pg.wait_for_selector("#v-acquisti"), pg.locator("main .btn", has_text="Importa fatture").click())
    pg.wait_for_selector(".sheet .list .row"); pg.wait_for_timeout(800)
    s = stati(pg)
    check(s.get("Ordine n. 4512 del 01/12/2026") == "È un ordine, non una fattura: aprilo per importarlo come ordine, senza merce", f"risposto Claude: «È un ordine» ({s})")
    pg.screenshot(path=str(SHOTS / "05-posta.png"))
    pg.keyboard.press("Escape"); pg.wait_for_timeout(800)
    check(len(coda()) == 1, "un ordine confermato da Claude resta fra i documenti arrivati: si può importare come ordine")
    # 4. l'ordine si importa come ordine: segnato negli acquisti, senza merce in magazzino
    pg.goto(URL + "#acquisti"); pg.wait_for_selector("#v-acquisti"); pg.wait_for_timeout(500)
    pg.locator("main .btn", has_text="Importa fatture").click(); pg.wait_for_selector(".sheet .list .row"); pg.wait_for_timeout(500)
    pg.locator(".sheet .row", has_text="Ordine n. 4512").click(); pg.wait_for_timeout(400); t = top(pg)
    check(t.locator("[data-act=fe-come][data-v=ordine]").inner_text().strip() == "Importa come ordine" and "resta segnato negli acquisti, senza caricare merce" in T(t.inner_text()), "un ordine: «Importa come ordine», senza merce")
    n1 = len(STATE["calls"])
    t.locator("[data-act=fe-come]").click(); pg.wait_for_timeout(400); t = top(pg)
    check(T(t.locator(".sh-head h2").inner_text()) == "Ordine n. 4512 (PDF)" and t.locator('[data-k="numero"]').input_value() == "4512" and t.locator('input[data-k="data"]').input_value() == "2026-12-01"
          and "Si importa come ordine" in T(t.inner_text()) and "Righe dell’ordine" in T(t.inner_text()), "si controlla come una fattura, con il numero e la data dell’ordine")
    check(t.locator('[data-k="forn"]').input_value() == "__new" and t.locator('[data-k="fnome"]').input_value() == "", "un ordine scritto dal bar: il fornitore non è il bar, si sceglie")
    check(t.locator('#fe-l-0:not([hidden])').count() == 0, "un ordine: niente lotti né scadenze")
    pg.wait_for_function("() => !/Claude (controlla|sta controllando)/.test(document.querySelector('.sheet-wrap:last-child')?.textContent || '')", timeout=15000); pg.wait_for_timeout(300)
    sent = [c for c in STATE["calls"][n1:] if c.get("cosa") == "fatture"]
    check(sent and all(c.get("modo") == "righe" and not c.get("testo") for c in sent), f"a Claude solo le righe da abbinare, senza il testo (che direbbe «non è una fattura») {[c.get('modo') for c in sent]}")
    t = top(pg); t.locator('[data-k="forn"]').select_option("__new"); t.locator('[data-k="fnome"]').fill("Molino Esempio S.r.l."); t.locator('[data-k="fpiva"]').fill("90000000011")
    t.locator(".btn.pri", has_text="Importa ordine").click(); pg.wait_for_timeout(900)
    od = [d for d in (archivio(pg).get("documenti") or {}).values() if d.get("tipo") == "ordine"]
    check(len(od) == 1 and od[0]["numero"] == "4512" and od[0]["data"] == "2026-12-01" and len(od[0]["righe"]) == 2 and all(r["lotto"] == "" and r["scadenza"] == "" for r in od[0]["righe"]) and not od[0].get("soloPrezzi"),
          f"importato come ordine: numero, data, righe senza lotti ({od[0] if od else od})")
    pg.keyboard.press("Escape"); pg.wait_for_timeout(500)
    check(len(coda()) == 0, "importato: esce dai documenti arrivati")
    pg.goto(URL + "#acquisti"); pg.wait_for_selector("#v-acquisti"); pg.wait_for_timeout(400)
    riga = pg.locator("#v-acquisti .row", has_text="Ordine n. 4512")
    check(riga.count() == 1 and "Senza merce" in T(riga.inner_text()) and "Prezzi da inserire" not in T(riga.inner_text()), "in Acquisti: «Ordine n. 4512», senza merce")
    riga.click(); pg.wait_for_timeout(400); t = top(pg)
    check("Ordine: resta segnato negli acquisti, senza caricare merce in magazzino" in T(t.inner_text()) and "Righe e prezzi" in T(t.inner_text()) and t.locator(".row").count() >= 2, "aperto: cosa è un ordine, e le sue righe")
    pg.screenshot(path=str(SHOTS / "06-ordine.png"))
    pg.keyboard.press("Escape"); pg.wait_for_timeout(300)
    farina = [a for a in (archivio(pg).get("articoli") or {}).values() if a.get("nome") == "Farina"]
    pg.goto(URL + "#magazzino"); pg.wait_for_selector("#v-magazzino"); pg.wait_for_timeout(300)
    fr = [T(r.inner_text()) for r in pg.locator("#v-magazzino .row", has_text="Farina").all() if T(r.locator("b").first.inner_text()) == "Farina"]
    check(len(farina) == 1 and len(fr) == 1 and "0 lotti in giacenza" in fr[0] and fr[0].endswith(" 0 kg"), f"l’articolo nuovo c’è, ma l’ordine non ha caricato merce ({fr})")
    ctx.close(); br.close()

print("\n".join(errors) or "Nessun errore in console")
print(f"\n{len(fails)} controlli falliti, {len(errors)} errori nella pagina")
sys.exit(1 if fails or errors else 0)
