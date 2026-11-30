"""Le azioni delle righe: il menu ⋮ (Modifica, Duplica, Archivia, Elimina) su articoli, schede, documenti, lotti,
fornitori e risultati della ricerca; sul telefono la riga trascinata a sinistra mostra Modifica ed Elimina;
quando una cosa non si può eliminare si dice perché e si propone l'archivio; un articolo con un acquisto solo suo
e non toccato si elimina insieme a quello."""
import json, pathlib, sys
from playwright.sync_api import sync_playwright
sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))
from mock import MOCK_TEMPLATE

ROOT = pathlib.Path(__file__).resolve().parent.parent
SEEDS = json.loads((ROOT / "test" / "dati-test.json").read_text(encoding="utf-8"))
A0 = SEEDS["articoli"]["a-farina"]
def art(nome, **x): return {**A0, "nome": nome, "categoria": "materia", "fornitoreId": "", "note": "", "creato": A0["creato"] + len(SEEDS["articoli"]), **x}
SEEDS["articoli"]["a-cacao"] = art("Cacao amaro")            # con un acquisto solo suo, merce non toccata
SEEDS["articoli"]["a-cannella"] = art("Cannella")            # senza acquisti
SEEDS["articoli"]["a-vaniglia"] = art("Vaniglia in bacche")  # senza acquisti: si elimina dalla ricerca
SEEDS["articoli"]["a-anice"] = art("Anice stellato")         # senza acquisti: si elimina dal suo dettaglio
SEEDS["documenti"]["d-cacao"] = {"tipo": "ddt", "numero": "99", "data": "2026-11-20", "fornitoreId": "f-ingrosso", "note": "", "allegati": [], "creato": 1790000000000,
                                 "righe": [{"id": "r1", "articoloId": "a-cacao", "qta": 1, "importo": 8, "lotto": "C1", "scadenza": "2027-06-30"}]}
SEEDS["fornitori"]["f-rossi"] = {**SEEDS["fornitori"]["f-molino"], "nome": "Forno Rossi", "piva": "", "note": "", "creato": 1790000000001}
R0 = SEEDS["ricette"]["r-biscotti"]
SEEDS["ricette"]["r-ciambella"] = {**R0, "nome": "Ciambella", "sigla": "CIA", "creato": R0["creato"] + 5}
URL = (ROOT / "index.html").as_uri()
SHOTS = ROOT / "test" / "screenshot"; SHOTS.mkdir(exist_ok=True)
fails, errors = [], []
def check(c, m):
    print(("OK   " if c else "FAIL ") + m)
    if not c: fails.append(m)
T = lambda s: " ".join(s.replace(" ", " ").replace(" ", " ").split())
STORE = lambda pg, c: pg.evaluate(f"window.__store.{c}")
def top(pg): return pg.locator(".sheet-wrap").last
def titolo(pg): return T(top(pg).locator(".sh-head h2").inner_text()) if pg.locator(".sheet-wrap").count() else ""
def voci(pg): return [T(x) for x in top(pg).locator(".az-menu .row .m b").all_inner_texts()]
def bottoni(pg): return [T(x) for x in top(pg).locator(".sh-foot .btn").all_inner_texts()]
def testo(pg): return T(top(pg).locator(".sh-body").inner_text())
def menu(pg, scope, nome):
    pg.locator(f"{scope} .row.az", has_text=nome).first.locator(".az-piu").click(); pg.wait_for_timeout(300)
def voce(pg, t): top(pg).locator(".az-menu .row", has_text=t).click(); pg.wait_for_timeout(300)
def scegli(pg, t): top(pg).locator(".sh-foot .btn", has_text=t).click(); pg.wait_for_timeout(400)
def chiudi_tutto(pg):
    for _ in range(6):
        if not pg.locator(".sheet-wrap").count(): return
        pg.keyboard.press("Escape"); pg.wait_for_timeout(250)
        if pg.locator(".sheet-wrap [data-act=ask][data-v='1']").count(): pg.locator(".sheet-wrap [data-act=ask][data-v='1']").last.click(); pg.wait_for_timeout(250)

def newpage(br, mock, w, h, touch=True):
    ctx = br.new_context(viewport={"width": w, "height": h}, device_scale_factor=2, timezone_id="Europe/Rome", locale="it-IT", has_touch=touch)
    pg = ctx.new_page()
    pg.clock.set_fixed_time("2026-11-24T10:00:00+01:00")
    pg.add_init_script(mock)
    pg.on("pageerror", lambda e: errors.append(f"pageerror: {e}"))
    pg.on("console", lambda m: errors.append(f"console.{m.type}: {m.text}") if m.type in ("error", "warning") else None)
    return ctx, pg

def trascina(pg, cdp, loc, dx, dy=0, passi=10):   # un dito sulla riga: tocca, scorre, solleva
    loc.scroll_into_view_if_needed(); pg.wait_for_timeout(100)
    b = loc.bounding_box(); x = b["x"] + b["width"] * .7; y = b["y"] + b["height"] / 2
    cdp.send("Input.dispatchTouchEvent", {"type": "touchStart", "touchPoints": [{"x": x, "y": y}]}); pg.wait_for_timeout(20)
    for i in range(1, passi + 1):
        cdp.send("Input.dispatchTouchEvent", {"type": "touchMove", "touchPoints": [{"x": x + dx * i / passi, "y": y + dy * i / passi}]}); pg.wait_for_timeout(16)
    cdp.send("Input.dispatchTouchEvent", {"type": "touchEnd", "touchPoints": []}); pg.wait_for_timeout(400)
def tocca(pg, cdp, loc):
    loc.scroll_into_view_if_needed(); pg.wait_for_timeout(100)
    b = loc.bounding_box(); x = b["x"] + b["width"] / 2; y = b["y"] + b["height"] / 2
    cdp.send("Input.dispatchTouchEvent", {"type": "touchStart", "touchPoints": [{"x": x, "y": y}]}); pg.wait_for_timeout(30)
    cdp.send("Input.dispatchTouchEvent", {"type": "touchEnd", "touchPoints": []}); pg.wait_for_timeout(400)
def spostata(loc): return loc.locator(".az-fronte").evaluate("e => new DOMMatrix(getComputedStyle(e).transform).m41")

mock = MOCK_TEMPLATE.replace("__SEEDS__", json.dumps(SEEDS)).replace("__CAN__", "true").replace("__DBNULL__", "false")
with sync_playwright() as p:
    br = p.chromium.launch(executable_path="/usr/bin/google-chrome", headless=True, args=["--no-sandbox"])

    # 1. telefono, Magazzino: ⋮ su ogni riga, il menu, eliminare quello che non si può → archiviare, con «Annulla»
    ctx, pg = newpage(br, mock, 390, 844)
    cdp = ctx.new_cdp_session(pg)
    pg.goto(URL + "#magazzino"); pg.wait_for_selector("#v-magazzino .row.az"); pg.wait_for_timeout(300)
    n_art = len([a for a in STORE(pg, "articoli").values() if not a.get("archiviato")])
    check(pg.locator("#v-magazzino .row.az .az-piu").count() == n_art, f"ogni articolo ha il suo ⋮ ({pg.locator('#v-magazzino .row.az .az-piu').count()} su {n_art})")
    piu = pg.locator("#v-magazzino .row.az", has_text="Farina 00").locator(".az-piu")
    b_piu, b_av = piu.bounding_box(), pg.locator("#v-magazzino .row.az", has_text="Farina 00").locator(".av").bounding_box()
    check(piu.get_attribute("aria-label") == "Azioni per Farina 00" and b_piu["x"] < b_av["x"] and b_piu["height"] >= 44, f"⋮ a sinistra dell'articolo, con un nome per chi usa VoiceOver, alto quanto la riga ({b_piu['height']:.0f}px)")
    pg.screenshot(path=str(SHOTS / "azioni_magazzino.png"))
    menu(pg, "#v-magazzino", "Farina 00")
    check(titolo(pg) == "Farina 00" and voci(pg) == ["Modifica", "Archivia", "Elimina"], f"il menu dell'articolo: {titolo(pg)!r} {voci(pg)}")
    pg.screenshot(path=str(SHOTS / "azioni_menu.png"))
    voce(pg, "Elimina")
    check(titolo(pg) == "Non si può eliminare" and "è ingrediente di" in testo(pg) and bottoni(pg) == ["Annulla", "Archivia"], f"in una scheda: si dice perché e si propone l'archivio ({testo(pg)[:90]!r} {bottoni(pg)})")
    pg.screenshot(path=str(SHOTS / "azioni_non_si_puo.png"))
    scegli(pg, "Archivia")
    check(STORE(pg, "articoli")["a-farina"].get("archiviato") is True and pg.locator("#v-magazzino .row", has_text="Farina 00").count() == 0, "archiviato: sparisce dal Magazzino")
    t = pg.locator("#toast .toast").last
    check("Articolo archiviato" in t.inner_text() and t.locator("button", has_text="Annulla").count() == 1, "il messaggio ha «Annulla»")
    t.locator("button", has_text="Annulla").click(); pg.wait_for_timeout(400)
    check(not STORE(pg, "articoli")["a-farina"].get("archiviato") and pg.locator("#v-magazzino .row", has_text="Farina 00").count() == 1, "«Annulla» lo riporta com'era")

    # un articolo in un documento con altri articoli
    menu(pg, "#v-magazzino", "Sacchetti carta"); voce(pg, "Elimina")
    check(titolo(pg) == "Non si può eliminare" and ("insieme ad altri articoli" in testo(pg) or "già stata usata" in testo(pg)) and bottoni(pg) == ["Annulla", "Archivia"], f"con altri articoli nello stesso documento, o merce già usata: non si elimina ({testo(pg)[:100]!r})")
    scegli(pg, "Annulla")
    check(pg.locator(".sheet-wrap").count() == 0 and not STORE(pg, "articoli")["a-sacchetti"].get("archiviato"), "«Annulla» non tocca niente")

    # un articolo con un acquisto solo suo, merce non toccata: si elimina con l'acquisto
    menu(pg, "#v-magazzino", "Cacao amaro"); voce(pg, "Elimina")
    check(titolo(pg) == "Conferma" and "Elimino «Cacao amaro» e il suo acquisto (DDT n. 99 del 20/11/2026)? La merce esce dal magazzino." in testo(pg) and bottoni(pg) == ["Annulla", "Elimina tutto"], f"l'acquisto solo suo va con lui, e lo dice ({testo(pg)!r})")
    scegli(pg, "Elimina tutto")
    check("a-cacao" not in STORE(pg, "articoli") and "d-cacao" not in STORE(pg, "documenti") and "Articolo e acquisto eliminati" in pg.locator("#toast").inner_text(), "articolo e acquisto eliminati")

    # 2. telefono: la riga trascinata a sinistra
    riga = lambda nome: pg.locator("#v-magazzino .row.az", has_text=nome).first
    trascina(pg, cdp, riga("Cannella"), -40)
    check(abs(spostata(riga("Cannella"))) < 1 and pg.locator(".sheet-wrap").count() == 0, "un trascinamento corto torna a posto e non apre la riga")
    trascina(pg, cdp, riga("Cannella"), 160)
    check(abs(spostata(riga("Cannella"))) < 1, "verso destra non succede niente")
    riga("Burro").evaluate("e => e.scrollIntoView({block: 'center'})"); pg.wait_for_timeout(150)
    y0 = pg.evaluate("scrollY"); trascina(pg, cdp, riga("Burro"), 4, -220)
    check(abs(spostata(riga("Burro"))) < 1, f"in verticale la riga resta ferma (la pagina scorre: {y0} → {pg.evaluate('scrollY')})")
    pg.evaluate("scrollTo(0, 0)"); pg.wait_for_timeout(200)
    trascina(pg, cdp, riga("Cannella"), -170)
    d = riga("Cannella").locator(".az-dietro")
    check(round(spostata(riga("Cannella"))) == -168 and [T(x) for x in d.locator("button").all_inner_texts()] == ["Modifica", "Elimina"] and pg.locator(".sheet-wrap").count() == 0,
          f"trascinata a sinistra: dietro ci sono Modifica ed Elimina, e la riga non si apre ({spostata(riga('Cannella'))})")
    check(d.get_attribute("aria-hidden") is None and d.locator("button").first.get_attribute("tabindex") == "0", "aperta, i pulsanti si raggiungono anche da tastiera")
    pg.screenshot(path=str(SHOTS / "azioni_scorri.png"))
    tocca(pg, cdp, riga("Cannella").locator(".row-main"))
    check(abs(spostata(riga("Cannella"))) < 1 and pg.locator(".sheet-wrap").count() == 0 and d.get_attribute("aria-hidden") == "true", f"un tocco sulla riga aperta la richiude, senza aprirla ({spostata(riga('Cannella'))}, fogli {pg.locator('.sheet-wrap').count()} {titolo(pg)!r}, {d.get_attribute('aria-hidden')})")
    trascina(pg, cdp, riga("Cannella"), -170)
    tocca(pg, cdp, riga("Amido di mais").locator(".row-main"))
    check(abs(spostata(riga("Cannella"))) < 1, "toccare altrove richiude la riga aperta")
    chiudi_tutto(pg)
    trascina(pg, cdp, riga("Cannella"), -170)
    tocca(pg, cdp, riga("Cannella").locator(".az-b.dan"))
    check(titolo(pg) == "Conferma" and "Elimino l'articolo «Cannella»?" in testo(pg), "«Elimina» dietro la riga chiede conferma")
    scegli(pg, "Elimina articolo")
    check("a-cannella" not in STORE(pg, "articoli") and pg.locator("#v-magazzino .row", has_text="Cannella").count() == 0, "eliminato")
    trascina(pg, cdp, riga("Amido di mais"), -170)
    tocca(pg, cdp, riga("Amido di mais").locator(".az-b", has_text="Modifica"))
    check(titolo(pg) == "Modifica articolo" and top(pg).locator("[data-k=nome]").input_value() == "Amido di mais", "«Modifica» dietro la riga apre il modulo")
    chiudi_tutto(pg)

    # dal dettaglio dell'articolo si elimina ancora, e il dettaglio si chiude
    pg.locator("#v-magazzino .row", has_text="Anice stellato").locator(".row-main").click(); pg.wait_for_timeout(300)
    top(pg).locator(".morebar [data-act=del-art]").click(); pg.wait_for_timeout(300)
    scegli(pg, "Elimina articolo")
    check("a-anice" not in STORE(pg, "articoli") and pg.locator(".sheet-wrap").count() == 0, "dal dettaglio: eliminato e il dettaglio si chiude")

    # 3. Acquisti e fornitori
    pg.goto(URL + "#acquisti"); pg.wait_for_selector("#v-acquisti .row.az"); pg.wait_for_timeout(300)
    menu(pg, "#v-acquisti", "Fattura n. 889")
    check(voci(pg) == ["Modifica", "Elimina"], f"il menu del documento: {voci(pg)}")
    voce(pg, "Elimina")
    check(titolo(pg) == "Non si può eliminare" and "già stati usati o scaricati" in testo(pg) and bottoni(pg) == ["Ho capito"], f"documento con lotti usati: si dice perché ({bottoni(pg)})")
    scegli(pg, "Ho capito")
    menu(pg, "#v-acquisti", "DDT n. 452"); voce(pg, "Modifica")
    check(titolo(pg) == "Modifica documento", "«Modifica» apre il documento da modificare")
    chiudi_tutto(pg)
    pg.goto(URL + "#fornitori"); pg.wait_for_selector("#v-fornitori .row.az"); pg.wait_for_timeout(300)
    menu(pg, "#v-fornitori", "Molino del Borgo"); voce(pg, "Elimina")
    check(titolo(pg) == "Non si può eliminare" and "ha 3 documenti" in testo(pg), f"fornitore con documenti: non si elimina ({testo(pg)[:80]!r})")
    scegli(pg, "Ho capito")
    menu(pg, "#v-fornitori", "Forno Rossi"); voce(pg, "Elimina"); scegli(pg, "Elimina fornitore")
    check("f-rossi" not in STORE(pg, "fornitori") and "Fornitore eliminato" in pg.locator("#toast").inner_text(), "fornitore senza documenti: eliminato")
    menu(pg, "#v-fornitori", "Latteria Val Verde"); voce(pg, "Modifica")
    check(titolo(pg) == "Latteria Val Verde" and top(pg).locator("[data-k=nome]").input_value() == "Latteria Val Verde", "«Modifica» apre il fornitore")
    chiudi_tutto(pg)

    # 4. Produzione e schede
    pg.goto(URL + "#produzione"); pg.wait_for_selector("#v-produzione .row.az"); pg.wait_for_timeout(300)
    menu(pg, "#v-produzione", "CRE-"); voce(pg, "Elimina")
    check(titolo(pg) == "Non si può eliminare" and "è ingrediente di" in testo(pg), "lotto usato come ingrediente: non si elimina")
    scegli(pg, "Ho capito")
    menu(pg, "#v-produzione", "BIS-"); voce(pg, "Modifica")
    check(titolo(pg).startswith("Modifica lotto BIS-"), f"«Modifica» del lotto: {titolo(pg)!r}")
    chiudi_tutto(pg)
    pg.goto(URL + "#schede"); pg.wait_for_selector("#v-schede .rc-w"); pg.wait_for_timeout(300)
    check(pg.locator("#v-schede .rc-w .rc-piu").count() == pg.locator("#v-schede .rc").count(), "ogni scheda ha il suo ⋮")
    pg.locator("#v-schede .rc-w", has_text="Ciambella").locator(".rc-piu").click(); pg.wait_for_timeout(300)
    check(voci(pg) == ["Modifica", "Duplica", "Archivia", "Elimina"], f"il menu della scheda: {voci(pg)}")
    voce(pg, "Elimina"); scegli(pg, "Elimina scheda")
    check("r-ciambella" not in STORE(pg, "ricette"), "scheda senza lotti: eliminata")
    pg.locator("#v-schede .rc-w", has_text="Biscotti al burro").locator(".rc-piu").click(); pg.wait_for_timeout(300)
    voce(pg, "Elimina")
    check(titolo(pg) == "Non si può eliminare" and "è stato prodotto un lotto" in testo(pg) and bottoni(pg) == ["Annulla", "Archivia"], f"scheda con lotti: si propone l'archivio ({testo(pg)[:90]!r})")
    scegli(pg, "Annulla")
    pg.locator("#v-schede .rc-w", has_text="Biscotti al burro").locator(".rc-piu").click(); pg.wait_for_timeout(300)
    voce(pg, "Duplica")
    check(titolo(pg) == "Nuova scheda tecnica", "«Duplica» apre una scheda nuova da quella")
    chiudi_tutto(pg)
    # una riga dentro un dettaglio: eliminando il lotto il dettaglio della scheda resta aperto
    pg.locator("#v-schede .rc", has_text="Biscotti al burro").click(); pg.wait_for_timeout(300)
    menu(pg, ".sheet-wrap", "BIS-"); voce(pg, "Elimina"); scegli(pg, "Elimina lotto")
    check(not any(x.get("ricettaId") == "r-biscotti" for x in STORE(pg, "produzioni").values()) and titolo(pg) == "Biscotti al burro" and top(pg).locator(".row", has_text="BIS-").count() == 0,
          "eliminato il lotto dalla scheda: la scheda resta aperta, senza quel lotto")
    chiudi_tutto(pg)

    # 5. la ricerca: anche lì il ⋮, e i risultati si aggiornano
    pg.goto(URL + "#magazzino"); pg.wait_for_selector("#v-magazzino"); pg.wait_for_timeout(200)
    pg.keyboard.press("/"); pg.wait_for_timeout(300)
    pg.fill("#q-globale", "Vaniglia"); pg.wait_for_timeout(400)
    s = top(pg)
    check(s.locator(".sres .row.az", has_text="Vaniglia in bacche").count() == 1, "nella ricerca la riga ha il suo ⋮")
    s.locator(".sres .row.az", has_text="Vaniglia in bacche").locator(".az-piu").click(); pg.wait_for_timeout(300)
    voce(pg, "Elimina"); scegli(pg, "Elimina articolo")
    check("a-vaniglia" not in STORE(pg, "articoli") and pg.locator(".sheet-wrap").count() == 1 and pg.locator(".sres .row", has_text="Vaniglia").count() == 0 and pg.locator("#q-globale").input_value() == "Vaniglia",
          "eliminato dalla ricerca: la ricerca resta aperta, il risultato sparisce, il campo resta com'era")
    chiudi_tutto(pg)
    ctx.close()

    # 6. computer: il tasto destro su una riga apre il menu; da tastiera ⋮ è un pulsante
    ctx, pg = newpage(br, mock, 1280, 860, touch=False)
    pg.goto(URL + "#magazzino"); pg.wait_for_selector("#v-magazzino .row.az"); pg.wait_for_timeout(300)
    pg.locator("#v-magazzino .row.az", has_text="Burro").locator(".row-main").click(button="right"); pg.wait_for_timeout(300)
    check(titolo(pg) == "Burro" and voci(pg) == ["Modifica", "Archivia", "Elimina"], "tasto destro: il menu della riga")
    pg.keyboard.press("Escape"); pg.wait_for_timeout(300)
    pg.locator("#v-magazzino .row.az", has_text="Burro").locator(".az-piu").focus(); pg.keyboard.press("Enter"); pg.wait_for_timeout(300)
    check(titolo(pg) == "Burro", "da tastiera: Invio su ⋮ apre il menu")
    pg.keyboard.press("Escape"); pg.wait_for_timeout(300)
    check(pg.evaluate("document.activeElement?.classList.contains('az-piu')"), "chiuso il menu, si torna su ⋮")
    pg.screenshot(path=str(SHOTS / "azioni_computer.png"))
    ctx.close()

    # 7. Impostazioni → Aiuto: il contatto della console (BF Admin) e la mail di Barista Flow
    ctx, pg = newpage(br, mock, 390, 844)
    pg.goto(URL + "#impostazioni"); pg.wait_for_selector("#v-impostazioni"); pg.wait_for_timeout(300)
    a = pg.locator(".setaiuto")
    check(T(a.locator("h2").inner_text()) == "Aiuto" and [T(x) for x in a.locator(".row .m b").all_inner_texts()] == ["Scrivi a Barista Flow"], "senza servizio collegato: solo la mail di Barista Flow")
    h = a.locator(".row", has_text="Scrivi a Barista Flow").get_attribute("href")
    check(h.startswith("mailto:barista.flow.io@gmail.com?subject=Barista%20Flow%3A%20aiuto"), f"la mail parte già con l'oggetto ({h[:70]})")
    pg.evaluate("localStorage.setItem('bf-servizio', JSON.stringify({servizio: {stato: 'attivo', fase: 'libero'}, avvisi: [], contatto: 'Luca · 333 123 4567 · assistenza@bar.it', t: Date.now()}))")
    pg.reload(); pg.wait_for_selector("#v-impostazioni"); pg.wait_for_timeout(300)
    a = pg.locator(".setaiuto")
    voci_a = [T(x) for x in a.locator(".row .m b").all_inner_texts()]
    check(voci_a == ["Chiama l’assistenza", "Scrivi all’assistenza", "Scrivi a Barista Flow"], f"con il contatto della console: chiama e scrivi ({voci_a})")
    check(a.locator(".row", has_text="Chiama").get_attribute("href") == "tel:3331234567" and T(a.locator(".row", has_text="Chiama").locator(".m > span").inner_text()) == "Luca · 333 123 4567"
          and a.locator(".row", has_text="Scrivi all").get_attribute("href").startswith("mailto:assistenza@bar.it?"), "il numero si chiama con un tocco, la mail si scrive")
    a.scroll_into_view_if_needed(); pg.screenshot(path=str(SHOTS / "aiuto_impostazioni.png"))
    ctx.close()

    # 8. sola lettura: niente ⋮
    ro = MOCK_TEMPLATE.replace("__SEEDS__", json.dumps(SEEDS)).replace("__CAN__", "false").replace("__DBNULL__", "false")
    ctx, pg = newpage(br, ro, 390, 844)
    pg.goto(URL + "#magazzino"); pg.wait_for_selector("#v-magazzino .row"); pg.wait_for_timeout(300)
    check(pg.locator(".az-piu").count() == 0 and pg.locator("#v-magazzino button.row").count() > 0, "in sola lettura le righe non hanno azioni")
    ctx.close()
    br.close()

print("\n" + ("Nessun errore in console" if not errors else "ERRORI:\n" + "\n".join(errors[:10])))
print(f"{len(fails)} controlli falliti")
sys.exit(1 if fails or errors else 0)
