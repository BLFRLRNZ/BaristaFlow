"""Claude sulle fatture, con un ponte finto: appena scelta una fattura (o arrivata dalla posta), in sottofondo, le righe
che l'app non sa già abbinare vanno al ponte (non quelle già abbinate né le spese senza quantità): l'elenco dice «pronta
con le proposte di Claude» e aprendola le proposte ci sono già; riempiono il modulo (articolo con la conversione,
articolo nuovo da creare con «Importa fattura», lotto e scadenza), con l'avviso dei prezzi strani che si aggiorna
mentre si scrive; importando nasce l'articolo nuovo e il fornitore ricorda gli abbinamenti, così la fattura dopo non
chiede più niente. Poi: fattura intestata a un altro, fattura che non è di merce, errore di Claude (si abbina a mano,
riaprendo si riprova), PDF che l'app non legge e che rilegge Claude, ponte vecchio senza il controllo. Poi le proposte
tutte insieme («Proposte di Claude»: il riepilogo e un tocco), la risposta di Claude che resta sul dispositivo (riaprendo
l'app non si paga di nuovo) e il ponte aggiornato mentre l'app è aperta (si vede in pochi minuti, non dopo un'ora)."""
import functools, http.server, json, pathlib, re, socket, sys, threading, uuid
from urllib.parse import urlparse, parse_qs
from xml.sax.saxutils import escape
from reportlab.lib.pagesizes import A4
from reportlab.pdfgen import canvas
from playwright.sync_api import sync_playwright
sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))
from archivio import archivio

ROOT = pathlib.Path(__file__).resolve().parent.parent
SHOTS = ROOT / "test" / "screenshot" / "fatture_ai"; SHOTS.mkdir(parents=True, exist_ok=True)
fails, errors = [], []
def check(c, m):
    print(("OK   " if c else "FAIL ") + m)
    if not c: fails.append(m)
T = lambda s: " ".join(re.sub(r"[  ]", " ", s or "").split())

# ---------- il ponte finto: risponde come il ponte vero (rinvio di script.google.com) ----------
STATE = {"calls": [], "fatture": True, "risposta": None, "risposte": {}}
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
            r = {"ok": True, "bar": "Bar di prova", "tetto": 200, "usate": 0, "rimaste": 200, "versione": 10 if STATE["fatture"] else 9, "lettura": True,
                 "servizio": {"stato": "attivo", "fase": "libero"}, "avvisi": [], "contatto": ""}
            if STATE["fatture"]: r["fatture"] = True
        self.out(200, json.dumps(r).encode())
    def do_POST(self):
        if urlparse(self.path).path != "/macros/s/PROVA/exec": return self.out(404)
        body = json.loads(self.rfile.read(int(self.headers.get("Content-Length", 0))) or b"{}")
        STATE["calls"].append(body)
        r = STATE["risposta"](body) if body.get("cosa") == "fatture" and STATE["risposta"] else {"ok": False, "errore": "richiesta"}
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
BAR_PIVA = "01234567890"

SEED = json.loads((ROOT / "test" / "dati-test.json").read_text(encoding="utf-8"))
SEED["impostazioni"] = {"generale": {"nome": "Bar di prova", "registrato": 1, "piva": BAR_PIVA}, "claude": {"url": PONTE, "codice": "BF-7KQ3-M9XT"}}
SEED["articoli"]["a-farina-dup"] = {"nome": "FARINA TIPO 00 SACCO", "categoria": "materia", "unita": "kg", "pesoPz": None, "etichetta": "", "allergeni": [], "conservazione": "ambiente", "scortaMin": 0, "fornitoreId": "f-molino", "note": "", "archiviato": False, "creato": 1793527200000}
SEED["documenti"]["d-dup"] = {"tipo": "fattura", "numero": "1190", "data": "2026-11-25", "fornitoreId": "f-molino", "note": "", "allegati": [], "creato": 1794297600001, "righe": [{"id": "r1", "articoloId": "a-farina-dup", "qta": 25, "importo": 22.5, "lotto": "MB2611-01", "scadenza": "2027-06-30"}]}
RIC_DUP = next(k for k, r in SEED["ricette"].items() if any(g.get("refId") == "a-farina" for g in r.get("ingredienti", [])))
SEED["ricette"][RIC_DUP]["ingredienti"] = [dict(g, refId="a-farina-dup") if g.get("refId") == "a-farina" else g for g in SEED["ricette"][RIC_DUP]["ingredienti"]]
INIT = "if (!localStorage.getItem('barista-flow-v1')) localStorage.setItem('barista-flow-v1', %s);" % json.dumps(json.dumps(SEED))

def fattura(numero, data, nome, piva, righe, cliente=("Bar di prova", BAR_PIVA)):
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
<CessionarioCommittente><DatiAnagrafici><IdFiscaleIVA><IdPaese>IT</IdPaese><IdCodice>{cliente[1]}</IdCodice></IdFiscaleIVA><Anagrafica><Denominazione>{escape(cliente[0])}</Denominazione></Anagrafica></DatiAnagrafici></CessionarioCommittente></FatturaElettronicaHeader>
<FatturaElettronicaBody><DatiGenerali><DatiGeneraliDocumento><TipoDocumento>TD01</TipoDocumento><Divisa>EUR</Divisa><Data>{data}</Data><Numero>{numero}</Numero><ImportoTotaleDocumento>{tot * 1.04:.2f}</ImportoTotaleDocumento></DatiGeneraliDocumento></DatiGenerali>
<DatiBeniServizi>{''.join(linee)}<DatiRiepilogo><AliquotaIVA>4.00</AliquotaIVA><ImponibileImporto>{tot:.2f}</ImponibileImporto><Imposta>{tot * .04:.2f}</Imposta></DatiRiepilogo></DatiBeniServizi></FatturaElettronicaBody>
</p:FatturaElettronica>""".encode("utf-8")
RIGHE = [
    {"descr": "FARINA DI GRANO TENERO TIPO 00 SACCO 25KG", "qta": 2, "um": "PZ", "prezzo": 22.5, "totale": 45},
    {"descr": "FARINA MANITOBA W350 SACCO 10KG", "qta": 1, "um": "PZ", "prezzo": 14.9, "totale": 14.9},
    {"descr": "CONTRIBUTO TRASPORTO", "qta": None, "prezzo": 4, "totale": 4},
    {"descr": "BURRO PANETTO 1KG", "qta": 5, "um": "PZ", "prezzo": 18, "totale": 90},
]
DIR = SHOTS / "file"; DIR.mkdir(exist_ok=True)
(DIR / "IT55555555555_00001.xml").write_bytes(fattura("A-1", "2026-11-28", "Molino Nuovo S.r.l.", "55555555555", RIGHE))
(DIR / "IT55555555555_00002.xml").write_bytes(fattura("A-2", "2026-11-30", "Molino Nuovo S.r.l.", "55555555555", RIGHE))
(DIR / "IT66666666666_00001.xml").write_bytes(fattura("Z-9", "2026-11-29", "Ingrosso Altro S.r.l.", "66666666666", RIGHE[:1], cliente=("Altro Bar S.n.c.", "09999999999")))
(DIR / "IT77777777777_00001.xml").write_bytes(fattura("L-3", "2026-11-27", "Energia Esempio S.p.A.", "77777777777", [{"descr": "FORNITURA ENERGIA ELETTRICA NOVEMBRE", "qta": 1, "um": "NR", "prezzo": 230, "totale": 230}]))
# un PDF senza colonne, che l'app non sa leggere: lo rilegge Claude
c = canvas.Canvas(str(DIR / "Frutta-87.pdf"), pagesize=A4); W, H = A4; y = H - 60
for t in ["Frutta Esempio di Mario Rossi - P.IVA 90000000077", "Fattura numero 87, data 29 novembre 2026", f"Cliente: Bar di prova, P.IVA {BAR_PIVA}",
          "Abbiamo consegnato tre chili di limoni di Sicilia a 2,20 euro al chilo, per 6,60 euro.", "Totale imponibile 6,60 euro, IVA 4%, totale 6,86 euro."]:
    c.drawString(40, y, t); y -= 20
c.save()

def proposte(body):   # Claude finto: abbina per parole della descrizione
    out = []
    for r in body.get("righe", []):
        d = r["descr"]
        if "TIPO 00" in d: out.append({"i": r["i"], "tipo": "articolo", "articolo": "a-farina", "nuovo": None, "fattore": 25, "lotto": "", "scadenza": "", "nota": "", "sicuro": True})
        elif "MANITOBA" in d: out.append({"i": r["i"], "tipo": "nuovo", "articolo": "", "nuovo": {"nome": "Farina Manitoba W350", "categoria": "materia", "unita": "kg", "confQta": 10, "confUnita": "kg", "conservazione": "ambiente", "allergeni": ["glutine"]},
                                          "fattore": 10, "lotto": "MB2611", "scadenza": "2027-06-30", "nota": "", "sicuro": False})
        elif "BURRO" in d: out.append({"i": r["i"], "tipo": "articolo", "articolo": "a-burro", "nuovo": None, "fattore": 1, "lotto": "", "scadenza": "", "nota": "Il prezzo per kg è il doppio dell’ultimo acquisto.", "sicuro": False})
        elif "MOZZARELLA" in d: out.append({"i": r["i"], "tipo": "nuovo", "articolo": "", "nuovo": {"nome": "Mozzarella fior di latte", "categoria": "materia", "unita": "kg", "confQta": 1, "confUnita": "kg", "conservazione": "frigo", "allergeni": ["latte"]},
                                            "fattore": 1, "lotto": "MZ123", "scadenza": "2026-12-10", "nota": "", "sicuro": True})
        elif "ENERGIA" in d: out.append({"i": r["i"], "tipo": "non_merce", "articolo": "", "nuovo": None, "fattore": 0, "lotto": "", "scadenza": "", "nota": "", "sicuro": True})
    merce = not any("ENERGIA" in r["descr"] for r in body.get("righe", []))
    return {"ok": True, "documento": {"merce": merce, "nota": "" if merce else "È una bolletta della luce"}, "righe": out}
def pdf_riletto(body):
    return {"ok": True, "documento": {"merce": True, "nota": "", "numero": "87", "data": "2026-11-29", "fornitore": "Frutta Esempio di Mario Rossi", "piva": "90000000077", "imponibile": 6.6, "totale": 6.86},
            "righe": [{"descr": "Limoni di Sicilia", "codice": "", "qta": 3, "um": "KG", "prezzo": 2.2, "totale": 6.6, "tipo": "nuovo", "articolo": "",
                       "nuovo": {"nome": "Limoni", "categoria": "materia", "unita": "kg", "confQta": 0, "confUnita": "kg", "conservazione": "frigo", "allergeni": []}, "fattore": 1, "lotto": "", "scadenza": "", "nota": "", "sicuro": True}]}

def newpage(br, w=390, h=844):
    ctx = br.new_context(viewport={"width": w, "height": h}, device_scale_factor=2, timezone_id="Europe/Rome", locale="it-IT", has_touch=True)
    pg = ctx.new_page(); pg.clock.set_fixed_time("2026-12-01T10:00:00+01:00")
    pg.add_init_script(INIT)
    pg.on("pageerror", lambda e: errors.append(f"pageerror: {e}"))
    pg.on("console", lambda m: errors.append(f"console.{m.type}: {m.text}") if m.type in ("error", "warning") and "favicon" not in m.text else None)
    return ctx, pg
top = lambda pg: pg.locator(".sheet-wrap").last
def importa(pg, files):
    pg.goto(URL + "#acquisti"); pg.wait_for_selector("#v-acquisti"); pg.wait_for_timeout(400)
    pg.locator("main .btn", has_text="Importa fatture").click(); pg.wait_for_timeout(300)
    pg.set_input_files(".sheet input[data-file=fe]", [str(DIR / n) for n in files]); pg.wait_for_selector(".sheet .list .row"); pg.wait_for_timeout(300)
def stati(pg): return {T(r.locator("b").inner_text()): T(r.locator(".chip").inner_text()) for r in pg.locator(".sheet-wrap").first.locator(".list .row").all()}
def apri(pg, numero):
    pg.locator(".sheet-wrap").first.locator(".row", has_text=f"Fattura n. {numero}").click(); pg.wait_for_timeout(300)
def attendi_chiamate(pg, n, timeout=15000):   # le chiamate al ponte fatte in sottofondo
    for _ in range(timeout // 50):
        if len(STATE["calls"]) >= n: return True
        pg.wait_for_timeout(50)
    return False
def attendi_sfondo(pg, timeout=15000):   # nell'elenco nessuna fattura è più in mano a Claude
    pg.wait_for_timeout(200)
    pg.wait_for_function("![...document.querySelectorAll('.sheet-wrap .list .row .chip')].some(c => /Claude (la sta controllando|rilegge il PDF)/.test(c.textContent))", timeout=timeout); pg.wait_for_timeout(250)
def attendi_ai(pg, timeout=15000):
    pg.wait_for_function("!document.querySelector('.sheet-wrap:last-child .fe-ai') || !/controlla le righe nuove|rilegge il PDF/.test(document.querySelector('.sheet-wrap:last-child .fe-ai').textContent)", timeout=timeout); pg.wait_for_timeout(250)
val = lambda t, k: t.locator(f'[data-k="{k}"]').input_value()

with sync_playwright() as p:
    br = p.chromium.launch(executable_path="/usr/bin/google-chrome", headless=True, args=["--no-sandbox"])
    ctx, pg = newpage(br)
    pg.goto(URL); pg.wait_for_selector("#v-oggi"); pg.wait_for_timeout(1500)   # il ponte dice che c'è il controllo delle fatture

    # 1. una fattura di un fornitore nuovo: appena scelta, le righe nuove vanno a Claude, in sottofondo
    STATE["risposta"] = proposte
    n0 = len(STATE["calls"])
    importa(pg, ["IT55555555555_00001.xml"]); attendi_chiamate(pg, n0 + 1); attendi_sfondo(pg)
    check(stati(pg).get("Fattura n. A-1 del 28/11/2026") == "Fornitore nuovo · proposte di Claude", f"scelta la fattura, Claude la controlla subito: in elenco «proposte di Claude» ({stati(pg)})")
    check(top(pg).locator(".sh-foot .btn", has_text="Proposte di Claude (1)").count() == 1, "e in fondo «Proposte di Claude (1)»")
    req = STATE["calls"][n0] if len(STATE["calls"]) > n0 else {}
    n1 = len(STATE["calls"]); apri(pg, "A-1"); attendi_ai(pg)
    check(len(STATE["calls"]) == n1 == n0 + 1, f"aprendola le proposte ci sono già: una chiamata sola ({len(STATE['calls']) - n0})")
    check(req.get("cosa") == "fatture" and req.get("modo") == "righe" and [r["i"] for r in req.get("righe", [])] == [0, 1, 3] and req["fornitore"] == {"nome": "Molino Nuovo S.r.l.", "piva": "55555555555"},
          f"a Claude solo le righe da abbinare (non il trasporto senza quantità), con il fornitore ({[r['descr'][:20] for r in req.get('righe', [])]})")
    arts = {a["id"]: a for a in req.get("articoli", [])}
    check(len(arts) == 10 and arts["a-farina"]["unita"] == "kg" and arts["a-burro"]["prezzo"] == 9 and arts["a-farina"].get("conf") in (None, "25 kg") and "codice" in req, f"e l'elenco degli articoli con unità e ultimo prezzo ({arts.get('a-burro')})")
    t = top(pg)
    check("Claude ha proposto 3 righe" in T(t.locator(".fe-ai").inner_text()), f"il modulo dice cosa ha proposto Claude: {T(t.locator('.fe-ai').inner_text())}")
    check(val(t, "righe.0.a") == "a-farina" and val(t, "righe.0.fat") == "25" and t.locator(".fe-line").nth(0).locator(".chip", has_text="Proposto da Claude").count() == 1, "riga 1: la Farina 00, 1 sacco = 25 kg, proposta da Claude")
    check(val(t, "righe.1.a") == "__ai" and val(t, "righe.1.fat") == "10" and val(t, "righe.1.lotto") == "MB2611" and val(t, "righe.1.scad") == "2027-06-30", "riga 2: articolo nuovo da creare, 1 sacco = 10 kg, lotto e scadenza")
    nuovo = T(t.locator(".fe-line").nth(1).locator(".fe-nuovo").inner_text())
    check("Farina Manitoba W350" in nuovo and "materia prima" in nuovo and "confezione 10 kg" in nuovo and "glutine" in nuovo and "Importa fattura" in nuovo, f"l'articolo nuovo proposto, com'è fatto: {nuovo}")
    check(val(t, "righe.2.a") == "__skip" and t.locator(".fe-line").nth(2).locator(".chip", has_text="Claude").count() == 0, "riga 3: il trasporto resta «non è merce» dell'app")
    w = t.locator("#fe-w-3")
    check(val(t, "righe.3.a") == "a-burro" and w.is_visible() and "Prezzo strano" in T(w.inner_text()) and "+100%" in T(w.inner_text()) and "doppio" in T(t.locator(".fe-line").nth(3).inner_text()),
          f"riga 4: il burro a 18 € al kg, l'ultima volta 9: l'avviso, e la nota di Claude ({T(w.inner_text())})")
    pg.screenshot(path=str(SHOTS / "01-proposte.png"))
    t.locator(".fe-line").nth(1).screenshot(path=str(SHOTS / "01b-nuovo.png")); t.locator(".fe-line").nth(3).screenshot(path=str(SHOTS / "01c-prezzo.png"))
    t.locator('[data-k="righe.3.fat"]').fill("2"); pg.wait_for_timeout(150)
    check(not t.locator("#fe-w-3").is_visible() and "9,00 € al kg" in T(t.locator("#fe-h-3").inner_text()), "corretta la conversione (1 PZ = 2 kg), l'avviso sparisce")
    t.locator(".btn.pri", has_text="Importa fattura").click(); pg.wait_for_timeout(900)
    st = archivio(pg)
    man = [(k, a) for k, a in st["articoli"].items() if a["nome"] == "Farina Manitoba W350"]
    forn = [(k, f) for k, f in st["fornitori"].items() if f["nome"] == "Molino Nuovo S.r.l."]
    check(len(man) == 1 and man[0][1]["unita"] == "kg" and man[0][1]["confezione"] == {"qta": 10, "unita": "kg"} and man[0][1]["allergeni"] == ["glutine"] and len(forn) == 1 and man[0][1]["fornitoreId"] == forn[0][0] and "Claude" in man[0][1]["note"],
          f"importata: nasce l'articolo nuovo, con confezione, allergeni e fornitore ({man[0][1] if man else None})")
    doc = [d for d in st["documenti"].values() if d.get("numero") == "A-1"]
    righe = {r["articoloId"]: r for r in doc[0]["righe"]} if doc else {}
    check(len(doc) == 1 and righe["a-farina"]["qta"] == 50 and righe[man[0][0]]["qta"] == 10 and righe[man[0][0]]["lotto"] == "MB2611" and righe["a-burro"]["qta"] == 10 and len(righe) == 3,
          "in magazzino: 50 kg di farina 00, 10 kg di Manitoba con il lotto, 10 kg di burro; il trasporto no")
    ab = forn[0][1].get("abbinamenti", {}) if forn else {}
    check(len(ab) == 4 and any(v.get("a") == man[0][0] and v.get("f") == 10 for v in ab.values()), "il fornitore ricorda gli abbinamenti, compreso l'articolo nuovo")

    # 2. la fattura dopo dello stesso fornitore: niente da chiedere a Claude
    pg.keyboard.press("Escape"); pg.wait_for_timeout(300)
    n0 = len(STATE["calls"]); importa(pg, ["IT55555555555_00002.xml"])
    check(stati(pg).get("Fattura n. A-2 del 30/11/2026") == "Pronta", f"la seconda fattura è pronta ({stati(pg)})")
    apri(pg, "A-2"); pg.wait_for_timeout(600)
    check(len(STATE["calls"]) == n0 and top(pg).locator(".fe-ai").count() == 0, "aprendola, Claude non viene chiamato: gli abbinamenti ci sono già")
    pg.keyboard.press("Escape"); pg.keyboard.press("Escape"); pg.wait_for_timeout(300)

    # 3. intestata a un altro bar; una bolletta; Claude che non risponde
    n0 = len(STATE["calls"]); importa(pg, ["IT66666666666_00001.xml", "IT77777777777_00001.xml"]); attendi_chiamate(pg, n0 + 1); attendi_sfondo(pg)
    s = stati(pg)
    check(len(STATE["calls"]) == n0 + 1 and "ENERGIA" in STATE["calls"][n0]["righe"][0]["descr"], "in sottofondo Claude guarda la bolletta, non la fattura intestata a un altro bar")
    check(s.get("Fattura n. L-3 del 27/11/2026") == "Per Claude non è una fattura di merce", f"la bolletta: lo dice già l'elenco ({s})")
    check(s.get("Fattura n. Z-9 del 29/11/2026") == "Intestata a Altro Bar S.n.c., non al bar", f"intestata a un altro: lo dice l'elenco ({s})")
    apri(pg, "Z-9"); attendi_ai(pg)
    check("intestata a Altro Bar S.n.c. (P.IVA 09999999999), non al bar (P.IVA 01234567890)" in T(top(pg).locator(".sh-body").inner_text()), "e il modulo, con le due partite IVA")
    pg.keyboard.press("Escape"); pg.wait_for_timeout(300)
    apri(pg, "L-3"); attendi_ai(pg)
    t = top(pg)
    check("Per Claude questa non è una fattura di merce: È una bolletta della luce" in T(t.locator(".sh-body").inner_text()) and val(t, "righe.0.a") == "__skip", "una bolletta: Claude dice che non è merce, la riga non si carica")
    pg.keyboard.press("Escape"); pg.wait_for_timeout(300)
    pg.keyboard.press("Escape"); pg.wait_for_timeout(300)
    STATE["risposta"] = lambda body: {"ok": False, "errore": "occupato"}
    (DIR / "IT88888888888_00001.xml").write_bytes(fattura("B-5", "2026-11-26", "Burrificio Esempio", "88888888888", [RIGHE[3]]))
    importa(pg, ["IT88888888888_00001.xml"]); apri(pg, "B-5"); attendi_ai(pg)
    t = top(pg)
    check("Claude è molto occupato" in T(t.locator(".fe-ai").inner_text()) and "a mano" in T(t.locator(".fe-ai").inner_text()) and val(t, "righe.0.a") == "a-burro", "Claude occupato: lo dice, e resta la proposta dell'app da controllare a mano")
    pg.keyboard.press("Escape"); pg.wait_for_timeout(300)
    STATE["risposta"] = proposte; n0 = len(STATE["calls"])
    apri(pg, "B-5"); attendi_ai(pg)
    check(len(STATE["calls"]) == n0 + 1 and "Claude ha proposto una riga" in T(top(pg).locator(".fe-ai").inner_text()), "riaprendo, si riprova")
    pg.keyboard.press("Escape"); pg.keyboard.press("Escape"); pg.wait_for_timeout(300)

    # 4. un PDF che l'app non sa leggere: lo rilegge Claude
    STATE["risposta"] = lambda body: pdf_riletto(body) if body.get("modo") == "pdf" else proposte(body)
    n0 = len(STATE["calls"]); importa(pg, ["Frutta-87.pdf"]); attendi_chiamate(pg, n0 + 1); attendi_sfondo(pg)
    s = stati(pg)
    check(s.get("Fattura n. 87 del 29/11/2026") == "Fornitore nuovo · proposte di Claude", f"il PDF senza righe: Claude lo rilegge subito, con la data e le righe ({s})")
    pg.locator(".sheet-wrap").first.locator(".row", has_text="Fattura n. 87").click(); attendi_ai(pg)
    req = STATE["calls"][n0] if len(STATE["calls"]) > n0 else {}
    check(req.get("modo") == "pdf" and any("limoni" in x for x in req.get("testo", [])) and not req.get("righe"), "a Claude il testo del PDF")
    t = top(pg)
    check("Righe rilette da Claude dal PDF" in T(t.locator(".fe-ai").inner_text()) and val(t, "numero") == "87" and val(t, "data") == "2026-11-29" and val(t, "righe.0.a") == "__ai" and "Limoni" in T(t.locator(".fe-nuovo").inner_text()) and "in frigo" in T(t.locator(".fe-nuovo").inner_text()),
          f"rilette: numero, data, la riga dei limoni con l'articolo nuovo ({T(t.locator('.fe-ai').inner_text())})")
    check("torna con l'imponibile" in T(t.locator("#fe-sum").inner_text()), f"la somma torna con l'imponibile ({T(t.locator('#fe-sum').inner_text())})")
    pg.screenshot(path=str(SHOTS / "02-pdf-riletto.png"))
    t.locator(".btn.pri", has_text="Importa fattura").click(); pg.wait_for_timeout(900)
    st = archivio(pg)
    lim = [k for k, a in st["articoli"].items() if a["nome"] == "Limoni"]
    doc = [d for d in st["documenti"].values() if d.get("numero") == "87"]
    check(len(lim) == 1 and len(doc) == 1 and doc[0]["righe"][0]["articoloId"] == lim[0] and doc[0]["righe"][0]["qta"] == 3 and doc[0]["righe"][0]["importo"] == 6.6, "importata: 3 kg di limoni, articolo nuovo, 6,60 €")
    ctx.close()

    # 5. «Riordina con Claude» dal Magazzino: un doppione da unire, un nome da sistemare, una modifica non voluta
    ctx, pg = newpage(br)
    pg.goto(URL); pg.wait_for_selector("#v-oggi"); pg.wait_for_timeout(1500)
    STATE["risposta"] = lambda body: {"ok": True, "proposte": [
        {"tipo": "unisci", "id": "a-farina-dup", "in": "a-farina", "motivo": "Lo stesso prodotto scritto in due modi"},
        {"tipo": "modifica", "id": "a-nocciole", "cambia": ["conservazione"], "campi": {"nome": "Nocciole tostate", "categoria": "materia", "unita": "kg", "confQta": 0, "confUnita": "kg", "conservazione": "frigo", "allergeni": []}, "motivo": "Meglio in frigo"},
        {"tipo": "modifica", "id": "a-sacchetti", "cambia": ["nome", "allergeni"], "campi": {"nome": "Sacchetti di carta per alimenti", "categoria": "imballaggio", "unita": "pz", "confQta": 0, "confUnita": "pz", "conservazione": "ambiente", "allergeni": []}, "motivo": "Nome più chiaro"}]}
    pg.goto(URL + "#magazzino"); pg.wait_for_selector("#v-magazzino"); pg.wait_for_timeout(400)
    pg.locator("[data-act=rio-apri]").click(); pg.wait_for_selector(".sheet [data-act=rio-chiedi]")
    check("Claude guarda i tuoi 10 articoli" in T(top(pg).inner_text()), "dal Magazzino: «Riordina con Claude», che spiega cosa fa")
    n0 = len(STATE["calls"]); top(pg).locator("[data-act=rio-chiedi]").click(); pg.wait_for_selector(".sheet .rio-list", timeout=15000); pg.wait_for_timeout(300)
    req = STATE["calls"][n0]; arts = {a["id"]: a for a in req["articoli"]}
    check(req["modo"] == "riordino" and arts["a-farina"]["bloccato"] is True and arts["a-farina-dup"]["acquisti"] == 1 and arts["a-farina-dup"]["ricette"] == 1 and arts["a-sacchetti"].get("bloccato") is None or arts["a-sacchetti"].get("bloccato") is True,
          f"a Claude gli articoli con acquisti, ricette e unità bloccata ({arts['a-farina-dup']})")
    lst = T(top(pg).locator(".rio-list").inner_text())
    check("Unisci «FARINA TIPO 00 SACCO» in «Farina 00»" in lst and "«Nocciole tostate»: conservazione → frigorifero" in lst and "nome → «Sacchetti di carta per alimenti»" in lst and top(pg).locator(".rio input:checked").count() == 3,
          f"tre proposte, tutte spuntate ({lst[:200]})")
    pg.screenshot(path=str(SHOTS / "03-riordino.png"))
    top(pg).locator(".rio input").nth(1).uncheck()
    top(pg).locator("[data-act=save]").click(); pg.locator(".sheet-wrap .btn", has_text="Unisci").wait_for()
    check("Unire una coppia di articoli" in T(top(pg).inner_text()), "prima di unire chiede conferma")
    top(pg).locator(".btn", has_text="Unisci").click(); pg.wait_for_timeout(1200)
    st = archivio(pg)
    dup, ric = st["articoli"]["a-farina-dup"], st["ricette"][RIC_DUP]
    check(dup["archiviato"] is True and "Unito in «Farina 00»" in dup["note"] and st["documenti"]["d-dup"]["righe"][0]["articoloId"] == "a-farina" and any(g.get("refId") == "a-farina" for g in ric["ingredienti"]) and not any(g.get("refId") == "a-farina-dup" for g in ric["ingredienti"]),
          "unite: l'acquisto e la ricetta passano alla Farina 00, il doppione va in archivio con la nota")
    check(st["articoli"]["a-sacchetti"]["nome"] == "Sacchetti di carta per alimenti" and st["articoli"]["a-nocciole"]["conservazione"] == "ambiente", "il nome nuovo dei sacchetti; le nocciole, senza spunta, restano come erano")
    check(pg.locator("#v-magazzino .row", has_text="FARINA TIPO 00 SACCO").count() == 0, "nel Magazzino il doppione non c'è più")
    ctx.close()

    # 6. un ponte di prima, senza il controllo: tutto come prima, niente chiamate
    STATE["fatture"] = False
    ctx, pg = newpage(br)
    pg.goto(URL); pg.wait_for_selector("#v-oggi"); pg.wait_for_timeout(1500)
    n0 = len(STATE["calls"]); importa(pg, ["IT55555555555_00001.xml"])
    check("Claude non controlla ancora le fatture: il servizio di Barista Flow va aggiornato" in T(pg.locator(".sheet-wrap").first.inner_text()), "ponte di prima: l'elenco dice che il servizio va aggiornato")
    apri(pg, "A-1"); pg.wait_for_timeout(700)
    check(len(STATE["calls"]) == n0 and top(pg).locator(".fe-ai").count() == 0 and val(top(pg), "righe.1.a") != "__ai" and top(pg).locator(".chip", has_text="Claude").count() == 0,
          "ponte di prima: niente Claude, restano le proposte dell'app da controllare a mano")
    ctx.close()

    # 7. le proposte di Claude tutte insieme: il riepilogo, poi un tocco. Prima, riaprendo l'app, le risposte di Claude ci sono già
    STATE["fatture"] = True; STATE["risposta"] = proposte
    (DIR / "IT44444444444_00001.xml").write_bytes(fattura("C-12", "2026-11-30", "Caseificio Esempio S.r.l.", "44444444444",
        [{"descr": "MOZZARELLA FIOR DI LATTE 1KG", "qta": 4, "um": "PZ", "prezzo": 7.5, "totale": 30}, {"descr": "CONTRIBUTO TRASPORTO", "qta": None, "prezzo": 3, "totale": 3}]))
    ctx, pg = newpage(br)
    pg.goto(URL); pg.wait_for_selector("#v-oggi"); pg.wait_for_timeout(1500)
    n0 = len(STATE["calls"]); importa(pg, ["IT55555555555_00001.xml", "IT44444444444_00001.xml"]); attendi_chiamate(pg, n0 + 2); attendi_sfondo(pg)
    s = stati(pg)
    check(len(STATE["calls"]) == n0 + 2 and s.get("Fattura n. C-12 del 30/11/2026") == "Fornitore nuovo · proposte di Claude", f"due fatture, controllate tutte e due in sottofondo ({s})")
    pg.reload(); pg.wait_for_selector("#v-acquisti"); pg.wait_for_timeout(1500)   # l'app riaperta (era su Acquisti)
    n1 = len(STATE["calls"]); importa(pg, ["IT55555555555_00001.xml", "IT44444444444_00001.xml"]); pg.wait_for_timeout(900)
    check(len(STATE["calls"]) == n1 and stati(pg).get("Fattura n. A-1 del 28/11/2026") == "Fornitore nuovo · proposte di Claude", f"riaprendo l'app le proposte di Claude ci sono già: nessuna chiamata ({len(STATE['calls']) - n1})")
    top(pg).locator(".sh-foot .btn", has_text="Proposte di Claude (2)").click(); pg.wait_for_selector(".sheet .fe-prop")
    t = top(pg); txt = T(t.locator(".sh-body").inner_text())
    check("Fattura n. A-1 del 28/11/2026" in txt and "Molino Nuovo S.r.l. · fornitore nuovo" in txt and "FARINA DI GRANO TENERO TIPO 00 SACCO 25KG → Farina 00: 50 kg (1 PZ = 25 kg)" in txt
          and "→ articolo nuovo «Farina Manitoba W350»" in txt and "lotto MB2611, scade il 30/06/2027" in txt, f"il riepilogo: righe, conversioni, articoli nuovi, lotti ({txt[:500]})")
    w = [T(x) for x in t.locator(".fe-prop .note.warn").all_inner_texts()]
    check(len(w) == 2 and "Prezzo strano" in w[0] and "Claude dice: Il prezzo per kg è il doppio" in w[1] and "CONTRIBUTO TRASPORTO: non è merce, non si carica" in txt
          and "MOZZARELLA FIOR DI LATTE 1KG → articolo nuovo «Mozzarella fior di latte»" in txt and "lotto MZ123, scade il 10/12/2026" in txt, f"con gli avvisi sul burro, il trasporto che non si carica e la mozzarella nuova ({w})")
    pg.screenshot(path=str(SHOTS / "04-proposte-insieme.png"), full_page=True)
    t.locator(".sh-foot .btn.pri", has_text="Importa le 2 fatture").click(); pg.wait_for_timeout(1500)
    st = archivio(pg)
    forn = {f["nome"]: k for k, f in st["fornitori"].items()}
    arts = {a["nome"]: (k, a) for k, a in st["articoli"].items()}
    docs = {d["numero"]: d for d in st["documenti"].values() if d.get("numero") in ("A-1", "C-12")}
    mz = arts.get("Mozzarella fior di latte", (None, {}))
    rmz = [r for r in docs.get("C-12", {}).get("righe", []) if r["articoloId"] == mz[0]]
    check(len(docs) == 2 and "Caseificio Esempio S.r.l." in forn and "Molino Nuovo S.r.l." in forn and mz[1].get("fornitoreId") == forn.get("Caseificio Esempio S.r.l.") and mz[1].get("conservazione") == "frigo"
          and arts.get("Farina Manitoba W350", (None, {}))[1].get("fornitoreId") == forn.get("Molino Nuovo S.r.l.") and len(rmz) == 1 and rmz[0]["qta"] == 4 and rmz[0]["lotto"] == "MZ123" and rmz[0]["scadenza"] == "2026-12-10",
          "importate: i due fornitori nuovi, gli articoli nuovi con il loro fornitore, la mozzarella con lotto e scadenza")
    s = stati(pg)
    check(s.get("Fattura n. A-1 del 28/11/2026") == "Importata" and s.get("Fattura n. C-12 del 30/11/2026") == "Importata" and "Fatture importate" not in T(pg.locator("#toast").inner_text()) and top(pg).locator(".fe-prop").count() == 0,
          f"il riepilogo si chiude, nell'elenco sono importate ({s})")
    ctx.close()

    # 8. il ponte aggiornato mentre l'app è aperta: lo sa in pochi minuti, e Claude controlla
    STATE["fatture"] = False
    ctx, pg = newpage(br)
    pg.goto(URL); pg.wait_for_selector("#v-oggi"); pg.wait_for_timeout(1500)
    STATE["fatture"] = True
    pg.clock.set_fixed_time("2026-12-01T10:03:00+01:00")
    n0 = len(STATE["calls"]); importa(pg, ["IT88888888888_00001.xml"]); attendi_chiamate(pg, n0 + 1); attendi_sfondo(pg)
    check(len(STATE["calls"]) == n0 + 1 and stati(pg).get("Fattura n. B-5 del 26/11/2026") == "Fornitore nuovo · proposte di Claude", f"ponte aggiornato tre minuti fa: l'app lo sa, Claude controlla ({stati(pg)})")
    ctx.close()
    br.close()

print()
print("\n".join(errors) if errors else "Nessun errore in console")
print(f"{len(fails)} controlli falliti")
sys.exit(1 if fails or errors else 0)
