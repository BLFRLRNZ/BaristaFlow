"""L'archivio dell'app fuori da claude.ai, letto e scritto dai test.

Sta in IndexedDB: database «barista-flow», tabella «dati», chiave [raccolta, id]; in «_meta» c'è il segno del
passaggio dal vecchio archivio nel localStorage. I test preparano i dati come prima, nel localStorage
('barista-flow-v1'): alla prima apertura l'app li porta in IndexedDB, e dopo un nuovo seme nel localStorage non conta più.
"""

LEGGI = """new Promise((ok, ko) => {
  const r = indexedDB.open('barista-flow');
  r.onerror = () => ko(r.error);
  r.onsuccess = () => {
    const db = r.result;
    if (!db.objectStoreNames.contains('dati')) { db.close(); ok({}); return; }
    const t = db.transaction('dati', 'readonly'), s = t.objectStore('dati'), kk = s.getAllKeys(), vv = s.getAll();
    t.oncomplete = () => { const out = {}; kk.result.forEach((k, i) => { if (k[0] !== '_meta') (out[k[0]] ||= {})[k[1]] = vv.result[i]; }); db.close(); ok(out); };
    t.onerror = () => { db.close(); ko(t.error); };
  };
})"""

SCRIVI = """([c, id, v]) => new Promise((ok, ko) => {
  const r = indexedDB.open('barista-flow');
  r.onerror = () => ko(r.error);
  r.onsuccess = () => {
    const db = r.result, t = db.transaction('dati', 'readwrite'), s = t.objectStore('dati');
    if (v == null) s.delete([c, id]); else s.put(v, [c, id]);
    t.oncomplete = () => { db.close(); ok(true); };
    t.onerror = () => { db.close(); ko(t.error); };
  };
})"""


def archivio(pg):
    """tutto l'archivio, nella forma che aveva nel localStorage: {raccolta: {id: documento}}"""
    return pg.evaluate(LEGGI)


def archivio_js(expr):
    """un'espressione JavaScript calcolata sull'archivio, che lì si chiama st"""
    return f"(async () => {{ const st = await {LEGGI}; return {expr}; }})()"


def scrivi(pg, raccolta, id, doc):
    """cambia (o con None cancella) un documento direttamente nell'archivio: l'app lo vede quando si ricarica"""
    return pg.evaluate(SCRIVI, [raccolta, id, doc])


# Il servizio attivo, come lo lascia l'attivazione (Impostazioni → Servizio e collegamenti): fuori da claude.ai, un bar
# registrato senza attivazione va in sola lettura. Le prove che non parlano del servizio lo seminano attivo, e
# ponte_attivo() risponde al posto del ponte vero: servizio attivo, senza abbonamento.
import json as _json, re as _re
PONTE_PROVA = "https://script.google.com/macros/s/AKfycbATTIVOprova0123456789/exec"
ATTIVO = {"url": PONTE_PROVA, "codice": "BF-PROV-A000", "bar": "Bar di prova", "tetto": 200, "rimaste": 200}


def ponte_attivo(ctx, bar="Bar di prova", servizio=None):
    """servizio: un dizionario che la prova può cambiare a metà (per esempio {"stato": "sospeso", "fase": "sospeso"})"""
    serv = servizio if servizio is not None else {"stato": "attivo", "fase": "libero"}
    def rispondi(r):
        risposta = {"ok": True, "bar": bar, "tetto": 200, "usate": 0, "rimaste": 200, "versione": 4, "lettura": serv.get("stato") == "attivo",
                    "servizio": dict(serv), "avvisi": [], "contatto": ""}
        r.fulfill(status=200, content_type="application/json", headers={"Access-Control-Allow-Origin": "*"}, body=_json.dumps(risposta))
    ctx.route(_re.compile(r"^" + _re.escape(PONTE_PROVA)), rispondi)
