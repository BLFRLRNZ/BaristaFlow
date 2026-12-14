"""Registro HACCP: il file del registro si importa da Impostazioni; in Oggi le temperature (valori soliti già scritti,
attrezzature spente) e le pulizie (49 voci tutte C) si confermano con un tocco, con il nome di chi le ha fatte; fuori
limite o non conforme si scrive cosa si è fatto; si corregge tenendo la prima conferma; ieri dimenticato si conferma il
giorno dopo con la data vera; giorno chiuso; il registro del mese con i giorni e i conteggi; il PDF con le stesse
pagine della carta (intestazione, colonne, C e NC, temperature, colonne barrate, firme, non conformità); voci,
intestazione e persone; sola lettura con l'abbonamento sospeso. Il registro di prova ha la struttura di quello vero di
un bar (5 schede pulizie da 49 voci e 10 temperature), con un nome di fantasia."""
import base64, functools, http.server, io, json, pathlib, re, shutil, socket, subprocess, sys, threading
import pypdf
from playwright.sync_api import sync_playwright
sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))
from archivio import archivio, archivio_js, scrivi, ATTIVO, ponte_attivo

ROOT = pathlib.Path(__file__).resolve().parent.parent
SHOTS = ROOT / "test" / "screenshot"; SHOTS.mkdir(exist_ok=True)
DIR = SHOTS / "haccp"; DIR.mkdir(exist_ok=True)
SENZA_TOAST = "#toast{display:none!important}"   # nelle foto delle pagine, senza i messaggi passeggeri
fails, errors = [], []
def check(c, m):
    print(("OK   " if c else "FAIL ") + m)
    if not c: fails.append(m)
T = lambda s: re.sub(r"\s+", " ", re.sub(r"[  ]", " ", s or "")).strip()
REG = ROOT / "test" / "registro-haccp-prova.json"

class Quiet(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass
s = socket.socket(); s.bind(("127.0.0.1", 0)); PORT = s.getsockname()[1]; s.close()
app = http.server.ThreadingHTTPServer(("127.0.0.1", PORT), functools.partial(Quiet, directory=str(ROOT)))
threading.Thread(target=app.serve_forever, daemon=True).start()
URL = f"http://127.0.0.1:{PORT}/index.html"
SEED = json.loads((ROOT / "test" / "dati-test.json").read_text(encoding="utf-8"))
SEED["impostazioni"] = {"generale": {"nome": "Bar di prova", "registrato": 1}, "claude": ATTIVO}
SERV = {"stato": "attivo", "fase": "libero"}   # come risponde il ponte finto: la prova lo cambia per la sospensione
INIT = "if (location.protocol === 'http:' && !localStorage.getItem('barista-flow-v1')) localStorage.setItem('barista-flow-v1', %s);" % json.dumps(json.dumps(SEED))

def newpage(br, scheme="light"):
    ctx = br.new_context(viewport={"width": 390, "height": 844}, device_scale_factor=2, timezone_id="Europe/Rome", locale="it-IT", has_touch=True, color_scheme=scheme, accept_downloads=True)
    ponte_attivo(ctx, servizio=SERV)
    pg = ctx.new_page(); pg.clock.set_fixed_time("2026-11-24T10:00:00+01:00"); pg.add_init_script(INIT)
    pg.on("pageerror", lambda e: errors.append(f"pageerror: {e}"))
    pg.on("console", lambda m: errors.append(f"console.{m.type}: {m.text}") if m.type in ("error", "warning") else None)
    return ctx, pg
store = archivio
reg = lambda pg: store(pg)["impostazioni"].get("haccp")
giorno = lambda pg, d: store(pg).get("haccp", {}).get(d)
top = lambda pg: pg.locator(".sheet-wrap").last
def toast(pg): return T(pg.locator("#toast .toast").last.inner_text()) if pg.locator("#toast .toast").count() else ""
def via_toast(pg): pg.evaluate("document.querySelectorAll('#toast .toast').forEach(t => t.remove())")
def vai(pg, vista, quando=None):
    if quando: pg.clock.set_fixed_time(quando)
    pg.goto("about:blank"); pg.goto(URL + "#" + vista); pg.wait_for_selector("#v-" + vista.split("/")[0]); pg.wait_for_timeout(300)
def ferr(pg): return T(top(pg).locator("#ferr").inner_text())
def salva(pg):
    via_toast(pg); top(pg).locator(".sh-foot [data-act=save]").click(); pg.wait_for_timeout(450)
def card(pg): return T(pg.locator("#hc-oggi").inner_text()) if pg.locator("#hc-oggi").count() else ""
BARRA = "[...document.querySelectorAll('#tabs > *')].filter(e => getComputedStyle(e).display !== 'none').map(e => e.textContent.trim() || e.getAttribute('aria-label'))"
def piu(pg):   # il + : fisso, accanto alla barra sospesa delle sezioni (quattro) o sopra (cinque), e se tocca le sezioni
    return pg.evaluate("""() => { const f = document.querySelector('.fab').getBoundingClientRect(), b = document.querySelector('#tabs').getBoundingClientRect();
      const tabs = [...document.querySelectorAll('#tabs > a')].filter(a => getComputedStyle(a).display !== 'none').map(a => a.getBoundingClientRect());
      return {fisso: getComputedStyle(document.querySelector('.fab')).position === 'fixed', accanto: f.left >= b.right && Math.abs(f.bottom - b.bottom) < 2, sopra: f.bottom <= b.top, destra: innerWidth - f.right,
              tocca: tabs.some(t => !(t.right <= f.left || t.left >= f.right || t.bottom <= f.top || t.top >= f.bottom))}; }""")
def foto(pg, nome, full=False): pg.screenshot(path=str(DIR / nome), style=SENZA_TOAST, full_page=full)

with sync_playwright() as p:
    br = p.chromium.launch(executable_path="/usr/bin/google-chrome", headless=True, args=["--no-sandbox"])
    ctx, pg = newpage(br)

    # 1. Impostazioni: il registro arriva con il suo file
    vai(pg, "impostazioni/haccp")
    check(pg.locator("#haccp-set").count() == 1 and "Importa il registro" in T(pg.locator("#haccp-set").inner_text()), "Impostazioni: c’è il registro HACCP, da importare")
    check(card(pg) == "", "prima di impostarlo, in Oggi niente")
    check(pg.evaluate(BARRA) == ["Oggi", "Produzione", "Magazzino", "Acquisti"] and piu(pg)["fisso"] and piu(pg)["accanto"], "prima di impostarlo, quattro sezioni nella barra sospesa e il + accanto, a destra")
    pg.locator("#haccp-set input[data-file=haccp]").set_input_files(str(REG)); pg.wait_for_timeout(400)
    msg = T(top(pg).locator(".sh-body").inner_text())
    check(msg == "Imposto il registro «Bar di prova di Mario Rossi»: 49 voci di pulizia in 5 schede e 10 temperature.", f"chiede conferma con quello che c’è nel file ({msg})")
    via_toast(pg); top(pg).locator('[data-act=ask][data-v="1"]').click(); pg.wait_for_timeout(500)
    r = reg(pg)
    check(r and len(r["pulizie"]) == 49 and len(r["temperature"]) == 10 and r["dal"] == "2026-11-24" and r["ditta"] == "Bar di prova di Mario Rossi", "registro salvato, con il giorno da cui parte")
    check("Bar di prova di Mario Rossi" in T(pg.locator("#haccp-set").inner_text()) and "49 voci di pulizia in 5 schede · 10 temperature" in T(pg.locator("#haccp-set").inner_text()), "la scheda di Impostazioni lo riassume")
    pg.locator("#haccp-set").scroll_into_view_if_needed(); foto(pg, "01-impostazioni.png")
    vis, f = pg.evaluate(BARRA), piu(pg)
    check(vis == ["Oggi", "Produzione", "Magazzino", "Acquisti", "HACCP"] and pg.locator("#tabs a[data-tab=haccp]").is_visible(), f"impostato il registro, nella barra c’è la sezione HACCP {vis}")
    check(f["fisso"] and f["sopra"] and 10 <= f["destra"] <= 22 and not f["tocca"], f"cinque sezioni: la barra prende tutta la larghezza e il + sale sopra, a destra {f}")
    lab = pg.evaluate("[...document.querySelectorAll('#tabs > a')].filter(a => getComputedStyle(a).display !== 'none').map(a => { const r = document.createRange(); r.selectNodeContents(a.lastChild); return a.getBoundingClientRect().width - r.getBoundingClientRect().width; })")
    check(min(lab) >= 6, f"le scritte delle cinque sezioni ci stanno, con aria intorno {[round(x) for x in lab]}")
    w = pg.evaluate("[...document.querySelectorAll('#tabs > a')].filter(a => getComputedStyle(a).display !== 'none').map(a => Math.round(a.getBoundingClientRect().width))")
    check(len(w) == 5 and max(w) - min(w) <= 1, f"le cinque sezioni sono larghe uguali {w}")

    # 2. Oggi: due righe da fare
    vai(pg, "oggi")
    check("Temperature 6 attrezzature da controllare Da fare" in card(pg) and "Pulizie 49 voci da spuntare Da fare" in card(pg) and "Oggi siamo chiusi" in card(pg), f"in Oggi: temperature (le 4 spente non contano) e pulizie da fare ({card(pg)})")
    check("ieri" not in card(pg).lower(), "il primo giorno non chiede quello di ieri")
    foto(pg, "02-oggi-da-fare.png")

    # 3. temperature: valori soliti, spenti, chi
    pg.locator("#hc-oggi [data-act=hc-temp]").click(); pg.wait_for_timeout(350); sh = top(pg)
    check(T(sh.locator(".sh-head h2").inner_text()) == "Temperature di oggi" and sh.locator(".hc-r").count() == 10, "il foglio delle temperature: 10 attrezzature")
    vals = {x: sh.locator(f"#hc-v-t{x}").input_value() for x in ("1", "6", "21", "23", "42", "43")}
    check(vals == {"1": "40", "6": "5", "21": "5", "23": "-20", "42": "5", "43": "5"}, f"i valori soliti già scritti ({vals})")
    check(sh.locator(".hc-r.off").count() == 4 and "Spento" in T(sh.locator("#hc-t7").inner_text()) and sh.locator("#hc-t7 [data-act=hc-off]").count() == 1, "le 4 attrezzature spente si vedono spente, con «Riacceso»")
    check("Almeno 40 °C" in T(sh.locator("#hc-t1").inner_text()) and "Fino a -18 °C" in T(sh.locator("#hc-t23").inner_text()), "sotto ogni attrezzatura il suo limite")
    foto(pg, "03-temperature.png")
    salva(pg)
    check(ferr(pg) == "Scegli chi ha controllato le temperature.", "senza un nome non conferma")
    sh.locator("#hc-nuovo").fill("Sandro"); salva(pg)
    check(toast(pg) == "Temperature registrate alle 10:00" and not pg.locator(".sheet-wrap").count(), f"un tocco e le temperature sono registrate ({toast(pg)})")
    g = giorno(pg, "2026-11-24")
    check(g and g["temp"]["chi"] == "Sandro" and g["temp"]["valori"] == {"t1": 40, "t6": 5, "t21": 5, "t23": -20, "t42": 5, "t43": 5} and sorted(g["temp"]["spenti"]) == ["t12", "t13", "t7", "t8"] and g["temp"]["nc"] == {}, "salvate: valori, spente, nessuna non conformità")
    check(reg(pg)["persone"] == ["Sandro"] and pg.evaluate("localStorage.getItem('bf-haccp-chi')") == "Sandro", "il nome entra tra le persone e resta proposto su questo telefono")

    # 4. pulizie: tutte C, una NC con cosa si è fatto
    pg.locator("#hc-oggi [data-act=hc-pul]").click(); pg.wait_for_timeout(350); sh = top(pg)
    check(sh.locator(".hc-c").count() == 49 and sh.locator(".hc-c[aria-pressed=false]").count() == 49 and sh.locator(".hc-h3").count() == 5, "49 voci in 5 schede, tutte C")
    check(sh.locator(".hc-chi .dchip[aria-pressed=true]").inner_text() == "Sandro", "chi è già scelto: Sandro")
    sh.locator("#hc-p27 [data-act=hc-nc]").click(); pg.wait_for_timeout(250)
    check(T(sh.locator("#hc-p27 .hc-c").inner_text()) == "NC" and sh.locator("#hc-n-p27").count() == 1, "toccata, la voce diventa NC e chiede cosa si è fatto")
    foto(pg, "04-pulizie-nc.png")
    salva(pg)
    check(ferr(pg) == "Affettatrice 27 non è conforme: scrivi cosa hai fatto.", "senza la nota non conferma")
    sh.locator("#hc-n-p27").fill("Residui sulla lama: smontata e pulita di nuovo"); salva(pg)
    check(toast(pg) == "Pulizie registrate: 1 non conformità", f"pulizie registrate con la non conformità ({toast(pg)})")
    g = giorno(pg, "2026-11-24")
    check(g["pul"]["chi"] == "Sandro" and g["pul"]["nc"] == {"p27": "Residui sulla lama: smontata e pulita di nuovo"} and g["temp"]["chi"] == "Sandro", "salvate: nota e firma; le temperature restano")
    c = card(pg)
    check("Fatte alle 10:00 da Sandro Fatto" in c and "1 non conforme" in c and "Oggi siamo chiusi" not in c and pg.locator("#hc-oggi .dot.red").count() == 1, f"in Oggi: fatte, con la non conformità in rosso ({c})")
    foto(pg, "05-oggi-fatto.png")

    # 5. correzione: fuori limite chiede cosa si è fatto; una spenta si accende, un’altra si spegne; resta la prima conferma
    pg.clock.set_fixed_time("2026-11-24T11:30:00+01:00")
    pg.locator("#hc-oggi [data-act=hc-temp]").click(); pg.wait_for_timeout(350); sh = top(pg)
    check(T(sh.locator(".sh-foot [data-act=save]").inner_text()) == "Salva le correzioni" and "Guarda i display" in T(sh.locator(".hc-intro").inner_text()), "già confermate: si possono correggere")
    sh.locator("#hc-v-t43").fill("9"); pg.wait_for_timeout(250)
    check(sh.locator("#hc-t43.nc").count() == 1 and "Fuori limite: fino a 5 °C" in T(sh.locator("#hc-t43").inner_text()) and pg.evaluate("document.activeElement.id") == "hc-v-t43", "9 °C in vetrina dolci: la riga diventa rossa, il cursore resta lì")
    sh.locator("#hc-t42 [data-act=hc-off]").click(); pg.wait_for_timeout(200)
    sh.locator("#hc-t7 [data-act=hc-off]").click(); pg.wait_for_timeout(200)
    check(sh.locator("#hc-v-t7").input_value() == "-14" and sh.locator("#hc-t42.off").count() == 1, "riacceso il banco gelato (-14), spento il banco frigo 42")
    for _ in range(2): sh.locator("#hc-t7 [data-act=hc-step][data-d='-1']").click(); pg.wait_for_timeout(120)
    check(sh.locator("#hc-v-t7").input_value() == "-16", "con − e + il valore cambia di un grado")
    salva(pg)
    check(ferr(pg) == "Vetrina dolci 43 è fuori limite: scrivi cosa hai fatto.", "fuori limite senza nota: non salva")
    sh.locator("#hc-n-t43").fill("Dolci spostati nel banco frigo 21, chiamato il tecnico"); salva(pg)
    check(toast(pg) == "Temperature registrate: 1 non conformità", f"correzione salvata ({toast(pg)})")
    g = giorno(pg, "2026-11-24")["temp"]
    check(g["valori"]["t43"] == 9 and g["valori"]["t7"] == -16 and "t42" in g["spenti"] and "t7" not in g["spenti"] and g["nc"] == {"t43": "Dolci spostati nel banco frigo 21, chiamato il tecnico"}, "valori, spente e nota salvati")
    check(g["prima"]["chi"] == "Sandro" and g["t"] > g["prima"]["t"], "resta traccia della prima conferma")
    sp = {t["id"]: t["spento"] for t in reg(pg)["temperature"]}
    check(sp["t7"] is False and sp["t42"] is True and sp["t8"] is True, "acceso e spento valgono anche per i giorni dopo")

    # 6. il giorno dopo: ieri completo; due giorni dopo, ieri dimenticato
    vai(pg, "oggi", "2026-11-25T09:00:00+01:00")
    check("ieri" not in card(pg).lower() and "Temperature 6 attrezzature da controllare" in card(pg), f"il 25: ieri è a posto, oggi da fare (con il banco gelato acceso e il 42 spento: 6) ({card(pg)})")
    vai(pg, "oggi", "2026-11-26T08:30:00+01:00")
    c = card(pg)
    check(c.startswith("Registro HACCP Registro del mese Temperature di ieri Non registrate") and "Pulizie di ieri" in c and pg.locator("#hc-oggi .dot.amb").count() == 1, f"il 26: ieri dimenticato, in cima ({c[:140]})")
    pg.locator("#hc-oggi [data-act=hc-temp][data-d='2026-11-25']").click(); pg.wait_for_timeout(350)
    check(T(top(pg).locator(".sh-head h2").inner_text()) == "Temperature di ieri", "si conferma ieri, dal foglio di ieri")
    salva(pg)
    g = giorno(pg, "2026-11-25")
    check(g and g["temp"]["chi"] == "Sandro" and toast(pg).startswith("Temperature registrate"), "ieri registrato oggi, con l’ora vera")
    via_toast(pg); pg.locator("#hc-oggi [data-act=hc-chiuso]").click(); pg.wait_for_timeout(300)
    check("Oggi il bar è chiuso?" in T(top(pg).locator(".sh-body").inner_text()), "giorno di chiusura: chiede conferma")
    top(pg).locator('[data-act=ask][data-v="1"]').click(); pg.wait_for_timeout(450)
    check(giorno(pg, "2026-11-26") == {"data": "2026-11-26", "chiuso": True, "t": giorno(pg, "2026-11-26")["t"]} and "Oggi siamo chiusi" in card(pg) and pg.locator("#hc-oggi [data-act=hc-aperto]").count() == 1, "oggi chiuso, con «Riapri»")
    foto(pg, "06-oggi-ieri-e-chiuso.png")

    # 7. il registro del mese, dalla sua sezione
    vai(pg, "oggi"); pg.locator("#tabs a[data-tab=haccp]").click(); pg.wait_for_selector("#v-haccp"); pg.wait_for_timeout(300)
    check(pg.locator("#tabs a[data-tab=haccp][aria-current=page]").count() == 1 and T(pg.locator("#tbTitle").inner_text()) == "Registro HACCP", "la sezione HACCP si apre dalla barra ed è evidenziata")
    sz = T(pg.locator("#hc-sez").inner_text()) if pg.locator("#hc-sez").count() else ""
    check(sz.startswith("Oggi Pulizie di ieri") and "Oggi siamo chiusi" in sz and "Registro del mese" not in sz and pg.locator("#hc-sez [data-act=hc-aperto]").count() == 1, f"in cima alla sezione i controlli di oggi e di ieri ({sz[:70]})")
    f = T(pg.locator(".finding").inner_text())
    check(f == "Temperature 2 su 2, pulizie 1 su 2, 1 giorno chiuso. 2 non conformità.", f"il mese in una riga ({f})")
    rows = pg.locator("#hc-giorni .row")
    check(rows.count() == 3 and "Giovedì 26 novembre Chiuso" in T(rows.nth(0).inner_text()), "i giorni dal più recente: il 26 chiuso")
    r25, r24 = T(rows.nth(1).inner_text()), T(rows.nth(2).inner_text())
    check("Temperature: Sandro 26/11 08:30" in r25 and "Pulizie da registrare" in r25 and "Manca" in r25, f"il 25: temperature confermate il giorno dopo, pulizie mancanti ({r25})")
    check("Temperature: Sandro 11:30" in r24 and "Pulizie: Sandro 10:00" in r24 and "2 non conformi" in r24, f"il 24: firme e non conformità ({r24})")
    check(pg.locator("[data-act=hc-mese][data-d='-1']").is_disabled() and pg.locator("[data-act=hc-mese][data-d='1']").is_disabled(), "prima del registro e dopo oggi non si va")
    foto(pg, "07-registro.png")
    rows.nth(1).click(); pg.wait_for_timeout(300)
    check(T(top(pg).locator(".sh-head h2").inner_text()) == "Mercoledì 25 novembre", "il giorno si apre")
    top(pg).locator("[data-act=hc-pul]").click(); pg.wait_for_timeout(300)
    check(T(top(pg).locator(".sh-head h2").inner_text()) == "Pulizie di ieri", "le pulizie del 25 (ieri), da registrare")
    salva(pg); pg.wait_for_timeout(200)
    gb = T(top(pg).locator(".sh-body").inner_text())
    check(giorno(pg, "2026-11-25")["pul"]["chi"] == "Sandro" and "Pulizie Sandro 26/11 08:30" in gb, f"registrate: il giorno lo mostra subito ({gb})")
    pg.keyboard.press("Escape"); pg.wait_for_timeout(250)

    # 8. il PDF del mese, come la carta
    with pg.expect_download() as dl: pg.locator("[data-act=hc-pdf]").click()
    d = dl.value; path = DIR / "registro.pdf"; d.save_as(str(path))
    check(d.suggested_filename == "Registro HACCP novembre 2026.pdf", f"il file: {d.suggested_filename}")
    ok = subprocess.run(["qpdf", "--check", str(path)], capture_output=True).returncode == 0 if shutil.which("qpdf") else True
    pagine = [T(x.extract_text()) for x in pypdf.PdfReader(str(path)).pages]
    check(ok and len(pagine) == 7, f"un PDF valido di 7 pagine: la copertina, 5 schede pulizie e le temperature ({len(pagine)})")
    cop, pagine = pagine[0], pagine[1:]
    for t in ["REVISIONE REGISTRO", "REGISTRO AUTOCONTROLLO ALIMENTARE",
              "Sistema HACCP conforme a Regolamento (CE) n. 178/2002 - artt. 18 e 19 - Regolamento (CE) n. 852/2004 art. 5", "Bar di prova di Mario Rossi Via Roma, 1 00100 Roma (RM)", "Schede di novembre 2026", "Pagina 1 di 7"]:
        check(t in cop, f"copertina: «{t}»")
    check("Scheda" not in cop.replace("Schede di", ""), "la copertina non ha tabelle")
    p1 = pagine[0]
    for t in ["Bar di prova di Mario", "REGISTRO AUTOCONTROLLO ALIMENTARE", "EDIZIONE REGISTRO", "REVISIONE REGISTRO", "01/03/2024", "REV.02", "DATA:15/09/2025", "HACCP",
              "Scheda Pulizie dal 01/11/26 al 30/11/26 (Allegato 2) Scheda n° 1/5", "Piano Caldo 1 (DU)", "Granitore Crema", "FIRMA", "DATA", "Responsabile Autocontrollo"]:
        check(t in p1, f"pagina 1: «{t}»")
    check("24/11/26 C C C C C C C C C Sandro 10:00" in p1 and "25/11/26 C C C C C C C C C Sandro 26/11 08:30" in p1 and "26/11/26 CHIUSO" in p1 and "23/11/26 24/11/26" in p1, "pagina 1: le 9 C con la firma per riga, il giorno chiuso, i giorni prima del registro vuoti")
    p3 = pagine[2]
    check("Scheda n° 3/5" in p3 and "Affettatrice 27 (DU)" in p3 and "NC" in p3 and "Non conformità e azioni correttive" in p3 and "24/11 · Affettatrice 27: Residui sulla lama: smontata e pulita di nuovo (Sandro)" in p3, "pagina 3: la NC e la nota sotto la tabella")
    p6 = pagine[5]
    check("Scheda Temperature dal 01/11/26 al 30/11/26 (Allegato 8) Scheda n° 1/1" in p6 and "Congelatore a pozzetto 23" in p6 and "-20" in p6 and "40" in p6 and "9 NC" in p6 and "-16" in p6, "pagina 6: le temperature, con il fuori limite")
    check("24/11 · Vetrina dolci 43 a 9 °C: Dolci spostati nel banco frigo 21, chiamato il tecnico (Sandro)" in p6 and "Sandro 11:30" in p6, "pagina 6: nota e firma della correzione")
    check("Non conformità" not in pagine[0] and "Non conformità" not in pagine[1], "dove non ci sono non conformità, niente riquadro")
    if shutil.which("pdftoppm"):
        subprocess.run(["pdftoppm", "-r", "80", "-png", str(path), str(DIR / "pdf")], check=False)
        subprocess.run(["pdftoppm", "-r", "200", "-png", "-f", "6", "-l", "6", "-x", "0", "-y", "0", "-W", "1654", "-H", "900", str(path), str(DIR / "pdf-zoom")], check=False)

    # 9. voci, intestazione e persone
    pg.locator("#v-haccp [data-act=hc-edit]").click(); pg.wait_for_timeout(300); ed = top(pg)
    check(ed.locator("[data-act=hc-voce][data-k=t][data-id]").count() == 10 and ed.locator("[data-act=hc-voce][data-k=p][data-id]").count() == 49, "voci del registro: 10 temperature, 49 pulizie")
    ed.locator("[data-act=hc-voce][data-k=t]:not([data-id])").click(); pg.wait_for_timeout(300); f2 = top(pg)
    f2.locator("[data-k=nome]").fill("Frigo bibite"); f2.locator("[data-k=num]").fill("50"); f2.locator("[data-k=solito]").fill("4"); salva(pg)
    t50 = [t for t in reg(pg)["temperature"] if t["nome"] == "Frigo bibite"]
    check(len(t50) == 1 and t50[0]["solito"] == 4 and t50[0]["limite"] == 4 and toast(pg) == "Voce aggiunta al registro", "una temperatura nuova: senza limite, il limite è il valore solito")
    ed.locator("[data-act=hc-voce][data-k=p]:not([data-id])").click(); pg.wait_for_timeout(300); f3 = top(pg)
    f3.locator("[data-k=nome]").fill("Lavastoviglie"); f3.locator("[data-k=scheda]").select_option("5"); salva(pg)
    check(ferr(pg).startswith("La scheda 5 è piena"), "una scheda ha al massimo 10 colonne, come la carta")
    f3.locator("[data-k=scheda]").select_option("6"); salva(pg)
    check(any(v["nome"] == "Lavastoviglie" and v["scheda"] == 6 for v in reg(pg)["pulizie"]), "nella scheda 6 nuova")
    ed.locator("[data-act=hc-testa]").click(); pg.wait_for_timeout(300); f4 = top(pg)
    check(T(f4.locator(".sh-title, h2").first.inner_text()) == "Copertina e intestazione" and f4.locator("[data-k=indirizzo]").input_value() == "Via Roma, 1" and f4.locator("[data-k=comune]").input_value() == "00100 Roma (RM)", "copertina e intestazione: l'indirizzo del file")
    f4.locator("[data-k=revisione]").fill("03"); f4.locator("[data-k=dataRevisione]").fill("2026-11-20"); f4.locator("[data-k=indirizzo]").fill("Via Roma, 3"); salva(pg)
    check(reg(pg)["revisione"] == "03" and reg(pg)["dataRevisione"] == "2026-11-20" and reg(pg)["indirizzo"] == "Via Roma, 3", "intestazione: nuova revisione e indirizzo")
    ed.locator("[data-act=hc-persone]").click(); pg.wait_for_timeout(300); f5 = top(pg)
    f5.locator("#hc-p-nuovo").fill("Giulia"); salva(pg)
    check(reg(pg)["persone"] == ["Sandro", "Giulia"], "persone: Sandro e Giulia")
    pg.keyboard.press("Escape"); pg.wait_for_timeout(250)
    vai(pg, "oggi", "2026-11-27T08:00:00+01:00")
    pg.locator("#hc-oggi [data-act=hc-temp][data-d='2026-11-27']").click(); pg.wait_for_timeout(300); sh = top(pg)
    check([T(x) for x in sh.locator(".hc-chi .dchip").all_inner_texts()] == ["Sandro", "Giulia", "+ Altra persona"] and T(sh.locator(".hc-chi .dchip[aria-pressed=true]").inner_text()) == "Sandro", "con due persone: proposto chi ha usato questo telefono")
    sh.locator(".hc-chi .dchip", has_text="Giulia").click(); pg.wait_for_timeout(150); salva(pg)
    check(giorno(pg, "2026-11-27")["temp"]["chi"] == "Giulia" and giorno(pg, "2026-11-27")["temp"]["valori"].get(t50[0]["id"]) == 4, "Giulia conferma, con la temperatura nuova")
    with pg.expect_download() as dl:
        pg.goto(URL + "#haccp"); pg.wait_for_selector("#v-haccp"); pg.wait_for_timeout(300); pg.locator("[data-act=hc-pdf]").click()
    pag2 = [T(x.extract_text()) for x in pypdf.PdfReader(dl.value.path()).pages]
    check(len(pag2) == 9 and "Via Roma, 3 00100 Roma (RM)" in pag2[0], "il PDF nuovo: copertina con l'indirizzo nuovo e 8 schede"); pag2 = pag2[1:]
    check(len(pag2) == 8 and "Scheda n° 6/6" in pag2[5] and "Lavastoviglie (G)" in pag2[5] and "REV.03" in pag2[0] and "DATA:20/11/2026" in pag2[0]
          and "(Allegato 8) Scheda n° 1/2" in pag2[6] and "(Allegato 8) Scheda n° 2/2" in pag2[7] and "Frigo bibite 50" in pag2[7] and "Giulia 08:00" in pag2[6] and "27/11/26 4 Giulia 08:00" in pag2[7],
          "il PDF segue le voci nuove: 6 schede pulizie, l’undicesima temperatura su una seconda scheda, la revisione")

    # 9b. nascondere il registro: via la sezione e i controlli in Oggi, nella barra tornano quattro sezioni
    vai(pg, "impostazioni/haccp"); pg.locator("#haccp-set [data-act=hc-attivo]").click(); pg.wait_for_timeout(400)
    check(reg(pg)["attivo"] is False and pg.locator("#tabs a[data-tab=haccp]").is_hidden() and pg.evaluate(BARRA) == ["Oggi", "Produzione", "Magazzino", "Acquisti"] and piu(pg)["accanto"] and "Nascosto: niente sezione" in T(pg.locator("#haccp-set").inner_text()), "nascosto: niente sezione HACCP, quattro sezioni e il + accanto alla barra")
    pg.locator("#haccp-set [data-act=nav][data-to=haccp]").click(); pg.wait_for_selector("#v-haccp"); pg.wait_for_timeout(300)
    check(pg.locator("#cfgLink[aria-current=page]").count() == 1 and pg.locator("#hc-sez").count() == 0 and pg.locator("#hc-giorni .row").count() > 0, "il registro nascosto si apre ancora da Impostazioni, senza i controlli di oggi")
    vai(pg, "impostazioni/haccp"); pg.locator("#haccp-set [data-act=hc-attivo]").click(); pg.wait_for_timeout(400)
    check(reg(pg)["attivo"] is True and pg.locator("#tabs a[data-tab=haccp]").is_visible() and piu(pg)["fisso"], "mostrato di nuovo: torna la sezione")

    # 10. sola lettura (abbonamento sospeso): si vede e si scarica, non si registra
    SERV.update(stato="sospeso", fase="sospeso")   # il ponte dice sospeso, e l'app se lo ricorda
    pg.evaluate("localStorage.setItem('bf-servizio', JSON.stringify({servizio: {stato: 'sospeso', fase: 'sospeso'}, avvisi: [], contatto: '', t: Date.now()}))")
    vai(pg, "oggi", "2026-11-28T09:00:00+01:00")
    check(pg.locator("body.ro").count() == 1 and "Oggi siamo chiusi" not in card(pg) and "Temperature" in card(pg), "sospeso: il registro si vede in Oggi, senza «chiusi»")
    pg.locator("#hc-oggi [data-act=hc-temp][data-d='2026-11-28']").click(); pg.wait_for_timeout(300)
    check(top(pg).locator(".sh-foot [data-act=save]").count() == 0 and top(pg).locator("[data-act=hc-step]").count() == 0 and "Non registrate." in T(top(pg).locator(".hc-intro").inner_text()), "il foglio è in sola lettura")
    pg.keyboard.press("Escape"); pg.wait_for_timeout(250)
    vai(pg, "haccp")
    with pg.expect_download() as dl: pg.locator("[data-act=hc-pdf]").click()
    check(dl.value.suggested_filename == "Registro HACCP novembre 2026.pdf", "il PDF si scarica anche in sola lettura")
    pg.evaluate("localStorage.removeItem('bf-servizio')"); SERV.update(stato="attivo", fase="libero")
    ctx.close()

    # 11. tema scuro
    ctx, pg = newpage(br, "dark")
    pg.goto(URL + "#impostazioni/haccp"); pg.wait_for_selector("#v-impostazioni"); pg.wait_for_timeout(300)
    pg.locator("#haccp-set input[data-file=haccp]").set_input_files(str(REG)); pg.wait_for_timeout(300); top(pg).locator('[data-act=ask][data-v="1"]').click(); pg.wait_for_timeout(400)
    vai(pg, "oggi"); foto(pg, "08-oggi-scuro.png")
    pg.locator("#hc-oggi [data-act=hc-temp]").click(); pg.wait_for_timeout(300); foto(pg, "09-temperature-scuro.png")
    pg.keyboard.press("Escape"); pg.wait_for_timeout(250); pg.locator("#tabs a[data-tab=haccp]").click(); pg.wait_for_selector("#v-haccp"); pg.wait_for_timeout(300)
    foto(pg, "10-sezione-scuro.png")
    ctx.close()

    # 12. sul computer: HACCP nella barra laterale, dopo Acquisti e prima di Impostazioni
    ctx = br.new_context(viewport={"width": 1280, "height": 800}, timezone_id="Europe/Rome", locale="it-IT"); ponte_attivo(ctx, servizio=SERV)
    pg = ctx.new_page(); pg.clock.set_fixed_time("2026-11-24T10:00:00+01:00"); pg.add_init_script(INIT)
    pg.on("pageerror", lambda e: errors.append(f"pageerror: {e}"))
    pg.goto(URL + "#impostazioni/haccp"); pg.wait_for_selector("#v-impostazioni"); pg.wait_for_timeout(300)
    side = [x.strip() for x in pg.locator("#tabs a:visible").all_inner_texts()]
    check(side == ["Oggi", "Banco", "Produzione", "Magazzino", "Acquisti", "Prima nota", "Impostazioni"], f"sul computer, senza registro, niente HACCP {side}")
    pg.locator("#haccp-set [data-act=hc-nuovo]", has_text="Ricopia a mano le schede").click(); pg.wait_for_timeout(500)
    r0 = reg(pg)
    check(r0 and r0["pulizie"] == [] and r0["temperature"] == [] and toast(pg) == "Ricopia le colonne di ogni scheda come sono sulla carta, nello stesso ordine." and T(top(pg).locator(".sh-title, h2").first.inner_text()) == "Voci del registro HACCP",
          "a mano: niente voci di esempio, si apre l'elenco per ricopiare le schede")
    check(pg.locator("#tabs a[data-tab=haccp]").is_hidden(), "senza voci la sezione non c'è ancora")
    pg.keyboard.press("Escape"); pg.wait_for_timeout(300)
    pg.locator("#haccp-set input[data-file=haccp]").set_input_files(str(REG)); pg.wait_for_timeout(300)
    check("Le voci sono diverse" not in T(top(pg).inner_text()), "sopra un registro vuoto il file non avvisa di niente")
    top(pg).locator('[data-act=ask][data-v="1"]').click(); pg.wait_for_timeout(400)
    side = [x.strip() for x in pg.locator("#tabs a:visible").all_inner_texts()]
    check(side == ["Oggi", "Banco", "Produzione", "Magazzino", "Acquisti", "Prima nota", "HACCP", "Impostazioni"] and toast(pg) == "Registro HACCP impostato: lo trovi nella sezione HACCP.", f"con il registro, HACCP nella barra laterale {side}")
    pg.locator("#tabs a[data-tab=haccp]").click(); pg.wait_for_selector("#v-haccp"); pg.wait_for_timeout(400)
    check(pg.locator("#tabs a[data-tab=haccp][aria-current=page]").count() == 1 and pg.locator("#hc-sez").count() == 1, "la sezione si apre ed è evidenziata")
    foto(pg, "11-computer.png")
    pg.locator("#hc-sez [data-act=hc-temp]").click(); pg.wait_for_timeout(300); top(pg).locator("#hc-nuovo").fill("Sandro"); salva(pg)
    n_giorni = lambda: len(store(pg).get("haccp", {}))
    check(n_giorni() == 1, "un giorno registrato")
    vai(pg, "impostazioni/haccp"); pg.locator("#haccp-set input[data-file=haccp]").set_input_files(str(REG)); pg.wait_for_timeout(300)
    msg = T(top(pg).inner_text())
    check("Le voci sono diverse" not in msg and "Imposta e cancella" not in msg, "lo stesso registro di nuovo: nessun avviso")
    top(pg).locator('[data-act=ask][data-v="1"]').click(); pg.wait_for_timeout(400)
    check(n_giorni() == 1, "lo stesso registro di nuovo: i giorni restano")
    altro = json.loads(REG.read_text()); altro["registro"]["pulizie"][0]["nome"] = "Lavello"; altro["registro"]["ditta"] = "Altro bar"
    alt = DIR / "registro-altro.json"; alt.write_text(json.dumps(altro))
    pg.locator("#haccp-set input[data-file=haccp]").set_input_files(str(alt)); pg.wait_for_timeout(300)
    msg = T(top(pg).inner_text())
    check("Prende il posto di quello di adesso. Le voci sono diverse: il giorno già registrato lo cancello, perché sulle voci nuove sarebbe sbagliato. Se ti serve, prima scarica il PDF." in msg and top(pg).locator('[data-act=ask][data-v="1"]').inner_text().strip() == "Imposta e cancella", f"voci diverse: avvisa che cancella i giorni ({msg[:90]})")
    top(pg).locator('[data-act=ask][data-v="0"]').click(); pg.wait_for_timeout(300)
    check(n_giorni() == 1 and reg(pg)["ditta"] == "Bar di prova di Mario Rossi", "annullato: non cambia niente")
    pg.locator("#haccp-set input[data-file=haccp]").set_input_files(str(alt)); pg.wait_for_timeout(300); top(pg).locator('[data-act=ask][data-v="1"]').click(); pg.wait_for_timeout(500)
    check(n_giorni() == 0 and reg(pg)["ditta"] == "Altro bar" and reg(pg)["pulizie"][0]["nome"] == "Lavello", "confermato: registro nuovo e giorni vecchi cancellati")
    ctx.close()

    # 13. registro preparato: è nell'app, cifrato con il nome del bar; in Oggi un tocco e il registro c'è, senza file
    sys.path.insert(0, str(ROOT)); import registro_pronto as rp
    pronti = json.loads((ROOT / "src" / "registri-pronti.json").read_text(encoding="utf-8"))["registri"]
    check(all(set(v) == {"t", "s", "iv", "d"} and b'"pulizie"' not in base64.b64decode(v["d"]) for v in pronti), f"nei registri preparati dell'app niente in chiaro ({len(pronti)})")
    voce = rp.voce(json.loads(REG.read_text(encoding="utf-8"))["registro"], "Bar di prova")
    check(rp.apre(voce, "bar di PROVA")["ditta"] == "Bar di prova di Mario Rossi" and rp.apre(voce, "Bar Centrale") is None, "si apre solo con il nome del bar")
    def con_prova(route):   # l'app pubblicata, con in più il registro preparato per «Bar di prova»
        r = route.fetch(); body = r.text()
        assert body.count("const HC_PRONTI = [") == 1
        route.fulfill(response=r, body=body.replace("const HC_PRONTI = [", "const HC_PRONTI = [" + json.dumps(voce) + ",", 1))
    def bar(nome=None):
        ctx, pg = newpage(br); ctx.route("**/index.html*", con_prova)
        if nome:   # un altro nome del bar: i dati di prova con quel nome, una volta sola (l'ordine degli script iniziali non è garantito)
            seed = {**SEED, "impostazioni": {"generale": {"nome": nome, "registrato": 1}, "claude": ATTIVO}}
            pg.add_init_script("if (location.protocol === 'http:' && !localStorage.getItem('bf-nome-prova')) { localStorage.setItem('barista-flow-v1', %s); localStorage.setItem('bf-nome-prova', '1'); }" % json.dumps(json.dumps(seed)))
        return ctx, pg
    ctx, pg = bar()
    pg.goto(URL); pg.wait_for_selector("#v-oggi"); pg.wait_for_selector("#hc-pronto", timeout=5000)
    t = T(pg.locator("#hc-pronto").inner_text())
    check(t == "Registro HACCP Il registro di Bar di prova di Mario Rossi è già pronto: 49 voci di pulizia in 5 schede e 10 temperature, come le schede di carta. Usa questo registro" and pg.locator("#hc-oggi").count() == 0, f"in Oggi il registro preparato per questo bar ({t[:90]})")
    pg.add_style_tag(content=SENZA_TOAST); foto(pg, "12-pronto.png")
    pg.locator("#hc-pronto [data-act=hc-pronto]").click(); pg.wait_for_timeout(500)
    r = reg(pg)
    check(r and len(r["pulizie"]) == 49 and len(r["temperature"]) == 10 and r["indirizzo"] == "Via Roma, 1" and r["dal"] == "2026-11-24" and toast(pg) == "Registro HACCP impostato: lo trovi nella sezione HACCP.", "un tocco: il registro è impostato, senza file né conferme")
    check(pg.locator("#hc-pronto").count() == 0 and pg.locator("#hc-oggi").count() == 1 and pg.locator("#tabs a[data-tab=haccp]").is_visible(), "poi in Oggi i controlli di oggi e la sezione HACCP")
    vai(pg, "impostazioni/haccp")
    check(pg.locator("#haccp-set [data-act=hc-pronto]").count() == 0, "in Impostazioni niente doppione: è già lo stesso registro")
    ctx.close()
    ctx, pg = bar("Bar Centrale")
    pg.goto(URL); pg.wait_for_selector("#v-oggi"); pg.wait_for_timeout(900)
    check(pg.locator("#hc-pronto").count() == 0, "un bar con un altro nome non vede il registro preparato")
    vai(pg, "impostazioni/haccp"); pg.wait_for_timeout(400)
    check(pg.locator("#haccp-set [data-act=hc-pronto]").count() == 0 and pg.locator("#haccp-set input[data-file=haccp]").count() == 1, "e in Impostazioni restano il file e le schede a mano")
    ctx.close()
    ctx, pg = bar()
    pg.goto(URL + "#impostazioni/haccp"); pg.wait_for_selector("#v-impostazioni"); pg.wait_for_selector("#haccp-set [data-act=hc-pronto]", timeout=5000)
    check(T(pg.locator("#haccp-set .hc-pronto-set").inner_text()) == "Pronto per questo bar: Bar di prova di Mario Rossi 49 voci di pulizia in 5 schede e 10 temperature", "in Impostazioni il registro preparato è la prima scelta")
    pg.locator("#haccp-set [data-act=hc-nuovo]").click(); pg.wait_for_timeout(400); pg.keyboard.press("Escape"); pg.wait_for_timeout(300)
    pg.locator("#haccp-set [data-act=hc-pronto]", has_text="Usa il registro preparato").click(); pg.wait_for_timeout(300)
    msg = T(top(pg).inner_text())
    check("Imposto il registro «Bar di prova di Mario Rossi»: 49 voci di pulizia in 5 schede e 10 temperature. Prende il posto di quello di adesso; le registrazioni dei giorni restano." in msg, f"sopra un registro diverso chiede prima ({msg[:80]})")
    top(pg).locator('[data-act=ask][data-v="1"]').click(); pg.wait_for_timeout(400)
    check(len(reg(pg)["pulizie"]) == 49, "e lo mette")
    ctx.close(); br.close()

app.shutdown()
for e in errors: print("ERR ", e)
print(f"\n{len(fails)} controlli falliti, {len(errors)} errori nella pagina" if fails or errors else "\nRegistro HACCP: tutto a posto")
sys.exit(1 if fails or errors else 0)
