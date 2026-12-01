"""Dispositivi del bar: telefono, computer e tablet con gli stessi dati, attraverso lo script vero di Google che gira in un
Google finto (test/fake_google.js, con un Drive in memoria). Il primo dispositivo manda tutto; il secondo si collega con il
link e riceve i dati del bar; le modifiche passano nei due versi; con due modifiche allo stesso elemento vince la più
recente, anche fatta senza rete e arrivata dopo; le cancellazioni; due lotti con lo stesso codice registrati insieme e il
codice nuovo all'ultimo; la copia di oggi e quella della notte nel Drive, che si importa come un backup; i file spariti dal
Drive (si rimanda tutto); un dispositivo fermato e ripreso; un terzo con dati suoi che si unisce; lo script vecchio."""
import functools, http.server, json, pathlib, re, socket, subprocess, sys, tempfile, threading, urllib.request
from datetime import datetime, timezone
from playwright.sync_api import sync_playwright
sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))
from archivio import archivio, ATTIVO, ponte_attivo

ROOT = pathlib.Path(__file__).resolve().parent.parent
SHOTS = ROOT / "test" / "screenshot" / "sincro"; SHOTS.mkdir(parents=True, exist_ok=True)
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
ev = lambda js: g("/__eval", js)   # dentro lo script
def at(y, mo, d, h, mi): return int(datetime(y, mo, d, h - 1, mi, tzinfo=timezone.utc).timestamp() * 1000)   # ora italiana d'inverno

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

POSTA = {"url": SCRIPT_URL, "chiave": KEY, "casella": "fatture.bar@gmail.com", "dal": at(2026, 10, 25, 10, 0), "visti": {}, "coda": [], "controllata": 0, "errore": ""}
SEED = json.loads((ROOT / "test" / "dati-test.json").read_text(encoding="utf-8"))
SEED["impostazioni"] = {"generale": {"nome": "Bar di prova", "registrato": 1}, "posta": POSTA, "claude": ATTIVO}
N_BAR = sum(len(v) for v in SEED.values()) - 1   # tutto tranne il collegamento allo script, che resta sul dispositivo
SEMINA = "if (!localStorage.getItem('bf-archivio') && !localStorage.getItem('barista-flow-v1')) localStorage.setItem('barista-flow-v1', %s);"
ANDROID = "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36"
TABLET = "Mozilla/5.0 (Linux; Android 14; SM-X710) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36"

PAGINE = []
ORA = ["2026-11-24T10:00:00+01:00"]
def ora(h, mi, giorno=24):   # l'orologio di Google e quello di tutti i dispositivi insieme
    ORA[0] = f"2026-11-{giorno:02d}T{h:02d}:{mi:02d}:00+01:00"
    g("/__now", at(2026, 11, giorno, h, mi))
    for pg in PAGINE:
        if not pg.is_closed(): pg.clock.set_fixed_time(ORA[0])
def dispositivo(br, seed, ua=None, w=390, h=844):
    ctx = br.new_context(viewport={"width": w, "height": h}, device_scale_factor=2, timezone_id="Europe/Rome", locale="it-IT", has_touch=w < 700, user_agent=ua)
    ctx.grant_permissions(["clipboard-read", "clipboard-write"], origin=ORIGIN)
    ponte_attivo(ctx)
    if seed is not None: ctx.add_init_script(SEMINA % json.dumps(json.dumps(seed)))
    pg = ctx.new_page(); pg.clock.set_fixed_time(ORA[0]); PAGINE.append(pg)
    pg.on("pageerror", lambda e: errors.append(f"pageerror: {e}"))
    pg.on("console", lambda m: errors.append(f"console.{m.type}: {m.text}") if m.type in ("error", "warning") else None)
    return ctx, pg
def apri(pg, hash=""):
    pg.goto(URL + hash); pg.wait_for_selector("#v-" + (hash[1:].split("/")[0] or "oggi")); pg.wait_for_timeout(400)
def scorri(pg, sel):   # la scheda si ridisegna da sola (sincronizzazione, risposta del ponte): si riprova sull'elemento nuovo
    for i in range(5):
        try: pg.locator(sel).scroll_into_view_if_needed(timeout=3000); return
        except Exception:
            if i == 4: raise
            pg.wait_for_timeout(200)
def toast(pg, text, timeout=15000):
    pg.wait_for_function("t => [...document.querySelectorAll('#toast .toast')].some(x => x.textContent.includes(t))", arg=text, timeout=timeout)
pill = lambda pg: T(pg.locator("#sync").inner_text())
def carta(pg):
    if not pg.locator("#sincro").count(): apri(pg, "#impostazioni/servizio")
    return T(pg.locator("#sincro").inner_text())
def via_toast(pg): pg.evaluate("document.querySelectorAll('#toast .toast').forEach(t => t.remove())")
def sincronizza(pg):   # «Sincronizza adesso»
    carta(pg); via_toast(pg); pg.locator("#sincro [data-act=sinc-ora]").click(); toast(pg, "Sincronizzato")
    pg.wait_for_timeout(300)
def fornitori(pg):
    apri(pg, "#fornitori")
    return " | ".join(T(x) for x in pg.locator("#v-fornitori .list .row").all_inner_texts())
def apri_fornitore(pg, nome):
    apri(pg, "#fornitori"); pg.locator("#v-fornitori .row", has_text=nome).click(); pg.wait_for_selector(".sheet [data-k=nome]")
def salva_fornitore(pg, campo, valore):
    pg.fill(f".sheet [data-k={campo}]", valore); pg.locator(".sheet .btn.pri").click(); toast(pg, "Fornitore aggiornato")
def seq(): return ev("(leggi('sincro') || {}).seq || 0")
def aspetta_seq(n, pg, timeout=12000):
    t0 = 0
    while seq() < n and t0 < timeout: pg.wait_for_timeout(250); t0 += 250
    return seq()
def registro():   # le modifiche nei file del registro dello script
    out = []
    for f in g("/__drive"):
        if f["cartella"] == "Sincronizzazione" and f["nome"].startswith("modifiche-") and not f["trashed"]: out += json.loads(f["testo"])
    return out
def nuova_produzione(pg, qta):
    apri(pg, "#produzione"); pg.locator("main .btn.pri", has_text="Nuova produzione").click()
    pg.select_option(".sheet [data-k=ricettaId]", "r-tartellette"); pg.wait_for_timeout(150)
    pg.fill(".sheet [data-k=qta]", str(qta)); pg.wait_for_timeout(400)
    if pg.locator("#forza").is_visible(): pg.locator("#forza input").check()
    pg.locator(".sheet .btn.pri", has_text="Registra lotto").click(); toast(pg, "registrato")
    m = re.search(r"Lotto (\S+) registrato", T(pg.locator("#toast").inner_text()))
    pg.keyboard.press("Escape"); pg.wait_for_timeout(200)
    return m and m.group(1)

with sync_playwright() as p:
    br = p.chromium.launch(executable_path="/usr/bin/google-chrome", headless=True, args=["--no-sandbox"])
    ora(10, 0)

    # 1. il telefono: i suoi dati diventano quelli del bar
    ctxA, A = dispositivo(br, SEED, ua=ANDROID)
    apri(A, "#impostazioni/servizio")
    c = carta(A)
    check("Sincronizza questo dispositivo" in c and "copia di tutti i dati nel tuo Google Drive" in c and pill(A) == "Sul dispositivo", "Impostazioni: «Dispositivi del bar», con la copia nel Drive; in alto «Sul dispositivo»")
    A.locator("#sincro [data-act=sinc-attiva]").click()
    toast(A, f"Sincronizzazione attiva: mando allo script {N_BAR} elementi.")
    aspetta_seq(N_BAR, A)
    A.wait_for_function("document.querySelector('#sync').textContent.includes('Sincronizzato') && (document.querySelector('#sincro')?.textContent || '').includes('(questo)')", timeout=10000)
    x = ev("leggi('sincro')")
    check(x["seq"] == N_BAR and [d["nome"] for d in x["dispositivi"].values()] == ["Telefono Android"], f"lo script ha i {N_BAR} elementi del bar, mandati dal «Telefono Android»")
    reg = registro()
    check(not any(e[1] == "impostazioni" and e[2] == "posta" for e in reg) and any(e[1] == "impostazioni" and e[2] == "generale" for e in reg), "il collegamento allo script e la posta restano sul telefono; nome e impostazioni del bar passano")
    check(ev("ScriptApp.getProjectTriggers().map(t => t.getHandlerFunction())") == ["controllo"], "nello script parte il controllo ogni 15 minuti (serve alla copia di notte)")
    c = carta(A)
    check("Attiva su questo dispositivo" in c and "Telefono Android (questo)" in c and "La prima copia nel Drive arriva stanotte" in c, "la scheda: attiva, il dispositivo, la copia di stanotte")
    scorri(A, "#sincro"); A.wait_for_timeout(250); A.screenshot(path=str(SHOTS / "01-telefono-attivo.png"))

    # 2. il computer: si collega con il link del telefono e riceve i dati del bar
    scorri(A, "#script"); check(A.locator("#script a.btn[href='#impostazioni/dispositivi']").count() == 1, "nello script del bar, la strada per i dispositivi")
    A.goto(URL + "#impostazioni/dispositivi"); A.wait_for_selector("#disp-aggiungi"); A.wait_for_timeout(300)
    A.locator("#disp-aggiungi [data-act=disp-aggiungi]").click(); A.wait_for_selector(".sheet-wrap .collega-modo")
    A.locator(".collega-modo [data-v=link]").click(); A.locator(".sheet-wrap [data-act=collega-copia]").click(); toast(A, "Link copiato")
    link = A.evaluate("navigator.clipboard.readText()")
    A.keyboard.press("Escape"); A.wait_for_timeout(200)
    ctxB, B = dispositivo(br, None, w=1280, h=900)
    apri(B)
    check(B.locator(".wl-opts").count() == 1, "il computer parte vuoto")
    apri(B, "#impostazioni/servizio")
    check(B.locator("#sincro").count() == 0 and "stessi dati" in T(B.locator("#script").inner_text()), "senza script: niente scheda dei dispositivi, lo script del bar spiega che li tiene insieme")
    B.locator("#script [data-act=posta-setup]").click(); B.wait_for_selector(".sheet [data-k=url]")
    B.fill(".sheet [data-k=url]", link); B.locator(".sheet [data-act=save]").click(); toast(B, "Script del bar collegato")
    toast(B, f"Dispositivo sincronizzato: {N_BAR} elementi dal bar.")   # il link dice che il bar è sincronizzato: parte da solo
    apri(B)
    check(B.locator("main .lab", has_text="CRE-231126-1").count() >= 1 and T(B.locator("#bizName").inner_text()) == "Bar di prova" and not B.locator(".wl-opts").count(), "sul computer ci sono i dati del bar: lotti, nome, niente benvenuto")
    check(pill(B) == "Sincronizzato" and archivio(B)["impostazioni"]["posta"]["url"] == SCRIPT_URL, "in alto «Sincronizzato»; il collegamento allo script resta quello del computer")
    B.screenshot(path=str(SHOTS / "02-computer.png"))

    # 3. una modifica sul telefono arriva al computer, e viceversa
    ora(10, 5)
    apri(A, "#fornitori"); A.locator("#v-fornitori [data-act=new-forn]").click()
    A.fill(".sheet [data-k=nome]", "Forno Rossi"); A.locator(".sheet .btn.pri").click(); toast(A, "Fornitore «Forno Rossi» creato")
    check(aspetta_seq(N_BAR + 1, A) == N_BAR + 1, "il fornitore nuovo parte da solo, appena salvato")
    sincronizza(B)
    check("Forno Rossi" in fornitori(B), "il computer lo riceve")
    ora(10, 7)
    apri_fornitore(B, "Forno Rossi"); salva_fornitore(B, "telefono", "0961 123456")
    aspetta_seq(N_BAR + 2, B)
    sincronizza(A)
    apri_fornitore(A, "Forno Rossi")
    check(A.locator(".sheet [data-k=telefono]").input_value() == "0961 123456", "la modifica fatta sul computer arriva al telefono")
    A.keyboard.press("Escape"); A.wait_for_timeout(200)

    # 4. la stessa cosa cambiata su due dispositivi: vince la modifica più recente, anche se arriva prima
    ora(10, 10)
    ctxB.set_offline(True)
    apri_fornitore(B, "Molino del Borgo"); salva_fornitore(B, "note", "Scritta sul computer senza rete")
    ora(10, 11)
    apri_fornitore(A, "Molino del Borgo"); salva_fornitore(A, "note", "Scritta sul telefono dopo")
    aspetta_seq(N_BAR + 3, A)
    ora(10, 12)
    ctxB.set_offline(False)
    aspetta_seq(N_BAR + 4, B)   # torna la rete: il computer manda la sua (più vecchia) e prende quella del telefono
    B.wait_for_timeout(600)
    apri_fornitore(B, "Molino del Borgo")
    check(B.locator(".sheet [data-k=note]").input_value() == "Scritta sul telefono dopo", "sul computer vince la modifica del telefono, fatta dopo")
    B.keyboard.press("Escape"); B.wait_for_timeout(200)
    sincronizza(A)
    apri_fornitore(A, "Molino del Borgo")
    check(A.locator(".sheet [data-k=note]").input_value() == "Scritta sul telefono dopo", "e sul telefono la sua resta: quella vecchia, arrivata dopo, non conta")
    A.keyboard.press("Escape"); A.wait_for_timeout(200)

    # 5. cancellato su un dispositivo, sparisce dall'altro
    apri_fornitore(A, "Forno Rossi")
    A.locator(".sheet [data-act=del-forn]").click(); A.locator(".sheet-wrap [data-act=ask][data-v='1']").click(); toast(A, "Fornitore eliminato")
    aspetta_seq(N_BAR + 5, A)
    sincronizza(B)
    check("Forno Rossi" not in fornitori(B), "il fornitore cancellato sul telefono sparisce dal computer")

    # 6. lo stesso prodotto registrato insieme su due dispositivi: lo stesso codice di lotto, e il codice nuovo all'ultimo
    ora(11, 0)
    ctxB.set_offline(True)
    lb = nuova_produzione(B, 40)
    la = nuova_produzione(A, 10)
    check(la == lb == "TAR-241126-2", f"senza sentirsi, i due dispositivi danno lo stesso codice ({la}, {lb})")
    n0 = seq(); ctxB.set_offline(False); aspetta_seq(n0 + 1, B)   # torna la rete: il lotto del computer parte
    sincronizza(A)
    apri(A)
    nota = T(A.locator(".lotto-doppio").inner_text()) if A.locator(".lotto-doppio").count() else ""
    check("TAR-241126-2" in nota and "2 lotti" in nota, f"in Oggi l'avviso del codice doppio ({nota[:80]})")
    A.locator(".lotto-doppio").scroll_into_view_if_needed(); A.wait_for_timeout(200); A.screenshot(path=str(SHOTS / "03-lotto-doppio.png"))
    n0 = seq(); A.locator(".lotto-doppio [data-act=lotto-ricodifica]").click(); toast(A, "ora è TAR-241126-3")
    check(not A.locator(".lotto-doppio").count(), "dato il codice nuovo, l'avviso sparisce")
    aspetta_seq(n0 + 1, A); sincronizza(B); apri(B, "#produzione")
    pb = T(B.locator("#v-produzione").inner_text())
    check("TAR-241126-2" in pb and "TAR-241126-3" in pb and not B.locator(".lotto-doppio").count(), "sul computer i due lotti hanno codici diversi")

    # 7. la copia adesso e quella della notte, nel Drive, nel formato del backup
    ora(12, 0)
    carta(A); A.locator("#sincro [data-act=sinc-copia]").click(); toast(A, "Copia fatta")
    A.wait_for_function("(document.querySelector('#sincro')?.textContent || '').includes('Ultima copia nel Drive') && !!document.querySelector('#sincro a.lnk')", timeout=8000)
    c = carta(A)
    check("Ultima copia nel Drive oggi alle 12:00" in c and A.locator("#sincro a[href^='https://drive.google.com/drive/folders/']").count() == 1, "«Fai una copia adesso»: la scheda dice quando, con il link alla cartella")
    check(all(n in c for n in ["Telefono Android (questo)", "Computer"]), "la scheda elenca i due dispositivi")
    scorri(A, "#sincro"); A.wait_for_timeout(250); A.screenshot(path=str(SHOTS / "04-scheda.png"))
    g("/__now", at(2026, 11, 25, 3, 30)); g("/__run?fn=controllo")
    copie = [f for f in g("/__drive") if f["cartella"] == "Copie" and not f["trashed"]]
    notte = next((f for f in copie if f["nome"] == "Barista Flow 2026-11-25.json"), None)
    cj = json.loads(notte["testo"]) if notte else {}
    check(sorted(f["nome"] for f in copie) == ["Barista Flow 2026-11-24.json", "Barista Flow 2026-11-25.json"], "nel Drive la copia di oggi e quella della notte")
    check(cj.get("app") == "barista-flow" and any(f["nome"] == "Molino del Borgo" for f in cj["dati"]["fornitori"]) and not any(i["id"] == "posta" for i in cj["dati"]["impostazioni"]), "la copia ha i dati del bar, senza il collegamento allo script")
    ora(12, 1)
    ctxC, C = dispositivo(br, None)
    apri(C, "#impostazioni/dati")
    with tempfile.NamedTemporaryFile("w", suffix=".json", delete=False, encoding="utf-8") as f: f.write(notte["testo"]); nome_copia = f.name
    C.locator("[data-file=import]").set_input_files(nome_copia); C.locator(".sheet-wrap [data-act=ask][data-v='1']").click()
    toast(C, "Importati")
    apri(C)
    check(T(C.locator("#bizName").inner_text()) == "Bar di prova" and "Pasticceria" not in fornitori(C) and "Molino del Borgo" in fornitori(C), "la copia del Drive si importa in un dispositivo nuovo come un backup")
    ctxC.close()

    # 8. i file della sincronizzazione spariscono dal Drive: lo script riparte e i dispositivi rimandano tutto
    ora(12, 10)
    ctxB.set_offline(True)
    apri(B, "#fornitori"); B.locator("#v-fornitori [data-act=new-forn]").click()   # intanto il computer, senza rete, aggiunge un fornitore
    B.fill(".sheet [data-k=nome]", "Fornitore del computer"); B.locator(".sheet .btn.pri").click(); toast(B, "Fornitore «Fornitore del computer» creato")
    e1 = ev("leggi('sincro').epoca")
    ev("(() => { const x = leggi('sincro'); x.pezzi.forEach(p => drive.file.delete(p.id)); if (x.archivio) drive.file.delete(x.archivio); return 1; })()")
    apri(A, "#fornitori"); A.locator("#v-fornitori [data-act=new-forn]").click()   # alla prima modifica lo script se ne accorge
    A.fill(".sheet [data-k=nome]", "Pasticceria Nuova"); A.locator(".sheet .btn.pri").click(); toast(A, "Fornitore «Pasticceria Nuova» creato")
    A.wait_for_timeout(2500)
    sincronizza(A)
    x = ev("leggi('sincro')")
    check(x["epoca"] != e1 and x["seq"] >= N_BAR + 2, f"il telefono trova lo script ripartito e rimanda tutto ({x['seq']} modifiche)")
    ctxB.set_offline(False); B.wait_for_timeout(2500)
    sincronizza(B)
    chi = {e[5].split("-")[0] for e in registro()}
    check(chi == {"telefono", "computer"} and "Pasticceria Nuova" in fornitori(B) and "Fornitore del computer" in fornitori(B), f"il computer rimanda quello che ha solo lui, e prende il resto ({sorted(chi)})")
    sincronizza(A)
    check("Fornitore del computer" in fornitori(A), "così niente va perso: il fornitore del computer arriva al telefono")

    # 9. fermato su un dispositivo, poi ripreso: arriva quello che è cambiato nel frattempo
    carta(B); B.locator("#sincro [data-act=sinc-stop]").click(); B.locator(".sheet-wrap [data-act=ask][data-v='1']").click()
    toast(B, "Sincronizzazione spenta su questo dispositivo."); B.wait_for_timeout(400)
    check(pill(B) == "Sul dispositivo" and "Sincronizza questo dispositivo" in carta(B), "fermato: in alto «Sul dispositivo», e si può riattivare")
    ora(12, 20)
    apri(A, "#fornitori"); A.locator("#v-fornitori [data-act=new-forn]").click()
    A.fill(".sheet [data-k=nome]", "Caseificio Monti"); A.locator(".sheet .btn.pri").click(); toast(A, "Fornitore «Caseificio Monti» creato")
    A.wait_for_timeout(2500)
    check("Caseificio Monti" not in fornitori(B), "intanto il computer non lo riceve")
    carta(B); B.locator("#sincro [data-act=sinc-attiva]").click(); toast(B, "Sincronizzazione ripresa.")
    B.wait_for_timeout(1500)
    check("Caseificio Monti" in fornitori(B), "ripresa: arriva quello che è cambiato nel frattempo")

    # 10. un tablet con dati suoi: si uniscono a quelli del bar
    ora(12, 30)
    SEED_T = {"impostazioni": {"generale": {"nome": "Bar di prova", "registrato": 1}, "posta": POSTA, "claude": ATTIVO}, "fornitori": {"f-tablet": {"nome": "Fornitore del tablet"}}}
    ctxT, Tb = dispositivo(br, SEED_T, ua=TABLET, w=820, h=1180)
    apri(Tb, "#impostazioni/servizio"); Tb.locator("#sincro [data-act=sinc-attiva]").click()
    Tb.wait_for_selector(".sheet [data-act=sinc-scelta][data-v=unisci]")
    scelta = T(Tb.locator(".sheet").last.inner_text())
    check("Unire i dati?" in scelta and "c’è già un elemento tuo" in scelta, "il tablet ha dati suoi: chiede se unirli o usare quelli del bar")
    Tb.wait_for_timeout(450); Tb.screenshot(path=str(SHOTS / "05-unisci.png"))
    n0 = seq(); Tb.locator(".sheet [data-act=sinc-scelta][data-v=unisci]").click()
    toast(Tb, "Dispositivo sincronizzato")
    ft = fornitori(Tb)
    check("Fornitore del tablet" in ft and "Molino del Borgo" in ft and "Caseificio Monti" in ft, "unisci: sul tablet i suoi e quelli del bar")
    aspetta_seq(n0 + 1, Tb); sincronizza(A)
    check("Fornitore del tablet" in fornitori(A), "e il fornitore del tablet arriva al telefono")
    ctxT.close()

    # 11. lo script di prima (versione 3): lo si dice, con come aggiornarlo
    vecchio = subprocess.run(["git", "show", "b41dd34:apps-script/fatture-dalla-posta.gs"], cwd=ROOT, capture_output=True, text=True).stdout
    g("/__script", vecchio.replace("__CHIAVE__", KEY))
    ora(12, 40)
    carta(A); A.locator("#sincro [data-act=sinc-ora]").click(); toast(A, "versione precedente")
    A.wait_for_function("document.querySelector('#sync').textContent.includes('Non sincronizzato')", timeout=10000)
    check(pill(A) == "Non sincronizzato" and "Lo script di Google è di una versione precedente" in carta(A), "script vecchio: in alto «Non sincronizzato», e nella scheda come aggiornarlo")
    br.close()

app.shutdown(); fake.terminate()
print()
print("\n".join(errors) if errors else "Nessun errore in console")
print(f"{len(fails)} controlli falliti")
sys.exit(1 if fails or errors else 0)
