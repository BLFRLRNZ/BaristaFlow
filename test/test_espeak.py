"""espeak-ng in WebAssembly (vendor/espeak) e la preparazione dei fonemi di src/neurale.js, con il motore vero di espeak e
il modello finto: su un corpus italiano (guida, prodotti del bar, risposte dell'assistente) le frasi di fonemi sono
uguali a quelle di espeak-ng compilato sul computer con la procedura di Piper 1.5 (test/espeak-riferimento.json, da
tools/espeak-wasm/riferimento.py), per le due versioni: 724808c per le voci di Piper 1.5 (Serena, Paola nuova) e
rhasspy 8593723 per quelle di prima (Paola 1.0, Aurora, Leonardo, Giorgio, Riccardo). Poi i vowel_clusters di Paola,
gli id che arrivano al modello (con la mappa della voce, i parametri della voce e la velocità, una frase per volta),
la versione giusta per ogni voce, espeak nella cache delle voci (va anche senza rete) e la pulizia dei file del motore
di prima. Il suono vero si prova sul telefono."""
import functools, http.server, json, pathlib, re, socket, sys, threading
from urllib.parse import urlparse
from playwright.sync_api import sync_playwright

ROOT = pathlib.Path(__file__).resolve().parent.parent
RIF = json.loads((ROOT / "test" / "espeak-riferimento.json").read_text(encoding="utf-8"))
MAPPA, GRUPPI, CASI = RIF["mappa"], [tuple(g) for g in RIF["gruppi"]], RIF["casi"]
NUOVO, VECCHIO = "724808c", "8593723"
fails, errors = [], []
def check(c, m):
    print(("OK   " if c else "FAIL ") + m)
    if not c: fails.append(m)

# come Piper 1.5 (src/piper/phonemize_espeak.py e phoneme_ids.py), per sapere cosa aspettarsi
def unisci(f, gruppi):
    m, out, i = max(len(g) for g in gruppi), [], 0
    while i < len(f):
        trovato = None
        for n in range(min(m, len(f) - i), 1, -1):
            if tuple(f[i:i + n]) in gruppi: trovato = n; break
        if trovato: out.append("".join(f[i:i + trovato])); i += trovato
        else: out.append(f[i]); i += 1
    return out
def ids(frase):
    out = MAPPA["^"] + MAPPA["_"]
    for p in frase:
        if p in MAPPA: out = out + MAPPA[p] + MAPPA["_"]
    return out + MAPPA["$"]

# ---------- i file delle voci: la configurazione (versione di Piper, mappa, parametri) e un modello finto ----------
def cfg_di(nome):
    base = {"audio": {"sample_rate": 22050}, "espeak": {"voice": "it"}, "phoneme_type": "espeak", "num_speakers": 1, "phoneme_id_map": MAPPA}
    if "serena" in nome: return {**base, "piper_version": "1.5.0", "inference": {"noise_scale": 0.6, "length_scale": 1.0, "noise_w": 0.4}}
    if "resolve_main_it_it_IT_paola" in nome: return {**base, "piper_version": "1.5.0", "vowel_clusters": [list(g) for g in GRUPPI], "inference": {"noise_scale": 0.5, "length_scale": 1.0, "noise_w": 0.333}}
    if "riccardo" in nome: return {**base, "piper_version": "0.2.0", "audio": {"sample_rate": 16000}, "inference": {"noise_scale": 0.667, "length_scale": 1, "noise_w": 0.8}}
    return {**base, "piper_version": "1.0.0", "inference": {"noise_scale": 0.667, "length_scale": 1, "noise_w": 0.8}}
FILE = []
class Voci(http.server.BaseHTTPRequestHandler):
    def log_message(self, *a): pass
    def do_GET(self):
        nome = urlparse(self.path).path[len("/voce/"):]; FILE.append(nome)
        body = json.dumps(cfg_di(nome)).encode() if nome.endswith(".json") else bytes(50_000)
        self.send_response(200); self.send_header("Access-Control-Allow-Origin", "*"); self.send_header("Content-Length", str(len(body))); self.end_headers(); self.wfile.write(body)
def serve(handler):
    s = socket.socket(); s.bind(("127.0.0.1", 0)); port = s.getsockname()[1]; s.close()
    srv = http.server.ThreadingHTTPServer(("127.0.0.1", port), handler)
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    return port
class Quiet(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass
APORT = serve(functools.partial(Quiet, directory=str(ROOT))); VPORT = serve(Voci)
URL = f"http://127.0.0.1:{APORT}/index.html"
SEED = json.loads((ROOT / "test" / "dati-test.json").read_text(encoding="utf-8"))
SEED["impostazioni"] = {"generale": {"nome": "Bar di prova", "registrato": 1}}
INIT = "if (!localStorage.getItem('barista-flow-v1')) localStorage.setItem('barista-flow-v1', %s);" % json.dumps(json.dumps(SEED))
VOCE = "window.__bfVoce = {base: 'http://127.0.0.1:%d/voce/', muto: true, ms: 20};" % VPORT
# onnxruntime finto: segna quello che riceve il modello e risponde con un'uscita che non si chiama «output»
ORT = """window.__ortRuns = []; window.__ortSessioni = 0;
window.ort = {env: {wasm: {}}, Tensor: class { constructor(type, data, dims) { this.type = type; this.data = data; this.dims = dims; } },
  InferenceSession: {create: async m => { window.__ortSessioni++; return {outputNames: ['audio'], release() {},
    run: async f => { window.__ortRuns.push({input: Array.from(f.input.data, Number), dims: f.input.dims, lengths: Array.from(f.input_lengths.data, Number), scales: Array.from(f.scales.data), sid: !!f.sid, bytes: m.byteLength}); return {audio: {data: new Float32Array(f.input.data.length * 10)}}; }}; }}};"""

FRASI = """async ([casi, cfg]) => { const out = [], t0 = performance.now(); for (const t of casi) out.push(await window.__bfVoce.api.frasi(t, cfg)); return {out, ms: performance.now() - t0}; }"""
with sync_playwright() as p:
    b = p.chromium.launch()
    ctx = b.new_context(viewport={"width": 390, "height": 844}, service_workers="block")
    ctx.add_init_script(INIT); ctx.add_init_script(VOCE); ctx.add_init_script(ORT)
    fuori = []
    ctx.route(re.compile(r"^https?://(?!127\.0\.0\.1)"), lambda r: (fuori.append(r.request.url), r.abort()))
    pg = ctx.new_page()
    pg.on("console", lambda m: errors.append(m.text) if m.type == "error" else None)
    pg.on("pageerror", lambda e: errors.append(str(e)))
    pg.goto(URL); pg.wait_for_selector("#v-oggi", timeout=20000)

    # 1. i fonemi, frase per frase, uguali a quelli di espeak compilato sul computer
    testi = [c["testo"] for c in CASI]
    for ver, cfg in ((NUOVO, {"piper_version": "1.5.0", "espeak": {"voice": "it"}}), (VECCHIO, {"piper_version": "1.0.0", "espeak": {"voice": "it"}})):
        r = pg.evaluate(FRASI, [testi, cfg])
        diversi = [(c["testo"], c[ver], ["".join(f) for f in o]) for c, o in zip(CASI, r["out"]) if ["".join(f) for f in o] != c[ver] or [len(f) for f in o] != [len(s) for s in c[ver]]]
        for t, a, o in diversi[:3]: print("   ", t[:70], "\n     atteso:", a, "\n     avuto: ", o)
        check(not diversi, f"espeak {ver}: {len(CASI)} testi ({sum(len(c[ver]) for c in CASI)} frasi) uguali a espeak compilato sul computer, in {r['ms']:.0f} ms")
    c = next(c for c in CASI if c["testo"].startswith("Hai 12 chili"))
    check("lˈitɾo" in c[NUOVO][0] and "lˈitro" in c[VECCHIO][0], f"le due versioni sono davvero diverse (la r singola): {c[VECCHIO][0]} → {c[NUOVO][0]}")
    c = next(c for c in CASI if "la chat Aiuto" in c["testo"])
    check("tʃˈat" in c[NUOVO][0], "le parole che l'italiano legge in inglese (chat): con il dizionario inglese, non compitate")
    r = pg.evaluate(FRASI, [["Hai 12 chili e mezzo di farina 00 e un litro di latte."], {"espeak": {"voice": "it"}}])
    check(["".join(f) for f in r["out"][0]] == next(c for c in CASI if c["testo"].startswith("Hai 12 chili"))[VECCHIO], "una voce senza piper_version usa la versione di prima")

    # 2. i vowel_clusters (Paola 2026): i dittonghi diventano un fonema solo, come in Piper 1.5
    r = pg.evaluate(FRASI, [testi, {"piper_version": "1.5.0", "espeak": {"voice": "it"}, "vowel_clusters": [list(g) for g in GRUPPI]}])
    attesi = [[unisci(list(s), GRUPPI) for s in c[NUOVO]] for c in CASI]
    uniti = sum(1 for f in attesi for s in f for x in s if len(x) > 1)
    check(r["out"] == attesi and uniti > 20, f"vowel_clusters: {uniti} dittonghi uniti, come in Piper (per esempio «{next(x for f in attesi for s in f for x in s if len(x) > 1)}»)")

    # 3. gli id che arrivano al modello: mappa della voce, ^ _ … $, una frase per volta, parametri e velocità della voce
    def leggi(voce, testo, vel=1):
        pg.evaluate("window.__ortRuns = []")
        esito = pg.evaluate("([v, t, x]) => window.__bfVoce.api.di(v, t, x)", [voce, testo, vel])
        return esito, pg.evaluate("window.__ortRuns")
    corti = [c for c in CASI if len(c[NUOVO]) == 1 and len(c["testo"]) < 70 and pg.evaluate("t => window.__bfVoce.api.pezzi(t).length", c["testo"]) == 1]
    for c in corti[:4]:
        esito, runs = leggi("serena", c["testo"])
        atteso = ids(list(c[NUOVO][0]))
        check(esito == "fine" and len(runs) == 1 and runs[0]["input"] == atteso and runs[0]["dims"] == [1, len(atteso)] and runs[0]["lengths"] == [len(atteso)],
              f"Serena «{c['testo'][:40]}»: {len(atteso)} id per il modello, come Piper 1.5")
    check(runs[0]["scales"] == [0.6000000238418579, 1, 0.4000000059604645] and not runs[0]["sid"] and runs[0]["bytes"] == 50_000, f"con i parametri di Serena (noise 0.6, length 1, noise_w 0.4) e il suo modello: {runs[0]['scales']}")
    esito, runs = leggi("serena", corti[0]["testo"], 1.12)
    check(abs(runs[0]["scales"][1] - 1 / 1.12) < 1e-6, f"più svelta: length_scale {runs[0]['scales'][1]:.3f}")
    c = corti[0]
    esito, runs = leggi("aurora", c["testo"])
    check(esito == "fine" and runs[0]["input"] == ids(list(c[VECCHIO][0])) and runs[0]["input"] != ids(list(c[NUOVO][0])), "Aurora (Piper 1.0): i fonemi della versione di prima")
    esito, runs = leggi("riccardo", c["testo"])
    check(esito == "fine" and runs[0]["input"] == ids(list(c[VECCHIO][0])), "Riccardo (Piper 0.2): anche lui con quella di prima")
    d = next(c for c in corti if any(len(x) > 1 for x in unisci(list(c[NUOVO][0]), GRUPPI)))
    esito, runs = leggi("paola-nuova", d["testo"])
    atteso = ids(unisci(list(d[NUOVO][0]), GRUPPI))
    check(esito == "fine" and runs[0]["input"] == atteso and atteso != ids(list(d[NUOVO][0])) and runs[0]["scales"][0] == 0.5, f"Paola nuova «{d['testo'][:40]}»: dittonghi uniti negli id, e i suoi parametri")
    esito, runs = leggi("serena", "Fatto. Annullato: i dati sono tornati com'erano. Confermi?")
    check(esito == "fine" and len(runs) == 3 and all(r["input"][:2] == MAPPA["^"] + MAPPA["_"] and r["input"][-1:] == MAPPA["$"] for r in runs), f"tre frasi, tre giri del modello, ognuna con ^ e $ ({len(runs)})")
    esito, runs = leggi("serena", "…")
    check(esito == "fine" and not runs, "un testo senza parole non fa girare il modello")

    # 4. espeak sta nella cache delle voci, con i file della versione giusta; senza rete parte lo stesso
    chiavi = pg.evaluate("async () => (await (await caches.open('barista-flow-voci')).keys()).map(r => r.url)")
    check(all(any(k.endswith(f"/vendor/espeak/espeak-it-{v}.{e}") for k in chiavi) for v in (NUOVO, VECCHIO) for e in ("js", "wasm")), "i due espeak (.js e .wasm) sono nella cache delle voci")
    check(not fuori and not any("piper-wasm" in f or "jsdelivr" in f for f in FILE), f"niente da jsDelivr: espeak viene da vendor/espeak ({fuori[:2]})")
    # un file del motore di prima e un espeak vecchio nella cache: all'avvio con una voce scelta si tolgono
    pg.evaluate("""async () => { const c = await caches.open('barista-flow-voci');
      await c.put('https://cdn.jsdelivr.net/npm/@diffusionstudio/piper-wasm@1.0.0/build/piper_phonemize.data', new Response(new Uint8Array(10)));
      await c.put(new URL('vendor/espeak/espeak-it-0000000.wasm', location.href).href, new Response(new Uint8Array(10)));
      localStorage.setItem('bf-voce', JSON.stringify({voce: 'serena', vel: 1})); }""")
    pg.route("**/vendor/espeak/**", lambda r: r.abort())   # e senza rete per espeak
    pg.reload(); pg.wait_for_selector("#v-oggi", timeout=20000)
    pg.wait_for_function("async () => !(await (await caches.open('barista-flow-voci')).keys()).some(r => /piper-wasm|0000000/.test(r.url))", timeout=10000, polling=100)
    chiavi = pg.evaluate("async () => (await (await caches.open('barista-flow-voci')).keys()).map(r => r.url)")
    check(not any("piper-wasm" in k or "0000000" in k for k in chiavi) and any(k.endswith("espeak-it-724808c.wasm") for k in chiavi), "all'avvio si tolgono il motore di prima (piper-wasm, 18 MB) e gli espeak vecchi; quelli in uso restano")
    r = pg.evaluate(FRASI, [[CASI[0]["testo"]], {"piper_version": "1.5.0", "espeak": {"voice": "it"}}])
    check(["".join(f) for f in r["out"][0]] == CASI[0][NUOVO], "senza rete espeak parte dalla cache")
    b.close()

errors = [e for e in errors if "net::ERR_FAILED" not in e and "Failed to load resource" not in e]
print("\n" + ("Errori in console:\n  " + "\n  ".join(errors[:8]) if errors else "Nessun errore in console"))
print(f"{len(fails)} controlli falliti")
sys.exit(1 if fails or errors else 0)
