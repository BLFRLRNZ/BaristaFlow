"""Collegare un altro dispositivo, con il QR o con il link: lo script vero gira nel Google finto (test/fake_google.js).
Il computer mostra il QR (che si legge davvero, con OpenCV) o il link; il telefono che apre il link si collega allo
script e riceve i dati del bar; su iPhone in Safari si copia il collegamento per l'app sulla schermata Home, che lo
incolla in «Collega lo script»; un link già usato, uno rotto, uno con la chiave sbagliata, uno solo per la posta e il
link delle versioni di prima. La chiave non resta nell'indirizzo."""
import functools, http.server, json, pathlib, re, socket, subprocess, sys, threading, urllib.parse, urllib.request
from datetime import datetime, timezone
import cv2, numpy as np
from playwright.sync_api import sync_playwright
sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))
from archivio import ATTIVO, ponte_attivo

ROOT = pathlib.Path(__file__).resolve().parent.parent
SHOTS = ROOT / "test" / "screenshot" / "collega"; SHOTS.mkdir(parents=True, exist_ok=True)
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
g("/__now", at(2026, 11, 24, 10, 0))

POSTA = {"url": SCRIPT_URL, "chiave": KEY, "casella": "fatture.bar@gmail.com", "dal": at(2026, 10, 25, 10, 0), "visti": {}, "coda": [], "controllata": 0, "errore": ""}
SEED = json.loads((ROOT / "test" / "dati-test.json").read_text(encoding="utf-8"))
SEED["impostazioni"] = {"generale": {"nome": "Bar di prova", "registrato": 1}, "posta": POSTA, "claude": ATTIVO}
N_BAR = sum(len(v) for v in SEED.values()) - 1
SEMINA = "if (!localStorage.getItem('bf-archivio') && !localStorage.getItem('barista-flow-v1')) localStorage.setItem('barista-flow-v1', %s);"
ANDROID = "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36"
IPHONE = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1"

def dispositivo(br, seed=None, ua=None, w=390, h=844, init=()):
    ctx = br.new_context(viewport={"width": w, "height": h}, device_scale_factor=2, timezone_id="Europe/Rome", locale="it-IT", has_touch=w < 700, user_agent=ua)
    ctx.grant_permissions(["clipboard-read", "clipboard-write"], origin=ORIGIN)
    ponte_attivo(ctx)
    if seed is not None: ctx.add_init_script(SEMINA % json.dumps(json.dumps(seed)))
    for i in init: ctx.add_init_script(i)
    pg = ctx.new_page(); pg.clock.set_fixed_time("2026-11-24T10:00:00+01:00")
    pg.on("pageerror", lambda e: errors.append(f"pageerror: {e}"))
    pg.on("console", lambda m: errors.append(f"console.{m.type}: {m.text}") if m.type in ("error", "warning") else None)
    return ctx, pg
def apri(pg, hash=""):
    pg.goto(URL + hash); pg.wait_for_selector("#v-" + (hash[1:].split("/")[0] or "oggi")); pg.wait_for_timeout(400)
def toast(pg, text, timeout=15000):
    pg.wait_for_function("t => [...document.querySelectorAll('#toast .toast')].some(x => x.textContent.includes(t))", arg=text, timeout=timeout)
def foglio(pg): return pg.locator(".sheet-wrap").last
def leggi_qr(png):
    img = cv2.imdecode(np.frombuffer(png, np.uint8), cv2.IMREAD_GRAYSCALE)
    t, _ = cv2.wechat_qrcode_WeChatQRCode().detectAndDecode(img)
    return t[0] if t else ""
def arriva(pg, link):   # si apre il link: il QR inquadrato con la fotocamera fa lo stesso
    pg.goto(link); pg.wait_for_selector(".sheet-wrap [data-act=collega-qui]", timeout=15000); pg.wait_for_timeout(300)

with sync_playwright() as p:
    br = p.chromium.launch(executable_path="/usr/bin/google-chrome", headless=True, args=["--no-sandbox"])

    # 1. il computer del bar, con i dati e la sincronizzazione attiva
    ctxA, A = dispositivo(br, SEED, w=1280, h=900)
    apri(A, "#impostazioni/servizio")
    A.locator("#sincro [data-act=sinc-attiva]").click(); toast(A, f"mando allo script {N_BAR} elementi")
    A.wait_for_function("document.querySelector('#sync').textContent.trim() === 'Sincronizzato'", timeout=15000)

    # 2. Dispositivi del bar → «Mostra il QR»: prima il QR, poi volendo il link
    apri(A, "#impostazioni/dispositivi")
    A.locator("#disp-aggiungi [data-act=disp-aggiungi]").click(); A.wait_for_selector(".sheet-wrap .qr svg"); A.wait_for_timeout(400)
    f = T(foglio(A).inner_text())
    check("Collega un altro dispositivo" in f and "Con il QR" in f and "Con il link" in f, "si sceglie: con il QR o con il link")
    check(A.locator(".collega-modo [data-v=qr]").get_attribute("aria-pressed") == "true" and "si riceve i dati" not in f and "ne riceve i dati" in f, "dal computer si parte dal QR; il bar è sincronizzato, quindi il dispositivo ne riceve i dati")
    link = leggi_qr(A.locator(".sheet-wrap .qr").screenshot())
    check(link.startswith(URL + "#collega=") and link.endswith("~s") and KEY in link, f"il QR si legge davvero: è il link per collegarsi ({len(link)} caratteri)")
    dove = link.split("#collega=")[1].split("~")[0]
    check(urllib.parse.unquote(dove) == SCRIPT_URL, "dentro c'è l'indirizzo dello script del bar")
    check("solo a te stesso" in f and "tutti i dati del bar" in f, "avvisa che il link apre tutti i dati del bar")
    A.screenshot(path=str(SHOTS / "01-qr.png"))
    A.locator(".collega-modo [data-v=link]").click(); A.wait_for_timeout(250)
    check(T(A.locator(".sheet-wrap pre.posta-link").inner_text()) == link, "con il link: lo stesso collegamento, da leggere")
    A.locator(".sheet-wrap [data-act=collega-copia]").click(); toast(A, "Link copiato")
    check(A.evaluate("navigator.clipboard.readText()") == link, "«Copia il link» lo mette negli appunti")
    A.screenshot(path=str(SHOTS / "02-link.png"))
    A.keyboard.press("Escape"); A.wait_for_timeout(200)

    # 3. un telefono vuoto apre il link: si collega e arrivano i dati del bar
    ctxB, B = dispositivo(br, ua=ANDROID)
    arriva(B, link)
    check("#collega" not in B.url and KEY not in B.evaluate("location.href"), "la chiave esce subito dall'indirizzo")
    f = T(foglio(B).inner_text())
    check("Collega questo dispositivo" in f and "fatture.bar@gmail.com" in f and "i dati del bar" in f, "il telefono chiede di collegarsi, con la casella del bar")
    B.screenshot(path=str(SHOTS / "03-telefono.png"))
    B.locator(".sheet-wrap [data-act=collega-qui]").click()
    toast(B, "Dispositivo collegato: fatture.bar@gmail.com")
    toast(B, f"Dispositivo sincronizzato: {N_BAR} elementi dal bar.")
    apri(B)
    check(T(B.locator("#bizName").inner_text()) == "Bar di prova" and B.locator("main .lab", has_text="CRE-231126-1").count() >= 1, "sul telefono ci sono i dati del bar")
    check(T(B.locator("#sync").inner_text()) == "Sincronizzato", "e resta sincronizzato")

    # 4. iPhone in Safari: si copia il collegamento per l'app sulla schermata Home, che lo incolla in «Collega lo script»
    ctxC, C = dispositivo(br, ua=IPHONE)
    arriva(C, link)
    check(C.locator("#collega-ios").count() == 1 and C.locator(".sheet-wrap [data-act=collega-copia-qui]").count() == 1, "iPhone in Safari: consiglia l'app sulla schermata Home, con «Copia il link»")
    C.screenshot(path=str(SHOTS / "04-iphone-safari.png"))
    C.locator(".sheet-wrap [data-act=collega-copia-qui]").click(); toast(C, "Link copiato")
    copiato = C.evaluate("navigator.clipboard.readText()")
    check(copiato == link, "negli appunti il link intero")
    ctxC.close()
    ctxD, D = dispositivo(br, ua=IPHONE, init=["Object.defineProperty(navigator, 'standalone', {get: () => true})"])
    apri(D)   # l'app sulla schermata Home, vuota: dal benvenuto, «Collega a un bar già avviato»
    D.locator(".wl-opts [data-act=collega-incolla]").click(); D.wait_for_selector(".sheet [data-k=link]")
    D.locator(".sheet [data-act=save]").click(); D.wait_for_timeout(200)
    check("Incolla il link" in T(D.locator(".sheet #ferr").inner_text()), "senza link: chiede di incollarlo")
    D.fill(".sheet [data-k=link]", copiato); D.locator(".sheet [data-act=save]").click()
    D.wait_for_selector(".sheet-wrap [data-act=collega-qui]", timeout=15000); D.wait_for_timeout(300)
    check(D.locator("#collega-ios").count() == 0, "dalla schermata Home niente avviso per Safari: si collega lì")
    D.locator(".sheet-wrap [data-act=collega-qui]").click()
    toast(D, "Dispositivo collegato")
    toast(D, f"Dispositivo sincronizzato: {N_BAR} elementi dal bar.")
    apri(D)
    check(T(D.locator("#bizName").inner_text()) == "Bar di prova", "l'app sulla schermata Home, incollato il collegamento, riceve i dati del bar")
    ctxD.close()

    # 5. il link aperto su un dispositivo già collegato, un link rotto, una chiave sbagliata
    A.goto(link); toast(A, "già collegato a questo bar")
    check("#collega" not in A.url, "sul computer già collegato: lo dice, e la chiave esce dall'indirizzo")
    ctxE, E = dispositivo(br, ua=ANDROID)
    E.goto(URL + "#collega=abc~corta"); toast(E, "non è completo")
    check(not E.locator(".sheet-wrap").count(), "link rotto: lo dice, senza aprire niente")
    sbagliata = link.replace(KEY, "Zz9yXx8wVv7uTt6sRr5qPp4o")
    E.goto(sbagliata); E.wait_for_selector(".sheet-wrap .note.warn", timeout=15000)
    check(not E.locator(".sheet-wrap [data-act=collega-qui]").count() and "di nuovo il QR o il link" in T(foglio(E).inner_text()), "chiave sbagliata: il motivo, e di chiedere di nuovo il QR o il link")
    ctxE.close()

    # 6. un link solo per la posta (il dispositivo che lo dà non sincronizza) e il link delle versioni di prima
    ctxF, F = dispositivo(br, ua=ANDROID)
    arriva(F, link[:-2])
    check("i dati del bar" not in T(foglio(F).inner_text()), "senza sincronizzazione il link collega solo la posta")
    F.locator(".sheet-wrap [data-act=collega-qui]").click(); toast(F, "Dispositivo collegato")
    F.wait_for_timeout(800); apri(F, "#impostazioni/servizio")
    check("Sincronizza questo dispositivo" in T(F.locator("#sincro").inner_text()) and F.locator(".wl-opts").count() == 0, "collegata la posta; la sincronizzazione resta da accendere")
    ctxF.close()
    ctxH, H = dispositivo(br, ua=ANDROID)
    apri(H, "#impostazioni/servizio")
    H.locator("#script [data-act=posta-setup]").click(); H.wait_for_selector(".sheet [data-k=url]")
    H.fill(".sheet [data-k=url]", SCRIPT_URL + "?k=" + KEY); H.locator(".sheet [data-act=save]").click()
    toast(H, "Script del bar collegato: fatture.bar@gmail.com")
    check(True, "il link delle versioni di prima (indirizzo dello script con la chiave) funziona ancora")
    ctxH.close()
    br.close()

app.shutdown(); fake.terminate()
print()
print("\n".join(errors) if errors else "Nessun errore in console")
print(f"{len(fails)} controlli falliti")
sys.exit(1 if fails or errors else 0)
