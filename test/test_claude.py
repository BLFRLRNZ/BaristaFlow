"""Attivazione del servizio e lettura con Claude: il bar registrato e non attivo in sola lettura, l'attivazione in
Impostazioni → Servizio e collegamenti (indirizzo e codice del bar, con gli errori), il pulsante «Leggi l'etichetta» nelle
righe degli acquisti e delle fatture importate, la foto rimpicciolita in JPEG, lotto e scadenza compilati con la nota da
controllare, dubbi, etichetta di un altro prodotto, foto illeggibile, tetto del mese; l'articolo nuovo da una foto (dalla
fotocamera del Magazzino, fronte e retro che si sommano, i campi scritti a mano che restano, allergeni in maiuscolo fra gli
ingredienti, lotto e scadenza che arrivano nell'acquisto o nella riga), «Cambia codice» senza «Scollega» e pagina su claude.ai
(senza lettura e senza attivazione). Il ponte vero è uno script di Google (repository
Barista-administration-); qui lo sostituisce un piccolo server con le stesse risposte e lo stesso rinvio di
script.google.com, da un indirizzo diverso da quello dell'app."""
import base64, functools, http.server, io, json, pathlib, re, socket, sys, threading, time, uuid
from urllib.parse import urlparse, parse_qs
from xml.sax.saxutils import escape
from PIL import Image, ImageDraw
from playwright.sync_api import sync_playwright
sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))
from archivio import archivio, archivio_js, scrivi
from mock import MOCK_TEMPLATE

ROOT = pathlib.Path(__file__).resolve().parent.parent
SHOTS = ROOT / "test" / "screenshot"; SHOTS.mkdir(exist_ok=True)
DIR = SHOTS / "claude"; DIR.mkdir(exist_ok=True)
fails, errors = [], []
def check(c, m):
    print(("OK   " if c else "FAIL ") + m)
    if not c: fails.append(m)
T = lambda s: re.sub(r"[  ]", " ", s)
src = (ROOT / "test" / "test_fatture.py").read_text()
exec(src[src.index("def fattura("):src.index("def tlv(")])   # la fattura XML di test_fatture.py

# ---------- foto di prova ----------
def foto(nome, w, h, fmt):
    im = Image.new("RGB", (w, h), (245, 240, 225)); d = ImageDraw.Draw(im)
    d.rectangle([w // 10, h // 10, w * 9 // 10, h * 9 // 10], outline=(40, 40, 40), width=max(2, w // 200))
    d.text((w // 5, h // 3), "FARINA 00  LOTTO MR-2611A  TMC 31/05/2027", fill=(0, 0, 0))
    p = DIR / nome; im.save(p, fmt); return p
GRANDE, PNG = foto("grande.jpg", 4000, 3000, "JPEG"), foto("etichetta.png", 1200, 900, "PNG")
TESTO = DIR / "nota.txt"; TESTO.write_text("non è una foto")

# ---------- il ponte finto ----------
VUOTI = {"leggibile": True, "prodotto": "", "marca": "", "ean": "", "lotto": "", "scadenza": "", "tipoScadenza": "", "confezionamento": "",
         "quantita": 0, "unita": "", "ingredienti": "", "allergeni": [], "tracce": [], "conservazione": "", "dubbi": []}
STATE = {"calls": [], "next": None, "delay": 0, "risposte": {}}
def lettura(rimaste=199, **dati): return {"ok": True, "dati": {**VUOTI, **dati}, "tetto": 200, "rimaste": rimaste}
FARINA = dict(prodotto="Farina di grano tenero tipo 00", marca="Molino del Borgo", lotto="MR-2611A", scadenza="2027-05-31", tipoScadenza="preferibilmente", quantita=25, unita="kg")
class Ponte(http.server.BaseHTTPRequestHandler):
    def log_message(self, *a): pass
    def out(self, code, body=b"", ctype="application/json", extra=()):
        self.send_response(code); self.send_header("Access-Control-Allow-Origin", "*"); self.send_header("Content-Type", ctype)
        for k, v in extra: self.send_header(k, v)
        self.send_header("Content-Length", str(len(body))); self.end_headers(); self.wfile.write(body)
    def do_GET(self):
        u = urlparse(self.path); q = {k: v[0] for k, v in parse_qs(u.query).items()}
        if u.path == "/macros/s/PROVA/exec": return self.out(302, extra=[("Location", "/macros/echo?" + u.query)])   # come script.google.com
        if u.path != "/macros/echo": return self.out(404)
        if "t" in q: r = STATE["risposte"].pop(q["t"], {"ok": False})
        else:
            STATE["calls"].append({"get": q}); c = q.get("codice", "")
            r = {"ok": True, "bar": "Bar di prova", "tetto": 200, "usate": 0, "rimaste": 200, "versione": 1} if c == "BF-7KQ3-M9XT" else {"ok": False, "errore": "sospeso" if c == "BF-AAAA-BBBB" else "codice"}
        self.out(200, json.dumps(r).encode())
    def do_POST(self):
        if urlparse(self.path).path != "/macros/s/PROVA/exec": return self.out(404)
        body = json.loads(self.rfile.read(int(self.headers.get("Content-Length", 0))) or b"{}")
        STATE["calls"].append({"post": body, "ctype": self.headers.get("Content-Type", "")})
        if STATE["delay"]: time.sleep(STATE["delay"])
        t = uuid.uuid4().hex; STATE["risposte"][t] = STATE["next"]
        self.out(302, extra=[("Location", "/macros/echo?t=" + t)])   # come lo script vero: la risposta si legge al rinvio
def serve(handler):
    s = socket.socket(); s.bind(("127.0.0.1", 0)); port = s.getsockname()[1]; s.close()
    srv = http.server.ThreadingHTTPServer(("127.0.0.1", port), handler)
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    return srv, port
class Quiet(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass
app, APORT = serve(functools.partial(Quiet, directory=str(ROOT)))
pon, PPORT = serve(Ponte)
URL = f"http://127.0.0.1:{APORT}/index.html"
PONTE = f"http://127.0.0.1:{PPORT}/macros/s/PROVA/exec"

SEED = json.loads((ROOT / "test" / "dati-test.json").read_text(encoding="utf-8"))
SEED["impostazioni"] = {"generale": {"nome": "Bar di prova", "registrato": 1}}
INIT = "if (!localStorage.getItem('barista-flow-v1')) localStorage.setItem('barista-flow-v1', %s);" % json.dumps(json.dumps(SEED))
FORN = next(k for k, f in SEED["fornitori"].items() if f["nome"] == "Molino del Borgo")
FAR = next(k for k, a in SEED["articoli"].items() if a["nome"] == "Farina 00")

def newpage(br, init, w=390, h=844):
    ctx = br.new_context(viewport={"width": w, "height": h}, device_scale_factor=2, timezone_id="Europe/Rome", locale="it-IT", has_touch=w < 900)
    pg = ctx.new_page(); pg.clock.set_fixed_time("2026-11-24T10:00:00+01:00")
    pg.add_init_script(init)
    pg.on("pageerror", lambda e: errors.append(f"pageerror: {e}"))
    pg.on("console", lambda m: errors.append(f"console.{m.type}: {m.text}") if m.type in ("error", "warning") and "favicon" not in m.text else None)
    return ctx, pg
store = archivio
top = lambda pg: pg.locator(".sheet-wrap").last
def toast(pg): return T(pg.locator("#toast .toast").last.inner_text())
def act(pg, a, **data):
    pg.evaluate("""([a, data]) => { const b = document.createElement('button'); b.type = 'button'; b.dataset.act = a;
      for (const [k, v] of Object.entries(data)) b.dataset[k] = v; document.body.appendChild(b); b.click(); b.remove(); }""", [a, {k: str(v) for k, v in data.items()}])
    pg.wait_for_timeout(400)
def close_all(pg):   # chiude i fogli; ai moduli modificati risponde «esci senza salvare»
    for _ in range(10):
        if not pg.locator(".sheet-wrap").count(): break
        ok = pg.locator('.sheet-wrap [data-act=ask][data-v="1"]')
        if ok.count(): ok.last.click()
        else: pg.keyboard.press("Escape")
        pg.wait_for_timeout(250)
def acquisto(pg):   # «Registra acquisto» con il Molino e la farina nella prima riga
    close_all(pg); act(pg, "new-doc"); sh = top(pg)
    sh.locator("select[data-k=fornitoreId]").select_option(FORN); pg.wait_for_timeout(200)
    sh.locator('select[data-k="righe.0.articoloId"]').select_option(FAR); pg.wait_for_timeout(250)
    return sh
def leggi(pg, sh, files, risposta, attesa=True):
    n = len(STATE["calls"]); STATE["next"] = risposta
    sh.locator("input[data-file=etichetta]").first.set_input_files([str(f) for f in files])
    if attesa: pg.wait_for_function(f"document.querySelector('.sheet-wrap:last-child .leggi .note') && !document.querySelector('.leggi [aria-busy]')", timeout=15000)
    pg.wait_for_timeout(150)
    return [c for c in STATE["calls"][n:] if "post" in c]
def nota(sh): return T(sh.locator(".leggi .note").first.inner_text()) if sh.locator(".leggi .note").count() else ""
def leggi_art(pg, sh, files, risposta):   # «Fotografa l'etichetta» nel modulo dell'articolo nuovo
    n = len(STATE["calls"]); STATE["next"] = risposta
    sh.locator("input[data-file=etichetta-art]").set_input_files([str(f) for f in files])
    pg.wait_for_function("document.querySelector('.sheet-wrap:last-child .leggi-art .note') && !document.querySelector('.leggi-art [aria-busy]')", timeout=15000)
    pg.wait_for_timeout(150)
    return [c for c in STATE["calls"][n:] if "post" in c]
def nota_art(sh): return T(sh.locator(".leggi-art .note").inner_text()) if sh.locator(".leggi-art .note").count() else ""
def pressati(sh, k="allergeni"): return [b.get_attribute("data-v") for b in sh.locator(f"[data-act=altog][data-k={k}][aria-pressed=true]").all()]
def img(b64):
    im = Image.open(io.BytesIO(base64.b64decode(b64))); return im.format, im.size

with sync_playwright() as p:
    br = p.chromium.launch(executable_path="/usr/bin/google-chrome", headless=True, args=["--no-sandbox"])
    ctx, pg = newpage(br, INIT)
    pg.goto(URL); pg.wait_for_selector("#v-oggi"); pg.wait_for_timeout(300)

    # 1. il bar registrato senza attivazione: sola lettura finché non attiva il servizio
    check(T(pg.locator("#sync").inner_text()) == "Da attivare" and "Attiva il servizio per continuare" in T(pg.locator("#v-oggi .note.attiva").inner_text()), "registrato e non attivo: «Da attivare» in alto e l'invito in cima a Oggi")
    check(pg.locator(".fab").is_hidden() and pg.evaluate("document.body.classList.contains('ro')"), "in sola lettura: niente + per registrare")
    act(pg, "new-doc"); pg.wait_for_timeout(300)
    check(pg.locator(".sheet-wrap").count() == 0 and "attiva il servizio" in toast(pg), f"un acquisto non si apre, e il messaggio dice dove attivare: {toast(pg)}")
    pg.goto(URL + "#impostazioni"); pg.wait_for_selector("#v-impostazioni .setidx")
    check("Servizio da attivare" in T(pg.locator(".setidx .row[data-sez=servizio]").inner_text()) and pg.locator(".setidx .row[data-sez=servizio] .av.red").count() == 1, "nell'indice delle Impostazioni il servizio è da attivare, in rosso")
    pg.goto(URL + "#impostazioni/servizio"); pg.wait_for_selector("#attivazione")
    check("La prova è finita" in T(pg.locator("#attivazione").inner_text()) and pg.locator("#attivazione [data-act=claude-setup]").inner_text().strip() == "Attiva il servizio", "Attivazione del servizio: «Attiva il servizio»")
    pg.locator("#attivazione [data-act=claude-setup]").click(); pg.wait_for_timeout(300); t = top(pg)
    t.locator("[data-k=url]").fill("ftp://ponte"); t.locator("[data-act=save]").click(); pg.wait_for_timeout(200)
    check("Scrivi l’indirizzo del servizio" in t.locator("#ferr").inner_text(), "indirizzo non valido: spiegato")
    t.locator("[data-k=url]").fill(PONTE); t.locator("[data-k=codice]").fill("ab"); t.locator("[data-act=save]").click(); pg.wait_for_timeout(200)
    check("Scrivi il codice del bar" in t.locator("#ferr").inner_text(), "codice troppo corto: spiegato")
    t.locator("[data-k=codice]").fill("BF-ZZZZ-ZZZZ"); t.locator("[data-act=save]").click(); pg.wait_for_timeout(600)
    check("non è riconosciuto" in T(t.locator("#ferr").inner_text()) and STATE["calls"][-1]["get"]["codice"] == "BF-ZZZZ-ZZZZ", "codice sconosciuto: il ponte lo dice")
    t.locator("[data-k=codice]").fill("BF-AAAA-BBBB"); t.locator("[data-act=save]").click(); pg.wait_for_timeout(600)
    check("sospesa" in T(t.locator("#ferr").inner_text()), "bar sospeso: spiegato")
    t.locator("[data-k=codice]").fill(" bf-7kq3-m9xt "); t.locator("[data-act=save]").click(); pg.wait_for_timeout(700)
    check(toast(pg) == "Servizio attivo: Bar di prova, 200 foto disponibili questo mese", f"attivato: {toast(pg)}")
    pg.wait_for_timeout(300)
    check(T(pg.locator("#sync").inner_text()) == "Sul dispositivo" and not pg.evaluate("document.body.classList.contains('ro')"), "attivato: la sola lettura finisce subito")
    c = store(pg)["impostazioni"].get("claude", {})
    check(c.get("url") == PONTE and c.get("codice") == "BF-7KQ3-M9XT" and c.get("bar") == "Bar di prova" and c.get("rimaste") == 200, f"salvati indirizzo e codice in maiuscolo: {c}")
    card = T(pg.locator("#attivazione").inner_text())
    check("Attivo per Bar di prova." in card and "Lettura con Claude: 200 foto disponibili questo mese su 200" in card, "la scheda dice bar e foto disponibili")
    check(pg.locator("#attivazione .btn", has_text="Scollega").count() == 0 and pg.locator("#attivazione .btn", has_text="Cambia codice").count() == 1, "dopo l'attivazione si cambia il codice, non si scollega")
    pg.locator("#attivazione [data-act=claude-prova]").click(); pg.wait_for_timeout(600)
    check(toast(pg) == "Collegamento a posto (Bar di prova): 200 foto disponibili questo mese.", f"prova del collegamento: {toast(pg)}")

    # 2. una riga d'acquisto: foto grande, rimpicciolita, lotto e scadenza compilati
    sh = acquisto(pg)
    check(T(sh.locator(".leggi label.btn").inner_text()) == "Leggi l’etichetta", "sotto lotto e scadenza c’è «Leggi l’etichetta»")
    STATE["delay"] = 1.2
    calls = leggi(pg, sh, [GRANDE], lettura(**FARINA), attesa=False)
    pg.wait_for_selector(".leggi [aria-busy=true]", timeout=3000)
    check("Sto leggendo l’etichetta…" in T(sh.locator(".leggi").inner_text()), "mentre legge lo dice, e il pulsante non si tocca")
    pg.wait_for_function("document.querySelector('.leggi .note') && !document.querySelector('.leggi [aria-busy]')", timeout=15000); STATE["delay"] = 0
    req = [c for c in STATE["calls"] if "post" in c][-1]; b = req["post"]
    check(b["codice"] == "BF-7KQ3-M9XT" and b["cosa"] == "lotto" and b["articolo"] == "Farina 00" and b["fornitore"] == "Molino del Borgo" and len(b["foto"]) == 1, f"al ponte: codice, articolo e fornitore ({ {k: v for k, v in b.items() if k != 'foto'} })")
    check(req["ctype"].startswith("text/plain"), f"richiesta semplice, senza controlli preliminari: {req['ctype']}")
    fmt, size = img(b["foto"][0]["dati"])
    check(b["foto"][0]["tipo"] == "image/jpeg" and fmt == "JPEG" and size == (2000, 1500), f"foto da 4000×3000 mandata in JPEG {size[0]}×{size[1]}")
    check(sh.locator('[data-k="righe.0.lotto"]').input_value() == "MR-2611A" and sh.locator('[data-k="righe.0.scadenza"]').input_value() == "2027-05-31", "lotto e scadenza compilati nella riga")
    check(nota(sh) == "Dall’etichetta: lotto MR-2611A, scadenza 31/05/2027 (preferibilmente entro). Controlla prima di salvare." and not sh.locator(".leggi .note.warn").count(), f"nota: {nota(sh)}")
    check(T(sh.locator(".leggi label.btn").inner_text()) == "Leggi un’altra foto", "si può rileggere con un’altra foto")
    check(store(pg)["impostazioni"]["claude"].get("rimaste") == 199, "le foto rimaste si aggiornano")
    card = sh.locator(".card:has(.leggi)").first; card.scroll_into_view_if_needed(); pg.wait_for_timeout(250); card.screenshot(path=str(SHOTS / "claude_riga.png"))
    sh.locator("[data-k=numero]").fill("77"); sh.locator('[data-k="righe.0.qta"]').fill("25")
    sh.locator("[data-act=save]").click(); pg.wait_for_timeout(700)
    d = [d for d in store(pg)["documenti"].values() if d.get("numero") == "77"]
    check(len(d) == 1 and d[0]["righe"][0]["lotto"] == "MR-2611A" and d[0]["righe"][0]["scadenza"] == "2027-05-31", "salvato: la riga ha lotto e scadenza letti")

    # 3. etichette che non tornano
    sh = acquisto(pg)
    leggi(pg, sh, [GRANDE], lettura(prodotto="Zucchero semolato", marca="Dolciaria", lotto="Z-1", scadenza="2027-09-30"))
    check("sembra di «Zucchero semolato», non di «Farina 00»" in nota(sh) and sh.locator(".leggi .note.warn").count() == 1, f"etichetta di un altro prodotto: {nota(sh)}")
    leggi(pg, sh, [GRANDE], lettura(**{**FARINA, "dubbi": ["lotto"]}))
    check("Lotto letto con qualche dubbio" in nota(sh) and sh.locator(".leggi .note.warn").count() == 1, f"lotto incerto: {nota(sh)}")
    close_all(pg)
    sh = acquisto(pg)
    leggi(pg, sh, [GRANDE], lettura(leggibile=False))
    check("non riesco a leggere un’etichetta" in nota(sh) and sh.locator('[data-k="righe.0.lotto"]').input_value() == "", f"foto illeggibile: {nota(sh)}")
    leggi(pg, sh, [GRANDE], lettura(prodotto="Farina 00"))
    check("Non ho trovato né lotto né scadenza" in nota(sh), f"etichetta senza timbro: {nota(sh)}")
    leggi(pg, sh, [GRANDE], lettura(rimaste=7, **FARINA))
    check(nota(sh).endswith("Restano 7 foto questo mese."), f"poche foto rimaste: {nota(sh)}")
    n = len(STATE["calls"])
    sh.locator("input[data-file=etichetta]").first.set_input_files([str(TESTO)]); pg.wait_for_timeout(400)
    check(toast(pg) == "Scegli una foto dell’etichetta." and len(STATE["calls"]) == n, "un file che non è una foto: niente lettura")
    calls = leggi(pg, sh, [GRANDE, PNG], lettura(**FARINA))
    fs = calls[-1]["post"]["foto"]
    check(len(fs) == 2 and all(f["tipo"] == "image/jpeg" and img(f["dati"])[0] == "JPEG" for f in fs) and img(fs[1]["dati"])[1] == (1200, 900), "due foto (fronte e timbro): anche la PNG arriva in JPEG, quella piccola resta com’è")
    leggi(pg, sh, [GRANDE], {"ok": False, "errore": "tetto", "tetto": 200, "rimaste": 0})
    check(nota(sh).startswith("Le foto di questo mese sono finite (200)") and store(pg)["impostazioni"]["claude"].get("rimaste") == 0, f"tetto del mese: {nota(sh)}")
    leggi(pg, sh, [GRANDE], {"ok": False, "errore": "occupato"})
    check(nota(sh) == "Claude è molto occupato: riprova tra un minuto.", f"Claude occupato: {nota(sh)}")
    close_all(pg)

    # 4. nella fattura importata dall'XML, sulle righe con lotto e scadenza
    (DIR / "IT55555555555_00901.xml").write_bytes(fattura("901", "2026-11-24", "Molino del Borgo S.r.l.", "55555555555",
        [{"codice": "F00S25", "descr": "FARINA 00 SACCO 25KG", "qta": 2, "um": "SC", "prezzo": 22.00, "totale": 44.00}]))
    pg.goto(URL + "#acquisti"); pg.wait_for_selector("#v-acquisti")
    pg.locator("main .btn", has_text="Importa fatture").click(); pg.wait_for_timeout(300)
    pg.set_input_files(".sheet input[data-file=fe]", [str(DIR / "IT55555555555_00901.xml")])
    pg.wait_for_selector(".sheet .list .row"); pg.wait_for_timeout(300)
    pg.locator(".sheet .row", has_text="Fattura n. 901").click(); pg.wait_for_timeout(400); t = top(pg)
    check(t.locator("#fe-l-0 input[data-file=etichetta]").count() == 1, "nella riga della fattura c’è «Leggi l’etichetta»")
    calls = leggi(pg, t, [GRANDE], lettura(**FARINA))
    check(calls[-1]["post"]["articolo"] == "Farina 00" and calls[-1]["post"]["fornitore"] == "Molino del Borgo", "anche qui al ponte articolo e fornitore della riga")
    check(t.locator('[data-k="righe.0.lotto"]').input_value() == "MR-2611A" and t.locator('[data-k="righe.0.scad"]').input_value() == "2027-05-31", "lotto e scadenza nella riga della fattura")
    t.locator(".btn.pri", has_text="Importa fattura").click(); pg.wait_for_timeout(800)
    d = [d for d in store(pg)["documenti"].values() if d.get("numero") == "901"]
    check(len(d) == 1 and d[0]["righe"][0]["lotto"] == "MR-2611A" and d[0]["righe"][0]["scadenza"] == "2027-05-31" and d[0]["righe"][0]["qta"] == 50, "fattura importata con lotto e scadenza letti")
    close_all(pg)

    # 4b. un articolo nuovo dalla foto dell'etichetta: dalla fotocamera del Magazzino, fronte e poi retro
    pg.goto(URL + "#magazzino"); pg.wait_for_selector("#v-magazzino")
    cam = pg.locator("#v-magazzino [data-act=new-art-foto]")
    check(cam.count() == 1 and cam.get_attribute("aria-label") == "Nuovo articolo da una foto dell’etichetta", "nel Magazzino, accanto a «Nuovo articolo», la fotocamera")
    pg.locator("#v-magazzino .ph").screenshot(path=str(SHOTS / "claude_magazzino.png"))
    with pg.expect_file_chooser() as fc: cam.click()
    t = top(pg)
    check(T(t.locator(".sh-head h2").inner_text()) == "Nuovo articolo" and fc.value.element.get_attribute("data-file") == "etichetta-art", "un tocco: si apre il modulo dell’articolo e subito la scelta della foto")
    STATE["next"] = lettura(prodotto="MASCARPONE", marca="Latteria Alpina", quantita=0.5, unita="kg", lotto="LA-0412", scadenza="2026-12-20", tipoScadenza="entro")
    n = len(STATE["calls"]); fc.value.set_files([str(GRANDE)])
    pg.wait_for_function("document.querySelector('.sheet-wrap:last-child .leggi-art .note') && !document.querySelector('.leggi-art [aria-busy]')", timeout=15000); pg.wait_for_timeout(150)
    b = [c for c in STATE["calls"][n:] if "post" in c][-1]["post"]
    check(b["cosa"] == "articolo" and b["articolo"] == "" and len(b["foto"]) == 1 and img(b["foto"][0]["dati"])[1] == (2000, 1500), f"al ponte: cosa «articolo», la foto rimpicciolita ({ {k: v for k, v in b.items() if k != 'foto'} })")
    note_txt = t.locator("[data-k=note]").input_value()
    check(t.locator("[data-k=nome]").input_value() == "Mascarpone" and t.locator("[data-k=confQta]").input_value() == "500" and t.locator("[data-k=confUnita]").input_value() == "g" and note_txt == "Dall’etichetta:\nMarca: Latteria Alpina", f"dal fronte: nome (da MAIUSCOLO a Maiuscola iniziale), una confezione da 500 g (0,5 kg dal ponte), marca nelle note: {note_txt!r}")
    na = nota_art(t)
    check(na.startswith("Compilati dall’etichetta: nome, confezione, note.") and "fotografa il retro" in na and "lotto LA-0412, scadenza 20/12/2026" in na and "«Crea e continua»" in na, f"la nota dice cosa ha compilato, che manca il retro, e dove vanno lotto e scadenza: {na}")
    check(T(t.locator(".leggi-art label.btn").inner_text()) == "Fotografa un’altra parte dell’etichetta", "poi si fotografa un’altra parte")
    t.locator("[data-k=nome]").fill("Mascarpone fresco")
    leggi_art(pg, t, [PNG], lettura(prodotto="Mascarpone", ingredienti="crema di latte, correttore di acidità: acido citrico.", allergeni=["latte"], tracce=["frutta_guscio", "latte"],
        conservazione="Conservare in frigorifero tra 0 e +4 °C. Dopo l’apertura consumare entro 3 giorni.", ean="8001234567895", lotto="LA-0412"))
    note_txt = t.locator("[data-k=note]").input_value()
    check(t.locator("[data-k=nome]").input_value() == "Mascarpone fresco", "dal retro: il nome scritto a mano resta")
    check(t.locator("[data-k=etichetta]").input_value() == "mascarpone (crema di LATTE, correttore di acidità: acido citrico)", f"nome negli ingredienti con l’allergene in MAIUSCOLO: {t.locator('[data-k=etichetta]').input_value()}")
    check(pressati(t) == ["latte"] and t.locator("[data-k=conservazione]").input_value() == "frigo", "allergene latte acceso; conservazione in frigorifero (prima dell’apertura)")
    check(pressati(t, "tracce") == ["frutta_guscio"], "«Può contenere»: frutta a guscio fra le tracce, senza il latte che è già fra gli allergeni")
    check(note_txt == "Dall’etichetta:\nMarca: Latteria Alpina\nEAN: 8001234567895\nConservazione: Conservare in frigorifero tra 0 e +4 °C. Dopo l’apertura consumare entro 3 giorni.", f"note con EAN e conservazione (le tracce hanno il loro posto): {note_txt!r}")
    check(nota_art(t).startswith("Compilati dall’etichetta: nome negli ingredienti, allergeni, tracce, conservazione, note.") and "Allergeni: latte." in nota_art(t) and "Può contenere tracce di frutta a guscio: non sono ingredienti" in nota_art(t), f"nota del retro: {nota_art(t)}")
    t.locator(".leggi-art").screenshot(path=str(SHOTS / "claude_articolo.png"))
    t.locator("[data-k=nConf]").fill("4"); pg.wait_for_timeout(150)
    check(t.locator("[data-act=save]").inner_text() == "Crea e continua" and T(t.locator("#f-tot").inner_text()) == "= 2 kg", f"con le confezioni comprate: «Crea e continua», e il totale (4 × 500 g = {T(t.locator('#f-tot').inner_text())})")
    t.locator("[data-act=save]").click(); pg.wait_for_timeout(700)
    a = [x for x in store(pg)["articoli"].values() if x["nome"] == "Mascarpone fresco"]
    check(len(a) == 1 and a[0]["allergeni"] == ["latte"] and a[0]["tracce"] == ["frutta_guscio"] and a[0]["conservazione"] == "frigo" and a[0]["etichetta"].startswith("mascarpone (crema di LATTE") and a[0]["unita"] == "kg" and a[0]["confezione"] == {"qta": 500, "unita": "g"}, "l’articolo salvato ha quello che si è letto e controllato: tracce e confezione da 500 g, magazzino in kg")
    aid = next(k for k, x in store(pg)["articoli"].items() if x["nome"] == "Mascarpone fresco")
    d = top(pg)
    check(d.locator('[data-k="righe.0.lotto"]').input_value() == "LA-0412" and d.locator('[data-k="righe.0.scadenza"]').input_value() == "2026-12-20" and d.locator('[data-k="righe.0.qta"]').input_value() == "2", "l’acquisto si apre con quantità, lotto e scadenza letti dalla foto")
    close_all(pg)
    close_all(pg); act(pg, "new-ric"); r = top(pg)   # una scheda tecnica che lo usa: le sue tracce vanno da sole in etichetta
    r.locator('select[data-k="ingredienti.0.ref"]').select_option("art:" + aid); pg.wait_for_timeout(200)
    r.locator('[data-k="ingredienti.0.qta"]').fill("0,5"); pg.wait_for_timeout(500)
    prev = T(r.locator("#ricprev").inner_text())
    check("Allergeni: Latte · può contenere tracce di frutta a guscio" in prev, f"nella scheda tecnica che usa il mascarpone, le tracce in anteprima: {prev[:120]}")
    close_all(pg)
    # dalla riga di un acquisto: «+ Nuovo articolo…» con la foto, e lotto e scadenza tornano nella riga
    close_all(pg); act(pg, "new-doc"); sh = top(pg)
    sh.locator("select[data-k=fornitoreId]").select_option(FORN); pg.wait_for_timeout(200)
    sh.locator('select[data-k="righe.0.articoloId"]').select_option("__new"); pg.wait_for_timeout(300); t = top(pg)
    leggi_art(pg, t, [GRANDE], lettura(prodotto="Zucchero di canna", unita="kg", quantita=1, lotto="ZC-77", scadenza="2028-03-31", ingredienti="zucchero di canna grezzo"))
    check("vanno nella riga dell’acquisto" in nota_art(t) and "Fra gli ingredienti nessuno dei 14 allergeni." in nota_art(t) and t.locator("[data-k=etichetta]").input_value() == "zucchero di canna grezzo", f"dalla riga: un solo ingrediente, niente parentesi; la nota dice dove vanno lotto e scadenza: {nota_art(t)}")
    t.locator("[data-act=save]").click(); pg.wait_for_timeout(600); sh = top(pg)
    check(sh.locator('[data-k="righe.0.lotto"]').input_value() == "ZC-77" and sh.locator('[data-k="righe.0.scadenza"]').input_value() == "2028-03-31" and sh.locator('select[data-k="righe.0.articoloId"] option:checked').inner_text() == "Zucchero di canna", "creato l’articolo, la riga ha l’articolo nuovo con lotto e scadenza letti")
    close_all(pg)
    # una confezione in litri: 0,75 l si scrive 750 ml, e il magazzino conta in litri
    act(pg, "new-art"); t = top(pg)
    leggi_art(pg, t, [GRANDE], lettura(prodotto="Succo di arancia", quantita=0.75, unita="l"))
    check(t.locator("[data-k=confQta]").input_value() == "750" and t.locator("[data-k=confUnita]").input_value() == "ml" and "Il magazzino conta in litri" in t.locator("#f-base").inner_text() and t.locator("#f-pv-u").text_content() == "al litro", f"0,75 l: una confezione da 750 ml, il magazzino in litri ({t.locator('[data-k=confQta]').input_value()} {t.locator('[data-k=confUnita]').input_value()})")
    t.locator("[data-k=nConf]").fill("2"); pg.wait_for_timeout(100)
    check(T(t.locator("#f-tot").inner_text()) == "= 1,5 l", f"2 confezioni da 750 ml = 1,5 l ({T(t.locator('#f-tot').inner_text())})")
    close_all(pg)
    # la confezione si scrive intera: se l'unità l'hai già scelta tu, Claude non ci mette solo il numero
    act(pg, "new-art"); t = top(pg)
    t.locator("[data-k=confUnita]").select_option("pz"); pg.wait_for_timeout(100)
    leggi_art(pg, t, [GRANDE], lettura(prodotto="Succo di arancia", quantita=0.75, unita="l"))
    check(t.locator("[data-k=confQta]").input_value() == "" and t.locator("[data-k=confUnita]").input_value() == "pz" and nota_art(t).startswith("Compilati dall’etichetta: nome.") and t.locator("#f-pz").is_visible(), f"unità scelta a mano: la confezione non si tocca ({nota_art(t)[:60]!r})")
    close_all(pg)
    # un prodotto che c'è già, e un articolo da modificare (lì niente fotocamera)
    act(pg, "new-art"); t = top(pg)
    pg.screenshot(path=str(SHOTS / "claude_articolo_nuovo.png"))
    leggi_art(pg, t, [GRANDE], lettura(prodotto="Farina 00", ingredienti="farina di grano tenero tipo 00", allergeni=["glutine"]))
    check("c’è già «Farina 00»" in nota_art(t) and t.locator(".leggi-art .note.warn").count() == 1 and t.locator("[data-k=etichetta]").input_value() == "farina di GRANO tenero tipo 00", f"un articolo che c’è già: lo dice; e GRANO in maiuscolo: {nota_art(t)}")
    leggi_art(pg, t, [GRANDE], lettura(leggibile=False))
    check("non riesco a leggere un’etichetta" in nota_art(t) and t.locator("[data-k=nome]").input_value() == "Farina 00", "foto illeggibile: lo dice e non tocca niente")
    close_all(pg)
    act(pg, "edit-art", id=FAR); t = top(pg)
    check(T(t.locator(".sh-head h2").inner_text()) == "Modifica articolo" and t.locator(".leggi-art").count() == 0, "modificando un articolo la fotocamera non c’è")
    close_all(pg)

    # 5. «Cambia codice»: un codice sbagliato non tocca quello che c'è
    pg.goto(URL + "#impostazioni/servizio"); pg.wait_for_selector("#attivazione")
    pg.locator("#attivazione .btn", has_text="Cambia codice").click(); pg.wait_for_timeout(300); t = top(pg)
    check(t.locator("[data-k=codice]").input_value() == "BF-7KQ3-M9XT" and t.locator("[data-act=save]").inner_text() == "Prova e salva", "«Cambia codice» parte da indirizzo e codice attuali")
    t.locator("[data-k=codice]").fill("BF-ZZZZ-ZZZZ"); t.locator("[data-act=save]").click(); pg.wait_for_timeout(600)
    check("non è riconosciuto" in T(t.locator("#ferr").inner_text()), "codice sbagliato: il ponte lo dice")
    close_all(pg)
    check(store(pg)["impostazioni"]["claude"]["codice"] == "BF-7KQ3-M9XT" and T(pg.locator("#sync").inner_text()) == "Sul dispositivo", "chiuso senza salvare: resta il codice giusto, e il servizio attivo")
    ctx.close()

    # 6. su claude.ai la pagina non può chiamare siti esterni: niente lettura, e la scheda lo spiega
    mock = MOCK_TEMPLATE.replace("__SEEDS__", json.dumps({**SEED, "impostazioni": {"generale": {"nome": "Bar di prova", "registrato": 1}, "claude": {"url": PONTE, "codice": "BF-7KQ3-M9XT"}}})).replace("__CAN__", "true").replace("__DBNULL__", "false")
    ctx, pg = newpage(br, mock)
    pg.goto((ROOT / "index.html").as_uri() + "#impostazioni/servizio"); pg.wait_for_selector("#attivazione")
    check("Si attiva dall’app pubblicata sul tuo sito" in T(pg.locator("#attivazione").inner_text()), "su claude.ai la scheda spiega dove si attiva")
    sh = acquisto(pg)
    check(sh.locator("input[data-file=etichetta]").count() == 0, "su claude.ai nessun pulsante nelle righe")
    close_all(pg); act(pg, "new-art")
    check(top(pg).locator(".leggi-art").count() == 0, "e niente fotocamera nell’articolo nuovo")
    pg.goto((ROOT / "index.html").as_uri() + "#magazzino"); pg.wait_for_selector("#v-magazzino")
    check(pg.locator("[data-act=new-art-foto]").count() == 0, "né nel Magazzino")
    close_all(pg); ctx.close()
    br.close()

print("\nERRORI CONSOLE:" if errors else "\nNessun errore in console")
for e in errors: print("  ", e)
print(f"\n{len(fails)} controlli falliti")
sys.exit(1 if fails or errors else 0)
