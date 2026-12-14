"""Colori della linea Cosmos in Impostazioni → Aspetto: Caffè di serie, Grafite (come Atlas), Chiaro, Automatico (come il
telefono); valgono sul dispositivo, restano dopo la riapertura e si vedono fin dal primo istante, senza lampi."""
import json, pathlib, sys
from playwright.sync_api import sync_playwright
sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))
from mock import MOCK_TEMPLATE

ROOT = pathlib.Path(__file__).resolve().parent.parent
SEEDS = json.loads((ROOT / "test" / "dati-test.json").read_text(encoding="utf-8"))
URL = (ROOT / "index.html").as_uri()
SHOTS = ROOT / "test" / "screenshot"; SHOTS.mkdir(exist_ok=True)
fails, errors = [], []
def check(c, m):
    print(("OK   " if c else "FAIL ") + m)
    if not c: fails.append(m)
CAFFE, GRAFITE, CHIARO = "rgb(17, 14, 12)", "rgb(14, 17, 20)", "rgb(242, 243, 245)"
STATO = """(() => ({tema: document.documentElement.dataset.tema || '', sfondo: getComputedStyle(document.body).backgroundColor,
  meta: [...document.querySelectorAll('meta[name=theme-color]')].map(m => m.content), salvato: localStorage.getItem('bf-tema') || '',
  premuto: [...document.querySelectorAll('[data-act=tema][aria-pressed=true] b')].map(b => b.textContent),
  accento: getComputedStyle(document.querySelector('.fab')).backgroundColor}))()"""
# i colori com'erano nell'istante in cui il documento è pronto, prima dello script dell'app: così si vede se c'è un lampo
PRIMA = """document.addEventListener('readystatechange', () => { if (document.readyState === 'interactive') window.__primo =
  {schema: getComputedStyle(document.documentElement).colorScheme, sfondo: getComputedStyle(document.documentElement).getPropertyValue('--bg').trim(),
   tema: document.documentElement.dataset.tema || ''}; }, {once: true});"""

def pagina(br, schema, seeds=SEEDS, can="true", **kw):
    mock = MOCK_TEMPLATE.replace("__SEEDS__", json.dumps(seeds)).replace("__CAN__", can).replace("__DBNULL__", "false")
    ctx = br.new_context(timezone_id="Europe/Rome", locale="it-IT", color_scheme=schema, **kw)
    pg = ctx.new_page(); pg.clock.set_fixed_time("2026-11-24T10:00:00+01:00"); pg.add_init_script(mock); pg.add_init_script(PRIMA)
    pg.on("pageerror", lambda e: errors.append(f"pageerror: {e}"))
    pg.on("console", lambda m: errors.append(f"console.{m.type}: {m.text}") if m.type in ("error", "warning") else None)
    return ctx, pg

def aspetto(pg):
    pg.goto(URL + "#impostazioni/aspetto"); pg.wait_for_selector("#v-impostazioni[data-sez=aspetto]"); pg.wait_for_timeout(300)

with sync_playwright() as p:
    br = p.chromium.launch(executable_path="/usr/bin/google-chrome", headless=True, args=["--no-sandbox"])
    TEL = dict(viewport={"width": 390, "height": 844}, device_scale_factor=2, has_touch=True)

    # 1. telefono in chiaro: di serie è Caffè lo stesso; si passa a Grafite e resta, anche riaprendo
    ctx, pg = pagina(br, "light", **TEL)
    aspetto(pg)
    s = pg.evaluate(STATO)
    check([b.strip() for b in pg.locator("[data-act=tema] b").all_inner_texts()] == ["Caffè", "Grafite", "Chiaro", "Automatico"], "in Aspetto quattro colori: Caffè, Grafite, Chiaro, Automatico")
    check(pg.locator("[data-act=tema] .tema-p").count() == 6, "ogni colore con la sua anteprima (Automatico ne ha due)")
    check(s["premuto"] == ["Caffè"] and s["tema"] == "" and s["sfondo"] == CAFFE and s["meta"] == ["#110e0c", "#110e0c"], f"di serie Caffè, anche col telefono in chiaro {s}")
    check(pg.evaluate("window.__primo.schema") == "dark", "Caffè fin dal primo istante")
    check("Fondo espresso e accento crema" in pg.locator("#tema-nota").inner_text() and "solo su questo dispositivo" in pg.locator("#tema-nota").inner_text(), "la nota spiega la scelta e che vale sul dispositivo")
    pg.screenshot(path=str(SHOTS / "t_aspetto_caffe.png"))
    pg.locator("[data-act=tema][data-v=grafite]").click(); pg.wait_for_timeout(200)
    s = pg.evaluate(STATO)
    check(s["tema"] == "grafite" and s["sfondo"] == GRAFITE and s["premuto"] == ["Grafite"] and s["salvato"] == "grafite" and s["accento"] == "rgb(255, 178, 30)", f"Grafite: grafite e ambra subito {s}")
    check(s["meta"] == ["#0e1114", "#0e1114"], f"anche la barra del browser e del telefono {s['meta']}")
    check("come Atlas e la console Cosmos" in pg.locator("#tema-nota").inner_text(), "la nota dice che è il colore di Atlas")
    pg.reload(); pg.wait_for_selector("#v-impostazioni"); pg.wait_for_timeout(300)
    s = pg.evaluate(STATO); pr = pg.evaluate("window.__primo")
    check(pr["tema"] == "grafite" and pr["sfondo"] == "#0e1114" and s["sfondo"] == GRAFITE and s["premuto"] == ["Grafite"], f"riaperta è Grafite fin dal primo istante {pr}")
    pg.locator("[data-act=tema][data-v=auto]").click(); pg.wait_for_timeout(200)
    s = pg.evaluate(STATO)
    check(s["tema"] == "auto" and s["sfondo"] == CHIARO and s["salvato"] == "auto" and s["meta"] == ["#f2f3f5", "#110e0c"], f"Automatico col telefono in chiaro: Chiaro {s}")
    pg.evaluate("location.hash = 'oggi'"); pg.wait_for_selector("#v-oggi .tiles"); pg.wait_for_timeout(400)
    pg.screenshot(path=str(SHOTS / "t_oggi_auto_chiaro.png"))
    ctx.close()

    # 2. telefono in scuro: Chiaro resta chiaro; Automatico diventa Caffè; si torna a Caffè
    ctx, pg = pagina(br, "dark", **TEL)
    aspetto(pg)
    pg.locator("[data-act=tema][data-v=chiaro]").click(); pg.wait_for_timeout(200)
    s = pg.evaluate(STATO)
    check(s["tema"] == "chiaro" and s["sfondo"] == CHIARO and s["meta"] == ["#f2f3f5", "#f2f3f5"] and s["salvato"] == "chiaro", f"Chiaro anche col telefono in scuro {s}")
    pg.reload(); pg.wait_for_selector("#v-impostazioni"); pg.wait_for_timeout(300)
    check(pg.evaluate("window.__primo.schema") == "light" and pg.evaluate(STATO)["sfondo"] == CHIARO, "riaperta è chiara fin dal primo istante")
    pg.locator("[data-act=tema][data-v=auto]").click(); pg.wait_for_timeout(200)
    s = pg.evaluate(STATO)
    check(s["sfondo"] == CAFFE and s["premuto"] == ["Automatico"], f"Automatico col telefono in scuro: Caffè {s}")
    pg.locator("[data-act=tema][data-v=caffe]").click(); pg.wait_for_timeout(200)
    s = pg.evaluate(STATO)
    check(s["tema"] == "" and s["salvato"] == "" and s["sfondo"] == CAFFE and s["meta"] == ["#110e0c", "#110e0c"] and s["accento"] == "rgb(227, 166, 91)", f"di nuovo Caffè, accento crema {s}")
    pg.goto(URL + "#impostazioni"); pg.wait_for_selector("#v-impostazioni"); pg.wait_for_timeout(300)
    check("Colori: Caffè" in pg.locator("#v-impostazioni").inner_text(), "nell'elenco delle impostazioni il riassunto dice il colore")
    ctx.close()

    # 3. le scelte di prima: «light» diventa Chiaro, «dark» diventa Caffè
    for vecchio, nome, sfondo in [("light", "Chiaro", CHIARO), ("dark", "Caffè", CAFFE)]:
        ctx, pg = pagina(br, "dark", **TEL)
        pg.add_init_script(f"localStorage.setItem('bf-tema', '{vecchio}')")
        aspetto(pg)
        s = pg.evaluate(STATO)
        check(s["premuto"] == [nome] and s["sfondo"] == sfondo, f"la scelta di prima «{vecchio}» ora è {nome} {s}")
        ctx.close()

    # 4. sul computer, in sola lettura: i colori si cambiano lo stesso (sono del dispositivo, non dei dati)
    ctx, pg = pagina(br, "light", can="false", viewport={"width": 1280, "height": 860})
    aspetto(pg)
    pg.locator("[data-act=tema][data-v=grafite]").click(); pg.wait_for_timeout(200)
    check(pg.evaluate(STATO)["sfondo"] == GRAFITE, "anche in sola lettura")
    pg.screenshot(path=str(SHOTS / "t_computer_grafite.png"))
    ctx.close()
    br.close()

print("\n".join(errors) if errors else "nessun errore in console")
if fails or errors:
    print(f"\n{len(fails)} controlli falliti, {len(errors)} errori"); sys.exit(1)
print("\ntutto ok")
