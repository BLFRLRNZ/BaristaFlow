"""Documenti HACCP fra i dispositivi del bar, con lo script vero di Google in un Google finto (test/fake_google.js, Drive
in memoria). Il telefono aggiunge un attestato con la foto: il documento passa con la sincronizzazione, la foto va nel
Drive (Barista Flow → File). Il computer apre il documento e scarica la foto solo allora; «Libera spazio» la toglie dal
computer e riaprendo torna; «Tieni qui tutti i file» scarica quelli che mancano. Lo spazio di Google: nella scheda dei
dispositivi, e oltre il 90% le foto nuove restano sul telefono (le mail con le fatture devono poter arrivare) e in Oggi
c'è l'avviso; liberato lo spazio, la foto rimasta parte da sola."""
import functools, http.server, json, pathlib, re, socket, subprocess, sys, threading, urllib.request
from datetime import datetime, timezone
from PIL import Image, ImageDraw
from playwright.sync_api import sync_playwright
sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))
from archivio import archivio, ATTIVO, ponte_attivo

ROOT = pathlib.Path(__file__).resolve().parent.parent
SHOTS = ROOT / "test" / "screenshot" / "dochaccp"; SHOTS.mkdir(parents=True, exist_ok=True)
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
    req = urllib.request.Request(G + path, data=None if data is None else (data if isinstance(data, bytes) else str(data).encode()), method="GET" if data is None else "POST")
    with urllib.request.urlopen(req) as r: return json.loads(r.read() or b"null")
ev = lambda js: g("/__eval", js)
def at(y, mo, d, h, mi): return int(datetime(y, mo, d, h - 1, mi, tzinfo=timezone.utc).timestamp() * 1000)

class Quiet(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass
APORT = free()
app = http.server.ThreadingHTTPServer(("127.0.0.1", APORT), functools.partial(Quiet, directory=str(ROOT)))
threading.Thread(target=app.serve_forever, daemon=True).start()
ORIGIN = f"http://localhost:{APORT}"
URL = ORIGIN + "/index.html"
SCRIPT_URL = G + "/macros/s/PROVA/exec"
KEY = "Ab3dEf6hIj9kLm2nOp5qRs8t"
g("/__script", (ROOT / "apps-script" / "fatture-dalla-posta.gs").read_text(encoding="utf-8").replace("__CHIAVE__", KEY))
GB = 1024 ** 3
def quota(frazione):   # lo spazio di tutto l'account Google, come lo dice l'API del Drive
    ev(f"quota = {{limit: '{15 * GB}', usage: '{int(15 * GB * frazione)}', usageInDrive: '1000000'}}; null")

POSTA = {"url": SCRIPT_URL, "chiave": KEY, "casella": "fatture.bar@gmail.com", "dal": at(2026, 10, 25, 10, 0), "visti": {}, "coda": [], "controllata": 0, "errore": ""}
SEED = json.loads((ROOT / "test" / "dati-test.json").read_text(encoding="utf-8"))
SEED["impostazioni"] = {"generale": {"nome": "Bar di prova", "registrato": 1}, "posta": POSTA, "claude": ATTIVO}
SEMINA = "if (!localStorage.getItem('bf-archivio') && !localStorage.getItem('barista-flow-v1')) localStorage.setItem('barista-flow-v1', %s);"
PAGINE = []
ORA = ["2026-12-02T10:00:00+01:00"]
def ora(h, mi):
    ORA[0] = f"2026-12-02T{h:02d}:{mi:02d}:00+01:00"
    g("/__now", at(2026, 12, 2, h, mi))
    for pg in PAGINE:
        if not pg.is_closed(): pg.clock.set_fixed_time(ORA[0])
def dispositivo(br, seed, w=390, h=844):
    ctx = br.new_context(viewport={"width": w, "height": h}, device_scale_factor=2 if w < 900 else 1, timezone_id="Europe/Rome", locale="it-IT", has_touch=w < 700)
    ctx.grant_permissions(["clipboard-read", "clipboard-write"], origin=ORIGIN)
    ponte_attivo(ctx)
    if seed is not None: ctx.add_init_script(SEMINA % json.dumps(json.dumps(seed)))
    pg = ctx.new_page(); pg.clock.set_fixed_time(ORA[0]); PAGINE.append(pg)
    pg.on("pageerror", lambda e: errors.append(f"pageerror: {e}"))
    pg.on("console", lambda m: errors.append(f"console.{m.type}: {m.text}") if m.type in ("error", "warning") else None)
    return ctx, pg
def apri(pg, hash=""):
    pg.goto(URL + hash); pg.wait_for_selector("#v-" + (hash[1:].split("/")[0] or "oggi")); pg.wait_for_timeout(500)
def toast(pg, text, timeout=15000):
    pg.wait_for_function("t => [...document.querySelectorAll('#toast .toast')].some(x => x.textContent.includes(t))", arg=text, timeout=timeout)
def via_toast(pg): pg.evaluate("document.querySelectorAll('#toast .toast').forEach(t => t.remove())")
def sincronizza(pg):
    apri(pg, "#impostazioni/dispositivi"); via_toast(pg); pg.locator("#sincro [data-act=sinc-ora]").click(); toast(pg, "Sincronizzato"); pg.wait_for_timeout(500)
top = lambda pg: pg.locator(".sheet-wrap").last
FILE_JS = "() => new Promise(ok => { const r = indexedDB.open('barista-flow'); r.onsuccess = () => { const db = r.result, t = db.transaction('file'), k = t.objectStore('file').getAllKeys(); t.oncomplete = () => { db.close(); ok(k.result); }; }; })"
def file_qui(pg): return pg.evaluate(FILE_JS)
def nel_drive(): return [f for f in g("/__drive") if f["cartella"] == "File" and not f["trashed"]]
def foto(path, testo):
    im = Image.new("RGB", (1800, 2400), (250, 248, 240)); d = ImageDraw.Draw(im); d.rectangle([60, 60, 1740, 2340], outline=(30, 60, 40), width=10); d.text((300, 600), testo, fill=(0, 0, 0)); im.save(path, "JPEG", quality=88)
FOTO1, FOTO2 = SHOTS / "drive-attestato.jpg", SHOTS / "drive-analisi.jpg"
foto(FOTO1, "ATTESTATO HACCP - Luca"); foto(FOTO2, "ANALISI DELL'ACQUA")
def nuovo_documento(pg, titolo, persona, scadenza, path, categoria="attestato"):
    apri(pg, "#dochaccp"); pg.locator("#v-dochaccp [data-act=new-dh]").click(); pg.wait_for_timeout(400)
    s = top(pg)
    if categoria != "attestato": s.locator("select[data-k=categoria]").select_option(categoria); pg.wait_for_timeout(250)
    s.locator("input[data-k=titolo]").fill(titolo)
    if persona: s.locator("input[data-k=persona]").fill(persona)
    if scadenza: s.locator("input[data-k=scadenza]").fill(scadenza)
    s.locator("input[data-file=dh]").set_input_files(str(path)); pg.wait_for_timeout(1200)
    via_toast(pg); s.locator(".sh-foot [data-act=save]").click(); toast(pg, "Salvato")

with sync_playwright() as p:
    br = p.chromium.launch(executable_path="/usr/bin/google-chrome", headless=True, args=["--no-sandbox"])
    ora(10, 0); quota(0.12)

    # 1. il telefono attiva la sincronizzazione
    ctxA, A = dispositivo(br, SEED)
    apri(A, "#impostazioni/dispositivi")
    A.locator("#sincro [data-act=sinc-attiva]").click(); toast(A, "Sincronizzazione attiva"); A.wait_for_timeout(1500)
    apri(A, "#impostazioni/dispositivi")
    c = T(A.locator("#dh-file").inner_text()) if A.locator("#dh-file").count() else ""
    check("Passano dal tuo Google Drive" in c and "Spazio di Google (posta, Drive e Foto): 1,8 GB su 15 GB" in c and "Tieni qui tutti i file" in c, f"la scheda delle foto e dei PDF, con lo spazio di Google ({c[:200]})")
    A.screenshot(path=str(SHOTS / "drive-01-scheda.png"), full_page=True)

    # 2. un attestato con la foto: il documento si sincronizza, la foto va nel Drive
    ora(10, 5)
    nuovo_documento(A, "Attestato HACCP", "Luca", "2029-06-30", FOTO1)
    A.wait_for_timeout(4500)
    d = [x for x in archivio(A)["dochaccp"].values() if x.get("persona") == "Luca"][0]
    fid = d["file"][0]["id"]
    nd = nel_drive()
    check(len(nd) == 1 and fid in json.dumps(ev("leggi('file')")), f"la foto è nel Drive del bar, cartella «File» ({[f['nome'] for f in nd]})")
    check(fid in file_qui(A), "e resta anche sul telefono")
    apri(A, "#impostazioni/dispositivi")
    A.wait_for_function("(document.querySelector('#dh-conto')?.textContent || '').startsWith('Nel Drive')", timeout=8000)
    c = T(A.locator("#dh-conto").inner_text())
    check(c.startswith("Nel Drive: 1 file") and "Su questo dispositivo: 1 file" in c and "da caricare" not in c, f"i conti: nel Drive e qui ({c})")

    # 3. il computer si collega: riceve il documento, la foto la scarica solo quando lo apre
    A.locator("#disp-aggiungi [data-act=disp-aggiungi]").click(); A.wait_for_selector(".sheet-wrap .collega-modo")
    A.locator(".collega-modo [data-v=link]").click(); A.locator(".sheet-wrap [data-act=collega-copia]").click(); toast(A, "Link copiato")
    link = A.evaluate("navigator.clipboard.readText()")
    A.keyboard.press("Escape"); A.wait_for_timeout(200)
    ctxB, B = dispositivo(br, None, w=1280, h=900)
    apri(B, "#impostazioni/servizio")
    B.locator("#script [data-act=posta-setup]").click(); B.wait_for_selector(".sheet [data-k=url]")
    B.fill(".sheet [data-k=url]", link); B.locator(".sheet [data-act=save]").click(); toast(B, "Dispositivo sincronizzato")
    sincronizza(B)
    apri(B, "#dochaccp")
    check(B.locator("#v-dochaccp .row", has_text="Luca").count() == 1 and file_qui(B) == [], "sul computer c’è l’attestato di Luca, ma la foto non ancora")
    check("passano dal Google Drive del bar" in T(B.locator(".dh-nota").inner_text()), "la nota dice dove stanno le foto")
    B.locator("#v-dochaccp .row", has_text="Luca").locator(".row-main").click(); B.wait_for_timeout(1500)
    src = top(B).locator(".dh-th img").get_attribute("src") or ""
    check(src.startswith("blob:") and file_qui(B) == [fid], "aperto il documento, la foto arriva dal Drive e resta sul computer")
    B.screenshot(path=str(SHOTS / "drive-02-computer.png"))
    B.keyboard.press("Escape"); B.wait_for_timeout(300)

    # 4. «Libera spazio» la toglie dal computer; riaprendo torna
    apri(B, "#impostazioni/dispositivi")
    B.locator("#dh-file [data-act=dh-libera]").click(); B.wait_for_timeout(300)
    B.wait_for_selector(".sheet-wrap [data-act=ask]", timeout=15000)
    check("Tolgo da questo dispositivo il file che è nel Drive del bar?" in T(top(B).inner_text()), "prima controlla nel Drive, poi chiede")
    top(B).locator('[data-act=ask][data-v="1"]').click(); toast(B, "Tolto 1 file")
    check(file_qui(B) == [], "tolta dal computer")
    apri(B, "#dochaccp"); B.locator("#v-dochaccp .row", has_text="Luca").locator(".row-main").click(); B.wait_for_timeout(1500)
    check((top(B).locator(".dh-th img").get_attribute("src") or "").startswith("blob:") and file_qui(B) == [fid], "riaprendo il documento torna")
    B.keyboard.press("Escape")

    # 5. Google quasi pieno: la foto nuova resta sul telefono, e in Oggi l'avviso
    ora(10, 30); quota(0.92)
    nuovo_documento(A, "Analisi dell’acqua", "", "", FOTO2, categoria="analisi")
    A.wait_for_timeout(4500)
    an = [x for x in archivio(A)["dochaccp"].values() if x.get("titolo") == "Analisi dell’acqua"][0]
    fid2 = an["file"][0]["id"]
    check(len(nel_drive()) == 1 and fid2 in file_qui(A), "oltre il 90% la foto nuova non va nel Drive: resta sul telefono")
    apri(A, "#impostazioni/dispositivi")
    A.wait_for_function("(document.querySelector('#dh-file')?.textContent || '').includes('oltre il 90%') && (document.querySelector('#dh-conto')?.textContent || '').includes('da caricare')", timeout=12000)
    c = T(A.locator("#dh-file").inner_text())
    check("Lo spazio di Google è quasi pieno (oltre il 90%)" in c and "uno da caricare nel Drive" in c, f"la scheda lo dice ({c[:260]})")
    apri(A, "#oggi")
    o = A.locator("#g-spazio")
    check(o.count() == 1 and "Lo spazio di Google è quasi pieno" in T(o.inner_text()) and "le mail con le fatture non arrivano più" in T(o.inner_text()), "in Oggi l’avviso dello spazio")
    A.evaluate("document.querySelector('#g-spazio')?.scrollIntoView({block: 'center'})"); A.wait_for_timeout(200)
    A.screenshot(path=str(SHOTS / "drive-03-spazio.png"))
    sincronizza(B); apri(B, "#oggi")
    check(B.locator("#g-spazio").count() == 1, "lo vede anche il computer")
    apri(B, "#dochaccp")
    B.locator("#v-dochaccp .row", has_text="Analisi").locator(".row-main").click(); B.wait_for_timeout(1500)
    check(top(B).locator(".dh-th.nonscaricato").count() == 1, "sul computer la foto dell’analisi non c’è ancora: «Non scaricato»")
    B.keyboard.press("Escape")

    # 6. liberato lo spazio, la foto rimasta parte; con «Tieni qui tutti i file» il computer la prende
    ora(11, 40); quota(0.40)
    sincronizza(A); A.wait_for_timeout(3000)
    check(len(nel_drive()) == 2, "un’ora dopo, con lo spazio liberato, la foto dell’analisi va nel Drive")
    apri(B, "#impostazioni/dispositivi")
    B.locator("#dh-file input[data-dhqui]").check(); toast(B, "Scarico qui le foto e i PDF")
    B.wait_for_timeout(2500)
    check(sorted(file_qui(B)) == sorted([fid, fid2]), "«Tieni qui tutti i file»: sul computer ci sono tutte e due")
    sincronizza(B)
    check(B.locator("#dh-file input[data-dhqui]").is_checked(), "la scelta resta")

    # 7. la foto di Luca tolta a mano dal Drive: «Libera spazio» non la toglie dal computer, che la ricarica
    ev(f"DriveApp.getFileById(leggi('file')['{fid}'][0]).setTrashed(true); null")
    apri(B, "#impostazioni/dispositivi"); via_toast(B)
    B.locator("#dh-file [data-act=dh-libera]").click()
    B.wait_for_selector(".sheet-wrap [data-act=ask]", timeout=15000)
    q = T(top(B).inner_text())
    check("Tolgo da questo dispositivo il file che è nel Drive del bar?" in q and "Uno non è ancora nel Drive: resta qui." in q, f"lo script guarda nel Drive: una sola foto da togliere, l’altra resta ({q[:160]})")
    top(B).locator('[data-act=ask][data-v="1"]').click(); toast(B, "Tolto 1 file")
    check(file_qui(B) == [fid] and fid not in json.dumps(ev("leggi('file')")), "sul computer resta la foto di Luca, che non è più nel Drive")
    sincronizza(B); B.wait_for_timeout(3000)
    check(fid in json.dumps(ev("leggi('file')")) and len(nel_drive()) == 2, "al giro dopo il computer la ricarica: nel Drive ci sono di nuovo tutte e due")
    ctxA.close(); ctxB.close(); br.close()

fake.terminate()
print("\n".join(errors) or "Nessun errore in console")
print(f"\n{len(fails)} controlli falliti, {len(errors)} errori nella pagina")
sys.exit(1 if fails or errors else 0)
