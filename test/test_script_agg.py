"""Lo script del bar si aggiorna da solo: con lo script vero in un Google finto (test/fake_google.js). L'app conosce una
versione più nuova di quella che risponde: gli chiede «aggiorna», lo script scarica la nuova da GitHub (qui servita dal
Google finto), e da lì risponde la nuova; l'app lo dice una volta e la scheda dello script mostra la versione. Poi una
versione che chiede permessi nuovi (va copiata a mano: la scheda lo spiega) e uno script troppo vecchio per farlo: copiato
a mano, la scheda glielo richiede («Controlla di nuovo», tornando sull'app, guardandola qualche minuto dopo) e, se Google
risponde ancora con quello di prima, dice che manca la pubblicazione. Copiato da GitHub, senza la chiave: dice da dove copiarlo."""
import functools, http.server, json, pathlib, re, socket, subprocess, sys, threading, urllib.request
from datetime import datetime, timezone
from playwright.sync_api import sync_playwright
sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))
from archivio import ATTIVO, ponte_attivo

ROOT = pathlib.Path(__file__).resolve().parent.parent
SHOTS = ROOT / "test" / "screenshot" / "script_agg"; SHOTS.mkdir(parents=True, exist_ok=True)
fails, errors = [], []
def check(c, m):
    print(("OK   " if c else "FAIL ") + m)
    if not c: fails.append(m)
T = lambda s: re.sub(r"\s+", " ", re.sub(r"[  ]", " ", s or "")).strip()
def free():
    s = socket.socket(); s.bind(("127.0.0.1", 0)); p = s.getsockname()[1]; s.close(); return p

GPORT = free()
fake = subprocess.Popen(["node", str(ROOT / "test" / "fake_google.js"), str(GPORT)], stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True)
assert fake.stdout.readline().strip() == "pronto"
G = f"http://127.0.0.1:{GPORT}"
def g(path, data=None):
    req = urllib.request.Request(G + path, data=None if data is None else str(data).encode(), method="GET" if data is None else "POST")
    with urllib.request.urlopen(req) as r: return json.loads(r.read() or b"null")
ev = lambda js: g("/__eval", js)

PAGINA = {"t": None}   # l'app pubblicata: index.html con lo script di una versione scelta dalla prova
class Quiet(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass
    def do_GET(self):
        if self.path.split("?")[0] == "/index.html" and PAGINA["t"]:
            b = PAGINA["t"].encode("utf-8"); self.send_response(200); self.send_header("Content-Type", "text/html; charset=utf-8"); self.send_header("Content-Length", str(len(b))); self.end_headers(); self.wfile.write(b); return
        return super().do_GET()
APORT = free()
app = http.server.ThreadingHTTPServer(("127.0.0.1", APORT), functools.partial(Quiet, directory=str(ROOT)))
threading.Thread(target=app.serve_forever, daemon=True).start()
URL = f"http://localhost:{APORT}/index.html"
SCRIPT_URL = G + "/macros/s/PROVA/exec"
KEY = "Ab3dEf6hIj9kLm2nOp5qRs8t"
SRC = (ROOT / "apps-script" / "fatture-dalla-posta.gs").read_text(encoding="utf-8")
V = int(re.search(r"^var VERSIONE = (\d+);", SRC, re.M).group(1))
# la prima versione che si aggiorna da sola: quelle di prima vanno copiate a mano un’ultima volta
D = int(re.search(r"^const SCRIPT_DA_SOLO = (\d+);", (ROOT / "src" / "posta.js").read_text(encoding="utf-8"), re.M).group(1))
RAW = "https://raw.githubusercontent.com/BLFRLRNZ/BaristaFlow/main/apps-script/fatture-dalla-posta.gs"
PAGES = "https://blfrlrnz.github.io/BaristaFlow/apps-script/fatture-dalla-posta.gs"
def versione(src, v, base=None):
    s = re.sub(r"^var VERSIONE = \d+;", f"var VERSIONE = {v};", src, flags=re.M)
    return re.sub(r"^var BASE = \d+;", f"var BASE = {base};", s, flags=re.M) if base else s
def installa(v):   # lo script copiato a mano nel progetto del bar
    g("/__script", versione(SRC, v).replace("__CHIAVE__", KEY))
def pubblica(v, base=None):   # quello che c'è su GitHub
    testo = versione(SRC, v, base)
    ev(f"servi = {{{json.dumps(RAW)}: {{testo: {json.dumps(testo)}}}, {json.dumps(PAGES)}: {{testo: {json.dumps(testo)}}}}}; null")
INDEX = (ROOT / "index.html").read_text(encoding="utf-8")
assert INDEX.count(f"var VERSIONE = {V};") == 1
def app_che_conosce(v): return INDEX.replace(f"var VERSIONE = {V};", f"var VERSIONE = {v};")   # l'app pubblicata con lo script della versione v

def at(y, mo, d, h, mi): return int(datetime(y, mo, d, h - 1, mi, tzinfo=timezone.utc).timestamp() * 1000)
POSTA = {"url": SCRIPT_URL, "chiave": KEY, "casella": "fatture.bar@gmail.com", "dal": at(2026, 11, 25, 10, 0), "visti": {}, "coda": [], "controllata": 0, "errore": ""}
SEED = json.loads((ROOT / "test" / "dati-test.json").read_text(encoding="utf-8"))
SEED["impostazioni"] = {"generale": {"nome": "Bar di prova", "registrato": 1}, "posta": POSTA, "claude": ATTIVO}
SEMINA = "if (!localStorage.getItem('bf-archivio') && !localStorage.getItem('barista-flow-v1')) localStorage.setItem('barista-flow-v1', %s);" % json.dumps(json.dumps(SEED))
def dispositivo(br, conosce):
    ctx = br.new_context(viewport={"width": 390, "height": 844}, device_scale_factor=2, timezone_id="Europe/Rome", locale="it-IT", has_touch=True)
    ponte_attivo(ctx); ctx.add_init_script(SEMINA)
    PAGINA["t"] = html = app_che_conosce(conosce)
    pg = ctx.new_page(); pg.clock.set_fixed_time("2026-12-02T10:00:00+01:00")
    pg.on("pageerror", lambda e: errors.append(f"pageerror: {e}"))
    pg.on("console", lambda m: errors.append(f"console.{m.type}: {m.text}") if m.type in ("error", "warning") else None)
    return ctx, pg, html
def toast(pg, text, timeout=15000):
    pg.wait_for_function("t => [...document.querySelectorAll('#toast .toast')].some(x => x.textContent.includes(t))", arg=text, timeout=timeout)
def scheda(pg):
    pg.goto(URL + "#impostazioni/servizio"); pg.wait_for_selector("#script"); pg.wait_for_timeout(400)
    return T(pg.locator("#script").inner_text())

g("/__now", at(2026, 12, 2, 10, 0))
with sync_playwright() as p:
    br = p.chromium.launch(executable_path="/usr/bin/google-chrome", headless=True, args=["--no-sandbox"])

    # 1. lo script del bar è la versione V, su GitHub c'è la V+1 e l'app la conosce: si aggiorna da solo
    installa(V); pubblica(V + 1)
    ctx, pg, html = dispositivo(br, V + 1)
    pg.goto(URL); pg.wait_for_selector("#v-oggi")
    toast(pg, f"Script del bar aggiornato alla versione {V + 1}: non devi fare niente.", timeout=20000)
    a = ev("leggi('aggiornamento')")
    check(a and a["v"] == V + 1 and ev("serviti") >= 1, f"aperta l’app, lo script scarica la versione {V + 1} da GitHub e la tiene nel Drive")
    check(any(f["nome"].startswith(f"Script del bar, versione {V + 1}") and f["cartella"] == "Hestia" for f in g("/__drive")), "nel Drive del bar, cartella «Hestia»")
    c = scheda(pg)
    check(f"Script versione {V + 1}: si aggiorna da solo." in c, f"la scheda dello script: la versione nuova ({c[-120:]})")
    pg.screenshot(path=str(SHOTS / "01-aggiornato.png"))
    n = ev("serviti")
    pg.reload(); pg.wait_for_selector("#v-impostazioni"); pg.wait_for_timeout(2500)
    check(ev("serviti") == n and not pg.locator("#toast .toast", has_text="aggiornato").count(), "riaprendo l’app non si riscarica e non lo ridice")
    ctx.close()

    # 2. la versione dopo chiede permessi nuovi: va copiata a mano, e la scheda lo spiega (una volta al giorno si riprova)
    pubblica(V + 2, base=2)
    ctx, pg, html = dispositivo(br, V + 2)
    pg.goto(URL); pg.wait_for_selector("#v-oggi"); pg.wait_for_timeout(4000)
    c = scheda(pg)
    check(f"Script versione {V + 1}, c’è la {V + 2}." in c and f"La versione {V + 2} dello script chiede a Google permessi nuovi: va copiata a mano" in c and not pg.locator("#script [data-act=script-agg]").count(),
          f"permessi nuovi: la scheda dice di copiarla a mano, senza «Aggiorna adesso» ({c[-260:]})")
    check(ev("leggi('aggiornamento').v") == V + 1, f"intanto resta la {V + 1}")
    pg.locator("#script-v").scroll_into_view_if_needed(); pg.screenshot(path=str(SHOTS / "02-a-mano.png"))
    # copiata a mano: risponde lei
    installa(V + 2); ev("NUOVA = undefined; null")
    pg.goto(URL + "#oggi"); pg.reload(); pg.wait_for_selector("#v-oggi"); pg.wait_for_timeout(2000)
    c = scheda(pg)
    check(f"Script versione {V + 2}: si aggiorna da solo." in c, f"copiata a mano: la scheda torna a posto ({c[-160:]})")
    ctx.close()

    # 3. uno script di prima, che non sa aggiornarsi: la scheda chiede di copiarlo a mano un'ultima volta
    installa(D - 1)
    ctx, pg, html = dispositivo(br, V)
    pg.goto(URL); pg.wait_for_selector("#v-oggi"); pg.wait_for_timeout(1500)
    c = scheda(pg)
    check(f"Lo script è della versione {D - 1}: copialo a mano un’ultima volta" in c and f"Dalla versione {D} si aggiorna da solo." in c and "Controlla di nuovo" in c, f"script di prima: un’ultima volta a mano, e «Controlla di nuovo» ({c[-200:]})")
    # copiato e salvato, ma non pubblicato: Google risponde ancora con quello di prima, e la scheda dice il passo che manca
    pg.locator("#script [data-act=script-controlla]").click(); pg.wait_for_timeout(1500)
    c = T(pg.locator("#script").inner_text())
    check(f"Google risponde ancora con lo script della versione {D - 1}. Se l’hai già copiato e salvato, manca la pubblicazione" in c and "Nuova versione" in c and "non «Nuovo deployment»" in c,
          f"ricontrollato e ancora di prima: manca la pubblicazione, con i passi ({c[-260:]})")
    pg.locator("#script-v").scroll_into_view_if_needed(); pg.screenshot(path=str(SHOTS / "03-manca-pubblicazione.png"))
    # pubblicato: «Controlla di nuovo» e la scheda torna a posto, senza riaprire l'app
    installa(V); ev("NUOVA = undefined; null")
    pg.locator("#script [data-act=script-controlla]").click(); pg.wait_for_timeout(1500)
    c = T(pg.locator("#script").inner_text())
    check(f"Script versione {V}: si aggiorna da solo." in c and not pg.locator("#script .note.warn").count(), f"pubblicato: la scheda torna a posto ({c[-160:]})")
    ctx.close()

    # 4. lo stesso tornando sull'app da script.google.com: si ricontrolla da sola
    installa(D - 1)
    ctx, pg, html = dispositivo(br, V)
    pg.goto(URL); pg.wait_for_selector("#v-oggi"); pg.wait_for_timeout(1500)
    pg.evaluate("location.hash = '#impostazioni/servizio'"); pg.wait_for_selector("#script-v")
    check("copialo a mano un’ultima volta" in T(pg.locator("#script").inner_text()), "prima: lo script è di prima")
    installa(V); ev("NUOVA = undefined; null")
    pg.evaluate("document.dispatchEvent(new Event('visibilitychange'))"); pg.wait_for_timeout(1500)
    c = T(pg.locator("#script").inner_text())
    check(f"Script versione {V}: si aggiorna da solo." in c, f"tornando sull’app, la scheda si ricontrolla da sola ({c[-160:]})")
    ctx.close()

    # 5. e guardando la scheda qualche minuto dopo l'ultimo controllo della posta: si ricontrolla da sola
    installa(D - 1)
    ctx, pg, html = dispositivo(br, V)
    pg.goto(URL); pg.wait_for_selector("#v-oggi"); pg.wait_for_timeout(1500)
    installa(V); ev("NUOVA = undefined; null")
    pg.clock.set_fixed_time("2026-12-02T10:03:00+01:00")
    pg.evaluate("location.hash = '#impostazioni/servizio'"); pg.wait_for_selector("#script-v"); pg.wait_for_timeout(1800)
    c = T(pg.locator("#script").inner_text())
    check(f"Script versione {V}: si aggiorna da solo." in c, f"aprendo la scheda tre minuti dopo, si ricontrolla da sola ({c[-160:]})")
    ctx.close()

    # 6. lo script del bar copiato da GitHub (senza la chiave del bar): la scheda dice da dove copiarlo
    g("/__script", versione(SRC, V)); ev("NUOVA = undefined; null")
    ctx, pg, html = dispositivo(br, V)
    pg.goto(URL); pg.wait_for_selector("#v-oggi"); pg.wait_for_timeout(1500)
    c = scheda(pg)
    check("La chiave non corrisponde: lo script del bar va copiato da Hestia" in c and "non da GitHub" in c, f"copiato da GitHub: la scheda dice di copiarlo da Hestia ({c[-260:]})")
    ctx.close(); br.close()

fake.terminate()
print("\n".join(errors) or "Nessun errore in console")
print(f"\n{len(fails)} controlli falliti, {len(errors)} errori nella pagina")
sys.exit(1 if fails or errors else 0)
