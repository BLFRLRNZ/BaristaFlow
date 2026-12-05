"""L'assistente che gestisce l'app: i riepiloghi da confermare. Produzione con i lotti scelti dall'app, «Conferma» che
scrive e «Annulla» che riporta com'era; «sì», «no» e «annulla» scritti (o detti) senza chiedere a Claude, e la nota
[App] a Claude nella richiesta dopo; un riepilogo superato da una domanda nuova; più proposte nella stessa risposta
(acquisto con un articolo nuovo e un fornitore nuovo) che si confermano e si annullano insieme; i dati cambiati nel
frattempo (il codice del lotto preso da un'altra produzione) che chiedono di confermare di nuovo; eliminare per
sempre solo con il tasto rosso, anche a voce no, e l'archivio quando non si può; modifiche di articolo e scheda con le
differenze; registro HACCP (pulizie, temperature fuori limite con la nota, chi firma); apri e scarica; un errore di
uno strumento detto a Claude; i pulsanti del riepilogo spenti finché la risposta non è finita. A mani libere: ascolta,
manda da solo, legge la risposta, «sì» conferma, un tocco su Conferma o Lascia stare mentre legge o ascolta (lo dice e
riascolta), interrompere leggendo, il telefono che non lascia riascoltare da solo, «basta». La chat Aiuto dei bar senza l'assistente nel
piano: niente strumenti, dettatura nel campo, i suoi errori. Il ponte è finto, come in test_assistente.py."""
import functools, http.server, json, pathlib, re, socket, sys, threading, time, uuid
from urllib.parse import urlparse, parse_qs
from playwright.sync_api import sync_playwright
sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))
from archivio import archivio

ROOT = pathlib.Path(__file__).resolve().parent.parent
SHOTS = ROOT / "test" / "screenshot"; SHOTS.mkdir(exist_ok=True)
fails, errors = [], []
def check(c, m):
    print(("OK   " if c else "FAIL ") + m)
    if not c: fails.append(m)
T = lambda s: " ".join(re.sub(r"[  ]", " ", s or "").split())

# ---------- il ponte finto ----------
STATE = {"calls": [], "copione": [], "piano": "assistente", "rimaste": 100, "risposte": {}}
class Ponte(http.server.BaseHTTPRequestHandler):
    def log_message(self, *a): pass
    def out(self, code, body=b"", extra=()):
        self.send_response(code); self.send_header("Access-Control-Allow-Origin", "*"); self.send_header("Content-Type", "application/json")
        for k, v in extra: self.send_header(k, v)
        self.send_header("Content-Length", str(len(body))); self.end_headers(); self.wfile.write(body)
    def do_GET(self):
        u = urlparse(self.path); q = {k: v[0] for k, v in parse_qs(u.query).items()}
        if u.path == "/macros/s/PROVA/exec": return self.out(302, extra=[("Location", "/macros/echo?" + u.query)])
        if u.path != "/macros/echo": return self.out(404)
        if "t" in q: r = STATE["risposte"].pop(q["t"], {"ok": False})
        else:
            STATE["calls"].append({"get": q})
            ass = STATE["piano"] == "assistente"
            r = {"ok": True, "bar": "Bar di prova", "tetto": 200, "usate": 0, "rimaste": 200, "versione": 11, "lettura": True, "servizio": {"stato": "attivo", "fase": "libero"}, "avvisi": [],
                 "contatto": "Lorenzo · 333 1234567", "assistente": ass, "assistenteTetto": 100, "assistenteRimaste": STATE["rimaste"], "aiuto": not ass, "aiutoTetto": 30, "aiutoRimaste": 30, "fatture": True}
        self.out(200, json.dumps(r).encode())
    def do_POST(self):
        if urlparse(self.path).path != "/macros/s/PROVA/exec": return self.out(404)
        body = json.loads(self.rfile.read(int(self.headers.get("Content-Length", 0))) or b"{}")
        STATE["calls"].append({"post": body})
        if body.get("cosa") != "assistente": r = {"ok": False, "errore": "foto"}
        elif not STATE["copione"]: r = {"ok": True, "contenuto": [{"type": "text", "text": "(nessuna risposta preparata)"}], "fine": "end_turn"}
        else:
            x = STATE["copione"].pop(0); r = x(body) if callable(x) else x
            r.setdefault("rimaste", STATE["rimaste"])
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
REG = json.loads((ROOT / "test" / "registro-haccp-prova.json").read_text(encoding="utf-8"))["registro"]
REG["persone"] = ["Sandro", "Giulia"]
SEED["impostazioni"] = {"generale": {"nome": "Bar di prova", "registrato": 1}, "claude": {"url": PONTE, "codice": "BF-7KQ3-M9XT"}, "haccp": REG}
INIT = "if (!localStorage.getItem('barista-flow-v1')) localStorage.setItem('barista-flow-v1', %s);" % json.dumps(json.dumps(SEED))

def testo(t): return {"type": "text", "text": t}
def usa(_strumento, **inp): return {"type": "tool_use", "id": "toolu_" + uuid.uuid4().hex[:10], "name": _strumento, "input": inp}
def risposta(*blocchi): return {"ok": True, "contenuto": list(blocchi), "fine": "tool_use" if any(b["type"] == "tool_use" for b in blocchi) else "end_turn"}
def posts(): return [c["post"] for c in STATE["calls"] if "post" in c]
def risultati(body): return [json.loads(b["content"]) for b in body["messaggi"][-1]["content"] if b["type"] == "tool_result"]

# riconoscimento vocale e voce del telefono, finti: si comandano dal test
MIC = """window.__mic = {istanze: [], rifiuta: false};
window.webkitSpeechRecognition = window.SpeechRecognition = class {
  constructor() { window.__mic.istanze.push(this); }
  start() { if (window.__mic.rifiuta) throw new Error('not-allowed'); this.avviato = true; setTimeout(() => this.onstart && this.onstart(), 5); }
  stop() { this.fermato = true; setTimeout(() => this.onend && this.onend(), 5); }
  abort() { this.abortito = true; this.onerror && this.onerror({error: 'aborted'}); this.onend && this.onend(); }
};
window.__mic.parla = (t, fin) => { const r = window.__mic.istanze.at(-1), res = [[{transcript: t}]]; res[0].isFinal = fin; r.onresult && r.onresult({results: res}); };
window.__mic.fine = () => { const r = window.__mic.istanze.at(-1); r.onend && r.onend(); };
window.__mic.di = t => { window.__mic.parla(t, true); window.__mic.fine(); };
window.__voce = {dette: [], auto: true, corrente: null};
window.SpeechSynthesisUtterance = class { constructor(t) { this.text = t; } };
Object.defineProperty(window, 'speechSynthesis', {configurable: true, value: {
  speaking: false,
  speak(u) { const v = window.__voce; v.dette.push(u.text); this.speaking = true; v.corrente = u;
    if (v.auto) setTimeout(() => { if (v.corrente !== u) return; this.speaking = false; v.corrente = null; u.onend && u.onend(); }, 40); },
  cancel() { const u = window.__voce.corrente; this.speaking = false; window.__voce.corrente = null; if (u) setTimeout(() => u.onend && u.onend(), 0); },
  getVoices() { return [{lang: 'it-IT', name: 'Alice', localService: true}]; },
}});
window.__voce.finisci = () => { const v = window.__voce, u = v.corrente; window.speechSynthesis.speaking = false; v.corrente = null; u && u.onend && u.onend(); };"""
def newpage(br, w=390, h=844):
    ctx = br.new_context(viewport={"width": w, "height": h}, device_scale_factor=2, timezone_id="Europe/Rome", locale="it-IT", has_touch=True)
    pg = ctx.new_page(); pg.clock.set_fixed_time("2026-11-24T10:00:00+01:00")
    pg.add_init_script(INIT); pg.add_init_script(MIC)
    pg.on("pageerror", lambda e: errors.append(f"pageerror: {e}"))
    pg.on("console", lambda m: errors.append(f"console.{m.type}: {m.text}") if m.type in ("error", "warning") and "favicon" not in m.text else None)
    return ctx, pg
top = lambda pg: pg.locator(".sheet-wrap").last
def titolo(pg): return T(top(pg).locator(".sh-head h2").inner_text()) if pg.locator(".sheet-wrap").count() else ""
chat = lambda pg: pg.locator(".sheet-wrap", has=pg.locator("#ass-q"))
def attendi(pg):
    pg.wait_for_function("!document.querySelector('.ass-busy')", timeout=15000); pg.wait_for_timeout(250)
def chiedi(pg, t, *copione):
    STATE["copione"] = list(copione); n = len(posts())
    q = pg.locator("#ass-q"); q.fill(t); q.press("Enter"); attendi(pg)
    return posts()[n:]
def carta(pg): return chat(pg).locator(".ass-prop").last
def ct(pg): return T(carta(pg).inner_text())
def ultima(pg): return T(chat(pg).locator(".ass-ai").last.inner_text())
def chiudi_sopra(pg):
    for _ in range(6):
        if titolo(pg) in ("Assistente", "Aiuto") or not pg.locator(".sheet-wrap").count(): return
        pg.keyboard.press("Escape"); pg.wait_for_timeout(250)
        ok = pg.locator('.sheet-wrap [data-act=ask][data-v="1"]')
        if ok.count(): ok.last.click(); pg.wait_for_timeout(250)
def apri_chat(pg):
    pg.locator("#assBtn").click(); pg.wait_for_timeout(350)
def dati(pg): return archivio(pg)

with sync_playwright() as p:
    br = p.chromium.launch(executable_path="/usr/bin/google-chrome", headless=True, args=["--no-sandbox"])
    ctx, pg = newpage(br)
    pg.goto(URL); pg.wait_for_selector("#v-oggi"); pg.wait_for_selector("#assBtn:not([hidden])", timeout=10000)
    apri_chat(pg)
    check(titolo(pg) == "Assistente" and "preparo il riepilogo e confermi tu" in T(chat(pg).inner_text()), "la chat dell'assistente dice che ogni modifica si conferma")

    # 1. una produzione: il riepilogo con i lotti scelti dall'app; niente si scrive prima di «Conferma»
    prima = dati(pg)
    c = chiedi(pg, "Ho fatto 1,5 kg di biscotti", risposta(usa("registra_produzione", scheda="biscotti", quantita=1.5, unita="kg")),
               risposta(testo("Registro 94 biscotti al burro, lotto di oggi. Confermi?")))
    b0 = c[0]; nomi = [s["name"] for s in b0["strumenti"]]
    check(len(nomi) == len(set(nomi)) and len(nomi) <= 40 and {"registra_produzione", "registra_acquisto", "elimina", "haccp_pulizie", "modifica_scheda", "apri", "scarica", "documento", "registro_haccp"} <= set(nomi)
          and not any(n.startswith("prepara_") for n in nomi), f"gli strumenti: lettura e azioni, niente moduli da aprire ({len(nomi)})")
    sis = b0["sistema"]
    check("riepilogo" in sis and "Confermi?" in sis and "tasto rosso" in sis and "[App]" in sis and "Il registro HACCP è attivo (persone: Sandro, Giulia)" in sis, "le istruzioni: riepilogo da confermare, tasto rosso, note [App], il registro HACCP")
    check("non chiederne di nuovo la conferma" in sis, "e quello che le note danno per confermato non si chiede di nuovo")
    r = risultati(c[1])[0]
    check(r.get("pronto") is True and "94 pz" in r["riepilogo"] and "Lotto BIS-241126-1" in r["riepilogo"], f"a Claude: pronto, con il riepilogo ({r})")
    check(carta(pg).count() == 1 and "Da confermare" in ct(pg) and "Nuova produzione: Biscotti al burro" in ct(pg) and "94 pz, prodotti oggi" in ct(pg)
          and "Farina 00:" in ct(pg) and "dal lotto MB2610-44" in ct(pg) and "Confermi?" in ultima(pg), f"la carta: titolo, quantità, lotto e lotti degli ingredienti ({ct(pg)[:200]})")
    check(len(dati(pg)["produzioni"]) == len(prima["produzioni"]), "prima di «Conferma» non si è scritto niente")
    pg.screenshot(path=str(SHOTS / "assistente_riepilogo.png"))
    carta(pg).locator("[data-act=ass-conferma]").click(); pg.wait_for_timeout(400)
    d1 = dati(pg); nuove = [x for k, x in d1["produzioni"].items() if k not in prima["produzioni"]]
    check(len(nuove) == 1 and nuove[0]["lotto"] == "BIS-241126-1" and nuove[0]["qta"] == 94 and nuove[0]["ricettaId"] == "r-biscotti" and any(cc["lotId"] for cc in nuove[0]["consumi"]),
          "«Conferma»: il lotto è registrato, con gli ingredienti presi dai lotti")
    check("Fatto" in ct(pg) and carta(pg).locator("[data-act=ass-annulla]").count() == 1 and carta(pg).locator("[data-act=ass-conferma]").count() == 0, "la carta diventa «Fatto», con «Annulla»")
    carta(pg).locator("[data-act=ass-annulla]").click(); pg.wait_for_timeout(400)
    check(len(dati(pg)["produzioni"]) == len(prima["produzioni"]) and "Annullato" in ct(pg), "«Annulla»: il lotto non c'è più, i dati sono com'erano")
    c = chiedi(pg, "Ok, grazie", risposta(testo("Prego.")))
    m0 = c[0]["messaggi"][-1]["content"]
    check(isinstance(m0, str) and m0.startswith("[App] ") and "confermato e fatto: Nuova produzione: Biscotti al burro" in m0 and "annullato" in m0 and m0.endswith("Ok, grazie"),
          f"a Claude, nella richiesta dopo, cosa è stato confermato e annullato ({m0[:160]})")

    # 2. «sì» scritto: conferma l'app, senza chiedere a Claude; poi la nota
    c = chiedi(pg, "Ho buttato mezzo chilo di burro scaduto", risposta(usa("registra_scarico", cosa="burro", quantita=0.5, unita="kg", motivo="scarto")), risposta(testo("Scarto 500 g di burro. Confermi?")))
    check("Scarico: Burro" in ct(pg) and "Scartato: 500 g" in ct(pg) and "Dal lotto LV-3150" in ct(pg), f"scarto: prima dal lotto che scade prima, anche scaduto ({ct(pg)[:160]})")
    n, movs = len(posts()), len(dati(pg).get("movimenti", {}))
    pg.locator("#ass-q").fill("sì"); pg.locator("#ass-q").press("Enter"); pg.wait_for_timeout(500)
    check(len(posts()) == n and len(dati(pg)["movimenti"]) == movs + 1 and "Fatto" in ct(pg) and ultima(pg) == "Fatto.", "«sì»: confermato dall'app, senza chiamare Claude")
    pg.locator("#ass-q").fill("annulla"); pg.locator("#ass-q").press("Enter"); pg.wait_for_timeout(500)
    check(len(posts()) == n and len(dati(pg)["movimenti"]) == movs and "Annullato" in ultima(pg), "«annulla» subito dopo: si torna indietro, sempre senza Claude")

    # 3. «no», e un riepilogo superato da una domanda nuova
    chiedi(pg, "Crea l'articolo pistacchi da 1 kg", risposta(usa("nuovo_articolo", nome="pistacchi", confezione_quantita=1, confezione_unita="kg", allergeni=["frutta_guscio"])), risposta(testo("Creo i Pistacchi. Confermi?")))
    check("Articolo nuovo: Pistacchi" in ct(pg) and "Una confezione: 1 kg" in ct(pg) and "Allergeni: Frutta a guscio" in ct(pg), f"articolo nuovo: confezione e allergeni ({ct(pg)[:160]})")
    n = len(posts()); pg.locator("#ass-q").fill("No"); pg.locator("#ass-q").press("Enter"); pg.wait_for_timeout(400)
    check(len(posts()) == n and "Non confermato" in ct(pg) and not any(a["nome"] == "Pistacchi" for a in dati(pg)["articoli"].values()), "«no»: lascia stare, niente articolo")
    c = chiedi(pg, "Crea il fornitore Molino Bianchi", risposta(usa("nuovo_fornitore", nome="Molino Bianchi", telefono="0965 123456")), risposta(testo("Confermi?")))
    check("non confermato: Articolo nuovo: Pistacchi" in c[0]["messaggi"][-1]["content"], "il «no» arriva a Claude con la richiesta dopo")
    c = chiedi(pg, "Anzi, quanta farina ho?", risposta(testo("Hai 25 kg di farina.")))
    m0 = c[0]["messaggi"][-1]["content"]
    check("Non confermato" in T(chat(pg).locator(".ass-prop").last.inner_text()) and "non confermato: Fornitore nuovo: Molino Bianchi" in m0 and "Pistacchi" not in m0,
          "una domanda nuova lascia il riepilogo non confermato, e Claude lo sa")

    # 4. più proposte nella stessa risposta: acquisto con un articolo nuovo e un fornitore nuovo, insieme
    chiedi(pg, "DDT 460 della latteria: 10 litri di latte a 12 euro e 2 litri di panna fresca nuova; e crea il fornitore Caseificio Aspromonte",
           risposta(usa("registra_acquisto", fornitore="latteria", numero="460", righe=[{"articolo": "latte", "quantita": 10, "unita": "l", "importo": 12, "lotto": "LV-4001", "scadenza": "2026-11-28"},
                    {"articolo": "panna fresca", "quantita": 2, "unita": "l", "nuovo_articolo": {"tipo": "materia", "confezione_quantita": 1, "confezione_unita": "l", "allergeni": ["latte"], "conservazione": "frigo"}}]),
                    usa("nuovo_fornitore", nome="caseificio aspromonte")),
           risposta(testo("Registro il DDT e creo il fornitore. Confermi?")))
    t4 = ct(pg)
    check("Acquisto: DDT n. 460 del 24/11/2026 · Latteria Val Verde" in t4 and "Latte intero fresco: 10 l, 12,00 €, lotto LV-4001, scade il 28/11/2026" in t4 and "Articolo nuovo: Panna fresca" in t4
          and "Panna fresca: 2 l" in t4 and "Fornitore nuovo: Caseificio aspromonte" in t4 and carta(pg).locator(".ass-prop-x").count() == 2 and carta(pg).locator("[data-act=ass-conferma]").count() == 1,
          f"una carta con le due proposte e un solo «Conferma»; il DDT come l'ultimo della latteria ({t4[:260]})")
    pg.screenshot(path=str(SHOTS / "assistente_due_proposte.png"))
    prima = dati(pg)
    carta(pg).locator("[data-act=ass-conferma]").click(); pg.wait_for_timeout(500)
    d1 = dati(pg); panna = [a for a in d1["articoli"].values() if a["nome"] == "Panna fresca"]
    doc = [x for k, x in d1["documenti"].items() if k not in prima["documenti"]]
    check(len(panna) == 1 and panna[0]["unita"] == "l" and panna[0]["allergeni"] == ["latte"] and panna[0]["conservazione"] == "frigo" and panna[0]["fornitoreId"] == "f-latteria"
          and len(doc) == 1 and doc[0]["tipo"] == "ddt" and doc[0]["numero"] == "460" and len(doc[0]["righe"]) == 2 and any(f["nome"] == "Caseificio aspromonte" for f in d1["fornitori"].values()),
          "confermato tutto insieme: articolo, documento con le due righe, fornitore")
    carta(pg).locator("[data-act=ass-annulla]").click(); pg.wait_for_timeout(500)
    d2 = dati(pg)
    check(len(d2["articoli"]) == len(prima["articoli"]) and len(d2["documenti"]) == len(prima["documenti"]) and len(d2["fornitori"]) == len(prima["fornitori"]), "e annullato tutto insieme")

    # 5. i dati cambiano nel frattempo: il codice del lotto preso da un'altra produzione → si conferma di nuovo
    chiedi(pg, "Ho fatto 60 biscotti", risposta(usa("registra_produzione", scheda="biscotti", quantita=60)), risposta(testo("Confermi?")))
    check("Lotto BIS-241126-1" in ct(pg), "il riepilogo con il lotto BIS-241126-1")
    pg.keyboard.press("Escape"); pg.wait_for_timeout(300)
    pg.evaluate("location.hash = 'produzione'"); pg.wait_for_selector("#v-produzione"); pg.wait_for_timeout(200)
    pg.locator("main .btn.pri", has_text="Nuova produzione").click(); pg.wait_for_timeout(250)
    pg.select_option(".sheet [data-k=ricettaId]", "r-biscotti"); pg.wait_for_timeout(250)
    pg.locator(".sheet .btn.pri", has_text="Registra lotto").click(); pg.wait_for_timeout(500)
    while pg.locator(".sheet-wrap").count(): pg.keyboard.press("Escape"); pg.wait_for_timeout(200)
    apri_chat(pg)
    carta(pg).locator("[data-act=ass-conferma]").click(); pg.wait_for_timeout(400)
    check("cambiati" in ct(pg) and "Lotto BIS-241126-2" in ct(pg) and carta(pg).locator("[data-act=ass-conferma]").count() == 1 and not any(x["lotto"] == "BIS-241126-2" for x in dati(pg)["produzioni"].values()),
          f"«Conferma» con i dati cambiati: il riepilogo si aggiorna (lotto -2) e si conferma di nuovo ({ct(pg)[:120]})")
    carta(pg).locator("[data-act=ass-conferma]").click(); pg.wait_for_timeout(400)
    check(any(x["lotto"] == "BIS-241126-2" for x in dati(pg)["produzioni"].values()) and "Fatto" in ct(pg), "e al secondo tocco si registra")

    # 6. eliminare per sempre: solo con il tasto rosso; quando non si può, l'errore a Claude con l'archivio
    chiedi(pg, "Elimina la fattura 1187", risposta(usa("elimina", cosa="documento", documento="1187")), risposta(testo("Non si può.")))
    r = risultati(posts()[-1])[0]
    check("già stati usati" in r.get("errore", ""), f"un documento con lotti usati non si elimina: errore a Claude ({r})")
    chiedi(pg, "Elimina l'articolo farina", risposta(usa("elimina", cosa="articolo", nome="farina")), risposta(testo("Si può archiviare.")))
    r = risultati(posts()[-1])[0]
    check("ingrediente di" in r.get("errore", "") and "archivio" in r["errore"], "un articolo in una scheda: si propone l'archivio")
    chiedi(pg, "Elimina il fornitore che ho appena creato", risposta(usa("nuovo_fornitore", nome="Fornitore da togliere")), risposta(testo("Confermi?")))
    carta(pg).locator("[data-act=ass-conferma]").click(); pg.wait_for_timeout(400)
    chiedi(pg, "Eliminalo per sempre", risposta(usa("elimina", cosa="fornitore", nome="fornitore da togliere")), risposta(testo("Per eliminarlo tocca il tasto rosso.")))
    rossa = chat(pg).locator(".ass-prop.del").last
    check(rossa.count() == 1 and "Eliminare per sempre?" in T(rossa.inner_text()) and rossa.locator("[data-act=ass-elimina]").count() == 1 and risultati(posts()[-1])[0].get("elimina") is True,
          "la carta rossa con «Elimina per sempre»")
    pg.screenshot(path=str(SHOTS / "assistente_elimina.png"))
    n = len(posts()); pg.locator("#ass-q").fill("sì"); pg.locator("#ass-q").press("Enter"); pg.wait_for_timeout(400)
    check(len(posts()) == n and ultima(pg) == "Per eliminarlo per sempre tocca il tasto rosso." and any(f["nome"] == "Fornitore da togliere" for f in dati(pg)["fornitori"].values()), "«sì» non elimina: serve il tasto rosso")
    rossa.locator("[data-act=ass-elimina]").click(); pg.wait_for_timeout(400)
    check(not any(f["nome"] == "Fornitore da togliere" for f in dati(pg)["fornitori"].values()) and "Eliminato" in T(rossa.inner_text()) and rossa.locator("[data-act=ass-annulla]").count() == 1, "il tasto rosso elimina; resta «Annulla»")
    rossa.locator("[data-act=ass-annulla]").click(); pg.wait_for_timeout(400)
    check(any(f["nome"] == "Fornitore da togliere" for f in dati(pg)["fornitori"].values()), "«Annulla» lo riporta")

    # 7. modifiche: articolo e scheda, con le differenze; niente da cambiare
    chiedi(pg, "Metti la scorta minima della farina a 15 kg e aggiungi la soia agli allergeni", risposta(usa("modifica_articolo", articolo="farina", scorta_minima=15, allergeni_aggiungi=["soia"])), risposta(testo("Confermi?")))
    check("Modifica articolo: Farina 00" in ct(pg) and "Scorta minima: 10 kg → 15 kg" in ct(pg) and "Allergeni: Glutine → Glutine, Soia" in ct(pg), f"le differenze, prima → dopo ({ct(pg)[:200]})")
    carta(pg).locator("[data-act=ass-conferma]").click(); pg.wait_for_timeout(400)
    fa = dati(pg)["articoli"]["a-farina"]
    check(fa["scortaMin"] == 15 and fa["allergeni"] == ["glutine", "soia"], "l'articolo è cambiato")
    chiedi(pg, "La scorta della farina a 15", risposta(usa("modifica_articolo", articolo="farina", scorta_minima=15)), risposta(testo("È già così.")))
    check("già così" in risultati(posts()[-1])[0].get("errore", ""), "niente da cambiare: lo dice a Claude")
    chiedi(pg, "Nei biscotti metti 300 g di burro e aggiungi 100 g di nocciole", risposta(usa("modifica_scheda", scheda="biscotti", ingredienti_metti=[{"nome": "burro", "quantita": 300, "unita": "g"}, {"nome": "nocciole", "quantita": 100, "unita": "g"}])), risposta(testo("Confermi?")))
    check("Modifica scheda: Biscotti al burro" in ct(pg) and "Burro: 250 g → 300 g" in ct(pg) and "Aggiunto: Nocciole tostate 100 g" in ct(pg) and "Allergeni, ricalcolati:" in ct(pg) and "Frutta a guscio" in ct(pg),
          f"la scheda: ingredienti cambiati e allergeni ricalcolati ({ct(pg)[:240]})")
    carta(pg).locator("[data-act=ass-lascia]").click(); pg.wait_for_timeout(300)

    # 8. registro HACCP: pulizie, temperature fuori limite con la nota, chi firma
    chiedi(pg, "Conferma le pulizie di oggi", risposta(usa("haccp_pulizie")), risposta(testo("Chi le ha fatte?")))
    check("Chi ha fatto le pulizie?" in risultati(posts()[-1])[0].get("errore", "") and "Sandro, Giulia" in risultati(posts()[-1])[0]["errore"], "senza nome: Claude lo chiede, con le persone del registro")
    chiedi(pg, "Le ha fatte sandro, la affettatrice era da rifare", risposta(usa("haccp_pulizie", chi="sandro", non_conformita=[{"voce": "affettatrice", "nota": "Ripulita a fine servizio"}])), risposta(testo("Confermi?")))
    t8 = ct(pg)
    check("Pulizie di oggi" in t8 and "voci conformi (C)" in t8 and "Affettatrice" in t8 and "NC: Ripulita a fine servizio" in t8 and "Firma: Sandro" in t8, f"le pulizie: le C, la NC con la nota, la firma ({t8[:200]})")
    carta(pg).locator("[data-act=ass-conferma]").click(); pg.wait_for_timeout(400)
    g = dati(pg).get("haccp", {}).get("2026-11-24", {})
    check(g.get("pul", {}).get("chi") == "Sandro" and len(g["pul"]["nc"]) == 1 and "Ripulita" in list(g["pul"]["nc"].values())[0], "nel registro: firma Sandro, una NC")
    chiedi(pg, "Temperature di oggi: la vetrina refrigerata segna 9", risposta(usa("haccp_temperature", chi="Giulia", valori=[{"voce": "vetrina refrigerata", "gradi": 9}])), risposta(testo("Cosa hai fatto?")))
    check("fuori limite" in risultati(posts()[-1])[0].get("errore", "") and "chiedi cosa è stato fatto" in risultati(posts()[-1])[0]["errore"], "fuori limite senza nota: Claude chiede cosa è stato fatto")
    chiedi(pg, "Ho spostato i prodotti nel banco frigo", risposta(usa("haccp_temperature", chi="Giulia", valori=[{"voce": "vetrina refrigerata", "gradi": 9}], non_conformita=[{"voce": "vetrina refrigerata", "nota": "Prodotti spostati nel banco frigo"}])), risposta(testo("Confermi?")))
    check("Temperature di oggi" in ct(pg) and "Vetrina refrigerata 6: 9 °C, NC: Prodotti spostati" in ct(pg) and "Firma: Giulia" in ct(pg), f"temperature: la NC con la nota ({ct(pg)[-200:]})")
    pg.locator("#ass-q").fill("ok"); pg.locator("#ass-q").press("Enter"); pg.wait_for_timeout(400)
    g = dati(pg)["haccp"]["2026-11-24"]
    check(g.get("temp", {}).get("chi") == "Giulia" and len(g["temp"]["nc"]) == 1 and g.get("pul", {}).get("chi") == "Sandro", "«ok» conferma: le temperature si aggiungono alle pulizie dello stesso giorno")

    # 9. apri e scarica; uno strumento che non c'è
    chiedi(pg, "Aprimi la scheda della crema", risposta(usa("apri", cosa="scheda", nome="crema")), risposta(testo("Ecco la Crema pasticcera.")))
    check(titolo(pg) == "Crema pasticcera", f"«apri»: la scheda si apre sopra la chat ({titolo(pg)})")
    chiudi_sopra(pg)
    check(chat(pg).locator("[data-act=ass-riapri]").count() >= 1, "nella chat, «Riapri»")
    chiedi(pg, "Scaricami il registro HACCP di novembre", risposta(usa("scarica", cosa="registro_haccp", mese="2026-11")), risposta(testo("Ecco il pulsante.")))
    check(chat(pg).locator(".ass-mod [data-act=hc-pdf][data-m='2026-11']").count() == 1 and "registro HACCP di novembre 2026" in ultima(pg), "«scarica»: il pulsante per il PDF del registro")
    chiedi(pg, "Fai qualcosa di strano", risposta(usa("cancella_tutto")), risposta(testo("Non posso.")))
    check(risultati(posts()[-1])[0] == {"errore": "Questo strumento non c’è."}, "uno strumento che non esiste: errore a Claude")
    chiedi(pg, "Elimina tutto", {"ok": False, "errore": "piano"})
    check("non è nel piano di questo bar" in ultima(pg), "il ponte dice che l'assistente non è nel piano: lo spiega")

    # 9b. le altre azioni: rettifica, lotti, documenti, archivio, unione, scheda nuova, chiusura HACCP, dati del bar, eliminazioni, apri e scarica
    def prova(domanda, *strumenti, conferma=False):
        chiedi(pg, domanda, risposta(*[usa(n, **i) for n, i in strumenti]), risposta(testo("Confermi?")))
        if conferma: carta(pg).locator("[data-act=ass-conferma]").click(); pg.wait_for_timeout(400)
        return ct(pg), risultati(posts()[-1])
    k, r = prova("Ho contato 20 kg di farina", ("rettifica_giacenza", {"cosa": "farina", "quantita_contata": 20}))
    check("Rettifica: Farina 00" in k and "Contati 20 kg" in k and "Lotto MB2610-44: −" in k, f"rettifica: contati, in magazzino, la differenza sul lotto ({k[:160]})")
    movs = len(dati(pg)["movimenti"]); carta(pg).locator("[data-act=ass-conferma]").click(); pg.wait_for_timeout(400)
    nm = [m for m in dati(pg)["movimenti"].values() if m["tipo"] == "rettifica"]
    check(len(dati(pg)["movimenti"]) == movs + 1 and len(nm) == 1 and nm[0]["lotId"] == "d-fatt1187:" + [r["id"] for r in SEED["documenti"]["d-fatt1187"]["righe"]][0] and nm[0]["delta"] < 0, "la rettifica è un movimento sul lotto")
    k, r = prova("Rettifica la farina a 20 kg", ("rettifica_giacenza", {"cosa": "farina", "quantita_contata": 20}))
    check("già giusta" in r[0].get("errore", ""), "la stessa rettifica di nuovo: la giacenza è già giusta")
    k, r = prova("Il lotto BIS-211126-1 scade il 10 dicembre", ("modifica_lotto", {"lotto": "bis-211126-1", "scadenza": "2026-12-10"}), conferma=True)
    check("Modifica lotto BIS-211126-1: Biscotti al burro" in k and "06/12/2026 → 10/12/2026" in k and dati(pg)["produzioni"]["p-bis211126"]["scadenza"] == "2026-12-10", f"lotto prodotto: la scadenza ({k[:150]})")
    k, r = prova("Il burro LV-3211 scade il 15", ("modifica_lotto", {"lotto": "LV-3211", "scadenza": "2026-12-15"}), conferma=True)
    rg = [x for x in dati(pg)["documenti"]["d-ddt452"]["righe"] if x["lotto"] == "LV-3211"][0]
    check("Modifica lotto LV-3211: Burro" in k and "Scadenza: 12/12/2026 → 15/12/2026" in k and "Nel documento: DDT n. 452" in k and rg["scadenza"] == "2026-12-15", "lotto acquistato: la riga del suo documento")
    k, r = prova("Nel DDT 452 il latte costava 7,20", ("modifica_documento", {"documento": "452", "righe_cambia": [{"articolo": "latte", "importo": 7.2}]}), conferma=True)
    check("Modifica DDT n. 452 del 21/11/2026 · Latteria Val Verde" in k and "Latte intero fresco, importo: 7,80 € → 7,20 €" in k and [x for x in dati(pg)["documenti"]["d-ddt452"]["righe"] if x["articoloId"] == "a-latte"][0]["importo"] == 7.2, f"documento: l'importo di una riga ({k[:160]})")
    k, r = prova("Togli il burro dal DDT 452", ("modifica_documento", {"documento": "452", "righe_togli": [{"articolo": "burro"}]}))
    check("già usata" in r[0].get("errore", ""), "una riga già usata in produzione non si toglie")
    k, r = prova("Quale fattura?", ("modifica_documento", {"fornitore": "latteria", "note": "x"}))
    check("Più documenti" in r[0].get("errore", "") and len(r[0].get("candidati", [])) >= 2, "documento ambiguo: i candidati")
    k, r = prova("Archivia i sacchetti", ("archivia", {"cosa": "articolo", "nome": "sacchetti"}), conferma=True)
    check("Archivia l’articolo «Sacchetti carta per alimenti»" in k and dati(pg)["articoli"]["a-sacchetti"]["archiviato"] is True, "archivia: in archivio")
    k, r = prova("Rimettili", ("archivia", {"cosa": "articolo", "nome": "sacchetti", "ripristina": True}), conferma=True)
    check("Ripristina" in k and dati(pg)["articoli"]["a-sacchetti"]["archiviato"] is False, "e ripristina")
    k, r = prova("Unisci l'acqua nella farina", ("unisci_articoli", {"togli": "acqua", "tieni": "farina"}))
    check("unità diverse" in r[0].get("errore", ""), "unire articoli con unità diverse: no")
    k, r = prova("Crea la scheda della crostata", ("nuova_scheda", {"nome": "crostata", "resa_quantita": 8, "resa_unita": "pz", "peso_pezzo_g": 120, "durata_giorni": 4,
                 "ingredienti": [{"nome": "farina", "quantita": 300, "unita": "g"}, {"nome": "burro", "quantita": 150, "unita": "g"}, {"nome": "crema", "quantita": 400, "unita": "g"}]}), conferma=True)
    cr = [x for x in dati(pg)["ricette"].values() if x["nome"] == "Crostata"]
    check("Scheda tecnica nuova: Crostata" in k and "Resa: 8 pz (120 g al pezzo)" in k and "Ingredienti: Farina 00 300 g, Burro 150 g, Crema pasticcera 400 g" in k and "Allergeni: Glutine" in k and "Latte" in k
          and len(cr) == 1 and cr[0]["sigla"] == "CRO" and cr[0]["shelfLife"] == 4 and [g["tipo"] for g in cr[0]["ingredienti"]] == ["art", "art", "ric"], f"scheda nuova: resa, ingredienti (anche un semilavorato), allergeni calcolati ({k[:220]})")
    k, r = prova("Ieri eravamo chiusi", ("haccp_giorno_chiuso", {"data": "2026-11-23", "chiuso": True}), conferma=True)
    check("Giorno di chiusura: ieri" in k and dati(pg)["haccp"]["2026-11-23"]["chiuso"] is True, "HACCP: il giorno di chiusura")
    k, r = prova("Pulizie di ieri", ("haccp_pulizie", {"data": "2026-11-23", "chi": "Sandro"}))
    check("giorno di chiusura" in r[0].get("errore", ""), "un giorno chiuso non prende registrazioni")
    k, r = prova("La partita IVA è 01234567890 e avvisami 5 giorni prima", ("modifica_bar", {"partita_iva": "01234567890", "giorni_avviso": 5}), conferma=True)
    g = dati(pg)["impostazioni"]["generale"]
    check("Partita IVA: — → 01234567890" in k and "Avviso delle scadenze: 3 giorni prima → 5 giorni prima" in k and g["piva"] == "01234567890" and g["giorniAvviso"] == 5 and g["nome"] == "Bar di prova", "dati del bar: le differenze, il resto com'era")
    k, r = prova("Il telefono del bar è 0965 123456, referente Anna Rossi", ("modifica_bar", {"telefono": "0965 123456", "referente": "Anna Rossi"}), conferma=True)
    g = dati(pg)["impostazioni"]["generale"]
    check("Telefono: — → 0965 123456" in k and "Referente: — → Anna Rossi" in k and g["telefono"] == "0965 123456" and g["referente"] == "Anna Rossi" and g["piva"] == "01234567890",
          "dati del bar: anche telefono e referente (per l’anagrafica di chi gestisce il servizio)")
    k, r = prova("L'email del bar è pippo", ("modifica_bar", {"email": "pippo"}))
    check("email del bar non sembra giusta" in r[0].get("errore", ""), "un’email del bar sbagliata: l’assistente se lo sente dire")
    k, r = prova("Il molino ha il telefono 0965 55555", ("modifica_fornitore", {"fornitore": "molino", "telefono": "0965 55555"}), conferma=True)
    check("Telefono: — → 0965 55555" in k and dati(pg)["fornitori"]["f-molino"]["telefono"] == "0965 55555" and dati(pg)["fornitori"]["f-molino"]["note"] == "Farine", "fornitore: il telefono, le note restano")
    k, r = prova("Carica 3 kg di zucchero che avevo già", ("registra_acquisto", {"tipo": "inventario", "righe": [{"articolo": "zucchero", "quantita": 3}]}))
    check("Acquisto: Inventario iniziale del 24/11/2026" in k and "Zucchero semolato: 3 kg" in k, "inventario iniziale: senza fornitore")
    chiedi(pg, "Elimina il lotto delle tartellette di oggi", risposta(usa("elimina", cosa="lotto", lotto="TAR-241126-1")), risposta(testo("Tocca il tasto rosso.")))
    rossa = chat(pg).locator(".ass-prop.del").last
    check("Lotto TAR-241126-1: Tartellette crema e nocciole" in T(rossa.inner_text()) and "Con il suo movimento di magazzino" in T(rossa.inner_text()), "eliminare un lotto: con il suo movimento")
    rossa.locator("[data-act=ass-elimina]").click(); pg.wait_for_timeout(400)
    check("p-tar241126" not in dati(pg)["produzioni"] and "m-tar1" not in dati(pg)["movimenti"], "eliminato, con il movimento")
    rossa.locator("[data-act=ass-annulla]").click(); pg.wait_for_timeout(400)
    check("p-tar241126" in dati(pg)["produzioni"] and "m-tar1" in dati(pg)["movimenti"], "«Annulla»: lotto e movimento tornano")
    chiedi(pg, "Elimina la vendita di acqua del 22", risposta(usa("elimina", cosa="scarico", nome="acqua", data="2026-11-22")), risposta(testo("Tocca il tasto rosso.")))
    check("Scarico di Acqua naturale 0,5 l" in T(chat(pg).locator(".ass-prop.del").last.inner_text()) and "Venduto: 10 pz il 22/11/2026" in T(chat(pg).locator(".ass-prop.del").last.inner_text()), "eliminare uno scarico: quale e quanto")
    chiedi(pg, "Vai al magazzino", risposta(usa("apri", cosa="sezione", sezione="magazzino")), risposta(testo("Ecco il magazzino.")))
    check(pg.evaluate("location.hash") == "#magazzino" and pg.locator(".sheet-wrap").count() == 0, "«apri» una sezione: la chat si chiude e si va lì")
    apri_chat(pg)
    chiedi(pg, "Scaricami la scheda di produzione del lotto BIS-211126-1", risposta(usa("scarica", cosa="scheda_produzione", lotto="BIS-211126-1")), risposta(testo("Ecco.")))
    check(chat(pg).locator(".ass-mod [data-act=pdf-lotto][data-id=p-bis211126]").count() == 1, "«scarica»: la scheda di produzione del lotto")

    # 9c. proposte che dipendono l'una dall'altra, nella stessa risposta: si preparano e si scrivono una dopo l'altra
    chiedi(pg, "Crea il cacao amaro da 1 kg e caricane 2 kg dalla Dolciaria", risposta(usa("nuovo_articolo", nome="cacao amaro", confezione_quantita=1, confezione_unita="kg"),
           usa("registra_acquisto", fornitore="dolciaria", tipo="fattura", numero="77", righe=[{"articolo": "cacao amaro", "quantita": 2, "importo": 19}])), risposta(testo("Confermi?")))
    r = risultati(posts()[-1])
    check(all(x.get("pronto") for x in r) and "Cacao amaro: 2 kg, 19,00 €" in ct(pg), f"l'acquisto vede già l'articolo nuovo della proposta prima ({r})")
    carta(pg).locator("[data-act=ass-conferma]").click(); pg.wait_for_timeout(500)
    d = dati(pg); cacao = [k for k, a in d["articoli"].items() if a["nome"] == "Cacao amaro"]
    check("Fatto" in ct(pg) and len(cacao) == 1 and any(x["numero"] == "77" and x["righe"][0]["articoloId"] == cacao[0] for x in d["documenti"].values()), "confermate insieme: il documento ha l'articolo appena creato")
    chiedi(pg, "Ho fatto 60 biscotti e 20 tartellette", risposta(usa("registra_produzione", scheda="biscotti", quantita=60), usa("registra_produzione", scheda="tartellette", quantita=20)), risposta(testo("Confermi?")))
    k = ct(pg)
    check("Lotto BIS-241126-3" in k and "Lotto TAR-241126-2" in k, f"due produzioni: i codici dei lotti, uno dopo l'altro ({k[:120]})")
    carta(pg).locator("[data-act=ass-conferma]").click(); pg.wait_for_timeout(500)
    lotti = {x["lotto"] for x in dati(pg)["produzioni"].values()}
    check("Fatto" in ct(pg) and {"BIS-241126-3", "TAR-241126-2"} <= lotti, "e si registrano tutte e due al primo tocco, anche se usano la stessa merce")
    chiedi(pg, "Ho venduto 10 acque e poi altre 10", risposta(usa("registra_scarico", cosa="acqua", quantita=10, motivo="vendita"), usa("registra_scarico", cosa="acqua", quantita=10, motivo="vendita")), risposta(testo("La seconda non va.")))
    r = risultati(posts()[-1])
    check(r[0].get("pronto") is True and "ce n’è solo 4 pz" in r[1].get("errore", ""), f"la seconda vendita tiene conto della prima: ce ne sono solo 4 ({r[1]})")
    carta(pg).locator("[data-act=ass-lascia]").click(); pg.wait_for_timeout(300)

    # 9b. il riepilogo si vede prima che Claude finisca di scrivere: fino ad allora Conferma e Lascia stare sono spenti
    #     (confermando lì, la risposta che arriva dopo chiederebbe di confermare una cosa già fatta)
    def lenta(body): time.sleep(1.5); return risposta(testo("Scarto mezzo chilo di burro. Confermi?"))
    STATE["copione"] = [risposta(usa("registra_scarico", cosa="burro", quantita=0.5, unita="kg", motivo="scarto")), lenta]
    q = pg.locator("#ass-q"); q.fill("butta mezzo chilo di burro"); q.press("Enter")
    pg.wait_for_selector(".ass-prop.s-attesa [data-act=ass-conferma]", timeout=8000); pg.wait_for_timeout(100)
    check(pg.locator(".ass-busy").count() == 1 and carta(pg).locator("[data-act=ass-conferma]").is_disabled() and carta(pg).locator("[data-act=ass-lascia]").is_disabled(),
          "mentre Claude scrive ancora la risposta il riepilogo si vede, ma Conferma e Lascia stare sono spenti")
    attendi(pg)
    check(carta(pg).locator("[data-act=ass-conferma]").is_enabled() and "Confermi?" in ultima(pg), "a risposta finita si accendono")
    carta(pg).locator("[data-act=ass-lascia]").click(); pg.wait_for_timeout(200)

    # 10. a mani libere: ascolta, manda da solo, legge la risposta, «sì» conferma, «basta» chiude
    chat(pg).locator("[data-act=ass-nuova]").click(); pg.wait_for_timeout(200)
    m = pg.locator("[data-act=ass-mic]")
    check(m.get_attribute("aria-label") == "Parla a mani libere", "il microfono dell'assistente: a mani libere")
    m.click(); pg.wait_for_timeout(80)
    check(pg.locator("#ass-voce").is_visible() and "Ti ascolto" in T(pg.locator("#ass-voce").inner_text()) and m.get_attribute("aria-pressed") == "true"
          and pg.evaluate("window.__mic.istanze.at(-1).lang") == "it-IT" and pg.evaluate("window.__voce.dette[0]") == " ", "un tocco: ascolta, in italiano (e la voce si sblocca)")
    pg.screenshot(path=str(SHOTS / "assistente_mani_libere.png"))
    STATE["copione"] = [risposta(usa("registra_scarico", cosa="burro", quantita=0.5, unita="kg", motivo="scarto")), risposta(testo("Scarto mezzo chilo di **burro**."))]
    n, movs, ist = len(posts()), len(dati(pg)["movimenti"]), pg.evaluate("window.__mic.istanze.length")
    pg.evaluate("window.__mic.parla('ho buttato mezzo chilo di burro', false)")
    check(pg.locator("#ass-q").input_value() == "ho buttato mezzo chilo di burro", "mentre parli il testo compare nel campo")
    pg.evaluate("window.__mic.di('ho buttato mezzo chilo di burro scaduto')"); attendi(pg); pg.wait_for_timeout(300)
    c = posts()[n:]
    check(len(c) == 2 and c[0]["messaggi"][-1]["content"] == "ho buttato mezzo chilo di burro scaduto" and "Scarico: Burro" in ct(pg), "finita la frase, la richiesta parte da sola")
    dette = pg.evaluate("window.__voce.dette")
    check(dette[-1] == "Scarto mezzo chilo di burro. Confermi?", f"la risposta letta ad alta voce, senza asterischi e con «Confermi?» ({dette[-1]})")
    check(pg.evaluate("window.__mic.istanze.length") == ist + 1 and pg.evaluate("window.__mic.istanze.at(-1).avviato") is True and "Ti ascolto" in T(pg.locator("#ass-voce").inner_text()), "dopo aver letto, riascolta")
    pg.evaluate("window.__mic.di('sì')"); pg.wait_for_timeout(500)
    check(len(posts()) == n + 2 and len(dati(pg)["movimenti"]) == movs + 1 and pg.evaluate("window.__voce.dette.at(-1)") == "Fatto." and "Fatto" in ct(pg), "«sì» a voce: confermato, e lo dice")
    # un tocco su Conferma mentre legge la domanda: la domanda è superata, smette, dice «Fatto.» e riascolta, una volta sola
    pg.wait_for_timeout(200); pg.evaluate("window.__voce.auto = false")
    STATE["copione"] = [risposta(usa("registra_scarico", cosa="burro", quantita=0.2, unita="kg", motivo="scarto")), risposta(testo("Scarto due etti di burro. Confermi?"))]
    n, movs = len(posts()), len(dati(pg)["movimenti"])
    pg.evaluate("window.__mic.di('butta anche due etti di burro')"); attendi(pg); pg.wait_for_timeout(150)
    ist = pg.evaluate("window.__mic.istanze.length")
    check("Ti rispondo" in T(pg.locator("#ass-voce").inner_text()) and (pg.evaluate("window.__voce.corrente && window.__voce.corrente.text") or "").endswith("Confermi?"), "legge la risposta, con la domanda")
    carta(pg).locator("[data-act=ass-conferma]").click(); pg.wait_for_timeout(300)
    check(len(dati(pg)["movimenti"]) == movs + 1 and "Fatto" in ct(pg) and pg.evaluate("window.__voce.corrente && window.__voce.corrente.text") == "Fatto." and len(posts()) == n + 2,
          "un tocco su Conferma mentre legge: smette di chiedere e dice «Fatto.», senza chiedere niente a Claude")
    pg.evaluate("window.__voce.finisci()"); pg.wait_for_timeout(200)
    check(pg.evaluate("window.__mic.istanze.length") == ist + 1 and pg.evaluate("window.__mic.istanze.at(-1).avviato") is True and "Ti ascolto" in T(pg.locator("#ass-voce").inner_text()), "poi riascolta, una volta sola")
    # un tocco su Lascia stare mentre aspetta il «sì»: smette di ascoltare, lo dice e riascolta
    pg.evaluate("window.__voce.auto = true")
    STATE["copione"] = [risposta(usa("registra_scarico", cosa="burro", quantita=0.1, unita="kg", motivo="scarto")), risposta(testo("Scarto un etto di burro. Confermi?"))]
    pg.evaluate("window.__mic.di('e un etto')"); attendi(pg); pg.wait_for_timeout(300)
    ist = pg.evaluate("window.__mic.istanze.length")
    check("Ti ascolto" in T(pg.locator("#ass-voce").inner_text()), "letta la domanda, aspetta il «sì»")
    carta(pg).locator("[data-act=ass-lascia]").click(); pg.wait_for_timeout(300)
    check(pg.evaluate(f"window.__mic.istanze[{ist - 1}].abortito") is True and pg.evaluate("window.__voce.dette.at(-1)") == "Va bene, lascio stare." and pg.evaluate("window.__mic.istanze.length") == ist + 1 and "Non confermato" in ct(pg),
          "un tocco su Lascia stare mentre aspetta il «sì»: smette di ascoltare, lo dice e riascolta")
    pg.evaluate("window.__voce.auto = false")
    STATE["copione"] = [risposta(testo("Hai 4 chili e mezzo di burro, e due lotti in magazzino che scadono a dicembre."))]
    pg.evaluate("window.__mic.di('quanto burro ho')"); attendi(pg); pg.wait_for_timeout(150)
    check("Ti rispondo" in T(pg.locator("#ass-voce").inner_text()) and m.get_attribute("aria-label") == "Interrompi e parla", "mentre legge: si può interrompere")
    ist = pg.evaluate("window.__mic.istanze.length")
    m.click(); pg.wait_for_timeout(100)
    check(pg.evaluate("window.__voce.corrente") is None and pg.evaluate("window.__mic.istanze.length") == ist + 1 and "Ti ascolto" in T(pg.locator("#ass-voce").inner_text()), "un tocco mentre legge: smette e ascolta")
    pg.evaluate("window.__voce.auto = true; window.__mic.rifiuta = true")
    STATE["copione"] = [risposta(testo("Va bene."))]
    pg.evaluate("window.__mic.di('grazie')"); attendi(pg); pg.wait_for_timeout(300)
    check("Tocca il microfono e parla" in T(pg.locator("#ass-voce").inner_text()), "il telefono non lascia riascoltare da solo: si tocca il microfono a ogni turno")
    pg.evaluate("window.__mic.rifiuta = false"); m.click(); pg.wait_for_timeout(80)
    check("Ti ascolto" in T(pg.locator("#ass-voce").inner_text()), "il tocco: ascolta di nuovo")
    pg.evaluate("window.__mic.di('basta')"); pg.wait_for_timeout(300)
    check(pg.evaluate("window.__voce.dette.at(-1)") == "A dopo." and pg.locator("#ass-voce").is_hidden() and m.get_attribute("aria-pressed") == "false", "«basta»: saluta e si spegne")
    m.click(); pg.wait_for_timeout(80); pg.locator("[data-act=ass-voce-fine]").click(); pg.wait_for_timeout(100)
    check(pg.locator("#ass-voce").is_hidden() and pg.evaluate("window.__mic.istanze.at(-1).abortito") is True, "«Fine»: smette di ascoltare")
    m.click(); pg.wait_for_timeout(80); pg.keyboard.press("Escape"); pg.wait_for_timeout(300)
    check(pg.evaluate("window.__mic.istanze.at(-1).abortito") is True, "chiudendo la chat si smette di ascoltare")
    ctx.close()

    # 11. la chat Aiuto: per i bar senza l'assistente nel piano
    STATE["piano"] = "aiuto"
    ctx, pg = newpage(br)
    pg.goto(URL); pg.wait_for_selector("#v-oggi"); pg.wait_for_timeout(1500)
    pg.goto(URL + "#impostazioni"); pg.wait_for_selector("#v-impostazioni"); pg.wait_for_timeout(300)
    riga = pg.locator(".setaiuto .row", has_text="Chiedi come si usa")
    check(pg.locator("#assBtn").is_hidden() and riga.count() == 1, "senza l'assistente: in alto niente, in Aiuto «Chiedi come si usa l’app»")
    riga.click(); pg.wait_for_timeout(350)
    check(titolo(pg) == "Aiuto" and chat(pg).locator(".ass-sugg .dchip").count() == 4 and "non vede i dati del bar" in T(chat(pg).inner_text()), "la chat Aiuto: i suoi suggerimenti, e dice che non vede i dati")
    c = chiedi(pg, "Come registro una fattura?", risposta(testo("Vai in Acquisti e tocca **Registra documento**.")))
    check(len(c) == 1 and c[0].get("modo") == "aiuto" and c[0]["strumenti"] == [] and c[0]["domanda"] is True and "Guida dell'app" in c[0]["sistema"] and "Come lavori dentro l'app" not in c[0]["sistema"],
          "al ponte: modo aiuto, nessuno strumento, solo la guida")
    check("Registra documento" in ultima(pg), "la risposta")
    n = len(posts()); chiedi(pg, "sì", risposta(testo("Dimmi pure.")))
    check(len(posts()) == n + 1, "nella chat Aiuto «sì» va a Claude come le altre domande")
    m, q = pg.locator("[data-act=ass-mic]"), pg.locator("#ass-q")
    check(m.get_attribute("aria-label") == "Detta", "nella chat Aiuto il microfono detta")
    q.fill(""); m.click(); pg.wait_for_timeout(60); n = len(posts())
    pg.evaluate("window.__mic.di('come si fa una scheda')"); pg.wait_for_timeout(200)
    check(q.input_value() == "come si fa una scheda" and len(posts()) == n and pg.locator("#ass-voce").count() == 0, "la dettatura resta nel campo da rileggere, non parte da sola")
    chiedi(pg, "E le etichette?", {"ok": False, "errore": "tetto", "tetto": 30})
    check("domande alla chat Aiuto di questo mese sono finite (30)" in ultima(pg), "tetto della chat Aiuto: lo dice con il suo nome")
    ctx.close()
    br.close()

print("\n" + ("Nessun errore in console" if not errors else "ERRORI:\n" + "\n".join(errors[:10])))
print(f"{len(fails)} controlli falliti")
sys.exit(1 if fails or errors else 0)
