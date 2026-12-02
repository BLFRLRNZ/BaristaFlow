"""Documenti HACCP: attestati, analisi, disinfestazione e manutenzioni con le scadenze. I dati sono quelli di esempio
dell'app al 2/12/2026, senza il segno «esempio», con il registro HACCP impostato. In Oggi quelli da rinnovare; la pagina
con i gruppi e la sezione HACCP accesa; un documento nuovo con i controlli, il tipo che propone la sua scadenza, una foto
grande (rimpicciolita sul dispositivo) e un PDF; la scheda con le miniature, la foto grande e il PDF che si scarica uguale;
il rinnovo da Oggi con lo storico; eliminare il nuovo fa tornare il vecchio, e Annulla; il rinnovo di quello che si rifà
ogni mese; l'elenco in PDF; il registro con «Registro | Documenti»; Impostazioni; il backup completo con i file e il
ripristino su un altro dispositivo; i file che nessuno usa tolti il giorno dopo (e quelli usati no); l'assistente
(documenti_haccp, apri); il computer. Il ponte è finto, come in test_primanota.py."""
import base64, functools, http.server, io, json, pathlib, re, socket, subprocess, sys, threading, time, uuid
from urllib.parse import urlparse, parse_qs
import pypdf
from PIL import Image, ImageDraw
from reportlab.pdfgen import canvas
from playwright.sync_api import sync_playwright
sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))
from archivio import archivio

ROOT = pathlib.Path(__file__).resolve().parent.parent
SHOTS = ROOT / "test" / "screenshot"; SHOTS.mkdir(exist_ok=True)
DIR = SHOTS / "dochaccp"; DIR.mkdir(exist_ok=True)
fails, errors = [], []
def check(c, m):
    print(("OK   " if c else "FAIL ") + m)
    if not c: fails.append(m)
T = lambda s: " ".join(re.sub(r"[  ]", " ", s or "").split())

# ---------- i dati ----------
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
REG = json.loads((ROOT / "test" / "registro-haccp-prova.json").read_text(encoding="utf-8"))["registro"]
REG["persone"] = ["Marco", "Sara", "Giulia"]

# ---------- il ponte finto (per il servizio e l'assistente) ----------
STATE = {"calls": [], "copione": [], "risposte": {}}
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
            r = {"ok": True, "bar": "Bar Aurora", "tetto": 200, "usate": 0, "rimaste": 200, "versione": 13, "lettura": True, "servizio": {"stato": "attivo", "fase": "libero"}, "avvisi": [],
                 "contatto": "", "assistente": True, "assistenteTetto": 100, "assistenteRimaste": 100, "fatture": False, "chiusura": True}
        self.out(200, json.dumps(r).encode())
    def do_POST(self):
        if urlparse(self.path).path != "/macros/s/PROVA/exec": return self.out(404)
        body = json.loads(self.rfile.read(int(self.headers.get("Content-Length", 0))) or b"{}")
        STATE["calls"].append({"post": body})
        if body.get("cosa") == "assistente":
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
SEED["impostazioni"] = {"generale": {"nome": "Bar Aurora", "registrato": 1}, "claude": {"url": PONTE, "codice": "BF-7KQ3-M9XT"}, "haccp": REG}
INIT = "if (location.protocol === 'http:' && !localStorage.getItem('barista-flow-v1')) localStorage.setItem('barista-flow-v1', %s);" % json.dumps(json.dumps(SEED))
def posts(cosa=None): return [c["post"] for c in STATE["calls"] if "post" in c and (cosa is None or c["post"].get("cosa") == cosa)]
def testo(t): return {"type": "text", "text": t}
def usa(_strumento, **inp): return {"type": "tool_use", "id": "toolu_" + uuid.uuid4().hex[:10], "name": _strumento, "input": inp}
def risposta(*blocchi): return {"ok": True, "contenuto": list(blocchi), "fine": "tool_use" if any(b["type"] == "tool_use" for b in blocchi) else "end_turn"}
def risultati(body): return [json.loads(b["content"]) for b in body["messaggi"][-1]["content"] if b["type"] == "tool_result"]

# una foto grande dell'attestato e un PDF
FOTO = DIR / "attestato-luca.jpg"
im = Image.new("RGB", (3000, 4000), (250, 248, 240)); d = ImageDraw.Draw(im); d.rectangle([100, 100, 2900, 3900], outline=(30, 60, 40), width=14)
for i, r in enumerate(["ATTESTATO DI FORMAZIONE", "Igiene degli alimenti (HACCP)", "Luca Bianchi", "Valido fino al 30/06/2029"]): d.text((400, 600 + i * 300), r, fill=(0, 0, 0))
im.save(FOTO, "JPEG", quality=90)
PDF = DIR / "verbale-corso.pdf"
cv = canvas.Canvas(str(PDF)); cv.drawString(100, 750, "Verbale del corso HACCP - Luca Bianchi"); cv.save()

def newpage(br, w=390, h=844):
    ctx = br.new_context(viewport={"width": w, "height": h}, device_scale_factor=2 if w < 900 else 1, timezone_id="Europe/Rome", locale="it-IT", has_touch=w < 900, accept_downloads=True)
    pg = ctx.new_page(); pg.clock.set_fixed_time("2026-12-02T10:00:00+01:00")
    pg.add_init_script(INIT)
    pg.on("pageerror", lambda e: errors.append(f"pageerror: {e}"))
    pg.on("console", lambda m: errors.append(f"console.{m.type}: {m.text}") if m.type in ("error", "warning") and "favicon" not in m.text else None)
    return ctx, pg
top = lambda pg: pg.locator(".sheet-wrap").last
def titolo(pg): return T(top(pg).locator(".sh-head h2").inner_text()) if pg.locator(".sheet-wrap").count() else ""
def toast(pg): return T(pg.locator("#toast .toast").last.inner_text()) if pg.locator("#toast .toast").count() else ""
def via_toast(pg): pg.evaluate("document.querySelectorAll('#toast .toast').forEach(t => t.remove())")
def ferr(pg): return T(top(pg).locator("#ferr").inner_text())
def salva(pg, attesa=500): via_toast(pg); top(pg).locator(".sh-foot [data-act=save]").click(); pg.wait_for_timeout(attesa)
def si(pg): top(pg).locator('[data-act=ask][data-v="1"]').click(); pg.wait_for_timeout(500)
def campo(pg, k): return top(pg).locator(f':is(input, select, textarea)[data-k="{k}"]')
def vai(pg, vista):
    pg.goto("about:blank"); pg.goto(URL + "#" + vista); pg.wait_for_selector("#v-" + vista.split("/")[0]); pg.wait_for_timeout(500)
def chiudi_tutto(pg):
    for _ in range(8):
        if not pg.locator(".sheet-wrap").count(): return
        ok = pg.locator('.sheet-wrap [data-act=ask][data-v="1"]')
        if ok.count(): ok.last.click()
        else: pg.keyboard.press("Escape")
        pg.wait_for_timeout(250)
dati = lambda pg: archivio(pg).get("dochaccp", {})
def gruppo(pg, nome): return pg.locator("#v-dochaccp .grp", has=pg.locator(".grp-h b", has_text=re.compile("^" + re.escape(nome) + "$")))
def righe(loc): return [T(x) for x in loc.locator(".row .m b").all_inner_texts()]
FILE_JS = """() => new Promise((ok, ko) => { const r = indexedDB.open('barista-flow'); r.onerror = () => ko(r.error); r.onsuccess = () => {
  const db = r.result, t = db.transaction('file'), s = t.objectStore('file'), kk = s.getAllKeys(), vv = s.getAll();
  t.oncomplete = () => { const out = {}; kk.result.forEach((k, i) => { const v = vv.result[i], b = new Uint8Array(v.dati); let x = ''; for (let j = 0; j < b.length; j += 32768) x += String.fromCharCode(...b.subarray(j, j + 32768));
    out[k] = {nome: v.nome, tipo: v.tipo, byte: v.byte, creato: v.creato, dati: btoa(x)}; }); db.close(); ok(out); }; }; })"""
def file_db(pg): return pg.evaluate(FILE_JS)
ORFANI_JS = """([id, eta]) => new Promise((ok, ko) => { const r = indexedDB.open('barista-flow'); r.onsuccess = () => { const db = r.result, t = db.transaction('file', 'readwrite');
  t.objectStore('file').put({nome: id + '.jpg', tipo: 'image/jpeg', byte: 3, dati: new Uint8Array([1, 2, 3]).buffer, creato: Date.now() - eta}, id); t.oncomplete = () => { db.close(); ok(true); }; }; })"""

with sync_playwright() as p:
    br = p.chromium.launch(executable_path="/usr/bin/google-chrome")
    ctx, pg = newpage(br)

    # 1. Oggi: da rinnovare la disinfestazione (ogni mese, fatta il 9 novembre) e l'attestato di Sara
    vai(pg, "oggi")
    g = pg.locator("#g-dochaccp")
    rr = [T(x) for x in g.locator(".row .m").all_inner_texts()]
    check(g.count() == 1 and T(g.locator("h3").inner_text()) == "Documenti HACCP da rinnovare" and "amb" in (g.locator(".dot").get_attribute("class") or ""), "in Oggi il gruppo dei documenti da rinnovare")
    check(rr == ["Disinfestazione e derattizzazione Da rifare entro 7 giorni · 09/12/2026", "Attestato HACCP di Sara Scade tra 18 giorni · 20/12/2026"], f"il più urgente prima, ognuno con «Rinnova» ({rr})")
    check(g.locator("[data-act=dh-rinnova]").count() == 2, "due «Rinnova»")
    pg.screenshot(path=str(DIR / "01-oggi.png"))

    # 2. la pagina: gruppi, sezione HACCP accesa, «Registro | Documenti»
    vai(pg, "dochaccp")
    check(pg.locator("#tabs a[data-tab=haccp]").get_attribute("aria-current") == "page", "la sezione HACCP è accesa")
    seg = [T(x) for x in pg.locator("#v-dochaccp .subnav button").all_inner_texts()]
    check(seg == ["Registro", "Documenti"] and pg.locator("#v-dochaccp .subnav [aria-pressed=true]").inner_text() == "Documenti", f"«Registro | Documenti» ({seg})")
    check(T(pg.locator("#v-dochaccp .finding").inner_text()) == "2 documenti sono da rinnovare.", "la frase in cima")
    nomi = [T(x) for x in pg.locator("#v-dochaccp .grp-h b").all_inner_texts()]
    check(nomi == ["Da rinnovare", "Attestati del personale", "Analisi e tamponi", "Disinfestazione", "Manutenzioni", "Autorizzazioni", "Manuale e procedure"], f"i gruppi ({nomi})")
    att = gruppo(pg, "Attestati del personale")
    check(righe(att) == ["Attestato HACCP di Sara", "Attestato HACCP di Marco", "Attestato HACCP di Giulia"], f"gli attestati, dal più vicino alla scadenza ({righe(att)})")
    chips = [T(x) for x in att.locator(".chip").all_inner_texts()]
    check(chips == ["Scade tra 18 giorni", "Valido fino al 21/01/2028", "Valido fino al 05/04/2029"], f"lo stato di ognuno ({chips})")
    check(T(gruppo(pg, "Autorizzazioni").locator(".chip").first.inner_text()) == "Senza scadenza" and T(gruppo(pg, "Analisi e tamponi").locator(".chip").first.inner_text()) == "Prossimo entro il 11/05/2027", "senza scadenza e «prossimo entro»")
    pg.screenshot(path=str(DIR / "02-pagina.png"), full_page=True)

    # 3. un documento nuovo: i controlli, il tipo che propone la scadenza, una foto grande e un PDF
    pg.locator("#v-dochaccp [data-act=new-dh]").click(); pg.wait_for_timeout(400)
    check(titolo(pg) == "Nuovo documento" and campo(pg, "categoria").input_value() == "attestato" and top(pg).locator("[data-k=modo][aria-pressed=true]").inner_text() == "Un giorno", "nuovo: attestato, con la scadenza «Un giorno»")
    opts = top(pg).locator("#dh-persone option").evaluate_all("os => os.map(o => o.value)")
    check(opts == ["Giulia", "Marco", "Sara"], f"le persone del registro e degli attestati proposte ({opts})")
    salva(pg)
    check(ferr(pg) == "Scrivi che documento è.", f"senza titolo: {ferr(pg)}")
    campo(pg, "titolo").fill("Attestato HACCP"); campo(pg, "persona").fill("Luca"); campo(pg, "ente").fill("Centro Formazione Alimenti Sud")
    salva(pg)
    check(ferr(pg) == "Scrivi la data di scadenza, oppure scegli «Nessuna».", f"senza scadenza: {ferr(pg)}")
    campo(pg, "scadenza").fill("2026-11-30"); salva(pg)
    check(ferr(pg) == "La scadenza viene prima della data del documento: controllala.", f"scadenza prima della data: {ferr(pg)}")
    campo(pg, "categoria").select_option("disinfestazione"); pg.wait_for_timeout(250)
    check(top(pg).locator("[data-k=modo][aria-pressed=true]").inner_text() == "Si rifà" and campo(pg, "mesi").input_value() == "1" and T(top(pg).locator("#dh-prossimo").inner_text()) == "La prossima volta entro il 02/01/2027." and campo(pg, "persona").count() == 0,
          "il tipo propone la sua scadenza: la disinfestazione ogni mese, senza persona")
    campo(pg, "mesi").select_option("3"); pg.wait_for_timeout(150)
    check(T(top(pg).locator("#dh-prossimo").inner_text()) == "La prossima volta entro il 02/03/2027.", "ogni 3 mesi: la data si aggiorna")
    campo(pg, "categoria").select_option("attestato"); pg.wait_for_timeout(250)
    campo(pg, "persona").fill("Luca"); campo(pg, "scadenza").fill("2029-06-30")
    campo(pg, "data").fill("2026-12-05"); salva(pg)
    check(ferr(pg) == "Rilasciato il: la data è nel futuro.", f"data nel futuro: {ferr(pg)}")
    campo(pg, "data").fill("2026-06-30")
    top(pg).locator("input[data-file=dh]").set_input_files([str(FOTO), str(PDF)]); pg.wait_for_timeout(1800)
    nomi = [T(x) for x in top(pg).locator(".att .chip").all_inner_texts()]
    check(nomi == ["attestato-luca.jpg", "verbale-corso.pdf"], f"la foto e il PDF nel modulo ({nomi})")
    pg.screenshot(path=str(DIR / "03-modulo.png"))
    salva(pg, 700)
    luca = [(k, v) for k, v in dati(pg).items() if v.get("persona") == "Luca"]
    lid, lx = luca[0] if luca else ("", {})
    check(len(luca) == 1 and lx["categoria"] == "attestato" and lx["titolo"] == "Attestato HACCP" and lx["scadenza"] == "2029-06-30" and lx["data"] == "2026-06-30" and lx["ente"] == "Centro Formazione Alimenti Sud" and "mesi" not in lx and toast(pg) == "Salvato: Attestato HACCP di Luca",
          f"salvato ({ {k: lx.get(k) for k in ('categoria', 'titolo', 'scadenza', 'data')} }, {toast(pg)})")
    fdb = file_db(pg); fx = lx.get("file", [])
    foto = next((f for f in fx if f["tipo"] == "image/jpeg"), None); pdf = next((f for f in fx if f["tipo"] == "application/pdf"), None)
    check(len(fx) == 2 and foto and pdf and foto["id"] in fdb and pdf["id"] in fdb and not any(f.get("pagina") for f in fx), f"i due file nella tabella «file» del dispositivo ({[(f['nome'], f['byte']) for f in fx]})")
    img = Image.open(io.BytesIO(base64.b64decode(fdb[foto["id"]]["dati"])))
    check(img.format == "JPEG" and max(img.size) == 2000 and fdb[foto["id"]]["byte"] < FOTO.stat().st_size, f"la foto rimpicciolita a 2000 punti ({img.size}, {fdb[foto['id']]['byte']} byte invece di {FOTO.stat().st_size})")
    check(base64.b64decode(fdb[pdf["id"]]["dati"]) == PDF.read_bytes(), "il PDF salvato com’è")
    check(not any(k == "file" for k in archivio(pg)), "i file non sono fra i dati (né in memoria né nella sincronizzazione)")

    # 4. la scheda: le miniature, la foto grande, il PDF che si scarica uguale
    gruppo(pg, "Attestati del personale").locator(".row", has_text="Luca").locator(".row-main").click(); pg.wait_for_timeout(900)
    kv = [T(x) for x in top(pg).locator(".kv > div").all_inner_texts()]
    check(titolo(pg) == "Attestato HACCP di Luca" and T(top(pg).locator(".chip").first.inner_text()) == "Valido fino al 30/06/2029" and "Persona Luca" in kv and "Scadenza 30/06/2029" in kv, f"la scheda ({kv})")
    src = top(pg).locator(".dh-th img").get_attribute("src") or ""
    check(top(pg).locator(".dh-th").count() == 2 and src.startswith("blob:") and top(pg).locator(".dh-th.pdf").count() == 1, f"le miniature: la foto dal dispositivo e il PDF ({src[:20]})")
    pg.screenshot(path=str(DIR / "04-scheda.png"))
    top(pg).locator(".dh-th").first.click(); pg.wait_for_timeout(700)
    check(titolo(pg) == "attestato-luca.jpg" and (top(pg).locator(".dh-foto img").get_attribute("src") or "").startswith("blob:"), "la foto grande")
    pg.keyboard.press("Escape"); pg.wait_for_timeout(300)
    with pg.expect_download() as dl:
        top(pg).locator(".dh-th.pdf").click()
    out = DIR / "scaricato.pdf"; dl.value.save_as(out)
    check(dl.value.suggested_filename == "verbale-corso.pdf" and out.read_bytes() == PDF.read_bytes(), "il PDF si scarica uguale")
    chiudi_tutto(pg)

    # 5. il rinnovo dell'attestato di Sara da Oggi, e lo storico
    vai(pg, "oggi")
    pg.locator("#g-dochaccp .row", has_text="Sara").locator("[data-act=dh-rinnova]").click(); pg.wait_for_timeout(400)
    n = T(top(pg).locator(".note").first.inner_text())
    check(titolo(pg) == "Rinnova attestato" and n.startswith("Attestato HACCP di Sara (scade tra 18 giorni) resta nello storico") and campo(pg, "persona").input_value() == "Sara" and campo(pg, "data").input_value() == "2026-12-02" and campo(pg, "scadenza").input_value() == "",
          f"il modulo del rinnovo parte dal vecchio, con la data di oggi ({n})")
    campo(pg, "scadenza").fill("2029-12-20"); salva(pg, 700)
    sara = {k: v for k, v in dati(pg).items() if v.get("persona") == "Sara"}
    nuovo = next((k for k, v in sara.items() if v.get("scadenza") == "2029-12-20"), ""); vecchio = next((k for k, v in sara.items() if v.get("scadenza") == "2026-12-20"), "")
    check(nuovo and vecchio and sara[vecchio].get("sostituito") == nuovo and "sostituito" not in sara[nuovo] and toast(pg) == "Rinnovato: Attestato HACCP di Sara", f"rinnovato: il vecchio punta al nuovo ({toast(pg)})")
    rr = [T(x) for x in pg.locator("#g-dochaccp .row .m b").all_inner_texts()]
    check(rr == ["Disinfestazione e derattizzazione"], f"in Oggi resta solo la disinfestazione ({rr})")
    vai(pg, "dochaccp")
    s = pg.locator("#v-dochaccp [data-act=dh-storico]")
    check(T(s.inner_text()) == "Mostra lo storico (1 documento rinnovato)", f"lo storico, nascosto ({T(s.inner_text())})")
    s.click(); pg.wait_for_timeout(300)
    st = gruppo(pg, "Storico")
    check(righe(st) == ["Attestato HACCP di Sara"] and T(st.locator(".chip").first.inner_text()) == "Rinnovato", "nello storico il vecchio, «Rinnovato»")
    st.locator(".row-main").first.click(); pg.wait_for_timeout(400)
    check("Rinnovato: il documento nuovo è Attestato HACCP di Sara del 02/12/2026" in T(top(pg).inner_text()) and top(pg).locator("[data-act=dh-rinnova]").count() == 0, "la scheda del vecchio rimanda al nuovo, senza «Rinnova»")
    chiudi_tutto(pg)

    # 6. eliminare il nuovo fa tornare il vecchio; Annulla rimette tutto
    gruppo(pg, "Attestati del personale").locator(".row", has_text="Sara").locator("[data-act=azioni]").click(); pg.wait_for_timeout(300)
    voci = [T(x) for x in top(pg).locator(".az-menu .row").all_inner_texts()]
    check(voci == ["Modifica", "Rinnova", "Elimina"], f"il menu ⋮ ({voci})")
    top(pg).locator("[data-act=del-dh]").click(); pg.wait_for_timeout(300)
    check("Elimino «Attestato HACCP di Sara» dai documenti HACCP?" in T(top(pg).inner_text()), "chiede conferma")
    si(pg)
    d = dati(pg)
    check(nuovo not in d and "sostituito" not in d.get(vecchio, {"sostituito": 1}) and toast(pg).startswith("Documento eliminato"), "eliminato il nuovo: il vecchio torna a contare")
    pg.locator("#toast .toast button", has_text="Annulla").click(); pg.wait_for_timeout(700)
    d = dati(pg)
    check(nuovo in d and d[vecchio].get("sostituito") == nuovo, "Annulla: tornano il nuovo e il collegamento")

    # 7. la disinfestazione si rinnova dalla sua scheda: ogni mese da oggi
    pg.locator("#v-dochaccp .dh-urg .row", has_text="Disinfestazione").locator(".row-main").click(); pg.wait_for_timeout(400)
    top(pg).locator(".sh-foot [data-act=dh-rinnova]").click(); pg.wait_for_timeout(400)
    check(titolo(pg) == "Rinnova disinfestazione" and campo(pg, "mesi").input_value() == "1" and T(top(pg).locator("#dh-prossimo").inner_text()) == "La prossima volta entro il 02/01/2027.", "si rifà ogni mese: dal giorno di oggi")
    salva(pg, 700); chiudi_tutto(pg)
    check(pg.locator("#v-dochaccp .dh-urg").count() == 0 and T(pg.locator("#v-dochaccp .finding").inner_text()) == "9 documenti, tutti in regola.", f"più niente da rinnovare ({T(pg.locator('#v-dochaccp .finding').inner_text())})")
    pg.screenshot(path=str(DIR / "05-in-regola.png"), full_page=True)

    # 8. l'elenco in PDF per i controlli
    with pg.expect_download() as dl:
        pg.locator("#v-dochaccp [data-act=dh-pdf]").click()
    out = DIR / "elenco.pdf"; dl.value.save_as(out)
    txt = " ".join(T(pp.extract_text()) for pp in pypdf.PdfReader(out).pages)
    check(dl.value.suggested_filename == "Documenti HACCP Bar Aurora 2026-12-02.pdf" and "Documenti HACCP · situazione al 02/12/2026" in txt and "Tutti i documenti con una scadenza sono in regola." in txt, f"l’elenco in PDF ({dl.value.suggested_filename})")
    check(all(x in txt for x in ["Attestati del personale", "Disinfestazione", "Luca", "(2 file)", "In regola", "Senza scadenza"]) and txt.count("Attestato HACCP") == 4, "nel PDF i gruppi, le persone, i file e lo stato; senza lo storico")

    # 9. il registro con «Registro | Documenti» e Impostazioni → Registro HACCP
    vai(pg, "haccp")
    check([T(x) for x in pg.locator("#v-haccp .subnav button").all_inner_texts()] == ["Registro", "Documenti"], "nel registro: «Registro | Documenti»")
    pg.locator("#v-haccp .subnav button", has_text="Documenti").click(); pg.wait_for_timeout(400)
    check(pg.evaluate("location.hash") == "#dochaccp", "e si passa ai documenti")
    vai(pg, "impostazioni/haccp")
    c = pg.locator(".dh-set")
    check(c.count() == 1 and "9 documenti, in regola" in T(c.inner_text()), f"Impostazioni → Registro HACCP: i documenti ({T(c.inner_text()) if c.count() else '—'})")

    # 10. il backup completo porta i file; ripristinato su un altro dispositivo, la foto c'è
    vai(pg, "impostazioni/dati")
    with pg.expect_download() as dl:
        pg.locator("main .btn", has_text="Esporta backup").click()
    bk_path = DIR / "backup.json"; dl.value.save_as(bk_path)
    bk = json.loads(bk_path.read_text())
    ids = {f["id"] for f in bk.get("file", [])}
    check(len(bk["dati"]["dochaccp"]) == 11 and ids == {foto["id"], pdf["id"]} and base64.b64decode(next(f for f in bk["file"] if f["id"] == pdf["id"])["dati"]) == PDF.read_bytes(), f"nel backup i documenti e i loro file ({len(ids)} file)")
    ctx.close()
    ctx, pg = newpage(br)
    vai(pg, "impostazioni/dati")
    pg.set_input_files("input[data-file=import]", str(bk_path)); pg.wait_for_timeout(500)
    si(pg); pg.wait_for_timeout(1500)
    check("e 2 file" in toast(pg), f"ripristino: «… e 2 file» ({toast(pg)})")
    vai(pg, "dochaccp")
    gruppo(pg, "Attestati del personale").locator(".row", has_text="Luca").locator(".row-main").click(); pg.wait_for_timeout(900)
    check((top(pg).locator(".dh-th img").get_attribute("src") or "").startswith("blob:"), "sull’altro dispositivo la foto c’è")
    chiudi_tutto(pg)

    # 11. i file che nessun documento usa: via quelli di più di un giorno; quelli usati e i recenti restano
    pg.evaluate(ORFANI_JS, ["fvecchio", 3 * 864e5]); pg.evaluate(ORFANI_JS, ["frecente", 3600e3])
    vai(pg, "oggi"); pg.wait_for_timeout(21500)
    k = set(file_db(pg))
    check("fvecchio" not in k and "frecente" in k and foto["id"] in k and pdf["id"] in k, f"pulizia dei file: tolto solo l’orfano vecchio ({sorted(k)})")

    # 12. l'assistente: i documenti da rinnovare e la pagina
    pg.locator("#assBtn").click(); pg.wait_for_timeout(400)
    def chiedi(t, *copione):
        STATE["copione"] = list(copione); n0 = len(posts("assistente"))
        q = pg.locator("#ass-q"); q.fill(t); q.press("Enter")
        pg.wait_for_function("!document.querySelector('.ass-busy')", timeout=15000); pg.wait_for_timeout(300)
        return posts("assistente")[n0:]
    ps = chiedi("Quando scade l'attestato di Giulia?", risposta(usa("documenti_haccp", testo="giulia")), risposta(testo("Il 5 aprile 2029.")))
    r = risultati(ps[-1])[0]
    check(r["totale"] == 1 and r["documenti"][0]["persona"] == "Giulia" and r["documenti"][0]["scadenza"] == "2029-04-05" and r["documenti"][0]["stato"] == "Valido fino al 05/04/2029", f"documenti_haccp per nome ({r['documenti']})")
    ps = chiedi("Cosa devo rinnovare?", risposta(usa("documenti_haccp", da_rinnovare=True)), risposta(testo("Niente.")))
    r = risultati(ps[-1])[0]
    check(r["totale"] == 0 and r["da_rinnovare"] == 0, f"da rinnovare: niente ({r})")
    ps = chiedi("E la disinfestazione?", risposta(usa("documenti_haccp", testo="disinfestazione", storico=True)), risposta(testo("Ok.")))
    r = risultati(ps[-1])[0]
    check(r["totale"] == 2 and r["documenti"][0].get("rinnovato") is True and r["documenti"][1]["da_rifare_entro"] == "2027-01-02" and r["documenti"][1]["ogni_mesi"] == 1, f"con lo storico anche il vecchio ({r['documenti']})")
    chiedi("Apri i documenti HACCP", risposta(usa("apri", cosa="sezione", sezione="dochaccp")), risposta(testo("Ecco.")))
    pg.wait_for_timeout(400)
    check(pg.evaluate("location.hash") == "#dochaccp", "apri: i documenti HACCP")
    ctx.close()

    # 13. sul computer: HACCP accesa nella barra laterale
    ctx, pg = newpage(br, 1280, 860)
    vai(pg, "dochaccp")
    check(pg.locator("#tabs a[data-tab=haccp]").get_attribute("aria-current") == "page", "sul computer HACCP è accesa nella barra laterale")
    pg.screenshot(path=str(DIR / "06-computer.png"))
    ctx.close()
    br.close()

print("\n".join(errors) or "Nessun errore in console")
print(f"\n{len(fails)} controlli falliti, {len(errors)} errori nella pagina")
sys.exit(1 if fails or errors else 0)
