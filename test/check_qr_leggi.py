"""Prova il lettore di QR dell'app (src/qrleggi.js), quello che inquadra il QR di un altro dispositivo: QR dell'app di
ogni versione, maschera e livello; QR fatti da un altro programma (OpenCV: numeri, lettere e cifre, byte); immagini
ruotate, inclinate in prospettiva, sfocate, mosse, con rumore, JPEG, poco contrasto, luce che cala, riflessi, moduli
rovinati; il telefono tenuto davanti alla fotocamera. Le immagini senza QR, o con mezzo QR, non devono dare niente.
In più la correzione degli errori Reed-Solomon con errori a caso, fino alla capacità e oltre."""
import json, math, pathlib, random, string, subprocess, sys, tempfile
import cv2, numpy as np
ROOT = pathlib.Path(__file__).resolve().parent.parent
SRC = ROOT / "src"; OUT = pathlib.Path(tempfile.mkdtemp(prefix="qrleggi-"))
fails = []
def check(c, m):
    print(("OK   " if c else "FAIL ") + m)
    if not c: fails.append(m)
rng = random.Random(5); nrng = np.random.default_rng(5)
URL = "https://blfrlrnz.github.io/BaristaFlow/#collega=AKfycbzX3k9Q_vT1mP2rS8uW4yZ6bD0fH5jL7nC9eG1iK3oM5qO7sU9wY1aE3gI5~Ab3dEf6hIj9kLm2nOp5qRs8t~s"
testi = [URL, URL[:60], "Barista Flow", "Caffè città perché 1,20 €"] + ["".join(rng.choice(string.ascii_letters + string.digits + "-_~#/:.?=&%") for _ in range(n)) for n in [17, 78, 134, 200, 287, 420]]
casi = [[t, "M", -1] for t in testi] + [[URL, l, -1] for l in "LQH"] + [[URL[:90], "M", k] for k in range(8)]
prog = "\n".join((SRC / f).read_text() for f in ["qr.js"]) + "\nconst esc = s => s;\nconst casi = JSON.parse(require('fs').readFileSync(0, 'utf8'));\nprocess.stdout.write(JSON.stringify(casi.map(([t, l, k]) => qrMatrice(t, l, k).map(r => r.map(c => c ? 1 : 0)))));"
mat = json.loads(subprocess.run(["node", "-e", prog], input=json.dumps(casi), capture_output=True, text=True, check=True).stdout)

def disegna(m, px=6, q=4):
    m = np.array(m, np.uint8); n = len(m)
    a = np.full((n + 2 * q, n + 2 * q), 255, np.uint8); a[q:q + n, q:q + n] = np.where(m == 1, 0, 255)
    return cv2.resize(a, None, fx=px, fy=px, interpolation=cv2.INTER_NEAREST)
def sfondo(w, h, ingombro=True):
    b = np.full((h, w, 3), 200, np.uint8)
    b[:] = nrng.integers(120, 220, 3)
    if ingombro:
        for _ in range(25):
            c = tuple(int(x) for x in nrng.integers(0, 255, 3)); p = (rng.randrange(w), rng.randrange(h))
            if rng.random() < .5: cv2.circle(b, p, rng.randrange(5, 60), c, -1)
            else: cv2.putText(b, rng.choice(["Caffè", "LOTTO 12", "Bar", "€ 1,20"]), p, cv2.FONT_HERSHEY_SIMPLEX, rng.uniform(.5, 2), c, 2)
    return b
def metti(qr, w=800, h=600, ang=0, tilt=(0, 0), scala=1.0, ingombro=True):
    """il QR su uno sfondo, ruotato e inclinato in prospettiva"""
    sh_, sw_ = qr.shape[:2]; Sx, Sy = sw_ * scala, sh_ * scala
    pts = np.array([[-Sx / 2, -Sy / 2, 0], [Sx / 2, -Sy / 2, 0], [Sx / 2, Sy / 2, 0], [-Sx / 2, Sy / 2, 0]], np.float64)
    ax, ay = math.radians(tilt[0]), math.radians(tilt[1]); a = math.radians(ang)
    Rx = np.array([[1, 0, 0], [0, math.cos(ax), -math.sin(ax)], [0, math.sin(ax), math.cos(ax)]]); Ry = np.array([[math.cos(ay), 0, math.sin(ay)], [0, 1, 0], [-math.sin(ay), 0, math.cos(ay)]])
    Rz = np.array([[math.cos(a), -math.sin(a), 0], [math.sin(a), math.cos(a), 0], [0, 0, 1]])
    p3 = pts @ (Rz @ Ry @ Rx).T; f = 1.2 * max(w, h); z = p3[:, 2] + f
    dst = np.stack([w / 2 + p3[:, 0] * f / z, h / 2 + p3[:, 1] * f / z], 1).astype(np.float32)
    src = np.array([[0, 0], [sw_, 0], [sw_, sh_], [0, sh_]], np.float32)
    M = cv2.getPerspectiveTransform(src, dst)
    b = sfondo(w, h, ingombro)
    q3 = cv2.cvtColor(qr, cv2.COLOR_GRAY2BGR)
    warped = cv2.warpPerspective(q3, M, (w, h), flags=cv2.INTER_LINEAR, borderValue=(0, 0, 0))
    mask = cv2.warpPerspective(np.full((sh_, sw_), 255, np.uint8), M, (w, h), flags=cv2.INTER_LINEAR)
    k = (mask.astype(np.float32) / 255)[..., None]
    return (warped * k + b * (1 - k)).astype(np.uint8)
def luce(img, g=0.6):   # luce che cala da un lato
    h, w = img.shape[:2]; grad = np.linspace(1, g, w)[None, :, None]
    return np.clip(img * grad, 0, 255).astype(np.uint8)
def rumore(img, s=12): return np.clip(img + nrng.normal(0, s, img.shape), 0, 255).astype(np.uint8)
def sfoca(img, k=1.2): return cv2.GaussianBlur(img, (0, 0), k)
def jpeg(img, q=40): return cv2.imdecode(cv2.imencode(".jpg", img, [cv2.IMWRITE_JPEG_QUALITY, q])[1], cv2.IMREAD_COLOR)
def contrasto(img, lo=90, hi=190): return (lo + img.astype(np.float32) * (hi - lo) / 255).astype(np.uint8)
def rovina(m, quanti, seme):
    r = random.Random(seme); m = [row[:] for row in m]; n = len(m)
    for _ in range(quanti):
        x, y = r.randrange(9, n - 9), r.randrange(9, n - 9); m[y][x] ^= 1
    return m

prove = []   # (descrizione, immagine BGR, testo atteso)
for (t, l, k), m in zip(casi, mat):
    v = (len(m) - 17) // 4
    prove.append((f"pulito v{v} {l} k{k}", cv2.cvtColor(disegna(m, 4), cv2.COLOR_GRAY2BGR), t))
i_url = 0; m_url = mat[0]
for px in [2, 3, 5, 8]: prove.append((f"modulo {px}px", metti(disegna(m_url, px), ingombro=False), URL))
for ang in [5, 30, 45, 90, 135, 180, 270, 333]: prove.append((f"ruotato {ang}°", metti(disegna(m_url, 5), ang=ang), URL))
for tilt in [(20, 0), (0, 25), (30, 20), (40, 0), (-35, 15), (45, 30)]: prove.append((f"inclinato {tilt}", metti(disegna(m_url, 6), ang=rng.uniform(-20, 20), tilt=tilt), URL))
prove.append(("luce che cala", luce(metti(disegna(m_url, 5), ang=12, tilt=(15, 10))), URL))
prove.append(("rumore", rumore(metti(disegna(m_url, 5), ang=-8, tilt=(10, 15))), URL))
prove.append(("sfocato", sfoca(metti(disegna(m_url, 6), ang=20, tilt=(20, 0))), URL))
prove.append(("sfocato forte", sfoca(metti(disegna(m_url, 7), ang=3), 2.0), URL))
prove.append(("jpeg 35", jpeg(metti(disegna(m_url, 5), ang=17, tilt=(0, 20)), 35), URL))
prove.append(("poco contrasto", contrasto(metti(disegna(m_url, 5), ang=-25)), URL))
prove.append(("tutto insieme", jpeg(rumore(luce(sfoca(metti(disegna(m_url, 6), ang=37, tilt=(25, -15)), 1.0)), 8), 50), URL))
prove.append(("piccolo nel fotogramma", metti(disegna(m_url, 2), w=1280, h=720, ang=10), URL))
prove.append(("grande", metti(disegna(m_url, 9), w=800, h=600, ingombro=False), URL))
for q, seme in [(10, 1), (25, 2)]: prove.append((f"{q} moduli rovinati", metti(disegna(rovina(m_url, q, seme), 5), ang=9), URL))
prove.append(("40 moduli rovinati: oltre la correzione, niente (come OpenCV)", metti(disegna(rovina(m_url, 40, 3), 5), ang=9), None))
# come lo vede la fotocamera dell'iPad: il QR sullo schermo di un telefono, con riflessi e mosso
def telefono(m, px=6):
    q = disegna(m, px); s = q.shape[0]; W, H = s + 60, int(s * 1.9)
    t = np.full((H, W), 245, np.uint8); y0 = (H - s) // 2; t[y0:y0 + s, 30:30 + s] = q
    cv2.rectangle(t, (30, 40), (W - 30, 90), 60, -1); cv2.putText(t, "Aggiungi un dispositivo", (34, 75), cv2.FONT_HERSHEY_SIMPLEX, .8, 255, 2)
    c = np.full((H + 40, W + 40), 15, np.uint8); c[20:20 + H, 20:20 + W] = t   # la cornice nera del telefono
    return c
def riflesso(img, cx, cy, r):
    h, w = img.shape[:2]; yy, xx = np.mgrid[:h, :w]; d = np.exp(-((xx - cx) ** 2 + (yy - cy) ** 2) / (2 * r * r))[..., None]
    return np.clip(img + d * 170, 0, 255).astype(np.uint8)
def mosso(img, k=7, ang=20):
    K = np.zeros((k, k), np.float32); K[k // 2, :] = 1; K = cv2.warpAffine(K, cv2.getRotationMatrix2D((k / 2 - .5, k / 2 - .5), ang, 1), (k, k)); K /= K.sum()
    return cv2.filter2D(img, -1, K)
tel = telefono(m_url)
def scena(img, **kw):   # il telefono in mano: lo stesso metti() ma con l'immagine intera del telefono
    return metti(img, **kw)
prove.append(("telefono dritto", scena(tel, w=1280, h=720, scala=.75), URL))
prove.append(("telefono inclinato", scena(tel, w=1280, h=720, scala=.7, ang=-12, tilt=(25, -20)), URL))
prove.append(("telefono con riflesso", riflesso(scena(tel, w=1280, h=720, scala=.75, ang=8), 600, 330, 35), URL))
prove.append(("telefono mosso", mosso(scena(tel, w=1280, h=720, scala=.75, ang=4, tilt=(10, 0)), 5), URL))
prove.append(("telefono lontano", scena(tel, w=1280, h=720, scala=.4, ang=6), URL))
prove.append(("telefono storto e sfocato", sfoca(scena(tel, w=1280, h=720, scala=.8, ang=28, tilt=(15, 25)), 1.3), URL))
# QR fatti da un altro programma (OpenCV): numeri, lettere e cifre, byte
enc = []
for testo, modo in [("0123456789012345", cv2.QRCodeEncoder_MODE_NUMERIC), ("BARISTA FLOW 2026/12", cv2.QRCodeEncoder_MODE_ALPHANUMERIC), ("https://esempio.example/prova?x=1", cv2.QRCodeEncoder_MODE_BYTE), (URL, cv2.QRCodeEncoder_MODE_BYTE)]:
    p = cv2.QRCodeEncoder_Params(); p.mode = modo; p.correction_level = cv2.QRCodeEncoder_CORRECT_LEVEL_M
    q = cv2.QRCodeEncoder_create(p).encode(testo)
    prove.append((f"OpenCV modo {modo}", metti(cv2.resize(q, None, fx=5, fy=5, interpolation=cv2.INTER_NEAREST), ang=rng.uniform(-30, 30), tilt=(rng.uniform(-20, 20), 0)), testo))
# immagini senza QR: non deve leggere niente
for i in range(4): prove.append((f"senza QR {i}", sfondo(800, 600), None))
prove.append(("rumore puro", nrng.integers(0, 255, (600, 800, 3), dtype=np.uint8), None))
sc = np.kron((np.indices((30, 40)).sum(0) % 2) * 255, np.ones((20, 20))).astype(np.uint8); prove.append(("scacchiera", cv2.cvtColor(sc, cv2.COLOR_GRAY2BGR), None))
# QR coperto per metà: non deve inventare
mm = metti(disegna(m_url, 5), ang=0, ingombro=False); mm[:, 400:] = 200; prove.append(("mezzo QR", mm, None))

# il lettore gira in Node, con qr.js e qrleggi.js come nell'app; tempo massimo per immagine come nella fotocamera
LEGGI = r"""
const fs = require('fs'); const esc = s => s;
eval(['qr.js', 'qrleggi.js'].map(f => fs.readFileSync(process.argv[1] + '/' + f, 'utf8')).join('\n') + '\nglobalThis.qrLeggi = qrLeggi; globalThis.qrlRS = qrlRS; globalThis.qrDivisore = qrDivisore; globalThis.qrResto = qrResto;');
const elenco = JSON.parse(fs.readFileSync(process.argv[2], 'utf8')), out = [];
for (const x of elenco) {
  const data = new Uint8ClampedArray(fs.readFileSync(x.file)), t0 = Date.now();
  let testo = null, errore = '';
  try { testo = qrLeggi({data, width: x.w, height: x.h}, x.tempo || Infinity); } catch (e) { errore = String(e && e.stack || e); }
  out.push({testo, errore, ms: Date.now() - t0});
}
// Reed-Solomon: errori a caso in blocchi delle grandezze della norma
let seme = 99; const rnd = () => (seme = (seme * 1103515245 + 12345) % 2147483648) / 2147483648, ri = n => Math.floor(rnd() * n);
const rs = {giusti: 0, prove: 0, rifiutati: 0, oltre: 0, scambiati: 0};
for (const [lung, ec] of [[26, 10], [44, 16], [70, 26], [100, 18], [122, 24], [153, 30], [36, 22], [255, 30]]) {
  const div = qrDivisore(ec);
  for (let t = 0; t < 150; t++) {
    const dati = Array.from({length: lung - ec}, () => ri(256)), cw = dati.concat(qrResto(dati, div));
    const rompi = quanti => { const r = cw.slice(), u = new Set(); while (u.size < quanti) { const p = ri(lung); if (u.has(p)) continue; u.add(p); r[p] ^= 1 + ri(255); } return r; };
    const a = qrlRS(rompi(t % (ec / 2 + 1)), ec); rs.prove++; if (a && a.every((v, i) => v === cw[i])) rs.giusti++;
    const b = qrlRS(rompi(ec / 2 + 1 + ri(3)), ec); rs.oltre++; if (!b) rs.rifiutati++; else if (b.some((v, i) => v !== cw[i])) rs.scambiati++;
  }
}
process.stdout.write(JSON.stringify({out, rs}));
"""
elenco = []
for i, (d, img, t) in enumerate(prove):
    rgba = cv2.cvtColor(img, cv2.COLOR_BGR2RGBA); f = OUT / f"{i}.raw"; f.write_bytes(rgba.tobytes())
    elenco.append({"file": str(f), "w": img.shape[1], "h": img.shape[0]})
(OUT / "elenco.json").write_text(json.dumps(elenco))
r = subprocess.run(["node", "-e", LEGGI, str(SRC), str(OUT / "elenco.json")], capture_output=True, text=True)
if r.returncode: print(r.stderr[:3000]); sys.exit(1)
res = json.loads(r.stdout); ris = res["out"]; tempi = []
for (d, img, t), x in zip(prove, ris):
    tempi.append(x["ms"])
    check(x["testo"] == t, f"{d}: {'niente' if x['testo'] is None else repr(x['testo'][:32])}{(' ' + x['errore'][:200]) if x['errore'] else ''} ({x['ms']} ms)")
rs = res["rs"]
check(rs["giusti"] == rs["prove"], f"Reed-Solomon: {rs['giusti']} blocchi su {rs['prove']} corretti, con errori fino alla capacità")
check(rs["rifiutati"] + rs["scambiati"] == rs["oltre"] and rs["scambiati"] <= rs["oltre"] // 100, f"Reed-Solomon: oltre la capacità {rs['rifiutati']} rifiutati e {rs['scambiati']} scambiati su {rs['oltre']}")
check(max(tempi) < 1500 and sum(tempi) / len(tempi) < 120, f"tempi: in media {sum(tempi) / len(tempi):.0f} ms, al massimo {max(tempi)} ms")
print(f"\n{len(fails)} controlli falliti")
sys.exit(1 if fails else 0)
