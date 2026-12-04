"""L'app si apre anche con la rete che non va: la schermata nera all'apertura. Con il service worker vero, su un sito di
prova che fa da rete lenta: la pagina che non arriva (rete ferma), che arriva a gocce (versione nuova su una rete lenta),
che dà errore (sito in panne), una pagina d'errore che risponde 200, e senza rete. Ogni volta l'app deve aprirsi in pochi
secondi dalla copia salvata; la versione nuova, finita di scaricare intanto, la propone l'avviso «Aggiorna», che la apre
subito anche con la rete ferma. Una risposta vecchia arrivata tardi non sostituisce la nuova. Prima che lo script parta,
la pagina ha già lo scheletro dell'app (non resta vuota); e se l'archivio aspetta un'altra finestra dell'app, lo dice.
Le richieste ferme di un passo si sbloccano prima del passo dopo (libera): Chrome mette in fila le richieste allo stesso
indirizzo, e una ferma rallenterebbe le prove dopo."""
import http.server, pathlib, re, socket, sys, threading, time
from playwright.sync_api import sync_playwright

ROOT = pathlib.Path(__file__).resolve().parent.parent
fails, errors = [], []
def check(c, m):
    print(("OK   " if c else "FAIL ") + m)
    if not c: fails.append(m)

HTML = (ROOT / "index.html").read_text(encoding="utf-8")
V0 = re.search(r'name="barista-versione" content="([0-9a-f]+)"', HTML).group(1)
con = lambda v: HTML.replace(f'name="barista-versione" content="{V0}"', f'name="barista-versione" content="{v}"', 1)
NUOVA, ALTRA = con("0123456789ab"), con("fedcba987654")
STATO = {"modo": "normale", "html": HTML, "aperte": 0}
LIBERA = threading.Event()
check('<main id="main" tabindex="-1"><div class="skel"' in HTML, "nella pagina, prima dello script, c’è già lo scheletro dell’app")

class Sito(http.server.SimpleHTTPRequestHandler):
    def __init__(self, *a, **k): super().__init__(*a, directory=str(ROOT), **k)
    def log_message(self, *a): pass
    def do_GET(self):
        if self.path.split("?")[0] not in ("/", "/index.html"): return super().do_GET()
        modo, body = STATO["modo"], STATO["html"].encode("utf-8")   # la risposta è quella del momento in cui si chiede
        STATO["aperte"] += 1
        try:
            if modo == "ferma": LIBERA.wait(60)                                  # la rete non risponde (finché non si libera)
            if modo == "errore": self.send_response(503); self.send_header("Content-Length", "0"); self.end_headers(); return
            if modo == "strana": body = "<!DOCTYPE html><title>Errore</title><p>Il sito non è disponibile".encode("utf-8")   # pagina d'errore con 200
            self.send_response(200); self.send_header("Content-Type", "text/html; charset=utf-8"); self.send_header("Cache-Control", "no-cache")
            self.send_header("Content-Length", str(len(body))); self.end_headers()
            if modo == "gocce":                                                  # arriva subito l'intestazione, poi pochi byte alla volta (6 secondi)
                n = len(body) // 20 + 1
                for i in range(0, len(body), n): self.wfile.write(body[i:i + n]); self.wfile.flush(); time.sleep(0.3)
            else: self.wfile.write(body)
        except (BrokenPipeError, ConnectionResetError): pass
        finally: STATO["aperte"] -= 1
s = socket.socket(); s.bind(("127.0.0.1", 0)); PORT = s.getsockname()[1]; s.close()
srv = http.server.ThreadingHTTPServer(("127.0.0.1", PORT), Sito); threading.Thread(target=srv.serve_forever, daemon=True).start()
URL = f"http://localhost:{PORT}/"
versione = lambda pg: pg.evaluate("document.querySelector('meta[name=barista-versione]').content")
salvata = lambda pg: re.search(r'name="barista-versione" content="(\w+)"', pg.evaluate("caches.match('index.html').then(r => r.text())")).group(1)

def libera(pg):
    """le richieste ferme rispondono adesso (con la pagina del momento in cui erano partite), e il service worker finisce"""
    LIBERA.set(); t0 = time.time()
    while STATO["aperte"] and time.time() - t0 < 15: time.sleep(0.05)
    pg.wait_for_timeout(800); LIBERA.clear()

def apri(pg, quanto=8):
    t0 = time.time()
    pg.reload(wait_until="commit", timeout=quanto * 1000)
    pg.wait_for_selector("#v-oggi", timeout=quanto * 1000)
    return time.time() - t0

with sync_playwright() as p:
    br = p.chromium.launch(executable_path="/usr/bin/google-chrome", headless=True, args=["--no-sandbox"])
    ctx = br.new_context(viewport={"width": 390, "height": 844}, timezone_id="Europe/Rome", locale="it-IT")
    pg = ctx.new_page()
    pg.on("pageerror", lambda e: errors.append(f"pageerror: {e}"))
    pg.goto(URL); pg.wait_for_selector("#v-oggi")
    pg.evaluate("navigator.serviceWorker.ready.then(() => new Promise(ok => navigator.serviceWorker.controller ? ok() : navigator.serviceWorker.addEventListener('controllerchange', ok)))")
    pg.reload(); pg.wait_for_selector("#v-oggi"); pg.wait_for_timeout(3000)
    check(pg.evaluate("!!navigator.serviceWorker.controller") and pg.evaluate("caches.keys()") == ["barista-flow-v4"], "il service worker c’è e ha la sua copia (barista-flow-v4)")

    # 1. la rete è ferma: prima l'app aspettava senza limite (schermata nera); adesso apre la copia salvata
    STATO["modo"] = "ferma"
    try: t = apri(pg)
    except Exception as e: t = 99; print("   ", str(e).splitlines()[0])
    check(t < 5, f"rete ferma: l’app si apre lo stesso, in {t:.1f} secondi (dalla copia salvata)")
    libera(pg)

    # 2. una versione nuova pubblicata, che arriva a gocce: si apre subito quella salvata, la nuova finisce intanto e
    #    l'avviso la propone; «Aggiorna» la apre subito, anche se intanto la rete si è fermata
    STATO.update(modo="gocce", html=NUOVA)
    t = apri(pg)
    check(t < 5 and versione(pg) == V0, f"versione nuova su rete lenta: si apre subito la salvata ({t:.1f} s)")
    pg.wait_for_selector(".toast >> text=versione nuova", timeout=20000)
    check(True, "finita di scaricare, l’avviso propone la versione nuova")
    STATO["modo"] = "ferma"
    t0 = time.time()
    with pg.expect_navigation(wait_until="commit", timeout=8000): pg.locator(".toast button", has_text="Aggiorna").click()
    pg.wait_for_selector("#v-oggi", timeout=8000)
    t = time.time() - t0
    check(t < 5 and versione(pg) == "0123456789ab", f"«Aggiorna» apre la versione nuova anche con la rete ferma ({t:.1f} s)")
    libera(pg)

    # 3. una risposta partita prima, arrivata dopo una più nuova, non la sostituisce: l'apertura parte con la rete ferma
    #    (la risposta porterà la pagina vecchia), intanto l'app chiede la pagina e arriva un'altra versione, poi la rete si sblocca
    STATO["modo"] = "normale"; pg.wait_for_timeout(3000)   # il controllo della versione dell'app aperta è già passato
    STATO.update(modo="ferma", html=HTML)
    apri(pg)
    STATO.update(modo="normale", html=ALTRA)
    pg.evaluate("fetch('index.html', {cache: 'no-cache'}).then(r => r.text())")
    check(salvata(pg) == "fedcba987654", "la versione arrivata dalla rete è salvata")
    pg.wait_for_timeout(3000)   # anche il controllo della versione (2,5 secondi dopo l'apertura) ha portato la nuova
    libera(pg)
    check(salvata(pg) == "fedcba987654", "la risposta vecchia arrivata tardi non la sostituisce")

    # 4. il sito risponde con un errore, o con una pagina d'errore che dice 200: si apre la copia buona, che resta
    STATO["modo"] = "errore"
    t = apri(pg)
    check(t < 5 and versione(pg) == "fedcba987654", f"il sito dà errore: si apre la copia buona ({t:.1f} s)")
    STATO["modo"] = "strana"
    t = apri(pg)
    check(t < 5 and versione(pg) == "fedcba987654", f"il sito risponde con una pagina d’errore: si apre la copia buona ({t:.1f} s)")
    pg.wait_for_timeout(300)
    check(salvata(pg) == "fedcba987654", "e la pagina d’errore non è stata salvata al posto dell’app")

    # 5. senza rete
    STATO["modo"] = "normale"; ctx.set_offline(True)
    t = apri(pg)
    check(t < 5, f"senza rete: si apre ({t:.1f} s)")
    ctx.set_offline(False)

    # 6. con la rete buona l'aggiornamento arriva alla prima apertura, come prima
    STATO.update(modo="normale", html=HTML)
    t = apri(pg)
    check(versione(pg) == V0, f"con la rete buona, la versione del sito arriva subito alla prima apertura ({t:.1f} s)")
    chiavi = pg.evaluate("caches.open('barista-flow-v4').then(c => c.keys()).then(ks => ks.map(k => new URL(k.url).pathname))")
    check([u for u in chiavi if u in ("/", "/index.html")] == ["/index.html"], "l’app è salvata una volta sola (‘/’ e ‘index.html’ sono la stessa pagina)")

    # 7. l'archivio deve aggiornarsi ma un'altra finestra (di una versione vecchia) lo tiene aperto: l'app lo dice, poi parte
    ctx2 = br.new_context(viewport={"width": 390, "height": 844}, timezone_id="Europe/Rome", locale="it-IT")
    vecchia = ctx2.new_page(); vecchia.goto(URL + "icone/icon.svg")
    vecchia.evaluate("""new Promise(ok => { const r = indexedDB.open('barista-flow', 1);
        r.onupgradeneeded = () => r.result.createObjectStore('dati');   // l'archivio di una versione vecchia, senza le altre tabelle
        r.onsuccess = () => { window.tiene = r.result; ok(); }; })""")
    nuova = ctx2.new_page(); nuova.on("pageerror", lambda e: errors.append(f"pageerror: {e}"))
    nuova.goto(URL, wait_until="commit")
    try: nuova.wait_for_selector("#archivio-aspetta", timeout=6000); aspetta = nuova.locator("#archivio-aspetta").inner_text()
    except Exception: aspetta = ""
    check("un’altra scheda o finestra" in aspetta, "l’archivio aspetta un’altra finestra: l’app lo dice invece di restare ferma")
    vecchia.evaluate("window.tiene.close()")
    nuova.wait_for_selector("#v-oggi", timeout=8000)
    check(nuova.locator("#archivio-aspetta").count() == 0, "chiusa l’altra finestra, l’app parte e l’avviso sparisce")
    br.close()
LIBERA.set(); srv.shutdown()

print("\n".join(errors) or "Nessun errore in console")
print(f"\n{len(fails)} controlli falliti, {len(errors)} errori nella pagina")
sys.exit(1 if fails or errors else 0)
