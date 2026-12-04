"""L'assistente: dove si apre (in alto, nel +, in Aiuto) e quando no (ponte vecchio); la chat con i suggerimenti; le
richieste al ponte (istruzioni con la data e la guida, strumenti, conversazione, domanda contata solo al primo giro); gli
strumenti che girano nell'app e i risultati che tornano a Claude (fatture di agosto, lotti, giacenze, scadenze, prezzi,
scheda); i riepiloghi da confermare (produzione di 1,5 kg di biscotti in pezzi, con «Apri il modulo» che apre il modulo
compilato; acquisto con due righe e fornitore, scarico, articolo con confezione); nomi ambigui o sconosciuti; le righe
vere sotto la risposta e «Vedi tutti» nella lente; errori (tetto, ponte vecchio, rete) con «Riprova»; troppi giri; Invio
e Maiuscolo+Invio; «Nuova conversazione»; la dettatura dove il telefono non legge ad alta voce. Conferma, Annulla, a mani
libere e la chat Aiuto stanno in test_assistente_azioni.py. Il ponte è finto, con lo stesso rinvio di script.google.com
e gli stessi controlli sulla conversazione."""
import functools, http.server, json, pathlib, re, socket, sys, threading, uuid
from urllib.parse import urlparse, parse_qs
from playwright.sync_api import sync_playwright

ROOT = pathlib.Path(__file__).resolve().parent.parent
SHOTS = ROOT / "test" / "screenshot"; SHOTS.mkdir(exist_ok=True)
fails, errors = [], []
def check(c, m):
    print(("OK   " if c else "FAIL ") + m)
    if not c: fails.append(m)
T = lambda s: " ".join(re.sub(r"[  ]", " ", s).split())

# ---------- il ponte finto ----------
STATE = {"calls": [], "copione": [], "assistente": True, "rimaste": 100, "risposte": {}}
def coerente(msg):   # come messaggiOk_ del ponte, più: ogni risultato risponde a uno strumento chiesto subito prima
    if not msg or msg[0]["role"] != "user": return False
    for i, m in enumerate(msg):
        if m["role"] not in ("user", "assistant") or (i and m["role"] == msg[i - 1]["role"]): return False
        if isinstance(m["content"], list):
            ids = {b["id"] for b in msg[i - 1]["content"] if isinstance(msg[i - 1]["content"], list) and b["type"] == "tool_use"} if i else set()
            for b in m["content"]:
                if b["type"] in ("thinking", "redacted_thinking"):   # il ragionamento di Claude: solo suo, com'era (con la firma)
                    if m["role"] != "assistant" or not (b.get("signature") or b.get("data")): return False
                    continue
                if b["type"] not in ("text", "tool_use", "tool_result"): return False
                if b["type"] == "tool_result" and b["tool_use_id"] not in ids: return False
    return True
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
            r = {"ok": True, "bar": "Bar di prova", "tetto": 200, "usate": 0, "rimaste": 200, "versione": 8 if STATE["assistente"] else 7, "lettura": True,
                 "servizio": {"stato": "attivo", "fase": "libero"}, "avvisi": [], "contatto": "Lorenzo · 333 1234567"}
            if STATE["assistente"]: r.update(assistente=True, assistenteTetto=100, assistenteRimaste=STATE["rimaste"])
        self.out(200, json.dumps(r).encode())
    def do_POST(self):
        if urlparse(self.path).path != "/macros/s/PROVA/exec": return self.out(404)
        body = json.loads(self.rfile.read(int(self.headers.get("Content-Length", 0))) or b"{}")
        STATE["calls"].append({"post": body})
        if body.get("cosa") != "assistente": r = {"ok": False, "errore": "foto"}
        elif not coerente(body.get("messaggi") or []): r = {"ok": False, "errore": "richiesta"}
        elif not STATE["copione"]: r = {"ok": True, "contenuto": [{"type": "text", "text": "(nessuna risposta preparata)"}], "fine": "end_turn"}
        else:
            x = STATE["copione"].pop(0); r = x(body) if callable(x) else x
            if r.get("ok") and body.get("domanda"): STATE["rimaste"] -= 1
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
SEED["impostazioni"] = {"generale": {"nome": "Bar di prova", "registrato": 1}, "claude": {"url": PONTE, "codice": "BF-7KQ3-M9XT"}}
INIT = "if (!localStorage.getItem('barista-flow-v1')) localStorage.setItem('barista-flow-v1', %s);" % json.dumps(json.dumps(SEED))
AGOSTO = sorted((d["numero"] for d in SEED["documenti"].values() if d["tipo"] == "fattura" and d["data"].startswith("2026-08")))

def testo(t): return {"type": "text", "text": t}
def usa(_strumento, **inp): return {"type": "tool_use", "id": "toolu_" + uuid.uuid4().hex[:10], "name": _strumento, "input": inp}
def risposta(*blocchi): return {"ok": True, "contenuto": list(blocchi), "fine": "tool_use" if any(b["type"] == "tool_use" for b in blocchi) else "end_turn"}
def posts(): return [c["post"] for c in STATE["calls"] if "post" in c]
def risultati(body): return [json.loads(b["content"]) for b in body["messaggi"][-1]["content"] if b["type"] == "tool_result"]

# la dettatura del browser, finta: si comanda dal test (parla, fine, errore) e ricorda le istanze
MIC_FINTO = """window.__mic = {istanze: []};
window.webkitSpeechRecognition = window.SpeechRecognition = class {
  constructor() { window.__mic.istanze.push(this); }
  start() { this.avviato = true; setTimeout(() => this.onstart && this.onstart(), 5); }
  stop() { this.fermato = true; setTimeout(() => this.onend && this.onend(), 5); }
  abort() { this.onerror && this.onerror({error: 'aborted'}); this.onend && this.onend(); }
};
window.__mic.parla = (t, fin) => { const r = window.__mic.istanze.at(-1), res = [[{transcript: t}]]; res[0].isFinal = fin; r.onresult && r.onresult({results: res}); };
window.__mic.fine = () => { const r = window.__mic.istanze.at(-1); r.onend && r.onend(); };
window.__mic.errore = e => { const r = window.__mic.istanze.at(-1); r.onerror && r.onerror({error: e}); r.onend && r.onend(); };
Object.defineProperty(window, 'speechSynthesis', {configurable: true, value: undefined});"""
MIC_NIENTE = "window.webkitSpeechRecognition = undefined; window.SpeechRecognition = undefined;"
def newpage(br, w=390, h=844, touch=True, mic=MIC_FINTO):
    ctx = br.new_context(viewport={"width": w, "height": h}, device_scale_factor=2, timezone_id="Europe/Rome", locale="it-IT", has_touch=touch)
    pg = ctx.new_page(); pg.clock.set_fixed_time("2026-11-24T10:00:00+01:00")
    pg.add_init_script(INIT); pg.add_init_script(mic)
    pg.on("pageerror", lambda e: errors.append(f"pageerror: {e}"))
    pg.on("console", lambda m: errors.append(f"console.{m.type}: {m.text}") if m.type in ("error", "warning") and "favicon" not in m.text else None)
    return ctx, pg
top = lambda pg: pg.locator(".sheet-wrap").last
def titolo(pg): return T(top(pg).locator(".sh-head h2").inner_text()) if pg.locator(".sheet-wrap").count() else ""
chat = lambda pg: pg.locator(".sheet-wrap", has=pg.locator("#ass-q"))
def chiedi(pg, t, *copione, attesa=True):
    STATE["copione"] = list(copione); n = len(posts())
    q = pg.locator("#ass-q"); q.fill(t); q.press("Enter")
    if attesa: pg.wait_for_function("!document.querySelector('.ass-busy')", timeout=15000)
    pg.wait_for_timeout(300)
    return posts()[n:]
def chiudi_moduli(pg):   # chiude quello che sta sopra la chat (moduli, dettagli, lente); ai moduli toccati «esci senza salvare»
    for _ in range(6):
        if titolo(pg) == "Assistente" or not pg.locator(".sheet-wrap").count(): return
        pg.keyboard.press("Escape"); pg.wait_for_timeout(250)
        ok = pg.locator('.sheet-wrap [data-act=ask][data-v="1"]')
        if ok.count(): ok.last.click(); pg.wait_for_timeout(250)
def ultima(pg): return T(chat(pg).locator(".ass-ai").last.inner_text())

with sync_playwright() as p:
    br = p.chromium.launch(executable_path="/usr/bin/google-chrome", headless=True, args=["--no-sandbox"])

    # 1. dove si apre
    ctx, pg = newpage(br)
    pg.goto(URL); pg.wait_for_selector("#v-oggi"); pg.wait_for_selector("#assBtn:not([hidden])", timeout=10000)
    check(pg.locator("#assBtn").is_visible() and pg.locator("#assBtn").get_attribute("aria-label") == "Assistente", "in alto c'è l'assistente")
    pg.locator(".fab").click(); pg.wait_for_timeout(300)
    check(T(top(pg).locator(".qa").first.inner_text()).startswith("Assistente"), "nel + l'assistente è il primo")
    pg.keyboard.press("Escape"); pg.wait_for_timeout(300)
    pg.goto(URL + "#impostazioni"); pg.wait_for_selector("#v-impostazioni")
    check(T(pg.locator(".setaiuto .row").first.inner_text()).startswith("Chiedi all’assistente"), "in Aiuto il primo è «Chiedi all’assistente»")
    pg.locator(".setaiuto .row", has_text="Chiedi all").click(); pg.wait_for_timeout(400)
    check(titolo(pg) == "Assistente" and pg.evaluate("document.activeElement.id") == "ass-q" and chat(pg).locator(".ass-sugg .dchip").count() == 5, "la chat si apre con i suggerimenti, pronta a scrivere")
    pg.screenshot(path=str(SHOTS / "assistente_vuoto.png"))

    # 2. una produzione: «1,5 kg di biscotti» diventano 94 pezzi; il riepilogo da confermare, e il modulo compilato a richiesta
    c = chiedi(pg, "Registrami una produzione di 1,5 kg di biscotti",
               risposta(usa("registra_produzione", scheda="biscotti", quantita=1.5, unita="kg")),
               lambda b: risposta(testo("Registro 94 pezzi di Biscotti al burro. Confermi?")))
    b0, b1 = c[0], c[1]
    check(len(c) == 2 and b0["cosa"] == "assistente" and b0["codice"] == "BF-7KQ3-M9XT" and b0["domanda"] is True and b1["domanda"] is False, "due giri: solo il primo conta come domanda")
    nomi = [s["name"] for s in b0["strumenti"]]
    check(nomi[:8] == ["cerca", "giacenze", "scadenze", "prezzi", "scheda", "fatture_da_importare", "documento", "registro_haccp"] and nomi[8] == "prima_nota" and "registra_produzione" in nomi and "importa_fattura" in nomi and "registra_incasso" in nomi and all(s["input_schema"]["type"] == "object" for s in b0["strumenti"]), f"gli strumenti dell'app: {nomi}")
    check("Oggi è martedì 24 novembre 2026 (2026-11-24)" in b0["sistema"] and "Il bar si chiama Bar di prova" in b0["sistema"] and "Guida dell'app" in b0["sistema"] and "Registrare una produzione" in b0["sistema"], "le istruzioni: oggi, il bar e la guida dell'app")
    check(b0["messaggi"] == [{"role": "user", "content": "Registrami una produzione di 1,5 kg di biscotti"}], "la domanda come l'ha scritta")
    r = risultati(b1)[0]
    check(r.get("pronto") is True and r["riepilogo"].startswith("Nuova produzione: Biscotti al burro · 94 pz, prodotti oggi"), f"a Claude: il riepilogo pronto, 1,5 kg con il pezzo da 16 g sono 94 pezzi ({r})")
    pg.wait_for_timeout(300)
    carta = chat(pg).locator(".ass-prop").last
    check(titolo(pg) == "Assistente" and "94 pezzi" in ultima(pg) and "Nuova produzione: Biscotti al burro" in T(carta.inner_text()) and carta.locator("[data-act=ass-conferma]").count() == 1, "nella chat la risposta e il riepilogo con «Conferma»: nessun modulo si apre da solo")
    carta.locator("[data-act=ass-prop-modulo]").click(); pg.wait_for_timeout(400)
    check(titolo(pg) == "Nuova produzione" and top(pg).locator("[data-k=ricettaId]").input_value() == "r-biscotti" and top(pg).locator("[data-k=qta]").input_value() == "94", f"«Apri il modulo»: il modulo compilato ({titolo(pg)})")
    pg.screenshot(path=str(SHOTS / "assistente_modulo.png"))
    chiudi_moduli(pg)
    check("Aperto nel modulo" in T(carta.inner_text()) and carta.locator("[data-act=ass-conferma]").count() == 0, "aperto nel modulo: il riepilogo non si conferma più (si salva dal modulo)")

    # 3. le fatture di agosto: lo strumento gira nell'app, le righe vere sotto la risposta
    c = chiedi(pg, "Quali fatture ho ricevuto ad agosto?",
               risposta(usa("cerca", cosa="documenti", tipo_documento="fattura", dal="2026-08-01", al="2026-08-31")),
               lambda b: risposta(testo(f"Ad agosto hai ricevuto **{risultati(b)[0]['totale']} fatture**.")))
    r = risultati(c[1])[0]
    numeri = sorted(re.search(r"n\. (\d+)", e["documento"]).group(1) for e in r["elementi"])
    check(r["totale"] == len(AGOSTO) and numeri == AGOSTO and all(e["fornitore"] and e["totale_senza_iva"] > 0 for e in r["elementi"]) and r["totale_senza_iva"] > 0, f"a Claude: le fatture di agosto dai dati dell'app ({numeri}, {r['totale_senza_iva']} €)")
    check(c[1]["messaggi"][0]["content"] == "Registrami una produzione di 1,5 kg di biscotti" and len(c[1]["messaggi"]) == 7, "la conversazione continua: c'è anche la domanda di prima")
    a = chat(pg).locator(".ass-ai").last
    check(f"Ad agosto hai ricevuto {len(AGOSTO)} fatture." in T(a.inner_text()) and a.locator("p > b").count() == 1 and a.locator(".row.az").count() == len(AGOSTO), "la risposta, con il grassetto, e sotto le fatture vere")
    a.locator(".row.az").first.locator(".row-main").click(); pg.wait_for_timeout(400)
    check(titolo(pg).startswith("Fattura n."), f"una riga si tocca e apre il documento ({titolo(pg)})")
    chiudi_moduli(pg)
    pg.screenshot(path=str(SHOTS / "assistente_fatture.png"))

    # 4. tanti risultati: le prime 6 e «Vedi tutti» nella lente con gli stessi filtri
    c = chiedi(pg, "Tutti i documenti", risposta(usa("cerca", cosa="documenti")), risposta(testo("Ecco i documenti.")))
    tot = risultati(c[1])[0]["totale"]
    a = chat(pg).locator(".ass-ai").last
    check(a.locator(".row.az").count() == 6 and f"Vedi tutti i {tot} nella ricerca" in T(a.inner_text()), f"6 righe e «Vedi tutti i {tot}»")
    a.locator(".ass-tutti").click(); pg.wait_for_timeout(400)
    check(titolo(pg) == "Cerca" and pg.locator(".sheet .sres .row.az").count() == tot, f"nella lente tutti i {tot} documenti")
    chiudi_moduli(pg)

    # 5. altri strumenti: lotti di un periodo, giacenze, scadenze, prezzi, scheda
    c = chiedi(pg, "Che lotti ho fatto dal 20 al 23 novembre?", risposta(usa("cerca", cosa="lotti_prodotti", dal="2026-11-20", al="2026-11-23")), risposta(testo("Due lotti.")))
    r = risultati(c[1])[0]
    check(r["totale"] == 2 and sorted(e["lotto"] for e in r["elementi"]) == ["BIS-211126-1", "CRE-231126-1"] and all(e["scadenza"] and e["unita"] for e in r["elementi"]), f"lotti dal 20 al 23: {[e['lotto'] for e in r['elementi']]}")
    c = chiedi(pg, "Quanta farina ho?", risposta(usa("giacenze", testo="farina")), risposta(testo("Ne hai.")))
    r = risultati(c[1])[0]
    check(r["totale"] == 1 and r["elementi"][0]["nome"] == "Farina 00" and r["elementi"][0]["unita"] == "kg" and r["elementi"][0]["giacenza"] > 0 and chat(pg).locator(".ass-ai").last.locator(".row.az", has_text="Farina 00").count() == 1, f"giacenza della farina: {r['elementi'][0]}")
    c = chiedi(pg, "Cosa scade nei prossimi 3 giorni?", risposta(usa("scadenze", entro_giorni=3)), risposta(testo("Ecco.")))
    r = risultati(c[1])[0]
    check(r["entro"] == "2026-11-27" and all(x["giorni"] >= 0 and x["giorni"] <= 3 for x in r["in_scadenza"]) and all(x["giorni"] < 0 for x in r["scaduti"]) and (r["in_scadenza"] or r["scaduti"]), f"scadenze: {len(r['in_scadenza'])} in scadenza, {len(r['scaduti'])} scaduti")
    c = chiedi(pg, "Quanto pago il burro?", risposta(usa("prezzi", articolo="burro")), risposta(testo("Ecco i prezzi.")))
    r = risultati(c[1])[0]
    check(r["articolo"] == "Burro" and r["prezzo_per"] == "kg" and r["acquisti"] >= 2 and r["ultimo"] == r["elementi"][0]["prezzo"] and r["elementi"][0]["data"] >= r["elementi"][-1]["data"]
          and chat(pg).locator(".ass-ai").last.locator("[data-act=open-prezzi]").count() == 1, f"prezzi del burro: {r['acquisti']} acquisti, ultimo {r['ultimo']}")
    c = chiedi(pg, "Cosa c'è nella crema?", risposta(usa("scheda", nome="crema")), risposta(testo("Latte, uova, zucchero…")))
    r = risultati(c[1])[0]
    check(r["nome"] == "Crema pasticcera" and r["semilavorato"] and r["ingredienti"] and "Latte" in r["allergeni"] and "Uova" in r["allergeni"], f"«crema» è la Crema pasticcera, non le tartellette: {r['nome']}, {r['allergeni']}")

    # 6. nomi sconosciuti o ambigui: niente riepilogo, Claude riceve i nomi possibili
    c = chiedi(pg, "Produzione di 10 cornetti", risposta(usa("registra_produzione", scheda="cornetti", quantita=10)), risposta(testo("Non c'è una scheda dei cornetti.")))
    r = risultati(c[1])[0]
    check("errore" in r and chat(pg).locator(".ass-ai").last.locator(".ass-prop").count() == 0, f"scheda che non c'è: errore, nessun riepilogo ({r})")
    c = chiedi(pg, "Burro", risposta(usa("registra_scarico", cosa="b", quantita=1)), risposta(testo("Quale?")))
    r = risultati(c[1])[0]
    check("errore" in r and r.get("candidati"), f"nome troppo vago: i nomi possibili ({r.get('errore')})")
    c = chiedi(pg, "Produzione di biscotti", risposta(usa("registra_produzione", scheda="biscotti", quantita=0)), risposta(testo("Quanti?")))
    check("quantità" in risultati(c[1])[0]["errore"], "quantità mancante: Claude la chiede")

    # 7. un acquisto con due righe e il fornitore; uno scarico; un articolo nuovo con la confezione
    c = chiedi(pg, "DDT della latteria: 10 litri di latte e 2 kg di burro, 18 euro il burro",
               risposta(usa("registra_acquisto", fornitore="latteria", tipo="ddt", numero="460", righe=[{"articolo": "latte", "quantita": 10, "unita": "l"}, {"articolo": "burro", "quantita": 2, "unita": "kg", "importo": 18}])),
               risposta(testo("Il DDT è pronto da confermare.")))
    r = risultati(c[1])[0]; k = T(chat(pg).locator(".ass-prop").last.inner_text())
    check(r.get("pronto") is True and "Acquisto: DDT n. 460 del 24/11/2026 · Latteria Val Verde" in k and "Latte intero fresco: 10 l" in k and "Burro: 2 kg, 18,00 €" in k and "Totale senza IVA: 18,00 €" in k,
          f"l'acquisto: fornitore, numero e le due righe ({k[:200]})")
    c = chiedi(pg, "Butta 2 confezioni di farina", risposta(usa("registra_acquisto", fornitore="molino", righe=[{"articolo": "farina", "quantita": 2, "unita": "pz"}])), risposta(testo("Ok.")))
    r = risultati(c[1])[0]
    check("errore" in r and "si compra in kg o g" in json.dumps(r, ensure_ascii=False), f"in pezzi un articolo senza confezione: lo dice ({r.get('righe')})")
    c = chiedi(pg, "Ho buttato 0,5 kg di burro scaduto", risposta(usa("registra_scarico", cosa="burro", quantita=0.5, unita="kg", motivo="scarto")), risposta(testo("Scarico pronto.")))
    check("Scarico: Burro" in T(chat(pg).locator(".ass-prop").last.inner_text()) and "Scartato: 500 g" in T(chat(pg).locator(".ass-prop").last.inner_text()), "lo scarico: quantità e motivo")
    c = chiedi(pg, "Crea l'articolo pistacchi da 1 kg", risposta(usa("nuovo_articolo", nome="pistacchi", confezione_quantita=1, confezione_unita="kg")), risposta(testo("Articolo pronto.")))
    k = T(chat(pg).locator(".ass-prop").last.inner_text())
    check("Articolo nuovo: Pistacchi" in k and "Una confezione: 1 kg" in k, "l'articolo nuovo con nome e confezione")
    c = chiedi(pg, "Crea l'articolo burro", risposta(usa("nuovo_articolo", nome="Burro")), risposta(testo("C'è già.")))
    check("c’è già" in risultati(c[1])[0]["errore"], "un articolo che c'è già non si ricrea")

    # 8. errori: tetto, ponte vecchio, «Riprova» che rifà la domanda e la conversazione resta giusta
    n_vista = chat(pg).locator(".ass-tu").count()
    chiedi(pg, "E il latte?", {"ok": False, "errore": "tetto", "tetto": 100})
    check("richieste all’assistente di questo mese sono finite (100)" in ultima(pg) and chat(pg).locator("[data-act=ass-riprova]").count() == 1, "tetto del mese: lo dice, con «Riprova»")
    STATE["copione"] = [risposta(usa("giacenze", testo="latte")), risposta(testo("Hai del latte."))]; n = len(posts())
    chat(pg).locator("[data-act=ass-riprova]").click(); pg.wait_for_function("!document.querySelector('.ass-busy')", timeout=15000); pg.wait_for_timeout(300)
    c = posts()[n:]
    check(len(c) == 2 and c[0]["messaggi"][-1] == {"role": "user", "content": "E il latte?"} and chat(pg).locator(".ass-tu").count() == n_vista + 1 and "Hai del latte." in ultima(pg), "«Riprova»: la domanda una volta sola, e la risposta")
    chiedi(pg, "Ciao", {"ok": False, "errore": "foto"})
    check("Il servizio va aggiornato" in ultima(pg), "ponte vecchio: va aggiornato")

    # 9. troppi giri: la domanda finisce, la conversazione resta valida per la prossima
    giro = lambda b: risposta(usa("giacenze", testo="zucchero"))
    c = chiedi(pg, "Fammi un giro lungo", *[giro] * 8)
    check(len(c) == 8 and titolo(pg) == "Assistente", "all'ottavo giro di strumenti l'app si ferma")
    c = chiedi(pg, "E adesso?", risposta(testo("Eccomi.")))
    last = c[0]["messaggi"][-1]
    check(c[0]["domanda"] is True and last["role"] == "user" and last["content"][-1] == {"type": "text", "text": "E adesso?"} and last["content"][0]["type"] == "tool_result" and "Eccomi." in ultima(pg), "la domanda dopo si aggiunge ai risultati rimasti: niente errori")

    # 9b. il ragionamento di Claude (ponte 15, impegno medio): torna al ponte com'era con il risultato dello strumento,
    #     non si vede nella chat, e finita la risposta non si rimanda più
    PENSA = {"type": "thinking", "thinking": "", "signature": "EqQBCkgIBxABGAIiQFirmaDiProva0123"}
    NASCOSTO = {"type": "redacted_thinking", "data": "EmwKAhgBEgy3vaCifrato0123"}
    c = chiedi(pg, "Quanta farina mi resta?", risposta(PENSA, NASCOSTO, testo("Guardo le giacenze."), usa("giacenze", testo="farina")), risposta(testo("Ne hai 12 kg.")))
    giro2 = c[1]["messaggi"] if len(c) == 2 else []
    check(len(c) == 2 and giro2[-2]["role"] == "assistant" and giro2[-2]["content"][:2] == [PENSA, NASCOSTO] and giro2[-2]["content"][3]["type"] == "tool_use",
          "il ragionamento di Claude torna al ponte com’era, con il risultato dello strumento: il piano passa al giro dopo")
    risposta_vista = T(chat(pg).locator(".ass-ai").last.inner_text())
    check("Guardo le giacenze." in risposta_vista and "Ne hai 12 kg." in risposta_vista and "EqQB" not in chat(pg).inner_text(), "nella chat il ragionamento non si vede")
    c = chiedi(pg, "E di zucchero?", risposta(testo("Ne hai 5 kg.")))
    check(c and not any(b.get("type") in ("thinking", "redacted_thinking") for m in c[0]["messaggi"] if isinstance(m["content"], list) for b in m["content"])
          and any(m["role"] == "assistant" and isinstance(m["content"], list) and any(b.get("text") == "Guardo le giacenze." for b in m["content"]) for m in c[0]["messaggi"]),
          "finita la risposta il ragionamento si toglie: alla domanda dopo va la conversazione senza")

    # 10. Maiuscolo+Invio va a capo; «Nuova conversazione» ricomincia
    q = pg.locator("#ass-q"); q.fill("prima riga"); q.press("Shift+Enter"); q.type("seconda")
    check(q.input_value() == "prima riga\nseconda" and pg.locator(".ass-busy").count() == 0, "Maiuscolo+Invio va a capo, non manda")
    q.fill("")
    pg.screenshot(path=str(SHOTS / "assistente_chat.png"))
    chat(pg).locator("[data-act=ass-nuova]").click(); pg.wait_for_timeout(300)
    check(chat(pg).locator(".ass-sugg").count() == 1 and chat(pg).locator(".ass-tu").count() == 0, "«Nuova conversazione»: si ricomincia")
    c = chiedi(pg, "Ciao", risposta(testo("Ciao!")))
    check(c[0]["messaggi"] == [{"role": "user", "content": "Ciao"}], "e al ponte va solo la domanda nuova")
    STATE["copione"] = [risposta(testo("Un suggerimento."))]
    chat(pg).locator("[data-act=ass-nuova]").click(); pg.wait_for_timeout(200)
    chat(pg).locator(".ass-sugg .dchip").nth(3).click(); pg.wait_for_function("!document.querySelector('.ass-busy')", timeout=15000); pg.wait_for_timeout(200)
    check(T(chat(pg).locator(".ass-tu").last.inner_text()) == "Cosa scade questa settimana?", "un suggerimento si manda con un tocco")

    # 11. il microfono, su un telefono che non legge ad alta voce: detta nel campo, si rilegge e si manda con ↑; un tocco ferma
    m, q = pg.locator("[data-act=ass-mic]"), pg.locator("#ass-q")
    check(m.is_visible() and m.get_attribute("aria-label") == "Detta" and m.bounding_box()["x"] < pg.locator("[data-act=ass-invia]").bounding_box()["x"], "accanto al campo c'è il microfono, prima di ↑")
    q.fill(""); m.click(); pg.wait_for_timeout(60)
    check(m.get_attribute("aria-pressed") == "true" and "on" in m.get_attribute("class") and q.get_attribute("placeholder") == "Ti ascolto…" and pg.evaluate("window.__mic.istanze.at(-1).lang") == "it-IT", "toccato: ascolta, in italiano")
    pg.screenshot(path=str(SHOTS / "assistente_microfono.png"))
    pg.evaluate("window.__mic.parla('registra una', false)")
    check(q.input_value() == "registra una", "mentre parli il testo compare nel campo")
    n = len(posts())
    pg.evaluate("window.__mic.parla('registra una produzione di biscotti', true)"); pg.evaluate("window.__mic.fine()"); pg.wait_for_timeout(60)
    check(q.input_value() == "registra una produzione di biscotti" and m.get_attribute("aria-pressed") == "false" and q.get_attribute("placeholder") == "Chiedi, scrivi o parla…" and len(posts()) == n, "finito: il testo resta nel campo da rileggere, non parte da solo")
    m.click(); pg.wait_for_timeout(30); pg.evaluate("window.__mic.parla('da 2 kg', true)"); pg.evaluate("window.__mic.fine()"); pg.wait_for_timeout(30)
    check(q.input_value() == "registra una produzione di biscotti da 2 kg", "una seconda dettatura si aggiunge al testo")
    m.click(); pg.wait_for_timeout(30); m.click(); pg.wait_for_timeout(60)
    check(pg.evaluate("window.__mic.istanze.at(-1).fermato") is True and m.get_attribute("aria-pressed") == "false", "un altro tocco ferma la dettatura")
    pg.evaluate("document.getElementById('toast').replaceChildren()")
    m.click(); pg.wait_for_timeout(30); pg.evaluate("window.__mic.errore('not-allowed')"); pg.wait_for_timeout(100)
    check("permesso del microfono" in pg.locator("#toast").inner_text() and m.get_attribute("aria-pressed") == "false", "permesso negato: dice dove accenderlo")
    q.fill(""); STATE["copione"] = [risposta(testo("Ricevuto."))]; n = len(posts())
    m.click(); pg.wait_for_timeout(30); pg.evaluate("window.__mic.parla('quanta farina ho', true)")
    pg.locator("[data-act=ass-invia]").click(); pg.wait_for_function("!document.querySelector('.ass-busy')", timeout=15000); pg.wait_for_timeout(100)
    check(pg.evaluate("window.__mic.istanze.at(-1).fermato") is True, "↑ ferma la dettatura")
    check(T(chat(pg).locator(".ass-tu").last.inner_text()) == "quanta farina ho" and m.get_attribute("aria-pressed") == "false" and q.input_value() == "", "↑ mentre detta: si ferma e manda quello che ha sentito")
    pg.keyboard.press("Escape"); pg.wait_for_timeout(300)
    ctx.close()

    # 12. senza la dettatura del browser: il microfono apre la tastiera e dice dov'è il suo microfono
    ctx, pg = newpage(br, mic=MIC_NIENTE)
    pg.goto(URL); pg.wait_for_selector("#assBtn:not([hidden])", timeout=10000)
    pg.locator("#assBtn").click(); pg.wait_for_timeout(300); pg.locator("#ass-q").blur()
    pg.locator("[data-act=ass-mic]").click(); pg.wait_for_timeout(200)
    check(pg.evaluate("document.activeElement.id") == "ass-q" and "microfono della tastiera" in pg.locator("#toast").inner_text(), "senza dettatura del browser: si apre la tastiera, con dove trovare il suo microfono")
    ctx.close()

    # 13. iPad: il pulsante in alto accanto alla ricerca
    ctx, pg = newpage(br, 1180, 820, touch=True)
    pg.goto(URL); pg.wait_for_selector("#assBtn:not([hidden])", timeout=10000)
    check(pg.locator("#assBtn").is_visible() and pg.locator(".searchbox").is_visible(), "sull'iPad il pulsante sta accanto alla ricerca")
    pg.locator("#assBtn").click(); pg.wait_for_timeout(400)
    pg.screenshot(path=str(SHOTS / "assistente_ipad.png"))
    ctx.close()

    # 14. ponte vecchio (versione 7): l'assistente non compare
    STATE["assistente"] = False
    ctx, pg = newpage(br)
    pg.goto(URL); pg.wait_for_selector("#v-oggi"); pg.wait_for_timeout(1500)
    pg.goto(URL + "#impostazioni"); pg.wait_for_selector("#v-impostazioni"); pg.wait_for_timeout(300)
    check(pg.locator("#assBtn").is_hidden() and pg.locator(".setaiuto .row", has_text="Chiama").count() == 1 and pg.locator(".setaiuto .row", has_text="Chiedi").count() == 0, "con il ponte vecchio l'assistente non c'è (resta «Chiama l'assistenza»)")
    ctx.close()
    br.close()

print("\n" + ("Nessun errore in console" if not errors else "ERRORI:\n" + "\n".join(errors[:10])))
print(f"{len(fails)} controlli falliti")
sys.exit(1 if fails or errors else 0)
