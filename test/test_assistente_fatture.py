"""Le fatture arrivate dalla posta e l'assistente. All'avvio la posta porta tre fatture: l'app le scarica e Claude le
controlla in sottofondo, senza aprirle (Oggi: «2 sono pronte con le proposte di Claude»). L'assistente le vede
(fatture_da_importare: cosa entrerebbe in magazzino, o perché una va aperta), le mostra da toccare, le importa
(importa_fattura: un riepilogo per fattura, una «Conferma» per tutte; le mail escono dalla coda), «annulla» le riporta
fra quelle da importare; quella con una riga che nessuno sa abbinare non si importa da qui e si apre; dei documenti
dice quando sono entrati nell'app (cerca con registrati_dal). Ponte e script della posta sono finti."""
import base64, datetime, functools, http.server, json, pathlib, re, socket, sys, threading, uuid
from urllib.parse import urlparse, parse_qs
from xml.sax.saxutils import escape
from playwright.sync_api import sync_playwright
sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))
from archivio import archivio

ROOT = pathlib.Path(__file__).resolve().parent.parent
SHOTS = ROOT / "test" / "screenshot" / "assistente_fatture"; SHOTS.mkdir(parents=True, exist_ok=True)
fails, errors = [], []
def check(c, m):
    print(("OK   " if c else "FAIL ") + m)
    if not c: fails.append(m)
T = lambda s: " ".join(re.sub(r"[  ]", " ", s or "").split())
NOW = int(datetime.datetime(2026, 12, 1, 9, 0, tzinfo=datetime.timezone.utc).timestamp() * 1000)   # le 10 in Italia, come l'orologio della pagina
BAR_PIVA = "01234567890"

# ---------- le fatture nella posta ----------
def fattura(numero, data, nome, piva, righe):
    linee = []
    for i, r in enumerate(righe, 1):
        x = [f"<NumeroLinea>{i}</NumeroLinea>", f"<Descrizione>{escape(r['descr'])}</Descrizione>"]
        if r.get("qta") is not None: x.append(f"<Quantita>{r['qta']:.2f}</Quantita><UnitaMisura>{r['um']}</UnitaMisura>")
        x.append(f"<PrezzoUnitario>{r['prezzo']:.6f}</PrezzoUnitario><PrezzoTotale>{r['totale']:.2f}</PrezzoTotale><AliquotaIVA>4.00</AliquotaIVA>")
        linee.append("<DettaglioLinee>" + "".join(x) + "</DettaglioLinee>")
    tot = sum(r["totale"] for r in righe)
    return f"""<?xml version="1.0" encoding="UTF-8"?>
<p:FatturaElettronica versione="FPR12" xmlns:p="http://ivaservizi.agenziaentrate.gov.it/docs/xsd/fatture/v1.2">
<FatturaElettronicaHeader><CedentePrestatore><DatiAnagrafici><IdFiscaleIVA><IdPaese>IT</IdPaese><IdCodice>{piva}</IdCodice></IdFiscaleIVA><Anagrafica><Denominazione>{escape(nome)}</Denominazione></Anagrafica><RegimeFiscale>RF01</RegimeFiscale></DatiAnagrafici></CedentePrestatore>
<CessionarioCommittente><DatiAnagrafici><IdFiscaleIVA><IdPaese>IT</IdPaese><IdCodice>{BAR_PIVA}</IdCodice></IdFiscaleIVA><Anagrafica><Denominazione>Bar di prova</Denominazione></Anagrafica></DatiAnagrafici></CessionarioCommittente></FatturaElettronicaHeader>
<FatturaElettronicaBody><DatiGenerali><DatiGeneraliDocumento><TipoDocumento>TD01</TipoDocumento><Divisa>EUR</Divisa><Data>{data}</Data><Numero>{numero}</Numero><ImportoTotaleDocumento>{tot * 1.04:.2f}</ImportoTotaleDocumento></DatiGeneraliDocumento></DatiGenerali>
<DatiBeniServizi>{''.join(linee)}<DatiRiepilogo><AliquotaIVA>4.00</AliquotaIVA><ImponibileImporto>{tot:.2f}</ImponibileImporto><Imposta>{tot * .04:.2f}</Imposta></DatiRiepilogo></DatiBeniServizi></FatturaElettronicaBody>
</p:FatturaElettronica>""".encode("utf-8")
TRASPORTO = {"descr": "CONTRIBUTO TRASPORTO", "qta": None, "prezzo": 4, "totale": 4}
BURRO = {"descr": "BURRO PANETTO 1KG", "qta": 5, "um": "PZ", "prezzo": 9.2, "totale": 46}
MAIL = [
    {"id": "m1", "t": NOW - 50 * 60e3, "da": "Molino Nuovo <fatture@molino.example>", "ogg": "Fattura A-1", "att": [("IT55555555555_00001.xml", fattura("A-1", "2026-11-28", "Molino Nuovo S.r.l.", "55555555555", [
        {"descr": "FARINA DI GRANO TENERO TIPO 00 SACCO 25KG", "qta": 2, "um": "PZ", "prezzo": 22.5, "totale": 45}, {"descr": "FARINA MANITOBA W350 SACCO 10KG", "qta": 1, "um": "PZ", "prezzo": 14.9, "totale": 14.9}, TRASPORTO]))]},
    {"id": "m2", "t": NOW - 40 * 60e3, "da": "Caseificio <amministrazione@caseificio.example>", "ogg": "Fattura C-12", "att": [("IT44444444444_00001.xml", fattura("C-12", "2026-11-30", "Caseificio Esempio S.r.l.", "44444444444", [
        {"descr": "MOZZARELLA FIOR DI LATTE 1KG", "qta": 4, "um": "PZ", "prezzo": 7.5, "totale": 30}, TRASPORTO]))]},
    {"id": "m3", "t": NOW - 30 * 60e3, "da": "Burrificio <info@burrificio.example>", "ogg": "Fattura B-5", "att": [("IT88888888888_00001.xml", fattura("B-5", "2026-11-26", "Burrificio Esempio", "88888888888", [
        BURRO, {"descr": "PRODOTTO MISTERIOSO", "qta": 1, "um": "NR", "prezzo": 12, "totale": 12}]))]},
]
KEY = "chiave-di-prova-123"
STATE = {"calls": [], "copione": [], "risposte": {}, "posta": []}

def proposte(body):   # Claude finto sulle fatture: abbina per parole; la riga misteriosa no
    out = []
    for r in body.get("righe", []):
        d = r["descr"]
        if "TIPO 00" in d: out.append({"i": r["i"], "tipo": "articolo", "articolo": "a-farina", "nuovo": None, "fattore": 25, "lotto": "", "scadenza": "", "nota": "", "sicuro": True})
        elif "MANITOBA" in d: out.append({"i": r["i"], "tipo": "nuovo", "articolo": "", "nuovo": {"nome": "Farina Manitoba W350", "categoria": "materia", "unita": "kg", "confQta": 10, "confUnita": "kg", "conservazione": "ambiente", "allergeni": ["glutine"]},
                                          "fattore": 10, "lotto": "MB2611", "scadenza": "2027-06-30", "nota": "", "sicuro": False})
        elif "MOZZARELLA" in d: out.append({"i": r["i"], "tipo": "nuovo", "articolo": "", "nuovo": {"nome": "Mozzarella fior di latte", "categoria": "materia", "unita": "kg", "confQta": 1, "confUnita": "kg", "conservazione": "frigo", "allergeni": ["latte"]},
                                            "fattore": 1, "lotto": "MZ123", "scadenza": "2026-12-10", "nota": "", "sicuro": True})
        elif "BURRO" in d: out.append({"i": r["i"], "tipo": "articolo", "articolo": "a-burro", "nuovo": None, "fattore": 1, "lotto": "", "scadenza": "", "nota": "", "sicuro": True})
    return {"ok": True, "documento": {"merce": True, "nota": ""}, "righe": out}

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
            r = {"ok": True, "bar": "Bar di prova", "tetto": 200, "usate": 0, "rimaste": 200, "versione": 11, "lettura": True, "servizio": {"stato": "attivo", "fase": "libero"}, "avvisi": [], "contatto": "",
                 "assistente": True, "assistenteTetto": 100, "assistenteRimaste": 90, "aiuto": False, "fatture": True}
        self.out(200, json.dumps(r).encode())
    def do_POST(self):
        if urlparse(self.path).path != "/macros/s/PROVA/exec": return self.out(404)
        body = json.loads(self.rfile.read(int(self.headers.get("Content-Length", 0))) or b"{}")
        STATE["calls"].append({"post": body})
        if body.get("cosa") == "fatture": r = proposte(body)
        elif body.get("cosa") != "assistente": r = {"ok": False, "errore": "richiesta"}
        elif not STATE["copione"]: r = {"ok": True, "contenuto": [{"type": "text", "text": "(nessuna risposta preparata)"}], "fine": "end_turn"}
        else: x = STATE["copione"].pop(0); r = x(body) if callable(x) else x
        t = uuid.uuid4().hex; STATE["risposte"][t] = r
        self.out(302, extra=[("Location", "/macros/echo?t=" + t)])
class Posta(http.server.BaseHTTPRequestHandler):   # lo script del bar nella casella Gmail
    def log_message(self, *a): pass
    def out(self, code, body=b"", extra=()):
        self.send_response(code); self.send_header("Access-Control-Allow-Origin", "*"); self.send_header("Content-Type", "application/json")
        for k, v in extra: self.send_header(k, v)
        self.send_header("Content-Length", str(len(body))); self.end_headers(); self.wfile.write(body)
    def do_GET(self):
        u = urlparse(self.path); q = {k: v[0] for k, v in parse_qs(u.query).items()}
        if u.path == "/macros/s/POSTA/exec": return self.out(302, extra=[("Location", "/macros/echo?" + u.query)])
        if u.path != "/macros/echo": return self.out(404)
        STATE["posta"].append(q)
        if q.get("k") != KEY: r = {"ok": False, "errore": "chiave"}
        elif q.get("op") == "file":
            mid, i = (q.get("id", "") + ":").split(":")[:2]
            m = next((m for m in MAIL if m["id"] == mid), None)
            a = m["att"][int(i)] if m and i.isdigit() and int(i) < len(m["att"]) else None
            r = {"ok": True, "nome": a[0], "b64": base64.b64encode(a[1]).decode()} if a else {"ok": False, "errore": "allegato non trovato"}
        else:
            files = [{"id": f"{m['id']}:{i}", "nome": n, "data": m["t"], "da": m["da"], "oggetto": m["ogg"], "byte": len(b)} for m in MAIL for i, (n, b) in enumerate(m["att"])]
            r = {"ok": True, "casella": "fatture.bar@gmail.com", "adesso": NOW, "file": files}
        self.out(200, json.dumps(r).encode())
def serve(handler):
    s = socket.socket(); s.bind(("127.0.0.1", 0)); port = s.getsockname()[1]; s.close()
    srv = http.server.ThreadingHTTPServer(("127.0.0.1", port), handler)
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    return srv, port
class Quiet(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass
app, APORT = serve(functools.partial(Quiet, directory=str(ROOT)))
pon, PPORT = serve(Ponte)
gm, GPORT = serve(Posta)
URL = f"http://127.0.0.1:{APORT}/index.html"
PONTE = f"http://127.0.0.1:{PPORT}/macros/s/PROVA/exec"
SCRIPT = f"http://127.0.0.1:{GPORT}/macros/s/POSTA/exec"

SEED = json.loads((ROOT / "test" / "dati-test.json").read_text(encoding="utf-8"))
SEED["impostazioni"] = {"generale": {"nome": "Bar di prova", "registrato": 1, "piva": BAR_PIVA}, "claude": {"url": PONTE, "codice": "BF-7KQ3-M9XT"},
                        "posta": {"url": SCRIPT, "chiave": KEY, "coda": [], "visti": {}, "dal": NOW - 2 * 864e5}}
INIT = "if (!localStorage.getItem('barista-flow-v1')) localStorage.setItem('barista-flow-v1', %s);" % json.dumps(json.dumps(SEED))

def testo(t): return {"type": "text", "text": t}
def usa(_strumento, **inp): return {"type": "tool_use", "id": "toolu_" + uuid.uuid4().hex[:10], "name": _strumento, "input": inp}
def risposta(*blocchi): return {"ok": True, "contenuto": list(blocchi), "fine": "tool_use" if any(b["type"] == "tool_use" for b in blocchi) else "end_turn"}
def posts(cosa="assistente"): return [c["post"] for c in STATE["calls"] if "post" in c and c["post"].get("cosa") == cosa]
def risultati(body): return [json.loads(b["content"]) for b in body["messaggi"][-1]["content"] if b["type"] == "tool_result"]

def newpage(br, w=390, h=844):
    ctx = br.new_context(viewport={"width": w, "height": h}, device_scale_factor=2, timezone_id="Europe/Rome", locale="it-IT", has_touch=True)
    pg = ctx.new_page(); pg.clock.set_fixed_time("2026-12-01T10:00:00+01:00")
    pg.add_init_script(INIT)
    pg.on("pageerror", lambda e: errors.append(f"pageerror: {e}"))
    pg.on("console", lambda m: errors.append(f"console.{m.type}: {m.text}") if m.type in ("error", "warning") and "favicon" not in m.text else None)
    return ctx, pg
top = lambda pg: pg.locator(".sheet-wrap").last
def titolo(pg): return T(top(pg).locator(".sh-head h2").inner_text()) if pg.locator(".sheet-wrap").count() else ""
chat = lambda pg: pg.locator(".sheet-wrap", has=pg.locator("#ass-q"))
def attendi(pg):
    pg.wait_for_function("!document.querySelector('.ass-busy')", timeout=60000); pg.wait_for_timeout(250)
def chiedi(pg, t, *copione):
    STATE["copione"] = list(copione); n = len(posts())
    q = pg.locator("#ass-q"); q.fill(t); q.press("Enter"); attendi(pg)
    return posts()[n:]
def carta(pg): return chat(pg).locator(".ass-prop").last
def ct(pg): return T(carta(pg).inner_text())
def chiudi_sopra(pg):
    for _ in range(4):
        if titolo(pg) == "Assistente" or not pg.locator(".sheet-wrap").count(): return
        pg.keyboard.press("Escape"); pg.wait_for_timeout(300)
def coda(pg): return sorted(x["id"] for x in (archivio(pg)["impostazioni"].get("posta") or {}).get("coda", []))
def numeri(st): return sorted(d["numero"] for d in st["documenti"].values() if d.get("numero") in ("A-1", "C-12", "B-5"))
def aspetta(pg, ok, ms=20000):
    for _ in range(ms // 100):
        if ok(): return True
        pg.wait_for_timeout(100)
    return False

with sync_playwright() as p:
    br = p.chromium.launch(executable_path="/usr/bin/google-chrome", headless=True, args=["--no-sandbox"])
    ctx, pg = newpage(br)
    pg.goto(URL); pg.wait_for_selector("#v-oggi")

    # 1. all'avvio: la posta porta tre fatture, che si scaricano e Claude controlla in sottofondo
    aspetta(pg, lambda: len(posts("fatture")) >= 3); pg.wait_for_timeout(1200)
    scaricati = sorted(q.get("id") for q in STATE["posta"] if q.get("op") == "file")
    check(scaricati == ["m1:0", "m2:0", "m3:0"] and len(posts("fatture")) == 3, f"senza aprire niente: allegati scaricati una volta sola ({scaricati}) e controllati da Claude ({len(posts('fatture'))})")
    row = pg.locator("#v-oggi .row", has_text="dalla posta")
    check(row.count() == 1 and "3 fatture arrivate dalla posta" in T(row.inner_text()) and "2 sono pronte con le proposte di Claude" in T(row.inner_text()), f"Oggi: tre fatture, due già pronte ({T(row.inner_text()) if row.count() else ''})")
    pg.screenshot(path=str(SHOTS / "01-oggi.png"))

    # 2. l'assistente le vede, anche se non sono ancora negli acquisti
    pg.locator("#assBtn").click(); pg.wait_for_timeout(400)
    check(chat(pg).locator(".dchip", has_text="Importa le fatture arrivate dalla posta").count() == 1, "fra i suggerimenti: importare le fatture arrivate")
    c = chiedi(pg, "Non trovo le fatture che ho appena mandato", risposta(usa("fatture_da_importare")), risposta(testo("Sono arrivate tre fatture: due si importano subito.")))
    r = risultati(c[1])[0] if len(c) > 1 else {}
    stato = {f["numero"]: f["si_importa"] for f in r.get("fatture", [])}
    check("Dalla posta sono arrivate 3 fatture da importare" in c[0]["sistema"] and "fatture_da_importare" in c[0]["sistema"], "le istruzioni dicono che ci sono fatture da importare, e dove guardare")
    check(r.get("totale") == 3 and stato == {"A-1": True, "C-12": True, "B-5": False}, f"fatture_da_importare: tre, due si importano ({stato})")
    a1 = next((f for f in r.get("fatture", []) if f["numero"] == "A-1"), {})
    check(a1.get("fornitore_nuovo") is True and a1.get("arrivata", "").startswith("dalla posta oggi alle 09:10") and a1.get("claude") == "ha controllato le righe"
          and any("Farina 00: 50 kg (1 PZ = 25 kg)" in x for x in a1.get("in_magazzino", [])) and any("articolo nuovo «Farina Manitoba W350»" in x for x in a1.get("in_magazzino", [])), f"per ognuna cosa entrerebbe in magazzino ({a1})")
    b5 = next((f for f in r.get("fatture", []) if f["numero"] == "B-5"), {})
    check(b5.get("perche_no") == "una riga è da abbinare a mano" and b5.get("da_abbinare") == ["PRODOTTO MISTERIOSO"], f"e perché una va aperta ({b5.get('perche_no')}, {b5.get('da_abbinare')})")
    righe = chat(pg).locator(".ass-ai").last.locator(".list .row")
    check(righe.count() == 3 and "Fornitore nuovo · proposte di Claude" in T(righe.nth(0).inner_text()), "nella chat le tre fatture, con il loro stato")
    pg.screenshot(path=str(SHOTS / "02-chat-fatture.png"))
    righe.filter(has_text="Fattura n. B-5").click(); pg.wait_for_timeout(500)
    check(titolo(pg) == "Fattura n. B-5" and "PRODOTTO MISTERIOSO" in T(top(pg).inner_text()), "toccandone una si apre, per abbinarla a mano")
    chiudi_sopra(pg)

    # 3. importa: un riepilogo per fattura, una conferma; niente si scrive prima
    c = chiedi(pg, "Importa quelle pronte", risposta(usa("importa_fattura", fattura="A-1"), usa("importa_fattura", fattura="C 12", fornitore="caseificio")), risposta(testo("Ecco cosa entra in magazzino. Confermi?")))
    rs = risultati(c[1]) if len(c) > 1 else []
    check(len(rs) == 2 and all(x.get("pronto") for x in rs) and rs[0]["riepilogo"].startswith("Importa la fattura n. A-1 del 28/11/2026") and "Mozzarella fior di latte" in rs[1]["riepilogo"], f"due riepiloghi pronti ({[x.get('riepilogo', x)[:60] if isinstance(x.get('riepilogo'), str) else x for x in rs]})")
    k = ct(pg)
    check("Fornitore: Molino Nuovo S.r.l. (nuovo: si crea)" in k and "Farina 00: 50 kg (1 PZ = 25 kg)" in k and "CONTRIBUTO TRASPORTO: non è merce, non si carica" in k and "articolo nuovo «Mozzarella fior di latte»" in k and "lotto MZ123, scade il 10/12/2026" in k,
          f"la carta: fornitori, righe, conversioni, articoli nuovi, lotti ({k[:300]})")
    check(numeri(archivio(pg)) == [] and coda(pg) == ["m1:0", "m2:0", "m3:0"], "prima di «Conferma» niente è scritto")
    pg.screenshot(path=str(SHOTS / "03-riepilogo.png"))
    carta(pg).locator(".btn", has_text="Conferma").click(); pg.wait_for_timeout(1500)
    st = archivio(pg)
    forn = {f["nome"]: k for k, f in st["fornitori"].items()}
    mz = next(((k, a) for k, a in st["articoli"].items() if a["nome"] == "Mozzarella fior di latte"), (None, {}))
    check(numeri(st) == ["A-1", "C-12"] and mz[1].get("fornitoreId") == forn.get("Caseificio Esempio S.r.l.") and "Molino Nuovo S.r.l." in forn and coda(pg) == ["m3:0"],
          f"confermato: le due fatture negli acquisti, fornitori e articoli nuovi; le loro mail escono dalla coda ({coda(pg)})")
    check("Fatto" in ct(pg) and carta(pg).locator(".btn", has_text="Annulla").count() == 1, "la carta dice fatto, con «Annulla»")
    row = pg.locator("#v-oggi .row", has_text="dalla posta")
    check(row.count() == 1 and "Una fattura arrivata dalla posta" in T(row.inner_text()), "in Oggi ne resta una")

    # 4. «annulla»: tutto come prima, e le fatture tornano fra quelle da importare
    n = len(posts()); q = pg.locator("#ass-q"); q.fill("annulla"); q.press("Enter"); attendi(pg); pg.wait_for_timeout(800)
    st = archivio(pg)
    check(len(posts()) == n and numeri(st) == [] and not any(f["nome"] in ("Molino Nuovo S.r.l.", "Caseificio Esempio S.r.l.") for f in st["fornitori"].values())
          and not any(a["nome"] in ("Farina Manitoba W350", "Mozzarella fior di latte") for a in st["articoli"].values()) and coda(pg) == ["m1:0", "m2:0", "m3:0"],
          f"annullato senza chiedere a Claude: acquisti, fornitori e articoli nuovi tolti, le mail di nuovo in coda ({coda(pg)})")
    c = chiedi(pg, "Quante ne restano?", risposta(usa("fatture_da_importare")), risposta(testo("Tre.")))
    r = risultati(c[1])[0] if len(c) > 1 else {}
    nota = json.dumps(c[0]["messaggi"][-1]["content"], ensure_ascii=False)
    check(r.get("totale") == 3 and nota.startswith('"[App] confermato e fatto: Importa la fattura n. A-1') and "annullato (i dati sono tornati com’erano): Importa la fattura n. A-1" in nota and len(posts("fatture")) == 3,
          f"di nuovo tre da importare; Claude sa della conferma e dell'annullamento; nessun controllo in più ({nota[:160]}, {len(posts('fatture'))})")

    # 5. quella con una riga che nessuno sa abbinare non si importa da qui: si apre
    c = chiedi(pg, "Importa anche quella del burrificio", risposta(usa("importa_fattura", fornitore="burrificio")), risposta(testo("Quella va aperta.")))
    r = risultati(c[1])[0] if len(c) > 1 else {}
    check("Fattura n. B-5 del 26/11/2026 non si importa da qui: una riga è da abbinare a mano" in r.get("errore", "") and r.get("da_abbinare") == ["PRODOTTO MISTERIOSO"], f"l'errore a Claude, con la riga da abbinare ({r})")
    c = chiedi(pg, "Aprila", risposta(usa("apri", cosa="fattura_da_importare", nome="B5")), risposta(testo("Te l'ho aperta.")))
    check(titolo(pg) == "Fattura n. B-5", f"apri: la fattura da importare, per abbinarla ({titolo(pg)})")
    chiudi_sopra(pg)
    c = chiedi(pg, "E quella del 12?", risposta(usa("importa_fattura", fattura="12", fornitore="molino")), risposta(testo("Non c'è.")))
    r = risultati(c[1])[0] if len(c) > 1 else {}
    check(r.get("errore") == "Nessuna fattura da importare corrisponde." and len(r.get("fatture", [])) == 3, f"una fattura che non c'è: l'errore con quelle che ci sono ({r})")

    # 6. di nuovo importate; i documenti dicono quando sono entrati nell'app
    chiedi(pg, "Importale di nuovo", risposta(usa("importa_fattura", fattura="A-1"), usa("importa_fattura", fattura="C-12")), risposta(testo("Confermi?")))
    q = pg.locator("#ass-q"); q.fill("sì"); q.press("Enter"); attendi(pg); pg.wait_for_timeout(1000)
    check(numeri(archivio(pg)) == ["A-1", "C-12"] and coda(pg) == ["m3:0"], "«sì»: importate")
    c = chiedi(pg, "Quali fatture ho registrato oggi?", risposta(usa("cerca", cosa="documenti", registrati_dal="2026-12-01")), risposta(testo("Due.")))
    r = risultati(c[1])[0] if len(c) > 1 else {}
    el = r.get("elementi", [])
    check(r.get("totale") == 2 and all(x.get("registrato_il") == "2026-12-01" for x in el) and sorted(x["data"] for x in el) == ["2026-11-28", "2026-11-30"], f"cerca: registrate oggi, con la data della fattura ({[(x.get('data'), x.get('registrato_il')) for x in el]})")
    ctx.close()
    br.close()

print()
print("\n".join(errors) if errors else "Nessun errore in console")
print(f"{len(fails)} controlli falliti")
sys.exit(1 if fails or errors else 0)
