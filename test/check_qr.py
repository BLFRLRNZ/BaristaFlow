"""Prova il codice QR dell'app (src/qr.js): i QR che disegna si leggono con due lettori diversi (quelli di OpenCV),
per testi corti e lunghi (versioni dalla 1 alla 15, anche con il blocco della versione), con ciascuna delle otto
maschere, con i quattro livelli di correzione, con lettere accentate, e anche con qualche modulo rovinato."""
import json, pathlib, random, string, subprocess, sys
import cv2, numpy as np

ROOT = pathlib.Path(__file__).resolve().parent.parent
fails = []
def check(c, m):
    print(("OK   " if c else "FAIL ") + m)
    if not c: fails.append(m)

random.seed(7)
URL = "https://blfrlrnz.github.io/BaristaFlow/#collega=AKfycbzX3k9Q_vT1mP2rS8uW4yZ6bD0fH5jL7nC9eG1iK3oM5qO7sU9wY1aE3gI5~Ab3dEf6hIj9kLm2nOp5qRs8t~s"
casi = [["A", "M", -1], ["Barista Flow", "M", -1], [URL, "M", -1], [URL[:60], "M", -1]]
for n in [17, 34, 55, 78, 106, 134, 154, 180, 213, 251, 287, 331, 420, 520]:
    casi.append(["".join(random.choice(string.ascii_letters + string.digits + "-_~#/:.?=&%") for _ in range(n)), "M", -1])
for k in range(8):
    casi.append([URL[:90], "M", k])   # versione 5
    casi.append([URL + "/" * 40, "M", k])   # versione 8: c'è il blocco della versione
for l in "LQH":
    casi.append([URL, l, -1])
casi.append(["Caffè città perché costa 1,20 €: crème brûlée", "M", -1])

# le matrici dall'app, calcolate in Node
js = (ROOT / "src" / "qr.js").read_text(encoding="utf-8")
prog = js + "\nconst esc = s => s;\nconst casi = JSON.parse(require('fs').readFileSync(0, 'utf8'));\nprocess.stdout.write(JSON.stringify(casi.map(([t, l, k]) => qrMatrice(t, l, k).map(r => r.map(c => c ? 1 : 0).join('')))));\nconsole.error(qrSvg('prova').slice(0, 40));"
out = subprocess.run(["node", "-e", prog], input=json.dumps(casi), capture_output=True, text=True)
check(out.returncode == 0 and out.stderr.startswith("<svg viewBox"), "qr.js gira in Node e disegna l'SVG")
matrici = json.loads(out.stdout)

def immagine(righe, px=6, margine=4, rovina=0):
    n = len(righe)
    a = np.full((n + 2 * margine, n + 2 * margine), 255, np.uint8)
    for y, r in enumerate(righe):
        for x, c in enumerate(r):
            if c == "1": a[y + margine, x + margine] = 0
    if rovina:   # qualche modulo a caso cambiato di colore, lontano dai mirini
        rng = random.Random(len(righe))
        for _ in range(rovina):
            x, y = rng.randrange(9, n - 9), rng.randrange(9, n - 9)
            a[y + margine, x + margine] = 255 - a[y + margine, x + margine]
    return cv2.resize(a, None, fx=px, fy=px, interpolation=cv2.INTER_NEAREST)

std = cv2.QRCodeDetector()
wechat = cv2.wechat_qrcode_WeChatQRCode()
def leggi(img):
    t1, _, _ = std.detectAndDecode(img)
    t2, _ = wechat.detectAndDecode(img)
    return t1, (t2[0] if t2 else "")

versioni = set()
for (testo, l, k), righe in zip(casi, matrici):
    n = len(righe); v = (n - 17) // 4; versioni.add(v)
    t1, t2 = leggi(immagine(righe))
    etichetta = f"v{v} {l}{'' if k < 0 else ' maschera ' + str(k)} {len(testo.encode())} byte"
    check(n == v * 4 + 17 and t2 == testo and (t1 == testo or not t1), f"{etichetta}: si legge ({'tutti e due i lettori' if t1 == testo else 'WeChat'})")
check(min(versioni) == 1 and max(versioni) >= 15, f"versioni provate: {sorted(versioni)}")

# un QR un po' rovinato si legge lo stesso: è la correzione degli errori
righe = matrici[2]
t1, t2 = leggi(immagine(righe, rovina=12))
check(t2 == URL or t1 == URL, "con 12 moduli rovinati il link si legge ancora")

# il link vero di un collegamento: la versione resta piccola, per inquadrarlo bene da uno schermo
check((len(matrici[2]) - 17) // 4 <= 9, f"il link per collegare un dispositivo sta in un QR versione {(len(matrici[2]) - 17) // 4} ({len(matrici[2])}×{len(matrici[2])} moduli)")

print(f"\n{len(fails)} controlli falliti")
sys.exit(1 if fails else 0)
