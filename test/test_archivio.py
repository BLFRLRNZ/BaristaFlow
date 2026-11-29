"""L'archivio sul dispositivo (fuori da claude.ai, come su GitHub Pages): IndexedDB al posto del localStorage.

Il passaggio dal vecchio archivio nel localStorage (copiato, ricontrollato e poi liberato), i dati che restano
dopo il ricaricamento, due schede aperte insieme, il localStorage quando IndexedDB manca, l'archivio che non si
apre, lo spazio finito (la modifica non salvata non resta a video), la protezione chiesta al browser, gli avvisi
per iPhone e Safari sul Mac, la scheda in Impostazioni."""
import functools, http.server, json, pathlib, re, socket, sys, threading
from playwright.sync_api import sync_playwright
sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))
from archivio import archivio, archivio_js, ATTIVO, PONTE_PROVA, ponte_attivo

ROOT = pathlib.Path(__file__).resolve().parent.parent
SHOTS = ROOT / "test" / "screenshot"; DIR = SHOTS / "archivio"; DIR.mkdir(parents=True, exist_ok=True)
fails, errors = [], []
def check(c, m):
    print(("OK   " if c else "FAIL ") + m)
    if not c: fails.append(m)
T = lambda s: re.sub(r"\s+", " ", re.sub(r"[  ]", " ", s or "")).strip()

class Quiet(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass
s = socket.socket(); s.bind(("127.0.0.1", 0)); PORT = s.getsockname()[1]; s.close()
app = http.server.ThreadingHTTPServer(("127.0.0.1", PORT), functools.partial(Quiet, directory=str(ROOT)))
threading.Thread(target=app.serve_forever, daemon=True).start()
URL = f"http://127.0.0.1:{PORT}/index.html"

SEED = json.loads((ROOT / "test" / "dati-test.json").read_text(encoding="utf-8"))
SEED["impostazioni"] = {"generale": {"nome": "Bar di prova", "registrato": 1}, "claude": ATTIVO}
N_SEED = sum(len(v) for v in SEED.values())
# il vecchio archivio, come lo lasciava la versione di prima: solo finché l'app non l'ha portato in IndexedDB
SEMINA = "if (!localStorage.getItem('bf-archivio') && !localStorage.getItem('barista-flow-v1')) localStorage.setItem('barista-flow-v1', %s);" % json.dumps(json.dumps(SEED))
IPHONE = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1"
MAC = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Safari/605.1.15"

def newctx(br, *init, ua=None, w=390, h=844):
    ctx = br.new_context(viewport={"width": w, "height": h}, device_scale_factor=2, timezone_id="Europe/Rome", locale="it-IT", has_touch=w < 700, user_agent=ua)
    for i in (SEMINA, *init): ctx.add_init_script(i)
    ponte_attivo(ctx)
    return ctx
def newpage(ctx):
    pg = ctx.new_page(); pg.clock.set_fixed_time("2026-11-24T10:00:00+01:00")
    pg.on("pageerror", lambda e: errors.append(f"pageerror: {e}"))
    pg.on("console", lambda m: errors.append(f"console.{m.type}: {m.text}") if m.type in ("error", "warning") else None)
    return pg
def apri(pg, hash=""):
    pg.goto(URL + hash); pg.wait_for_selector("#v-" + (hash[1:].split("/")[0] or "oggi")); pg.wait_for_timeout(350)   # #impostazioni/dati: la pagina è #v-impostazioni
def toast(pg, text, timeout=8000):
    pg.wait_for_function("t => [...document.querySelectorAll('#toast .toast')].some(x => x.textContent.includes(t))", arg=text, timeout=timeout)
def fornitori(pg):   # quelli che l'app mostra (l'app tiene i suoi dati in un blocco: da fuori si vede solo la pagina)
    if not pg.locator("#v-fornitori").count(): apri(pg, "#fornitori")
    return " | ".join(T(x) for x in pg.locator("#v-fornitori .list .row").all_inner_texts())
def nuovo_fornitore(pg, nome):
    if not pg.locator("#v-fornitori").count(): apri(pg, "#fornitori")
    pg.locator("#v-fornitori [data-act=new-forn]").click()
    pg.fill(".sheet [data-k=nome]", nome); pg.locator(".sheet .btn.pri").click()
nomi = lambda st: [f["nome"] for f in st.get("fornitori", {}).values()]
sync = lambda pg: T(pg.locator("#sync").inner_text())
ls = lambda pg, k: pg.evaluate("k => localStorage.getItem(k)", k)

with sync_playwright() as p:
    br = p.chromium.launch(executable_path="/usr/bin/google-chrome", headless=True, args=["--no-sandbox"])

    # 1. il passaggio dal localStorage: copiato, ricontrollato, poi liberato
    ctx = newctx(br); pg = newpage(ctx)
    apri(pg)
    st = archivio(pg)
    meta = pg.evaluate("""new Promise(ok => { const r = indexedDB.open('barista-flow'); r.onsuccess = () => { const q = r.result.transaction('dati').objectStore('dati').get(['_meta', 'archivio']); q.onsuccess = () => { ok(q.result); r.result.close(); }; }; })""")
    check(sum(len(v) for v in st.values()) == N_SEED and st["fornitori"].keys() == SEED["fornitori"].keys(), f"tutti i {N_SEED} elementi del vecchio archivio sono in IndexedDB")
    check(meta and meta["dalBrowser"] == N_SEED and meta["versione"] == 1, f"il passaggio è segnato nell'archivio ({meta})")
    check(ls(pg, "barista-flow-v1") is None and ls(pg, "bf-archivio") == "idb", "il localStorage è liberato e resta solo il segno del passaggio")
    check(pg.locator("main .lab", has_text="CRE-231126-1").count() >= 1 and sync(pg) == "Sul dispositivo", "l'app mostra i dati e in alto dice «Sul dispositivo»")
    check("salvati su questo dispositivo" in pg.locator("main").inner_text(), "in Oggi: i dati sono su questo dispositivo")
    # una modifica si salva subito, un documento alla volta
    nuovo_fornitore(pg, "Forno Rossi"); toast(pg, "Fornitore «Forno Rossi» creato")
    check("Forno Rossi" in nomi(archivio(pg)), "il fornitore nuovo è già nell'archivio")
    pg.reload(); pg.wait_for_selector("#v-fornitori"); pg.wait_for_timeout(300)
    check("Forno Rossi" in fornitori(pg) and pg.locator("#v-fornitori .list .row").count() == 4, "dopo il ricaricamento c'è ancora")
    # un vecchio archivio ricomparso nel localStorage (per esempio da una versione vecchia aperta altrove) non si rilegge
    pg.evaluate("localStorage.setItem('barista-flow-v1', JSON.stringify({fornitori: {x: {nome: 'Fornitore vecchio'}}}))")
    pg.reload(); pg.wait_for_selector("#v-fornitori"); pg.wait_for_timeout(300)
    check("Fornitore vecchio" not in fornitori(pg) and pg.locator("#v-fornitori .list .row").count() == 4 and ls(pg, "barista-flow-v1") is None, "il localStorage ricomparso non si rilegge e si libera")

    # 2. due schede aperte insieme: quello che cambia in una arriva nell'altra
    pg2 = newpage(ctx); apri(pg2, "#fornitori")
    nuovo_fornitore(pg, "Caseificio Monti"); toast(pg, "Fornitore «Caseificio Monti» creato")
    pg2.wait_for_selector("#v-fornitori .row:has-text('Caseificio Monti')", timeout=5000)
    check(True, "l'altra scheda vede il fornitore nuovo senza ricaricare")
    pg2.locator("#v-fornitori .row", has_text="Caseificio Monti").click(); pg2.wait_for_timeout(250)
    pg2.locator(".sheet [data-act=del-forn]").click(); pg2.wait_for_timeout(200)
    pg2.locator(".sheet-wrap [data-act=ask][data-v='1']").click(); toast(pg2, "Fornitore eliminato")
    pg.wait_for_function("!document.querySelector('#v-fornitori').textContent.includes('Caseificio Monti')", timeout=5000)
    check("Caseificio Monti" not in nomi(archivio(pg)), "cancellato nell'altra scheda: sparisce anche qui e dall'archivio")
    pg2.close()

    # 3. Impostazioni: dove sta l'archivio, quanto pesa, se è protetto
    apri(pg, "#impostazioni/dati")
    card = T(pg.locator("#archivio").inner_text())
    check(re.search(r"Contiene 36 elementi, circa \d+ KB\.", card) and "database del browser" in card, f"Impostazioni: elementi e peso dell'archivio ({card[:90]})")
    check("Non ancora protetto" in card and pg.locator("#archivio [data-act=archivio-proteggi]").count() == 1, "non protetto: c'è il pulsante per chiederlo")
    check("Ogni dispositivo ha il suo archivio" in card, "detto che ogni dispositivo ha il suo archivio")
    check("salvati su questo dispositivo" in T(pg.locator("#v-impostazioni .setlead").inner_text()), "in testa a Dati e backup: dati su questo dispositivo")
    pg.locator("#archivio").scroll_into_view_if_needed(); pg.wait_for_timeout(200)
    pg.screenshot(path=str(DIR / "01-impostazioni.png"))
    pg.locator("#archivio [data-act=archivio-proteggi]").click()
    toast(pg, "Il browser per ora non lo concede")
    check(True, "il browser non lo concede: lo si dice")
    ctx.close()

    # 4. la protezione: chiesta da sola una volta al mese a bar registrato, e mostrata quando c'è
    PERSIST = """(() => { const n = () => +sessionStorage.getItem('chieste') || 0;
      navigator.storage.persisted = async () => sessionStorage.getItem('dai') === '1' && n() > 0;
      navigator.storage.persist = async () => { sessionStorage.setItem('chieste', n() + 1); return sessionStorage.getItem('dai') === '1'; }; })()"""
    ctx = newctx(br, PERSIST); pg = newpage(ctx)
    apri(pg); pg.wait_for_timeout(1800)
    check(pg.evaluate("+sessionStorage.getItem('chieste')") == 1 and ls(pg, "bf-protezione") == "2026-11", "a bar registrato la protezione si chiede da sola, segnando il mese")
    pg.reload(); pg.wait_for_selector("#v-oggi"); pg.wait_for_timeout(1800)
    check(pg.evaluate("+sessionStorage.getItem('chieste')") == 1, "nello stesso mese non si richiede a ogni apertura")
    pg.evaluate("sessionStorage.setItem('dai', '1')")
    apri(pg, "#impostazioni/dati")
    pg.locator("#archivio [data-act=archivio-proteggi]").click(); toast(pg, "Archivio protetto")
    pg.wait_for_selector("#archivio-protetto.note.ok")
    check("Protetto: il browser non lo cancella" in T(pg.locator("#archivio").inner_text()) and not pg.locator("[data-act=archivio-proteggi]").count(), "concessa: «Protetto», senza più il pulsante")
    pg.locator("#archivio").scroll_into_view_if_needed(); pg.wait_for_timeout(200)
    pg.screenshot(path=str(DIR / "02-protetto.png"))
    ctx.close()

    # 5. senza IndexedDB resta il localStorage, come prima
    ctx = newctx(br, "Object.defineProperty(window, 'indexedDB', {value: undefined, configurable: true})"); pg = newpage(ctx)
    apri(pg)
    check(pg.locator("main .lab", has_text="CRE-231126-1").count() >= 1 and ls(pg, "barista-flow-v1") is not None and ls(pg, "bf-archivio") is None, "senza IndexedDB i dati restano nel localStorage")
    nuovo_fornitore(pg, "Forno Rossi"); toast(pg, "Fornitore «Forno Rossi» creato")
    check("Forno Rossi" in ls(pg, "barista-flow-v1"), "e le modifiche si salvano lì")
    apri(pg, "#impostazioni/dati")
    check("localStorage" in T(pg.locator("#archivio").inner_text()) and "5 MB" in T(pg.locator("#archivio").inner_text()), "Impostazioni: localStorage, al massimo 5 MB")
    ctx.close()

    # 5b. il browser non lascia salvare niente (Safari con «Blocca tutti i cookie»): si prova l'app, e lo si dice
    ctx = br.new_context(viewport={"width": 390, "height": 844}, timezone_id="Europe/Rome", locale="it-IT")
    ctx.add_init_script("""for (const k of ['indexedDB', 'localStorage']) Object.defineProperty(window, k, {get() { throw new DOMException('vietato', 'SecurityError'); }, configurable: true});""")
    pg = newpage(ctx); apri(pg)
    check("non lascia salvare dati" in T(pg.locator("#archivio-bloccato").inner_text()) and sync(pg) == "Non salva", "archivio vietato dal browser: lo si dice, in Oggi e in alto")
    pg.locator(".wl-opts .qa", has_text="Esplora").click(); pg.wait_for_selector("#v-oggi .demo", timeout=10000); pg.wait_for_timeout(300)
    check(pg.locator(".lab").count() >= 6 and not pg.locator("#toast .toast", has_text="non riuscito").count(), "si può provare l'app con gli esempi, senza errori a ogni passo")
    ctx.close()

    # 6. l'archivio era già in IndexedDB e ora non si apre: si dice, invece di mostrare un'app vuota come se niente fosse
    ROMPI = "if (sessionStorage.getItem('rompi')) IDBFactory.prototype.open = function () { throw new DOMException('rotto', 'UnknownError'); };"
    ctx = newctx(br, ROMPI); pg = newpage(ctx)
    apri(pg)
    pg.evaluate("sessionStorage.setItem('rompi', '1')"); pg.reload(); pg.wait_for_selector("#archivio-errore"); pg.wait_for_timeout(300)
    check("non si è aperto" in T(pg.locator("#archivio-errore").inner_text()) and sync(pg) == "Non salva", "archivio che non si apre: avviso in Oggi e in alto")
    check(ls(pg, "barista-flow-v1") is None and not pg.locator(".wl-opts").count(), "non si riparte da un localStorage vuoto, e non si propone di cominciare da capo")
    apri(pg, "#fornitori")
    check(not pg.locator("#v-fornitori [data-act=new-forn]:visible").count(), "niente da inserire finché l'archivio non si apre")
    pg.goto(URL + "#oggi"); pg.wait_for_selector("#archivio-errore"); pg.wait_for_timeout(500)
    pg.screenshot(path=str(DIR / "03-non-aperto.png"))
    pg.evaluate("sessionStorage.removeItem('rompi')")
    pg.locator("#archivio-errore [data-act=ricarica]").click(); pg.wait_for_selector("#v-oggi .lab"); pg.wait_for_timeout(300)
    check(pg.locator("main .lab", has_text="CRE-231126-1").count() >= 1 and sync(pg) == "Sul dispositivo", "«Riprova»: con l'archivio di nuovo raggiungibile i dati ci sono tutti")
    ctx.close()

    # 7. spazio finito: la modifica non si salva, lo si dice, e a video non resta; liberato lo spazio, si rifà
    PIENO = """(() => { const put = IDBObjectStore.prototype.put;
      IDBObjectStore.prototype.put = function (...a) { if (sessionStorage.getItem('pieno')) throw new DOMException('spazio finito', 'QuotaExceededError'); return put.apply(this, a); }; })()"""
    ctx = newctx(br, PIENO); pg = newpage(ctx)
    apri(pg, "#fornitori")
    pg.evaluate("sessionStorage.setItem('pieno', '1')")
    nuovo_fornitore(pg, "Forno Pieno"); toast(pg, "Lo spazio sul dispositivo è finito")
    pg.wait_for_timeout(300)
    check("Forno Pieno" not in T(pg.locator("#v-fornitori").inner_text()) and "Forno Pieno" not in nomi(archivio(pg)), "il fornitore non salvato non resta nell'app (sotto il modulo) né nell'archivio")
    check(sync(pg) == "Spazio finito" and pg.locator(".sheet [data-k=nome]").input_value() == "Forno Pieno", "in alto «Spazio finito», e il modulo resta aperto con quello che si era scritto")
    pg.evaluate("sessionStorage.removeItem('pieno')")
    pg.locator(".sheet .btn.pri").click(); toast(pg, "Fornitore «Forno Pieno» creato")
    check("Forno Pieno" in fornitori(pg) and sync(pg) == "Sul dispositivo", "liberato lo spazio, si rifà e si salva")
    ctx.close()

    # 8. iPhone nel browser: usare l'app dalla schermata Home (e portarci i dati con il backup)
    ctx = newctx(br, ua=IPHONE); pg = newpage(ctx)
    apri(pg)
    nota = T(pg.locator("#nota-safari").inner_text()) if pg.locator("#nota-safari").count() else ""
    check("schermata Home" in nota and "7 giorni" in nota and "esporta un backup" in nota, f"iPhone nel browser: avviso con i passi ({nota[:70]})")
    pg.screenshot(path=str(DIR / "04-iphone-safari.png"))
    apri(pg, "#impostazioni/dati")
    check("schermata Home" in T(pg.locator("#archivio").inner_text()), "lo stesso avviso nella scheda dell'archivio")
    ctx.close()
    ctx = newctx(br, "Object.defineProperty(navigator, 'standalone', {get: () => true})", ua=IPHONE); pg = newpage(ctx)
    apri(pg)
    check(not pg.locator("#nota-safari").count() and "salvati su questo dispositivo" in pg.locator("main").inner_text(), "iPhone dalla schermata Home: nessun avviso")
    ctx.close()

    # 9. Safari sul Mac: meglio Chrome o Edge, oppure aprirla ogni settimana
    ctx = newctx(br, "Object.defineProperty(navigator, 'vendor', {get: () => 'Apple Computer, Inc.'})", ua=MAC, w=1280, h=860); pg = newpage(ctx)
    apri(pg)
    nota = T(pg.locator("#nota-safari").inner_text()) if pg.locator("#nota-safari").count() else ""
    check("Safari" in nota and "Chrome o Edge" in nota, f"Safari sul Mac: avviso ({nota[:60]})")
    ctx.close()
    ctx = newctx(br, w=1280, h=860); pg = newpage(ctx)
    apri(pg)
    check(not pg.locator("#nota-safari").count(), "Chrome sul computer: nessun avviso")
    ctx.close()

    # 10. con i dati di esempio gli avvisi sui dati veri tacciono, la registrazione chiede la protezione
    ctx = br.new_context(viewport={"width": 390, "height": 844}, timezone_id="Europe/Rome", locale="it-IT", user_agent=IPHONE)
    ponte_attivo(ctx); ctx.add_init_script(PERSIST); pg = newpage(ctx)
    apri(pg)
    check(pg.locator("#nota-safari").count() == 1 and "esporta un backup" not in T(pg.locator("#nota-safari").inner_text()), "archivio vuoto: l'avviso per iPhone c'è, senza il backup da portare")
    pg.locator(".wl-opts .qa", has_text="Esplora").click(); pg.wait_for_selector("#v-oggi .demo", timeout=10000); pg.wait_for_timeout(1600)
    check(not pg.locator("#nota-safari").count(), "durante la prova con gli esempi l'avviso tace")
    check(pg.evaluate("+sessionStorage.getItem('chieste')") == 0, "con gli esempi non si chiede la protezione")
    pg.locator("#demoPill").click(); pg.wait_for_timeout(250)
    pg.locator(".sheet .btn.pri", has_text="Registra il tuo bar").click(); pg.wait_for_timeout(300)
    check(pg.locator(".sheet .btn.pri").inner_text() == "Attiva e registra", "per registrare il bar serve l'attivazione, nello stesso modulo")
    pg.fill(".sheet [data-k=url]", PONTE_PROVA); pg.fill(".sheet [data-k=codice]", "bf-prov-a000")
    pg.fill(".sheet [data-k=nome]", "Caffè Centrale"); pg.locator(".sheet .btn.pri").click(); pg.wait_for_timeout(800)
    check(pg.evaluate("+sessionStorage.getItem('chieste')") == 1, "registrato il bar, la protezione si chiede subito")
    ctx.close()

    br.close()
app.shutdown()

print()
print("\n".join(errors) if errors else "Nessun errore in console")
print(f"{len(fails)} controlli falliti")
sys.exit(1 if fails or errors else 0)
