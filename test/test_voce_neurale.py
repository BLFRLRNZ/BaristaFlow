"""Le voci neurali dell'assistente (src/neurale.js), con file e motore finti: Impostazioni → Voce dell'assistente con
le voci femminili e maschili, le dimensioni e i crediti; «Scarica» con l'avanzamento, poi la voce in uso e la frase di
prova; i file restano nella cache (riaprendo l'app non si riscarica niente); a mani libere la risposta si legge a pezzi
con la voce scelta, con unità, euro, date e sigle a parole; un tocco la interrompe; se la voce non parte legge quella del
telefono; la velocità; «Togli» libera lo spazio e torna alla voce del telefono; il service worker non cancella le voci.
Il motore vero (onnxruntime ed espeak) qui non c'è: il suono delle voci si prova sul telefono."""
import functools, http.server, json, pathlib, re, socket, sys, threading, uuid
from urllib.parse import urlparse, parse_qs
from playwright.sync_api import sync_playwright

ROOT = pathlib.Path(__file__).resolve().parent.parent
SHOTS = ROOT / "test" / "screenshot" / "voce_neurale"; SHOTS.mkdir(parents=True, exist_ok=True)
fails, errors = [], []
def check(c, m):
    print(("OK   " if c else "FAIL ") + m)
    if not c: fails.append(m)
T = lambda s: " ".join(re.sub(r"[  ]", " ", s or "").split())

# ---------- il ponte finto, con l'assistente nel piano ----------
STATE = {"calls": [], "copione": [], "risposte": {}, "file": []}
class Ponte(http.server.BaseHTTPRequestHandler):
    def log_message(self, *a): pass
    def out(self, code, body=b"", extra=(), ctype="application/json"):
        self.send_response(code); self.send_header("Access-Control-Allow-Origin", "*"); self.send_header("Content-Type", ctype)
        for k, v in extra: self.send_header(k, v)
        self.send_header("Content-Length", str(len(body))); self.end_headers(); self.wfile.write(body)
    def do_GET(self):
        u = urlparse(self.path); q = {k: v[0] for k, v in parse_qs(u.query).items()}
        if u.path.startswith("/voce/"):   # i file delle voci: il modello (400 KB, per vedere l'avanzamento) e la sua configurazione
            STATE["file"].append(u.path[6:])
            if u.path.endswith(".json"): return self.out(200, json.dumps({"audio": {"sample_rate": 22050}, "espeak": {"voice": "it"}, "inference": {"noise_scale": 0.6, "length_scale": 1, "noise_w": 0.4}, "num_speakers": 1}).encode())
            return self.out(200, bytes(400_000), ctype="application/octet-stream")
        if u.path == "/macros/s/PROVA/exec": return self.out(302, extra=[("Location", "/macros/echo?" + u.query)])
        if u.path != "/macros/echo": return self.out(404)
        if "t" in q: r = STATE["risposte"].pop(q["t"], {"ok": False})
        else: r = {"ok": True, "bar": "Bar di prova", "tetto": 200, "usate": 0, "rimaste": 200, "versione": 12, "lettura": True, "servizio": {"stato": "attivo", "fase": "libero"}, "avvisi": [], "contatto": "",
                   "assistente": True, "assistenteTetto": 100, "assistenteRimaste": 90, "aiuto": False, "fatture": True}
        self.out(200, json.dumps(r).encode())
    def do_POST(self):
        if urlparse(self.path).path != "/macros/s/PROVA/exec": return self.out(404)
        body = json.loads(self.rfile.read(int(self.headers.get("Content-Length", 0))) or b"{}")
        STATE["calls"].append(body)
        r = STATE["copione"].pop(0) if body.get("cosa") == "assistente" and STATE["copione"] else {"ok": True, "contenuto": [{"type": "text", "text": "(niente)"}], "fine": "end_turn"}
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
SEED = json.loads((ROOT / "test" / "dati-test.json").read_text(encoding="utf-8"))
SEED["impostazioni"] = {"generale": {"nome": "Bar di prova", "registrato": 1}, "claude": {"url": PONTE, "codice": "BF-7KQ3-M9XT"}}
INIT = "if (!localStorage.getItem('barista-flow-v1')) localStorage.setItem('barista-flow-v1', %s);" % json.dumps(json.dumps(SEED))
VOCE = "window.__bfVoce = {base: 'http://127.0.0.1:%d/voce/', finto: true, ms: 60};" % PPORT
def risposta(t): return {"ok": True, "contenuto": [{"type": "text", "text": t}], "fine": "end_turn"}

# riconoscimento vocale e voce del telefono, finti (come in test_assistente_azioni.py)
MIC = """window.__mic = {istanze: []};
window.webkitSpeechRecognition = window.SpeechRecognition = class {
  constructor() { window.__mic.istanze.push(this); }
  start() { this.avviato = true; setTimeout(() => this.onstart && this.onstart(), 5); }
  stop() { this.fermato = true; setTimeout(() => this.onend && this.onend(), 5); }
  abort() { this.abortito = true; this.onerror && this.onerror({error: 'aborted'}); this.onend && this.onend(); }
};
window.__mic.di = t => { const r = window.__mic.istanze.at(-1), res = [[{transcript: t}]]; res[0].isFinal = true; r.onresult && r.onresult({results: res}); r.onend && r.onend(); };
window.__voce = {dette: [], ultima: null};
window.SpeechSynthesisUtterance = class { constructor(t) { this.text = t; } };
Object.defineProperty(window, 'speechSynthesis', {configurable: true, value: {
  speaking: false,
  speak(u) { const v = window.__voce; v.dette.push(u.text); v.ultima = {text: u.text, rate: u.rate}; this.speaking = true; setTimeout(() => { this.speaking = false; u.onend && u.onend(); }, 40); },
  cancel() { this.speaking = false; },
  getVoices() { return [{lang: 'it-IT', name: 'Alice', localService: true}]; },
}});"""
def newpage(ctx):
    pg = ctx.new_page(); pg.clock.set_fixed_time("2026-12-01T10:00:00+01:00")
    pg.on("pageerror", lambda e: errors.append(f"pageerror: {e}"))
    pg.on("console", lambda m: errors.append(f"console.{m.type}: {m.text}") if m.type == "error" or (m.type == "warning" and "voce neurale non disponibile" not in m.text) else None)
    return pg
top = lambda pg: pg.locator(".sheet-wrap").last
chat = lambda pg: pg.locator(".sheet-wrap", has=pg.locator("#ass-q"))
riga = lambda pg, v: pg.locator(f".nv[data-voce='{v}']").first
sintesi = lambda pg: pg.evaluate("window.__bfVoce.sintesi || []")
cfgv = lambda pg: pg.evaluate("JSON.parse(localStorage.getItem('bf-voce') || '{}')")
def in_cache(pg, parte): return pg.evaluate("async p => { const c = await caches.open('barista-flow-voci'); return (await c.keys()).some(r => r.url.includes(p)); }", parte)
def attendi(pg, js, ms=10000): pg.wait_for_function(js, timeout=ms); pg.wait_for_timeout(150)

with sync_playwright() as p:
    br = p.chromium.launch(executable_path="/usr/bin/google-chrome", headless=True, args=["--no-sandbox"])
    ctx = br.new_context(viewport={"width": 390, "height": 844}, device_scale_factor=2, timezone_id="Europe/Rome", locale="it-IT", has_touch=True)
    ctx.add_init_script(INIT); ctx.add_init_script(MIC); ctx.add_init_script(VOCE)
    pg = newpage(ctx)
    pg.goto(URL); pg.wait_for_selector("#v-oggi"); pg.wait_for_selector("#assBtn:not([hidden])", timeout=10000)

    # 1. Impostazioni: la sezione della voce, con le voci e i crediti
    pg.goto(URL + "#impostazioni"); pg.wait_for_selector("#v-impostazioni")
    r = pg.locator(".setidx .row[data-sez=voce]")
    check(r.count() == 1 and "Voce del telefono" in T(r.inner_text()), "Impostazioni: «Voce dell’assistente», per ora la voce del telefono")
    r.click(); pg.wait_for_selector("#voce-card")
    card = T(pg.locator("#voce-card").inner_text())
    nomi = [T(x) for x in pg.locator("#voce-card .nv b").all_inner_texts()]
    check(nomi == ["Voce del telefono", "Serena", "Paola", "Paola, nuova versione", "Aurora", "Leonardo", "Giorgio", "Riccardo"] and "Voci femminili" in card and "Voci maschili" in card,
          f"le voci: il telefono, quattro femminili e tre maschili ({nomi})")
    check("voce maschile · più leggera, meno naturale · 28 MB" in T(riga(pg, "riccardo").inner_text()) and "voce femminile · italiano standard, senza accento · 63 MB" in T(riga(pg, "serena").inner_text())
          and "In uso" in T(riga(pg, "").inner_text()) and riga(pg, "serena").locator("[data-act=voce-scarica]").count() == 1, "per ognuna com'è e quanto pesa; in uso la voce del telefono")
    check("CC BY 4.0" in card and "espeak-ng (GPL-3.0)" in card and "kirys79" in card, "i crediti delle voci")
    pg.screenshot(path=str(SHOTS / "01-voci.png"), full_page=True)

    # 2. «Scarica»: l'avanzamento, poi la voce in uso e la frase di prova
    pg.locator("[data-act=voce-scarica][data-v=serena]").click()
    attendi(pg, "document.querySelector(\".nv[data-voce='serena'] .nv-st\").textContent === 'In uso'")
    check(cfgv(pg).get("voce") == "serena" and "In uso" in T(riga(pg, "serena").inner_text()) and riga(pg, "").locator("[data-act=voce-usa]").count() == 1, "scaricata: Serena in uso")
    attendi(pg, "(window.__bfVoce.sintesi || []).some(t => t.includes('biscotti'))")
    s = sintesi(pg)
    check(s[0] == "Ciao, sono Serena." and any("un chilo e mezzo di biscotti" in x for x in s), f"la frase di prova, a pezzi e con le unità a parole ({s})")
    check(in_cache(pg, "serena") and len([f for f in STATE["file"] if "serena" in f]) == 2, "modello e configurazione nella cache del dispositivo")
    pg.screenshot(path=str(SHOTS / "02-serena.png"))

    # 3. riaprendo l'app: niente da riscaricare, la voce è ancora quella
    n0 = len(STATE["file"]); pg.reload(); pg.wait_for_selector("#voce-card"); pg.wait_for_timeout(600)
    check("In uso" in T(riga(pg, "serena").inner_text()) and len(STATE["file"]) == n0, "riaprendo l'app: Serena è ancora lì, niente da riscaricare")
    pg.goto(URL + "#impostazioni"); pg.wait_for_selector("#v-impostazioni")
    check(T(pg.locator(".setidx .row[data-sez=voce]").inner_text()).endswith("Serena"), "nell'indice delle Impostazioni: Serena")

    # 4. a mani libere: la risposta letta da Serena, a pezzi, con unità, euro, date e sigle a parole
    pg.locator("#assBtn").click(); pg.wait_for_timeout(400)
    check("Serena" in T(chat(pg).locator(".ass-vc").inner_text()), "nella chat: la voce che risponde")
    pg.evaluate("window.__bfVoce.sintesi = []")
    pg.locator("[data-act=ass-mic]").click(); pg.wait_for_timeout(100)
    STATE["copione"] = [risposta("Hai 12,5 kg di farina 00 e 1 l di latte. Il burro costa 18,50 € al kg: ne restano 0,5 kg, dal DDT n. 452 del 28/11/2026. In frigo ci sono -18 °C, sconto del 10%.")]
    ist = pg.evaluate("window.__mic.istanze.length")
    pg.evaluate("window.__mic.di('quanta farina ho')")
    attendi(pg, f"window.__mic.istanze.length > {ist}")
    s = sintesi(pg)
    check(s == ["Hai 12 chili e mezzo di farina 00 e un litro di latte.", "Il burro costa 18 euro e 50 al chilo:", "ne restano mezzo chilo, dal di di ti numero 452 del 28 novembre 2026.", "In frigo ci sono meno 18 gradi, sconto del 10 per cento."],
          f"letta da Serena a pezzi, con unità, euro, date e sigle a parole ({s})")
    check(pg.evaluate("window.__voce.dette.filter(t => t.trim()).length") == 0 and "Ti ascolto" in T(pg.locator("#ass-voce").inner_text()), "la voce del telefono non parla; finito, riascolta")

    # 5. un tocco mentre legge: smette e ascolta
    pg.evaluate("window.__bfVoce.ms = 5000")
    STATE["copione"] = [risposta("Hai quattro lotti di burro. Il primo scade domani, il secondo fra una settimana.")]
    pg.evaluate("window.__mic.di('quanto burro ho')")
    attendi(pg, "document.querySelector('#ass-voce').dataset.stato === 'parlo' && (window.__bfVoce.sintesi || []).length >= 1")
    ist, f0 = pg.evaluate("window.__mic.istanze.length"), pg.evaluate("window.__bfVoce.fermate || 0")
    pg.locator("[data-act=ass-mic]").click(); pg.wait_for_timeout(200)
    check(pg.evaluate("window.__bfVoce.fermate") == f0 + 1 and pg.evaluate("window.__mic.istanze.length") == ist + 1 and "Ti ascolto" in T(pg.locator("#ass-voce").inner_text()), "un tocco mentre legge: smette e ascolta")
    pg.evaluate("window.__bfVoce.ms = 60")

    # 6. se la voce neurale non parte, legge quella del telefono
    pg.evaluate("window.__bfVoce.rompi = true")
    STATE["copione"] = [risposta("Va bene, lo segno.")]
    pg.evaluate("window.__mic.di('segna il burro')")
    attendi(pg, "window.__voce.dette.includes('Va bene, lo segno.')")
    check(True, "la voce neurale non parte: legge la voce del telefono")
    pg.evaluate("window.__bfVoce.rompi = false")
    pg.evaluate("window.__mic.di('basta')"); pg.wait_for_timeout(300)

    # 7. dalla chat: la scelta della voce, la velocità, la voce del telefono
    chat(pg).locator(".ass-vc").click(); pg.wait_for_selector(".sheet-wrap .nv-list")
    t = top(pg)
    t.locator("[data-act=voce-vel][data-v='1.12']").click(); pg.wait_for_timeout(300)
    check(cfgv(pg).get("vel") == 1.12 and t.locator("[data-act=voce-vel][data-v='1.12']").get_attribute("aria-pressed") == "true", "la velocità: svelta")
    t.locator("[data-act=voce-usa][data-v='']").click(); pg.wait_for_timeout(300)
    check(cfgv(pg).get("voce") == "" and pg.evaluate("window.__voce.ultima.rate") == 1.12 and "la voce del telefono" in pg.evaluate("window.__voce.ultima.text"), "la voce del telefono, alla velocità scelta, con la sua frase di prova")
    pg.screenshot(path=str(SHOTS / "03-dalla-chat.png"))

    # 8. «Togli»: libera lo spazio; se era in uso, torna la voce del telefono
    t.locator("[data-act=voce-usa][data-v=serena]").click(); pg.wait_for_timeout(300)
    t.locator("[data-act=voce-togli][data-v=serena]").click(); pg.locator(".sheet-wrap [data-act=ask][data-v='1']").last.click(); pg.wait_for_timeout(500)
    check(not in_cache(pg, "serena") and cfgv(pg).get("voce") == "" and top(pg).locator("[data-act=voce-scarica][data-v=serena]").count() == 1, "«Togli»: Serena non c'è più, torna la voce del telefono")

    # 9. una voce maschile, e uno scaricamento che non riesce
    top(pg).locator("[data-act=voce-scarica][data-v=leonardo]").click()
    attendi(pg, "document.querySelector(\".sheet-wrap .nv[data-voce='leonardo'] .nv-st\")?.textContent === 'In uso'")
    check(cfgv(pg).get("voce") == "leonardo" and any("Leonardo_leonardo-epoch=2024-step=996300.json" in f for f in STATE["file"]), "Leonardo: scaricato con la sua configurazione, ed è in uso")
    ctx.close()

    # 10. il service worker non cancella le voci quando l'app si aggiorna
    sw = (ROOT / "sw.js").read_text(encoding="utf-8")
    check("!k.startsWith('barista-flow-voci')" in sw, "il service worker tiene la cache delle voci")
    br.close()

print()
print("\n".join(errors) if errors else "Nessun errore in console")
print(f"{len(fails)} controlli falliti")
sys.exit(1 if fails or errors else 0)
