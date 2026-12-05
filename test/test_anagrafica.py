"""L'anagrafica del bar va a chi gestisce il servizio (ponte dalla versione 16), così non la riscrive a mano: registrandosi
il bar scrive anche ragione sociale, referente, telefono ed email (facoltativi), e l'app li manda al ponte con nome,
indirizzo e partita IVA. Cambiati in Impostazioni → Il bar li rimanda; salvati uguali no. A un ponte più vecchio niente:
appena il ponte si aggiorna, al primo controllo del servizio partono. Telefono ed email sbagliati non si salvano. Il ponte
vero (campi vuoti riempiti, quelli diversi proposti nella console) lo prova check_anagrafica_gs.js nel repository
Barista-administration-: qui lo sostituisce un piccolo server, con il rinvio di script.google.com."""
import functools, http.server, json, pathlib, re, socket, sys, threading, time, uuid
from urllib.parse import urlparse, parse_qs
from playwright.sync_api import sync_playwright

ROOT = pathlib.Path(__file__).resolve().parent.parent
SHOTS = ROOT / "test" / "screenshot"; SHOTS.mkdir(exist_ok=True)
fails, errors = [], []
def check(c, m):
    print(("OK   " if c else "FAIL ") + m)
    if not c: fails.append(m)
T = lambda s: re.sub(r"\s+", " ", re.sub(r"[  ]", " ", s)).strip()

# ---------- il ponte finto ----------
CODICE = "BF-7KQ3-M9XT"
STATE = {"versione": 16, "anagrafiche": [], "risposte": {}}
REGOLA = {"stato": "attivo", "fase": "regola", "coperto": "2027-12-31", "entro": "2028-01-01", "giorni": -300, "prossimo": None, "primo": False, "gratis": False, "manuale": False}
class Ponte(http.server.BaseHTTPRequestHandler):
    def log_message(self, *a): pass
    def out(self, code, body=b"", extra=()):
        self.send_response(code); self.send_header("Access-Control-Allow-Origin", "*"); self.send_header("Content-Type", "application/json")
        for k, v in extra: self.send_header(k, v)
        self.send_header("Content-Length", str(len(body))); self.end_headers(); self.wfile.write(body)
    def do_GET(self):
        u = urlparse(self.path); q = {k: v[0] for k, v in parse_qs(u.query).items()}
        if u.path == "/macros/s/PROVA/exec": return self.out(302, extra=[("Location", "/macros/echo?" + u.query)])   # come script.google.com
        if u.path != "/macros/echo": return self.out(404)
        if "t" in q: return self.out(200, json.dumps(STATE["risposte"].pop(q["t"], {"ok": False})).encode())
        r = {"ok": False, "errore": "codice"} if q.get("codice") != CODICE else \
            {"ok": True, "bar": "Bar Centrale", "tetto": 200, "usate": 0, "rimaste": 200, "versione": STATE["versione"], "lettura": True, "servizio": REGOLA, "avvisi": [], "contatto": ""}
        self.out(200, json.dumps(r).encode())
    def do_POST(self):
        u = urlparse(self.path); body = json.loads(self.rfile.read(int(self.headers.get("Content-Length", 0))) or b"{}")
        if u.path != "/macros/s/PROVA/exec": return self.out(404)
        if body.get("cosa") == "anagrafica": STATE["anagrafiche"].append(body); r = {"ok": True, "riempiti": []}
        else: r = {"ok": False, "errore": "richiesta"}
        t = uuid.uuid4().hex; STATE["risposte"][t] = r
        self.out(302, extra=[("Location", "/macros/echo?t=" + t)])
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

def arrivate(n, entro=6):   # aspetta che al ponte siano arrivate n anagrafiche (l'app le manda 1,5 secondi dopo il salvataggio)
    t0 = time.time()
    while len(STATE["anagrafiche"]) < n and time.time() - t0 < entro: time.sleep(0.1)
    return len(STATE["anagrafiche"]) >= n
def nessuna_nuova(n, quanto=3):
    time.sleep(quanto); return len(STATE["anagrafiche"]) == n
def salva(pg):
    pg.locator("main .btn.pri", has_text="Salva impostazioni").click(); pg.wait_for_timeout(400)

with sync_playwright() as p:
    br = p.chromium.launch(executable_path="/usr/bin/google-chrome", headless=True, args=["--no-sandbox"])
    ctx = br.new_context(viewport={"width": 390, "height": 844}, timezone_id="Europe/Rome", locale="it-IT", service_workers="block")
    pg = ctx.new_page()
    pg.on("pageerror", lambda e: errors.append(f"pageerror: {e}"))
    pg.on("console", lambda m: m.type == "error" and "Failed to load resource" not in m.text and errors.append(f"console: {m.text}"))

    # 1. la registrazione: i campi facoltativi nuovi, e dove vanno
    pg.goto(URL); pg.wait_for_selector("#v-oggi .welcome")
    pg.locator(".wl-opts .qa", has_text="Registra").click(); pg.wait_for_selector(".sheet [data-k=nome]")
    campi = [pg.locator(f".sheet [data-k={k}]").count() for k in ("nome", "ragione", "indirizzo", "piva", "referente", "telefono", "email")]
    check(campi == [1] * 7, "registrando il bar: nome, ragione sociale, indirizzo, partita IVA, referente, telefono, email")
    check("arrivano anche a chi ti ha installato Barista Flow" in T(pg.locator(".sheet").inner_text()), "il modulo dice che quei dati arrivano a chi gestisce il servizio")
    pg.fill(".sheet [data-k=url]", PONTE); pg.fill(".sheet [data-k=codice]", CODICE)
    for k, v in {"nome": "Bar Centrale", "ragione": "Centrale s.r.l.", "indirizzo": "Via Roma 1, Cittanova", "piva": "01234567890", "referente": "Anna Rossi", "telefono": "0965 123456", "email": "non-una-email"}.items():
        pg.fill(f".sheet [data-k={k}]", v)
    pg.locator(".sheet [data-k=email]").evaluate("el => el.scrollIntoView({block: 'center'})"); pg.wait_for_timeout(400)
    pg.screenshot(path=str(SHOTS / "anagrafica_registrazione.png"))
    pg.locator(".sheet .btn.pri").click(); pg.wait_for_timeout(400)
    check("email non sembra giusta" in pg.locator("#ferr").inner_text() and pg.locator(".sheet").count() == 1, "un’email sbagliata: si dice, e non si registra")
    pg.fill(".sheet [data-k=email]", "Bar@Centrale.it")
    pg.locator(".sheet .btn.pri").click(); pg.wait_for_selector(".sheet", state="detached", timeout=10000)
    check(arrivate(1), "registrato il bar, l’anagrafica parte per il ponte")
    a = STATE["anagrafiche"][0] if STATE["anagrafiche"] else {}
    check(a.get("codice") == CODICE and a.get("dati") == {"nome": "Bar Centrale", "ragione": "Centrale s.r.l.", "piva": "01234567890", "referente": "Anna Rossi",
          "telefono": "0965 123456", "email": "bar@centrale.it", "indirizzo": "Via Roma 1, Cittanova"}, f"con il codice del bar e tutti i suoi dati ({json.dumps(a)[:300]})")

    # 2. cambiati in Impostazioni → Il bar, ripartono; salvati uguali no
    pg.goto(URL + "#impostazioni/bar"); pg.wait_for_selector("#cfg-tel")
    check(pg.locator("#cfg-rag").input_value() == "Centrale s.r.l." and pg.locator("#cfg-ref").input_value() == "Anna Rossi" and pg.locator("#cfg-email").input_value() == "bar@centrale.it",
          "in Impostazioni → Il bar ci sono anche ragione sociale, referente, telefono ed email")
    check("arrivano anche a chi ti ha installato Barista Flow" in T(pg.locator("#cfgForm").inner_text()), "e la sezione dice dove arrivano")
    pg.fill("#cfg-tel", "333 1234567"); salva(pg)
    check(arrivate(2) and STATE["anagrafiche"][1]["dati"]["telefono"] == "333 1234567", "cambiato il telefono: riparte, con quello nuovo")
    salva(pg)
    check(nessuna_nuova(2), "salvati uguali: non riparte")
    pg.fill("#cfg-tel", "chiamami"); salva(pg)
    check(nessuna_nuova(2, 2) and pg.locator("#cfg-tel").input_value() == "chiamami" and "333 1234567" in json.dumps(STATE["anagrafiche"][-1]), "un telefono con lettere: non si salva e non parte")
    pg.reload(); pg.wait_for_selector("#cfg-tel")
    check(pg.locator("#cfg-tel").input_value() == "333 1234567", "riaperta l’app, il telefono è quello salvato prima")

    # 3. un ponte più vecchio non le riceve: niente; aggiornato il ponte, al primo controllo partono
    STATE["versione"] = 15
    pg.reload(); pg.wait_for_selector("#cfg-email"); pg.wait_for_timeout(800)
    pg.fill("#cfg-email", "nuova@centrale.it"); salva(pg)
    check(nessuna_nuova(2), "con il ponte 15 la modifica resta nell’app: niente richieste che non capirebbe")
    STATE["versione"] = 16
    pg.reload(); pg.wait_for_selector("#cfg-email")
    check(arrivate(3) and STATE["anagrafiche"][2]["dati"]["email"] == "nuova@centrale.it", "aggiornato il ponte: alla riapertura l’anagrafica nuova arriva")
    pg.reload(); pg.wait_for_selector("#cfg-email")
    check(nessuna_nuova(3), "e alla riapertura dopo, già arrivata, non riparte")
    br.close()

print("\n".join(errors) or "Nessun errore in console")
print(f"\n{len(fails)} controlli falliti, {len(errors)} errori nella pagina")
sys.exit(1 if fails or errors else 0)
