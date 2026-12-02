"""Prima nota: incassi del giorno e spese. I dati sono quelli di esempio dell'app al 2/12/2026, come un bar che li usa
da un mese (senza il segno «esempio»), senza l'incasso di ieri e senza quello del 20 novembre. In Oggi «Incasso di
ieri»; la foto della chiusura letta dal ponte (totale, contanti, elettronico, reparti con i nomi che il bar usa già,
aliquote), con la foto illeggibile e il tetto finito; l'incasso scritto a mano con il resto, i reparti proposti e i
controlli; il giorno che c'è già, il giorno di chiusura dai giorni che mancano; i numeri del mese ricontati qui, il
grafico, i filtri; la spesa (IVA scorporata, modifica, elimina con Annulla), l'altra entrata; la fattura elettronica di
una bolletta registrata come spesa con imponibile e IVA della fattura, che poi risulta già registrata; il file Excel
(fogli, formati, filtri, formule ricalcolate da LibreOffice se c'è); il computer con la voce nella barra laterale;
senza il ponte nuovo niente foto; l'assistente (prima_nota, registra_incasso, registra_spesa, elimina, apri).
Il ponte è finto, come in test_assistente_azioni.py."""
import functools, http.server, io, json, math, pathlib, re, shutil, socket, subprocess, sys, tempfile, threading, uuid
from urllib.parse import urlparse, parse_qs
from xml.sax.saxutils import escape
import openpyxl
from PIL import Image, ImageDraw
from playwright.sync_api import sync_playwright
sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))
from archivio import archivio

ROOT = pathlib.Path(__file__).resolve().parent.parent
SHOTS = ROOT / "test" / "screenshot"; SHOTS.mkdir(exist_ok=True)
DIR = SHOTS / "primanota"; DIR.mkdir(exist_ok=True)
fails, errors = [], []
def check(c, m):
    print(("OK   " if c else "FAIL ") + m)
    if not c: fails.append(m)
T = lambda s: " ".join(re.sub(r"[  ]", " ", s or "").split())
r2 = lambda x: math.floor(x * 100 + 0.5) / 100   # come Math.round(x * 100) / 100

# ---------- i dati: gli esempi dell'app al 2 dicembre, senza il segno «esempio» ----------
GEN = r"""
const fs = require('fs'), path = require('path'), vm = require('vm');
const src = ['core.js', 'esempi.js'].map(f => fs.readFileSync(path.join(process.argv[1], 'src', f), 'utf8')).join('\n');
const ctx = {console, Intl, Date, Math, JSON, Map, Set, Array, Object, String, Number, isNaN, isFinite, Promise, setTimeout};
vm.createContext(ctx); vm.runInContext(src + ';globalThis.__b = buildSample;', ctx);
const d = ctx.__b('2026-12-02');
for (const c of Object.values(d)) for (const v of Object.values(c)) delete v.esempio;
process.stdout.write(JSON.stringify(d));
"""
SEED = json.loads(subprocess.run(["node", "-e", GEN, str(ROOT)], capture_output=True, text=True, check=True).stdout)
del SEED["incassi"]["2026-12-01"], SEED["incassi"]["2026-11-20"]   # ieri e il 20 novembre mancano

# ---------- il ponte finto ----------
STATE = {"calls": [], "copione": [], "chiusura": True, "lettura": None, "risposte": {}}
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
            r = {"ok": True, "bar": "Bar Aurora", "tetto": 200, "usate": 0, "rimaste": 200, "versione": 13 if STATE["chiusura"] else 12, "lettura": True,
                 "servizio": {"stato": "attivo", "fase": "libero"}, "avvisi": [], "contatto": "", "assistente": True, "assistenteTetto": 100, "assistenteRimaste": 100,
                 "fatture": False, **({"chiusura": True} if STATE["chiusura"] else {})}
        self.out(200, json.dumps(r).encode())
    def do_POST(self):
        if urlparse(self.path).path != "/macros/s/PROVA/exec": return self.out(404)
        body = json.loads(self.rfile.read(int(self.headers.get("Content-Length", 0))) or b"{}")
        STATE["calls"].append({"post": body})
        if body.get("cosa") == "chiusura": r = STATE["lettura"] or {"ok": False, "errore": "claude"}
        elif body.get("cosa") == "assistente":
            if not STATE["copione"]: r = {"ok": True, "contenuto": [{"type": "text", "text": "(nessuna risposta preparata)"}], "fine": "end_turn"}
            else: x = STATE["copione"].pop(0); r = x(body) if callable(x) else x
            r.setdefault("rimaste", 99)
        else: r = {"ok": False, "errore": "claude"}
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
SEED["impostazioni"] = {"generale": {"nome": "Bar Aurora", "registrato": 1}, "claude": {"url": PONTE, "codice": "BF-7KQ3-M9XT"}}
INIT = "if (location.protocol === 'http:' && !localStorage.getItem('barista-flow-v1')) localStorage.setItem('barista-flow-v1', %s);" % json.dumps(json.dumps(SEED))

def posts(cosa=None): return [c["post"] for c in STATE["calls"] if "post" in c and (cosa is None or c["post"].get("cosa") == cosa)]
def lettura(**dati):
    base = {"leggibile": True, "data": "", "totale": 0, "contanti": 0, "elettronico": 0, "nonRiscosso": 0, "documenti": 0, "reparti": [], "aliquote": [], "nota": "", "dubbi": []}
    return {"ok": True, "dati": {**base, **dati}, "tetto": 200, "rimaste": 180}
def testo(t): return {"type": "text", "text": t}
def usa(_strumento, **inp): return {"type": "tool_use", "id": "toolu_" + uuid.uuid4().hex[:10], "name": _strumento, "input": inp}
def risposta(*blocchi): return {"ok": True, "contenuto": list(blocchi), "fine": "tool_use" if any(b["type"] == "tool_use" for b in blocchi) else "end_turn"}
def risultati(body): return [json.loads(b["content"]) for b in body["messaggi"][-1]["content"] if b["type"] == "tool_result"]

# la foto della chiusura (il ponte finto non la guarda) e la fattura elettronica di una bolletta della luce, IVA 22%
FOTO = DIR / "chiusura.jpg"
im = Image.new("RGB", (900, 1600), (250, 250, 245)); d = ImageDraw.Draw(im)
for i, r in enumerate(["CHIUSURA GIORNALIERA", "01-12-2026", "CAFFETTERIA 512,10", "PASTICCERIA 498,00", "BEVANDE 300,00", "GELATI 48,40", "TOTALE 1358,50"]): d.text((80, 120 + i * 90), r, fill=(0, 0, 0))
im.save(FOTO, "JPEG")
def bolletta(numero, data):
    righe = [("Energia elettrica, consumi di novembre", 100.00), ("Oneri di sistema", 20.00)]
    linee = "".join(f"<DettaglioLinee><NumeroLinea>{i}</NumeroLinea><Descrizione>{escape(t)}</Descrizione><PrezzoUnitario>{v:.6f}</PrezzoUnitario><PrezzoTotale>{v:.2f}</PrezzoTotale><AliquotaIVA>22.00</AliquotaIVA></DettaglioLinee>" for i, (t, v) in enumerate(righe, 1))
    return f"""<?xml version="1.0" encoding="UTF-8"?>
<p:FatturaElettronica versione="FPR12" xmlns:p="http://ivaservizi.agenziaentrate.gov.it/docs/xsd/fatture/v1.2">
<FatturaElettronicaHeader>
<DatiTrasmissione><IdTrasmittente><IdPaese>IT</IdPaese><IdCodice>09876543210</IdCodice></IdTrasmittente><ProgressivoInvio>0007</ProgressivoInvio><FormatoTrasmissione>FPR12</FormatoTrasmissione><CodiceDestinatario>0000000</CodiceDestinatario></DatiTrasmissione>
<CedentePrestatore><DatiAnagrafici><IdFiscaleIVA><IdPaese>IT</IdPaese><IdCodice>09876543210</IdCodice></IdFiscaleIVA><Anagrafica><Denominazione>Energia Chiara S.p.A.</Denominazione></Anagrafica><RegimeFiscale>RF01</RegimeFiscale></DatiAnagrafici>
<Sede><Indirizzo>Via dei Mille</Indirizzo><NumeroCivico>8</NumeroCivico><CAP>89100</CAP><Comune>Reggio Calabria</Comune><Provincia>RC</Provincia><Nazione>IT</Nazione></Sede></CedentePrestatore>
<CessionarioCommittente><DatiAnagrafici><IdFiscaleIVA><IdPaese>IT</IdPaese><IdCodice>01234567890</IdCodice></IdFiscaleIVA><Anagrafica><Denominazione>Bar Aurora</Denominazione></Anagrafica></DatiAnagrafici><Sede><Indirizzo>Via Roma 1</Indirizzo><CAP>89022</CAP><Comune>Cittanova</Comune><Provincia>RC</Provincia><Nazione>IT</Nazione></Sede></CessionarioCommittente>
</FatturaElettronicaHeader>
<FatturaElettronicaBody>
<DatiGenerali><DatiGeneraliDocumento><TipoDocumento>TD01</TipoDocumento><Divisa>EUR</Divisa><Data>{data}</Data><Numero>{numero}</Numero><ImportoTotaleDocumento>146.40</ImportoTotaleDocumento></DatiGeneraliDocumento></DatiGenerali>
<DatiBeniServizi>{linee}<DatiRiepilogo><AliquotaIVA>22.00</AliquotaIVA><ImponibileImporto>120.00</ImponibileImporto><Imposta>26.40</Imposta><EsigibilitaIVA>I</EsigibilitaIVA></DatiRiepilogo></DatiBeniServizi>
</FatturaElettronicaBody>
</p:FatturaElettronica>""".encode("utf-8")
XML = DIR / "IT09876543210_00007.xml"; XML.write_bytes(bolletta("E/2026/88123", "2026-11-28"))

# ---------- i conti del mese, rifatti qui come li fa l'app ----------
def senza_iva_inc(x):
    if x.get("chiuso"): return 0
    al = [a for a in x.get("aliquote", []) if a["imponibile"] > 0]
    return r2(sum(a["imponibile"] for a in al)) if al else r2(x["totale"] / 1.1)
def netto_spesa(s):
    if s.get("imponibile") is not None: return r2(s["imponibile"])
    a = s.get("aliquota") or 0
    return r2(s["importo"] / (1 + a / 100)) if a > 0 else r2(s["importo"])
def conti(st, da, a):
    dentro = lambda d: da <= d <= a
    inc = [x for x in st.get("incassi", {}).values() if dentro(x["data"]) and not x.get("chiuso")]
    docs = [x for x in st["documenti"].values() if x["tipo"] in ("fattura", "ddt", "scontrino") and not x.get("soloPrezzi") and dentro(x["data"])]
    sp = [x for x in st.get("spese", {}).values() if dentro(x["data"])]
    c = {"lordo": r2(sum(x["totale"] for x in inc)), "netto": r2(sum(senza_iva_inc(x) for x in inc)), "giorni": len(inc),
         "merce": r2(sum(r2(sum((r.get("importo") or 0) for r in x.get("righe", []))) for x in docs)),
         "spese": r2(sum(netto_spesa(x) for x in sp if x.get("verso") != "entrata")), "entrate": r2(sum(netto_spesa(x) for x in sp if x.get("verso") == "entrata"))}
    c["resta"] = r2(c["netto"] + c["entrate"] - c["merce"] - c["spese"])
    return c
def euro(s):   # «12.399 €», «−5534 €», «1358,50 €» → numero
    s = s.replace("−", "-").replace("€", "").replace(".", "").replace(",", ".").strip()
    return float(re.sub(r"[^\d.\-]", "", s))

def newpage(br, w=390, h=844, seed_init=INIT):
    ctx = br.new_context(viewport={"width": w, "height": h}, device_scale_factor=2 if w < 900 else 1, timezone_id="Europe/Rome", locale="it-IT", has_touch=w < 900, accept_downloads=True)
    pg = ctx.new_page(); pg.clock.set_fixed_time("2026-12-02T10:00:00+01:00")
    pg.add_init_script(seed_init)
    pg.on("pageerror", lambda e: errors.append(f"pageerror: {e}"))
    pg.on("console", lambda m: errors.append(f"console.{m.type}: {m.text}") if m.type in ("error", "warning") and "favicon" not in m.text else None)
    return ctx, pg
top = lambda pg: pg.locator(".sheet-wrap").last
def titolo(pg): return T(top(pg).locator(".sh-head h2").inner_text()) if pg.locator(".sheet-wrap").count() else ""
def toast(pg): return T(pg.locator("#toast .toast").last.inner_text()) if pg.locator("#toast .toast").count() else ""
def via_toast(pg): pg.evaluate("document.querySelectorAll('#toast .toast').forEach(t => t.remove())")
def ferr(pg): return T(top(pg).locator("#ferr").inner_text())
def salva(pg, attesa=450): via_toast(pg); top(pg).locator(".sh-foot [data-act=save]").click(); pg.wait_for_timeout(attesa)
def si(pg): top(pg).locator('[data-act=ask][data-v="1"]').click(); pg.wait_for_timeout(450)
def campo(pg, k): return top(pg).locator(f':is(input, select, textarea)[data-k="{k}"]')
def vai(pg, vista):
    pg.goto("about:blank"); pg.goto(URL + "#" + vista); pg.wait_for_selector("#v-" + vista); pg.wait_for_timeout(500)
def chiudi_tutto(pg):
    for _ in range(8):
        if not pg.locator(".sheet-wrap").count(): return
        ok = pg.locator('.sheet-wrap [data-act=ask][data-v="1"]')
        if ok.count(): ok.last.click()
        else: pg.keyboard.press("Escape")
        pg.wait_for_timeout(250)
dati = archivio
def mese(pg, d):   # sposta il mese della Prima nota
    pg.locator(f"#v-primanota [data-act=pn-mese][data-d='{d}']").click(); pg.wait_for_timeout(300)

with sync_playwright() as p:
    br = p.chromium.launch(executable_path="/usr/bin/google-chrome")
    ctx, pg = newpage(br)

    # 1. Oggi: l'incasso di ieri manca
    vai(pg, "oggi")
    riga = pg.locator("#pn-ieri")
    check(riga.count() == 1 and "Incasso di ieri" in T(riga.inner_text()) and "Fotografa la chiusura di cassa o scrivi il totale" in T(riga.inner_text()), f"in Oggi «Incasso di ieri» ({T(riga.inner_text()) if riga.count() else '—'})")
    riga.locator(".btn").click(); pg.wait_for_timeout(400)
    check(titolo(pg) == "Incasso del giorno" and campo(pg, "data").input_value() == "2026-12-01" and top(pg).locator('.dchip[aria-pressed=true]').inner_text() == "Ieri", "«Registra» apre l’incasso di ieri")
    reps = [top(pg).locator(f'[data-k="reparti.{i}.nome"]').input_value() for i in range(top(pg).locator(".pn-rep").count())]
    check(reps == ["Caffetteria", "Pasticceria", "Bevande", "Salato"], f"i reparti dell’ultimo incasso già scritti ({reps})")
    check(top(pg).locator("input[data-file=chiusura]").count() == 1 and "Claude legge totale, contanti, elettronico e reparti" in T(top(pg).locator(".pn-leggi").inner_text()), "c’è «Fotografa la chiusura»")
    pg.screenshot(path=str(DIR / "01-incasso-nuovo.png"))

    # 2. la foto della chiusura: illeggibile, tetto finito, poi letta
    STATE["lettura"] = lettura(leggibile=False)
    top(pg).locator("input[data-file=chiusura]").set_input_files(str(FOTO)); pg.wait_for_function("!document.querySelector('.pn-leggi [aria-busy]')", timeout=10000); pg.wait_for_timeout(300)
    n = T(top(pg).locator(".pn-leggi .note").inner_text())
    check("non trovo una chiusura di cassa leggibile" in n and campo(pg, "totale").input_value() == "", f"foto illeggibile: lo dice e non scrive niente ({n})")
    STATE["lettura"] = {"ok": False, "errore": "tetto", "tetto": 200, "rimaste": 0}
    top(pg).locator("input[data-file=chiusura]").set_input_files(str(FOTO)); pg.wait_for_timeout(900)
    n = T(top(pg).locator(".pn-leggi .note").inner_text())
    check("Le foto di questo mese sono finite (200)" in n and "scrivi il totale a mano" in n, f"tetto finito ({n})")
    STATE["lettura"] = lettura(data="2026-12-01", totale=1358.5, contanti=612.3, elettronico=746.2, documenti=312,
        reparti=[{"nome": "CAFFETTERIA", "importo": 512.1}, {"nome": "Pasticceria", "importo": 498}, {"nome": "Bevande", "importo": 300}, {"nome": "Gelati", "importo": 48.4}],
        aliquote=[{"aliquota": 10, "imponibile": 1171.36, "imposta": 117.14}, {"aliquota": 22, "imponibile": 57.38, "imposta": 12.62}])
    n0 = len(posts("chiusura"))
    top(pg).locator("input[data-file=chiusura]").set_input_files(str(FOTO)); pg.wait_for_timeout(900)
    b = posts("chiusura")[-1]
    check(len(posts("chiusura")) == n0 + 1 and b["codice"] == "BF-7KQ3-M9XT" and len(b["foto"]) == 1 and b["foto"][0]["tipo"] == "image/jpeg" and b["reparti"] == ["Caffetteria", "Pasticceria", "Bevande", "Salato"],
          f"al ponte: cosa «chiusura», la foto e i reparti del bar ({ {k: v for k, v in b.items() if k != 'foto'} })")
    n = T(top(pg).locator(".pn-leggi .note").inner_text())
    check(n.startswith("Dalla chiusura del 01/12/2026: totale 1358,50 €, contanti 612,30 €, elettronico 746,20 €, 4 reparti. Controlla prima di salvare.") and "Restano" not in n, f"la nota della lettura ({n})")
    vals = {k: campo(pg, k).input_value() for k in ("totale", "contanti", "elettronico")}
    reps = [(top(pg).locator(f'[data-k="reparti.{i}.nome"]').input_value(), top(pg).locator(f'[data-k="reparti.{i}.importo"]').input_value()) for i in range(top(pg).locator(".pn-rep").count())]
    check(vals == {"totale": "1358,5", "contanti": "612,3", "elettronico": "746,2"}, f"totale, contanti ed elettronico scritti ({vals})")
    check(reps == [("Caffetteria", "512,1"), ("Pasticceria", "498"), ("Bevande", "300"), ("Gelati", "48,4")], f"reparti letti, con il nome che il bar usa già ({reps})")
    h = T(top(pg).locator("#pn-netto").inner_text())
    check(h == "Senza IVA 1228,74 €, con le aliquote della chiusura." and "IVA dalla chiusura: 10% su 1171,36 €" in T(top(pg).locator(".pn-altro").inner_text()), f"senza IVA con le aliquote lette ({h})")
    check(T(top(pg).locator("#pn-rep-som").inner_text()) == "I reparti fanno 1358,50 €: tornano con il totale.", "i reparti tornano con il totale")
    pg.screenshot(path=str(DIR / "02-chiusura-letta.png"))
    salva(pg)
    x = dati(pg)["incassi"].get("2026-12-01")
    check(x and x["totale"] == 1358.5 and x["contanti"] == 612.3 and x["elettronico"] == 746.2 and x["fonte"] == "foto" and x["documenti"] == 312 and len(x["aliquote"]) == 2 and [r["nome"] for r in x["reparti"]] == ["Caffetteria", "Pasticceria", "Bevande", "Gelati"],
          f"incasso di ieri salvato dalla foto ({ {k: v for k, v in (x or {}).items() if k not in ('t', 'creato')} })")
    check(toast(pg) == "Incasso di ieri registrato: 1358,50 €" and not pg.locator(".sheet-wrap").count(), f"messaggio ({toast(pg)})")
    check(pg.locator("#pn-ieri").count() == 0, "in Oggi l’incasso di ieri non c’è più")

    # 3. a mano: oggi, con i controlli, il resto e i reparti
    vai(pg, "primanota")
    pg.locator("#v-primanota .ph [data-act=new-incasso]").click(); pg.wait_for_timeout(400)
    check(campo(pg, "data").input_value() == "2026-12-02", "ieri c’è: il modulo propone oggi")
    reps = [top(pg).locator(f'[data-k="reparti.{i}.nome"]').input_value() for i in range(top(pg).locator(".pn-rep").count())]
    check(reps == ["Caffetteria", "Pasticceria", "Bevande", "Gelati"], f"proposti i reparti dell’incasso di ieri ({reps})")
    salva(pg)
    check(ferr(pg) == "Scrivi il totale della giornata.", f"senza totale: {ferr(pg)}")
    campo(pg, "totale").fill("450"); campo(pg, "contanti").fill("500"); pg.wait_for_timeout(150)
    salva(pg)
    check(ferr(pg) == "Contanti, elettronico e non riscosso superano il totale: controlla.", f"contanti oltre il totale: {ferr(pg)}")
    campo(pg, "contanti").fill("200"); pg.wait_for_timeout(150)
    check(T(top(pg).locator("#pn-cassa").inner_text()) == "Il resto, 250,00 €, si segna come elettronico." and T(top(pg).locator("#pn-netto").inner_text()) == "Senza IVA 409,09 €, scorporando l’IVA del 10% sulle vendite.", "il resto è elettronico; senza IVA con l’IVA delle Impostazioni")
    campo(pg, "reparti.0.importo").fill("200"); pg.wait_for_timeout(150)
    salva(pg)
    check(ferr(pg) == "Scrivi l’incasso di Pasticceria, Bevande, Gelati, o togli quei reparti.", f"reparti senza importo: {ferr(pg)}")
    for i in (3, 2, 1): top(pg).locator(f'[data-act=pn-rep-via][data-i="{i}"]').click(); pg.wait_for_timeout(200)
    check(top(pg).locator(".pn-rep").count() == 1 and T(top(pg).locator("#pn-rep-som").inner_text()) == "I reparti fanno 200,00 €, il totale è 450,00 €.", "tolti tre reparti; la somma non torna e lo dice")
    campo(pg, "data").fill("2026-12-03"); pg.wait_for_timeout(150); salva(pg)
    check(ferr(pg) == "L’incasso si registra per oggi o per un giorno passato.", f"domani no: {ferr(pg)}")
    top(pg).locator('.dchip[data-v="2026-12-02"]').click(); pg.wait_for_timeout(150)
    salva(pg)
    check("I reparti fanno 200,00 €, il totale è 450,00 €. Salvo lo stesso?" in T(top(pg).inner_text()), "chiede se salvare con i reparti che non tornano")
    si(pg)
    x = dati(pg)["incassi"].get("2026-12-02")
    check(x and x["totale"] == 450 and x["contanti"] == 200 and x["elettronico"] == 250 and x["reparti"] == [{"nome": "Caffetteria", "importo": 200}] and x["fonte"] == "mano" and toast(pg) == "Incasso di oggi registrato: 450,00 €",
          f"salvato a mano ({x and {k: x[k] for k in ('totale', 'contanti', 'elettronico', 'reparti', 'fonte')}}, {toast(pg)})")

    # 4. il giorno che c'è già: avviso e conferma
    mese(pg, -1)
    pg.locator("#v-primanota .ph [data-act=new-incasso]").click(); pg.wait_for_timeout(400)
    campo(pg, "data").fill("2026-11-30"); pg.wait_for_timeout(200)
    a = top(pg).locator("#pn-altro")
    check(a.is_visible() and T(a.inner_text()) == "C’è già l’incasso del 30/11/2026 (388,24 €): salvando lo sostituisci.", f"avviso del giorno già registrato ({T(a.inner_text())})")
    campo(pg, "totale").fill("400"); pg.wait_for_timeout(100)
    for i in range(top(pg).locator(".pn-rep").count() - 1, -1, -1): top(pg).locator(f'[data-act=pn-rep-via][data-i="{i}"]').click(); pg.wait_for_timeout(150)
    salva(pg)
    check("C’è già l’incasso del 30/11/2026 (388,24 €). Lo sostituisco?" in T(top(pg).inner_text()), "prima di sostituire chiede")
    si(pg)
    x = dati(pg)["incassi"]["2026-11-30"]
    check(x["totale"] == 400 and "reparti" not in x and "contanti" not in x, f"sostituito ({ {k: x.get(k) for k in ('totale', 'reparti', 'contanti')} })")

    # 5. i giorni che mancano e il giorno di chiusura
    m = pg.locator("#v-primanota .pn-manca")
    check(m.count() == 1 and T(m.inner_text()).startswith("Un giorno senza incasso:") and [T(x) for x in m.locator(".dchip").all_inner_texts()] == ["20"], f"novembre: manca il 20 ({T(m.inner_text()) if m.count() else '—'})")
    bars = pg.locator("#v-primanota .pn-bar")
    cls = lambda i: bars.nth(i).get_attribute("class")
    check(bars.count() == 30 and cls(0) == "pn-bar dopo" and cls(19) == "pn-bar vuoto" and cls(20) == "pn-bar", f"il grafico: prima del primo incasso niente, il 20 vuoto ({cls(0)}, {cls(19)}, {cls(20)})")
    m.locator(".dchip").first.click(); pg.wait_for_timeout(400)
    check(campo(pg, "data").input_value() == "2026-11-20", "toccando il 20 si registra quel giorno")
    campo(pg, "chiuso").check(); pg.wait_for_timeout(200)
    check(campo(pg, "totale").count() == 0 and T(top(pg).locator(".sh-foot .pri").inner_text()) == "Segna il giorno di chiusura", "giorno di chiusura: niente importi")
    salva(pg)
    x = dati(pg)["incassi"]["2026-11-20"]
    check(x.get("chiuso") is True and "totale" not in x and toast(pg) == "Segnato: venerdì 20 novembre il bar era chiuso", f"chiusura salvata ({x}, {toast(pg)})")
    check(pg.locator("#v-primanota .pn-manca").count() == 0 and cls(19) == "pn-bar chiuso", "non manca più niente; nel grafico il 20 è chiuso")

    # 6. i numeri di novembre, ricontati qui
    st = dati(pg); c = conti(st, "2026-11-01", "2026-11-30")
    f = T(pg.locator("#v-primanota .finding").inner_text())
    nums = [euro(x) for x in re.findall(r"[\d.]+(?:,\d+)? €", f)]
    check(f.startswith("A novembre sono entrati") and len(nums) == 3 and abs(nums[0] - (c["netto"] + c["entrate"])) <= .5 and abs(nums[1] - (c["merce"] + c["spese"])) <= .5 and abs(nums[2] - c["resta"]) <= .5,
          f"la frase del mese torna con i conti ({f} · {c})")
    tiles = [T(x) for x in pg.locator("#v-primanota .pn-stats .stat").all_inner_texts()]
    check(len(tiles) == 4 and f"Incassi in {c['giorni']} giorni" in tiles[0] and abs(euro(tiles[0].split(" Incassi")[0]) - c["netto"]) <= .5 and abs(euro(tiles[1].split(" Merce")[0]) - c["merce"]) <= .5
          and abs(euro(tiles[2].split(" Spese")[0]) - c["spese"]) <= .5 and tiles[3].endswith("Resta"), f"i quattro numeri ({tiles})")
    check(pg.locator("#v-primanota [data-act=pn-mese][data-d='-1']").is_disabled() and not pg.locator("#v-primanota [data-act=pn-mese][data-d='1']").is_disabled(), "prima di novembre non c’è niente: «Mese prima» spento")
    giorni = [T(x) for x in pg.locator("#v-primanota .pn-g .grp-h b").all_inner_texts()]
    check(giorni[0] == "Lunedì 30 novembre" and giorni[-1] == "Giovedì 5 novembre", f"i giorni, dal più recente ({giorni[0]} … {giorni[-1]})")
    for f_, k in [("inc", "inc"), ("sp", "sp"), ("doc", "doc")]:
        pg.locator(f"#v-primanota .pn-filtri [data-v={f_}]").click(); pg.wait_for_timeout(250)
        ks = set(pg.locator("#v-primanota .pn-g .row[data-az]").evaluate_all("rs => rs.map(r => r.dataset.az)"))
        check(ks == {k}, f"filtro {f_}: solo le sue righe ({ks})")
    pg.locator("#v-primanota .pn-filtri [data-v='']").click(); pg.wait_for_timeout(250)
    pg.screenshot(path=str(DIR / "03-novembre.png"), full_page=False)

    # 7. una spesa a mano: IVA scorporata, modifica, elimina e Annulla; un'altra entrata
    pg.locator("#v-primanota .ph [data-act=new-spesa]").click(); pg.wait_for_timeout(400)
    check(titolo(pg) == "Nuova spesa" and campo(pg, "data").input_value() == "2026-12-02", "spesa nuova, con oggi")
    campo(pg, "descrizione").fill("Gas, conguaglio"); campo(pg, "categoria").select_option("utenze"); campo(pg, "importo").fill("122"); campo(pg, "aliquota").select_option("22"); campo(pg, "pagamento").select_option("bonifico"); pg.wait_for_timeout(150)
    check(T(top(pg).locator("#pn-sp-netto").inner_text()) == "Senza IVA 100,00 €, IVA 22,00 €.", "IVA scorporata mentre si scrive")
    salva(pg)
    sp = [s for s in dati(pg)["spese"].items() if s[1]["descrizione"] == "Gas, conguaglio"]
    sid = sp[0][0] if sp else ""; sp = [s[1] for s in sp]
    check(len(sp) == 1 and sp[0]["categoria"] == "utenze" and sp[0]["importo"] == 122 and sp[0]["aliquota"] == 22 and sp[0]["pagamento"] == "bonifico" and sp[0]["verso"] == "uscita" and toast(pg) == "Spesa registrata nella Prima nota: 122,00 €",
          f"spesa salvata ({sp and sp[0]}, {toast(pg)})")
    check(T(pg.locator("#v-primanota .pn-mese b").inner_text()) == "Dicembre 2026", "dopo una nuova registrazione si torna sul mese di oggi")
    row = pg.locator("#v-primanota .row[data-az=sp]", has_text="Gas, conguaglio")
    check(row.count() == 1 and "−100,00 €" in T(row.inner_text()) and "122,00 € con IVA" in T(row.inner_text()), f"nella lista, senza IVA ({T(row.inner_text()) if row.count() else '—'})")
    row.locator(".row-main").click(); pg.wait_for_timeout(400)
    check(titolo(pg) == "Spesa" and campo(pg, "importo").input_value() == "122", "la spesa si riapre")
    campo(pg, "importo").fill("244"); salva(pg)
    check(dati(pg)["spese"][sid]["importo"] == 244 and toast(pg) == "Salvato", "modificata")
    row.locator("[data-act=azioni]").click(); pg.wait_for_timeout(300)
    top(pg).locator("[data-act=del-spesa]").click(); pg.wait_for_timeout(300)
    check("Elimino «Gas, conguaglio» (244,00 €) dalla Prima nota?" in T(top(pg).inner_text()), "eliminare chiede conferma")
    si(pg)
    check(sid not in dati(pg)["spese"] and toast(pg).startswith("Spesa eliminata"), "eliminata")
    pg.locator("#toast .toast button", has_text="Annulla").click(); pg.wait_for_timeout(500)
    check(dati(pg)["spese"].get(sid, {}).get("importo") == 244, "Annulla la rimette")
    pg.locator("#v-primanota .ph [data-act=new-spesa]").click(); pg.wait_for_timeout(400)
    top(pg).locator('[data-act=fseg][data-k=verso][data-v=entrata]').click(); pg.wait_for_timeout(200)
    check(titolo(pg) == "Nuova entrata" and campo(pg, "categoria").count() == 0, "l’entrata non ha la voce")
    campo(pg, "importo").fill("380"); campo(pg, "aliquota").select_option("10"); salva(pg)
    check(ferr(pg) == "Scrivi che entrata è.", f"l’entrata vuole la descrizione: {ferr(pg)}")
    campo(pg, "descrizione").fill("Rinfresco per una comunione"); salva(pg)
    e = [s for s in dati(pg)["spese"].values() if s["descrizione"] == "Rinfresco per una comunione"]
    check(len(e) == 1 and e[0]["verso"] == "entrata" and "categoria" not in e[0] and toast(pg) == "Entrata registrata nella Prima nota: 380,00 €", f"entrata salvata ({e and e[0]})")
    row = pg.locator("#v-primanota .row[data-az=sp]", has_text="Rinfresco")
    check("+345,45 €" in T(row.inner_text()), f"l’entrata è in più ({T(row.inner_text())})")

    # 8. dalla fattura elettronica di una bolletta: spesa con imponibile e IVA della fattura
    vai(pg, "acquisti")
    pg.locator("main .btn", has_text="Importa fatture").click(); pg.wait_for_timeout(300)
    pg.set_input_files(".sheet input[data-file=fe]", [str(XML)]); pg.wait_for_selector(".sheet .list .row"); pg.wait_for_timeout(300)
    pg.locator(".sheet .list .row").first.click(); pg.wait_for_timeout(500)
    link = top(pg).locator(".pn-fe-link [data-act=pn-spesa-fe]")
    check(titolo(pg) == "Fattura n. E/2026/88123" and link.count() == 1 and T(link.inner_text()) == "Non è merce? Registrala come spesa", f"nella fattura: «Non è merce? Registrala come spesa» ({titolo(pg)})")
    link.click(); pg.wait_for_timeout(400)
    n = T(top(pg).locator(".note").first.inner_text())
    check(titolo(pg) == "Nuova spesa" and n == "Dalla fattura n. E/2026/88123 di Energia Chiara S.p.A.: imponibile 120,00 €, IVA 26,40 €, totale 146,40 €." and campo(pg, "importo").count() == 0,
          f"la spesa già compilata dalla fattura ({n})")
    check(campo(pg, "categoria").input_value() == "utenze" and campo(pg, "descrizione").input_value() == "Energia Chiara S.p.A." and campo(pg, "data").input_value() == "2026-11-28", "voce indovinata (utenze), descrizione e data della fattura")
    pg.screenshot(path=str(DIR / "04-spesa-da-fattura.png"))
    campo(pg, "descrizione").fill("Bolletta della luce di novembre"); salva(pg, 700)
    s = [x for x in dati(pg)["spese"].values() if x.get("fe")]
    check(len(s) == 1 and s[0]["imponibile"] == 120 and s[0]["iva"] == 26.4 and s[0]["importo"] == 146.4 and s[0]["fornitore"] == {"nome": "Energia Chiara S.p.A.", "piva": "09876543210"} and s[0]["numero"] == "E/2026/88123"
          and s[0]["fe"] == "09876543210|E/2026/88123|2026-11-28" and s[0]["categoria"] == "utenze", f"spesa dalla fattura ({s and s[0]})")
    check(titolo(pg) == "Importa fatture" and "Registrata come spesa" in T(top(pg).locator(".list").inner_text()), f"si torna all’elenco: «Registrata come spesa» ({titolo(pg)})")
    check(not any(d.get("numero") == "E/2026/88123" for d in dati(pg)["documenti"].values()) and not any(f["nome"].startswith("Energia Chiara") for f in dati(pg)["fornitori"].values()), "niente in magazzino né fornitore nuovo")
    chiudi_tutto(pg)
    pg.locator("main .btn", has_text="Importa fatture").click(); pg.wait_for_timeout(300)
    pg.set_input_files(".sheet input[data-file=fe]", [str(XML)]); pg.wait_for_selector(".sheet .list .row"); pg.wait_for_timeout(300)
    check("Già registrata come spesa" in T(top(pg).locator(".list").inner_text()), "ricaricata: «Già registrata come spesa»")
    chiudi_tutto(pg)
    vai(pg, "primanota"); mese(pg, -1)
    r = pg.locator("#v-primanota .row[data-az=sp]", has_text="Bolletta della luce di novembre")
    check(r.count() == 1 and "−120,00 €" in T(r.inner_text()) and "146,40 € con IVA" in T(r.inner_text()), f"in novembre, senza IVA ({T(r.inner_text()) if r.count() else '—'})")

    # 9. il file Excel: dal 1° novembre a oggi
    pg.locator("#v-primanota [data-act=pn-excel]").click(); pg.wait_for_timeout(300)
    per = [T(x) for x in top(pg).locator("[data-k=per]").all_inner_texts()]
    check(titolo(pg) == "Esporta in Excel" and per == ["Novembre 2026", "Tutto il 2026", "Altro"], f"il periodo: il mese della pagina, l’anno, altro ({per})")
    top(pg).locator("[data-act=fseg][data-k=per][data-v=altro]").click(); pg.wait_for_timeout(200)
    campo(pg, "da").fill("2026-11-01"); campo(pg, "a").fill("2026-12-02")
    with pg.expect_download() as dl:
        top(pg).locator(".sh-foot [data-act=save]").click()
    xf = DIR / "prima-nota.xlsx"; dl.value.save_as(xf)
    check(dl.value.suggested_filename == "Prima nota Bar Aurora dal 01-11-2026 al 02-12-2026.xlsx", f"nome del file ({dl.value.suggested_filename})")
    wb = openpyxl.load_workbook(xf)
    check(wb.sheetnames == ["Riepilogo", "Prima nota", "Incassi", "Spese per voce"] and wb.properties.title == "Prima nota dal 01/11/2026 al 02/12/2026" and wb.properties.creator == "Barista Flow", f"fogli e proprietà ({wb.sheetnames})")
    st = dati(pg); cn, cd = conti(st, "2026-11-01", "2026-11-30"), conti(st, "2026-12-01", "2026-12-02")
    ws = wb["Prima nota"]; rows = list(ws.iter_rows(values_only=True))
    check(rows[0] == ("Data", "Movimento", "Voce", "Descrizione", "Documento", "Pagamento", "Entrate senza IVA", "Uscite senza IVA", "IVA", "Totale con IVA") and ws.freeze_panes == "A2" and ws.auto_filter.ref == f"A1:J{len(rows) - 3}",
          f"Prima nota: intestazione, ferma in alto, filtri ({ws.freeze_panes}, {ws.auto_filter.ref})")
    check(all(c.font.b for c in ws[1]) and ws["A2"].number_format == "dd/mm/yyyy" and ws["A2"].is_date and "€" in ws["G2"].number_format, f"grassetto, date vere, euro ({ws['A2'].number_format}, {ws['G2'].number_format})")
    corpo = rows[1:-3]
    ent, usc = r2(sum(r[6] or 0 for r in corpo)), r2(sum(r[7] or 0 for r in corpo))
    check(abs(ent - (cn["netto"] + cn["entrate"] + cd["netto"] + cd["entrate"])) < .02 and abs(usc - (cn["merce"] + cn["spese"] + cd["merce"] + cd["spese"])) < .02, f"entrate {ent} e uscite {usc} come nella pagina")
    tot, resta = rows[-3], rows[-1]
    check(tot[0] == "Totale" and tot[6] == f"=SUBTOTAL(9,G2:G{len(rows) - 3})" and tot[7] == f"=SUBTOTAL(9,H2:H{len(rows) - 3})" and tot[8] is None and resta[0] == "Resta, senza IVA" and resta[6] == f"=G{len(rows) - 2}-H{len(rows) - 2}",
          f"totali con SUBTOTALE (seguono i filtri) e quello che resta ({tot[6]}, {resta[6]})")
    chiusa = [r for r in rows if r[2] == "Incasso del giorno" and r[0].strftime("%Y-%m-%d") == "2026-11-20"]
    check(not chiusa, "il giorno di chiusura non è un movimento")
    ws = wb["Incassi"]; rows = list(ws.iter_rows(values_only=True))
    check(rows[0][:7] == ("Data", "Giorno", "Totale con IVA", "Contanti", "Elettronico", "Non riscosso", "Senza IVA") and "Gelati" in rows[0] and rows[0][-3:] == ("Scontrini", "Note", "Da dove"), f"Incassi: colonne con i reparti ({rows[0]})")
    r20 = next(r for r in rows[1:] if r[0] and not isinstance(r[0], str) and r[0].strftime("%Y-%m-%d") == "2026-11-20")
    r1 = next(r for r in rows[1:] if r[0] and not isinstance(r[0], str) and r[0].strftime("%Y-%m-%d") == "2026-12-01")
    gi = rows[0].index("Gelati")
    check(r20[1] == "venerdì" and r20[2] is None and r20[-2].startswith("Chiuso") and r1[2] == 1358.5 and r1[6] == 1228.74 and r1[gi] == 48.4 and r1[-1] == "Letto dalla foto della chiusura", f"il giorno chiuso e quello letto dalla foto ({r20}, {r1})")
    ws = wb["Riepilogo"]; rows = list(ws.iter_rows(values_only=True))
    check(rows[1][0] == "Novembre 2026" and rows[2][0] == "Dicembre 2026" and rows[3][0] == "Totale" and abs(rows[1][6] - cn["resta"]) < .02 and abs(rows[2][6] - cd["resta"]) < .02 and rows[3][6] == "=SUBTOTAL(9,G2:G3)",
          f"Riepilogo mese per mese ({rows[1]}, {rows[2]})")
    check(any(r[0] and "Non è la contabilità del commercialista" in str(r[0]) for r in rows), "con la nota per chi legge")
    ws = wb["Spese per voce"]; rows = {r[0]: r for r in ws.iter_rows(values_only=True)}
    check(rows["Luce, gas e acqua"][1] == 5 and rows["Personale"][2] == 2650 and rows["Totale"][1] == f"=SUBTOTAL(9,B2:B{len(rows) - 1})", f"spese per voce ({rows['Luce, gas e acqua']})")
    so = shutil.which("soffice") or shutil.which("libreoffice")
    if not so: print("SALTO il ricalcolo con LibreOffice: non è installato")
    else:
        out = pathlib.Path(tempfile.mkdtemp())
        subprocess.run([so, "--headless", "--calc", "--convert-to", "xlsx", "--outdir", str(out), str(xf)], capture_output=True, timeout=180)
        w2 = openpyxl.load_workbook(out / xf.name, data_only=True)
        rr = list(w2["Prima nota"].iter_rows(values_only=True))
        check(abs(rr[-1][6] - r2(cn["resta"] + cd["resta"])) < .02 and abs(rr[-3][6] - ent) < .02, f"LibreOffice apre il file e i totali tornano (resta {rr[-1][6]})")

    # 10. sul computer: la voce nella barra laterale
    ctx.close()
    ctx, pg = newpage(br, 1280, 860)
    vai(pg, "primanota"); mese(pg, -1)
    side = pg.locator("#tabs a[data-tab=primanota]")
    check(side.is_visible() and side.get_attribute("aria-current") == "page" and pg.locator("#tabs a[data-tab=acquisti]").get_attribute("aria-current") is None, "sul computer la Prima nota ha la sua voce, accesa")
    pg.screenshot(path=str(DIR / "05-computer.png"), full_page=False)
    ctx.close()

    # 11. un telefono con il ponte di prima (versione 12): niente foto della chiusura; Acquisti acceso nella barra
    STATE["chiusura"] = False
    ctx, pg = newpage(br)
    vai(pg, "primanota")
    check("cur-m" in (pg.locator("#tabs a[data-tab=acquisti]").get_attribute("class") or "") and not pg.locator("#tabs a[data-tab=primanota]").is_visible(), "sul telefono la Prima nota sta in Acquisti")
    pg.locator("#v-primanota .ph [data-act=new-incasso]").click(); pg.wait_for_timeout(400)
    check(top(pg).locator("input[data-file=chiusura]").count() == 0, "ponte di prima: niente «Fotografa la chiusura»")
    chiudi_tutto(pg)
    STATE["chiusura"] = True

    # 12. l'assistente: leggere la Prima nota, registrare incasso e spesa, eliminare, aprire
    pg.locator("#assBtn").click(); pg.wait_for_timeout(400)
    def chiedi(t, *copione):
        STATE["copione"] = list(copione); n = len(posts("assistente"))
        q = pg.locator("#ass-q"); q.fill(t); q.press("Enter")
        pg.wait_for_function("!document.querySelector('.ass-busy')", timeout=15000); pg.wait_for_timeout(300)
        return posts("assistente")[n:]
    carta = lambda: pg.locator(".ass-prop").last
    ps = chiedi("Quanto ho incassato a novembre?", risposta(usa("prima_nota", dal="2026-11-01")), risposta(testo("A novembre…")))
    r = risultati(ps[-1])[0]; c = conti(SEED, "2026-11-01", "2026-11-30")
    check(r["dal"] == "2026-11-01" and r["al"] == "2026-11-30" and r["giorni_con_incasso"] == 25 and r["iva_sulle_vendite"] == 10 and abs(r["merce_senza_iva"] - c["merce"]) < .01 and r["spese_per_voce"][0]["voce"] == "Personale",
          f"prima_nota: solo il dal, fino a fine mese ({ {k: r[k] for k in ('dal', 'al', 'incassi_con_iva', 'giorni_con_incasso', 'merce_senza_iva', 'resta_senza_iva')} })")
    check(abs(r["incassi_senza_iva"] - c["netto"]) < .01 and "movimenti" not in r and r.get("giorni_senza_incasso") == ["2026-11-20"], f"gli incassi come nella pagina, il giorno che manca, senza movimenti se non chiesti ({r.get('giorni_senza_incasso')})")
    ps = chiedi("Mostrami i movimenti del 30 novembre", risposta(usa("prima_nota", dal="2026-11-30", al="2026-11-30", dettaglio=True)), risposta(testo("Ecco.")))
    r = risultati(ps[-1])[0]; t30 = SEED["incassi"]["2026-11-30"]["totale"]
    check(r["movimenti"][0] == {"data": "2026-11-30", "tipo": "incasso", "cosa": "Incasso del giorno", "senza_iva": r2(t30 / 1.1), "con_iva": t30} and r["movimenti"][1]["tipo"] == "merce", f"con dettaglio, i movimenti ({r['movimenti'][:2]})")
    chiedi("Il 30 novembre l'incasso era di 500 euro, 300 in contanti", risposta(usa("registra_incasso", data="2026-11-30", totale=500, contanti=300)), risposta(testo("Confermi?")))
    k = T(carta().inner_text())
    check("Incasso del 30/11/2026: 500,00 € IVA compresa" in k and "Contanti 300,00 €, elettronico 200,00 €" in k and f"Sostituisce quello già registrato ({t30:.2f} €)".replace('.', ',') in k and "Senza IVA 454,55 €" in k, f"registra_incasso: la carta ({k[:220]})")
    carta().locator("[data-act=ass-conferma]").click(); pg.wait_for_timeout(500)
    x = dati(pg)["incassi"]["2026-11-30"]
    check(x["totale"] == 500 and x["contanti"] == 300 and x["elettronico"] == 200 and x["fonte"] == "assistente" and "reparti" not in x, f"confermato ({x})")
    ps = chiedi("Il 1° dicembre ho pagato il commercialista, 305 euro con IVA al 22 con bonifico", risposta(usa("registra_spesa", data="2026-12-01", descrizione="commercialista", voce="servizi", importo=305, iva=22, pagamento="bonifico")), risposta(testo("Confermi?")))
    k = T(carta().inner_text())
    check("Spesa ieri: Commercialista, 305,00 €" in k and "Voce: Servizi e consulenze" in k and "IVA 22% compresa: senza IVA 250,00 €" in k and "Pagata con: bonifico" in k, f"registra_spesa: la carta ({k[:220]})")
    carta().locator("[data-act=ass-conferma]").click(); pg.wait_for_timeout(500)
    s = [x for x in dati(pg)["spese"].values() if x["descrizione"] == "Commercialista"]
    check(len(s) == 1 and s[0]["data"] == "2026-12-01" and s[0]["importo"] == 305 and s[0]["aliquota"] == 22 and s[0]["categoria"] == "servizi", f"spesa confermata ({s and s[0]})")
    ps = chiedi("Paga 10 euro di merce", risposta(usa("registra_spesa", descrizione="", importo=10)), risposta(testo("Che spesa è?")))
    check(risultati(ps[-1])[0].get("errore") == "Manca la descrizione: chiedi che spesa è.", "registra_spesa senza descrizione: l’errore a Claude")
    chiedi("Cancella l'incasso del 30 novembre", risposta(usa("elimina", cosa="incasso", data="2026-11-30")), risposta(testo("Vuoi eliminarlo?")))
    k = T(carta().inner_text())
    check("Incasso del 30/11/2026: 500,00 €" in k and carta().locator("[data-act=ass-elimina]").count() == 1, f"elimina incasso: il tasto rosso ({k[:160]})")
    carta().locator("[data-act=ass-elimina]").click(); pg.wait_for_timeout(500)
    check("2026-11-30" not in dati(pg)["incassi"], "eliminato")
    ps = chiedi("Elimina la spesa del commercialista", risposta(usa("elimina", cosa="spesa", nome="commercialista")), risposta(testo("Vuoi eliminarla?")))
    check("Spesa: Commercialista" in T(carta().inner_text()) and carta().locator("[data-act=ass-elimina]").count() == 1, "elimina spesa per descrizione")
    ps = chiedi("Elimina la bolletta", risposta(usa("elimina", cosa="spesa", nome="bolletta")), risposta(testo("Quale?")))
    r = risultati(ps[-1])[0]
    check(r.get("errore", "").startswith("Più spese corrispondono") and len(r.get("candidati", [])) >= 2, f"più bollette: chiede quale ({r.get('candidati')})")
    chiedi("Apri la prima nota", risposta(usa("apri", cosa="sezione", sezione="primanota")), risposta(testo("Ecco.")))
    pg.wait_for_timeout(400)
    check(pg.evaluate("location.hash") == "#primanota", "apri: la sezione Prima nota")
    ctx.close()
    br.close()

print("\n".join(errors) or "Nessun errore in console")
print(f"\n{len(fails)} controlli falliti, {len(errors)} errori nella pagina")
sys.exit(1 if fails or errors else 0)
