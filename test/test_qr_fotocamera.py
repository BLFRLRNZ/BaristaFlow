"""Aggiungere l'iPad inquadrando il QR del telefono, dentro l'app. Il telefono ha il bar ma non ancora lo script:
«Dispositivi del bar» → «Mostra il QR» fa collegare lo script (il Google finto esegue quello vero), accende la
sincronizzazione e mostra il QR. La schermata del telefono, inclinata e un po' sfocata, diventa il video della
fotocamera finta di Chrome sull'iPad (l'app dalla schermata Home): l'iPad la inquadra, legge il QR con il lettore
dell'app, si collega e riceve i dati del bar; la fotocamera si spegne. Poi: un QR che non è di Barista Flow, il
permesso della fotocamera negato (si riprova o si incolla il link) e un browser senza fotocamera."""
import functools, http.server, json, math, pathlib, re, socket, subprocess, sys, threading, urllib.request
from datetime import datetime, timezone
import cv2, numpy as np
from playwright.sync_api import sync_playwright
sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))
from archivio import ATTIVO, ponte_attivo

ROOT = pathlib.Path(__file__).resolve().parent.parent
SHOTS = ROOT / "test" / "screenshot" / "qr_fotocamera"; SHOTS.mkdir(parents=True, exist_ok=True)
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
g("/__now", at(2026, 12, 1, 11, 0))

# il telefono: il bar registrato con i suoi dati; lo script non è collegato (c'è solo la chiave che l'app ha già preparato)
SEED = json.loads((ROOT / "test" / "dati-test.json").read_text(encoding="utf-8"))
SEED["impostazioni"] = {"generale": {"nome": "Bar di prova", "registrato": 1}, "posta": {"chiave": KEY}, "claude": ATTIVO}
N_BAR = sum(len(v) for v in SEED.values()) - 1
SEMINA = "if (!localStorage.getItem('bf-archivio') && !localStorage.getItem('barista-flow-v1')) localStorage.setItem('barista-flow-v1', %s);"
ANDROID = "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36"
IPAD = "Mozilla/5.0 (iPad; CPU OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1"
HOME = "Object.defineProperty(navigator, 'standalone', {get: () => true})"   # l'app aperta dalla schermata Home
# i flussi della fotocamera, per vedere che si spengono
FLUSSI = "(() => { const md = navigator.mediaDevices; window.__flussi = []; if (md && md.getUserMedia) { const g = md.getUserMedia.bind(md); md.getUserMedia = c => g(c).then(s => { window.__flussi.push(s); return s; }); } })();"

def dispositivo(br, seed=None, ua=None, w=390, h=844, init=()):
    ctx = br.new_context(viewport={"width": w, "height": h}, device_scale_factor=2, timezone_id="Europe/Rome", locale="it-IT", has_touch=True, user_agent=ua)
    ctx.grant_permissions(["clipboard-read", "clipboard-write"], origin=ORIGIN)
    ponte_attivo(ctx)
    if seed is not None: ctx.add_init_script(SEMINA % json.dumps(json.dumps(seed)))
    for i in init: ctx.add_init_script(i)
    pg = ctx.new_page(); pg.clock.set_fixed_time("2026-12-01T11:00:00+01:00")
    pg.on("pageerror", lambda e: errors.append(f"pageerror: {e}"))
    pg.on("console", lambda m: errors.append(f"console.{m.type}: {m.text}") if m.type in ("error", "warning") else None)
    return ctx, pg
def apri(pg, hash=""):
    pg.goto(URL + hash); pg.wait_for_selector("#v-" + (hash[1:].split("/")[0] or "oggi")); pg.wait_for_timeout(400)
def toast(pg, text, timeout=15000):
    pg.wait_for_function("t => [...document.querySelectorAll('#toast .toast')].some(x => x.textContent.includes(t))", arg=text, timeout=timeout)
def foglio(pg): return pg.locator(".sheet-wrap").last
def chrome(p, video=None):
    args = ["--no-sandbox"]
    if video: args += ["--use-fake-device-for-media-stream", "--use-fake-ui-for-media-stream", f"--use-file-for-fake-video-capture={video}"]
    return p.chromium.launch(executable_path="/usr/bin/google-chrome", headless=True, args=args)

# --- il video della fotocamera finta: fotogrammi YUV 4:2:0 ---
def y4m(path, frames, fps=10):
    h, w = frames[0].shape[:2]
    with open(path, "wb") as f:
        f.write(f"YUV4MPEG2 W{w} H{h} F{fps}:1 Ip A1:1 C420jpeg\n".encode())
        for img in frames: f.write(b"FRAME\n"); f.write(cv2.cvtColor(img, cv2.COLOR_BGR2YUV_I420).tobytes())
def in_mano(schermo, W=1280, H=720, ang=-9, tilt=(18, -14), altezza=.92, luce=(205, 180, 150)):
    """la schermata del telefono tenuta davanti alla fotocamera: ruotata, inclinata, con il bordo nero e un po' sfocata"""
    s = cv2.copyMakeBorder(schermo, 24, 24, 24, 24, cv2.BORDER_CONSTANT, value=(20, 20, 20))
    h, w = s.shape[:2]; k = altezza * H / h; hw, hh = w * k / 2, h * k / 2
    P = np.array([[-hw, -hh, 0], [hw, -hh, 0], [hw, hh, 0], [-hw, hh, 0]], np.float64)
    ax, ay, a = (math.radians(x) for x in (*tilt, ang))
    R = np.array([[math.cos(a), -math.sin(a), 0], [math.sin(a), math.cos(a), 0], [0, 0, 1]]) @ np.array([[math.cos(ay), 0, math.sin(ay)], [0, 1, 0], [-math.sin(ay), 0, math.cos(ay)]]) @ np.array([[1, 0, 0], [0, math.cos(ax), -math.sin(ax)], [0, math.sin(ax), math.cos(ax)]])
    Q = P @ R.T; f = 1.3 * W; z = Q[:, 2] + f
    dst = np.stack([W / 2 + Q[:, 0] * f / z, H / 2 + Q[:, 1] * f / z], 1).astype(np.float32)
    M = cv2.getPerspectiveTransform(np.array([[0, 0], [w, 0], [w, h], [0, h]], np.float32), dst)
    fondo = np.zeros((H, W, 3), np.uint8); fondo[:] = luce
    fondo = (fondo * np.linspace(1, .7, W)[None, :, None]).astype(np.uint8)   # la stanza: luce che cala
    tel = cv2.warpPerspective(s, M, (W, H)); m = cv2.warpPerspective(np.full((h, w), 255, np.uint8), M, (W, H)).astype(np.float32)[..., None] / 255
    img = (tel * m + fondo * (1 - m)).astype(np.uint8)
    img = cv2.GaussianBlur(img, (0, 0), 1.1)
    return np.clip(img + np.random.default_rng(3).normal(0, 5, img.shape), 0, 255).astype(np.uint8)
def stanza(W=1280, H=720):
    img = np.zeros((H, W, 3), np.uint8); img[:] = (190, 170, 140)
    cv2.rectangle(img, (100, 420), (700, 700), (60, 70, 90), -1); cv2.putText(img, "Caffe 1,20", (760, 200), cv2.FONT_HERSHEY_SIMPLEX, 2, (40, 40, 40), 4)
    return img

with sync_playwright() as p:
    br = chrome(p)

    # 1. il telefono: Impostazioni → Dispositivi del bar, in vista
    ctxA, A = dispositivo(br, SEED, ua=ANDROID)
    apri(A, "#impostazioni")
    r = A.locator(".setidx .row[data-sez=dispositivi]")
    check(r.count() == 1 and "Aggiungi un iPad, un computer o un altro telefono" in T(r.inner_text()), f"nelle Impostazioni c'è «Dispositivi del bar»: {T(r.inner_text()) if r.count() else '—'}")
    r.click(); A.wait_for_selector("#disp-aggiungi"); A.wait_for_timeout(300)
    t = T(A.locator("main").inner_text())
    check(A.locator("main .setgrp").first.get_attribute("id") == "disp-aggiungi" and "script di Google del bar" in t and A.locator("#disp-collega [data-act=qr-inquadra]").count() == 1,
          "sul telefono che ha il bar: prima «Aggiungi un dispositivo» (con lo script da collegare), poi «Collega questo dispositivo»")
    A.screenshot(path=str(SHOTS / "01-dispositivi.png"))

    # 2. «Mostra il QR»: prima lo script, poi la sincronizzazione, poi il QR
    A.locator("#disp-aggiungi [data-act=disp-aggiungi]").click(); A.wait_for_selector(".sheet [data-k=url]")
    check("Collega lo script del bar" in T(foglio(A).locator(".sh-head").inner_text()), "manca lo script: si collega per primo")
    A.fill(".sheet [data-k=url]", SCRIPT_URL); A.locator(".sheet [data-act=save]").click()
    toast(A, "Script del bar collegato"); toast(A, f"mando allo script {N_BAR} elementi")
    A.wait_for_selector(".sheet-wrap .qr svg", timeout=15000); A.wait_for_timeout(500)
    f = T(foglio(A).inner_text())
    check(A.locator(".collega-modo [data-v=qr]").get_attribute("aria-pressed") == "true" and "Collega a un bar già avviato" in f and "Inquadra il QR" in f,
          "collegato lo script e accesa la sincronizzazione, compare il QR, con le istruzioni per l'altro dispositivo")
    qr = cv2.imdecode(np.frombuffer(A.locator(".sheet-wrap .qr").screenshot(), np.uint8), cv2.IMREAD_GRAYSCALE)
    t2, _ = cv2.wechat_qrcode_WeChatQRCode().detectAndDecode(qr); link = t2[0] if t2 else ""
    check(link.startswith(URL + "#collega=") and link.endswith("~s") and KEY in link, f"il QR è il link per collegarsi, con i dati del bar ({len(link)} caratteri)")
    schermo = cv2.imdecode(np.frombuffer(A.screenshot(), np.uint8), cv2.IMREAD_COLOR)
    cv2.imwrite(str(SHOTS / "02-qr-telefono.png"), schermo)

    # 3. il video per l'iPad: prima la stanza, poi il telefono che entra nell'inquadratura
    video = SHOTS / "fotocamera.y4m"
    frames = [stanza()] * 4 + [in_mano(schermo, ang=-20, tilt=(35, -25), altezza=.7)] * 2 + [in_mano(schermo)] * 6
    y4m(video, frames)
    cv2.imwrite(str(SHOTS / "03-fotogramma.png"), frames[-1])
    br2 = chrome(p, video)
    ctxB, B = dispositivo(br2, ua=IPAD, w=820, h=1180, init=[HOME, FLUSSI])
    apri(B)
    B.locator(".wl-opts [data-act=collega-incolla]").click(); B.wait_for_selector(".sheet [data-act=qr-inquadra]")
    check(B.locator(".sheet [data-k=link]").count() == 1, "«Collega a un bar già avviato»: inquadrare il QR, o incollare il link")
    B.locator(".sheet [data-act=qr-inquadra]").click()
    B.wait_for_selector(".sheet-wrap .scan video", timeout=10000)
    B.wait_for_function("(() => { const v = document.querySelector('.scan video'); return v && v.readyState >= 2 && v.videoWidth > 0; })()", timeout=10000)
    B.screenshot(path=str(SHOTS / "04-ipad-inquadra.png"))
    B.wait_for_selector(".sheet-wrap [data-act=collega-qui]", timeout=40000); B.wait_for_timeout(400)
    f = T(foglio(B).inner_text())
    check(B.locator(".sheet-wrap").count() == 1 and "Collega questo dispositivo" in f and "i dati del bar" in f, "l'iPad legge il QR: resta solo «Collega questo dispositivo», con i dati del bar")
    check(B.evaluate("window.__flussi.length > 0 && window.__flussi.every(s => s.getTracks().every(t => t.readyState === 'ended'))") and B.locator(".scan video").count() == 0, "letto il QR, la fotocamera si spegne")
    B.screenshot(path=str(SHOTS / "05-ipad-collega.png"))
    B.locator(".sheet-wrap [data-act=collega-qui]").click()
    toast(B, "Dispositivo collegato"); toast(B, f"Dispositivo sincronizzato: {N_BAR} elementi dal bar.")
    apri(B)
    check(T(B.locator("#bizName").inner_text()) == "Bar di prova" and B.locator("main .lab", has_text="CRE-231126-1").count() >= 1, "sull'iPad ci sono il bar e i suoi dati")
    apri(B, "#impostazioni/dispositivi")
    s = T(B.locator("#sincro").inner_text())
    check("iPad (questo)" in s and "Telefono Android" in s and B.locator("#sincro h2").inner_text() == "Sincronizzazione", f"in «Dispositivi del bar» la sincronizzazione con i due dispositivi: {s[:120]}")
    B.screenshot(path=str(SHOTS / "06-ipad-dispositivi.png"))
    ctxB.close(); br2.close()

    # 4. sul telefono: «Sincronizza adesso» porta anche l'elenco dei dispositivi (l'orologio delle prove è fermo: il giro di ogni minuto non parte)
    apri(A, "#impostazioni/dispositivi")
    A.locator("#sincro [data-act=sinc-ora]").click(); toast(A, "Sincronizzato con gli altri dispositivi")
    try: A.wait_for_function("(document.querySelector('#sincro') || {}).textContent.includes('iPad')", timeout=5000)
    except Exception: pass
    check("iPad" in T(A.locator("#sincro").inner_text()), "sul telefono l'iPad compare fra i dispositivi del bar")
    A.goto(URL + "#impostazioni"); A.wait_for_selector(".setidx"); A.wait_for_timeout(300)
    check("2 dispositivi con gli stessi dati" in T(A.locator(".setidx .row[data-sez=dispositivi]").inner_text()), "e nelle Impostazioni: «2 dispositivi con gli stessi dati»")
    ctxA.close()

    # 5. un QR che non è di Barista Flow: lo dice e continua a cercare
    altro = cv2.QRCodeEncoder_create().encode("https://esempio.example/menu-del-giorno")
    altro = cv2.copyMakeBorder(cv2.resize(altro, None, fx=9, fy=9, interpolation=cv2.INTER_NEAREST), 40, 40, 40, 40, cv2.BORDER_CONSTANT, value=255)
    sc = stanza(); y0, x0 = (720 - altro.shape[0]) // 2, (1280 - altro.shape[1]) // 2; sc[y0:y0 + altro.shape[0], x0:x0 + altro.shape[1]] = cv2.cvtColor(altro, cv2.COLOR_GRAY2BGR)
    video2 = SHOTS / "altro.y4m"; y4m(video2, [sc] * 4)
    br3 = chrome(p, video2)
    ctxC, C = dispositivo(br3, ua=IPAD, w=820, h=1180, init=[HOME])
    apri(C, "#impostazioni/dispositivi")
    check(C.locator("main .setgrp").first.get_attribute("id") == "disp-collega" and C.locator("#disp-aggiungi [data-act=disp-aggiungi]").is_disabled(),
          "su un dispositivo nuovo: prima «Collega questo dispositivo»; «Mostra il QR» aspetta la registrazione")
    C.locator("#disp-collega [data-act=qr-inquadra]").click()
    C.wait_for_function("(() => { const m = document.querySelector('#scan-msg'); return m && m.textContent.includes('non è quello di Barista Flow'); })()", timeout=30000)
    check(C.locator(".sheet-wrap [data-act=collega-qui]").count() == 0, "un QR di un'altra cosa: lo dice, e non collega niente")
    ctxC.close(); br3.close()

    # 6. il permesso della fotocamera negato, e un browser senza fotocamera
    nega = "navigator.mediaDevices.getUserMedia = () => Promise.reject(new DOMException('negato', 'NotAllowedError'))"
    ctxD, D = dispositivo(br, ua=IPAD, w=820, h=1180, init=[HOME, nega])
    apri(D)
    D.locator(".wl-opts [data-act=collega-incolla]").click(); D.wait_for_selector(".sheet [data-act=qr-inquadra]")
    D.locator(".sheet [data-act=qr-inquadra]").click(); D.wait_for_selector(".sheet-wrap .note.warn")
    f = T(foglio(D).inner_text())
    check("non ha il permesso di usare la fotocamera" in f and foglio(D).locator("[data-act=qr-riprova]").count() == 1, "permesso negato: lo spiega, e si può riprovare")
    foglio(D).locator("[data-act=qr-incolla]").click(); D.wait_for_timeout(300)
    check(D.locator(".sheet-wrap").count() == 1 and D.locator(".sheet [data-k=link]").count() == 1, "«Incolla il link» torna al foglio del link, senza doppioni")
    ctxD.close()
    senza = "Object.defineProperty(navigator, 'mediaDevices', {get: () => undefined})"
    ctxE, E = dispositivo(br, ua=IPAD, w=820, h=1180, init=[HOME, senza])
    apri(E, "#impostazioni/dispositivi")
    E.locator("#disp-collega [data-act=qr-inquadra]").click(); toast(E, "la fotocamera non si può usare")
    check(E.locator(".sheet [data-k=link]").count() == 1, "senza fotocamera: si incolla il link")
    ctxE.close()
    br.close()

app.shutdown(); fake.terminate()
print()
print("\n".join(errors) if errors else "Nessun errore in console")
print(f"{len(fails)} controlli falliti")
sys.exit(1 if fails or errors else 0)
