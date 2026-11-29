"""Mette nell'app un registro HACCP preparato per un bar, così il bar non deve caricare nessun file.

    python3 registro_pronto.py registro.json "Nome del bar" ["Altro nome" …]
    python3 registro_pronto.py --togli "Nome del bar"
    python3 build.py

registro.json è il file del registro ({"tipo": "registro-haccp", "registro": {…}}), lo stesso che si importa
dall'app. In src/registri-pronti.json, che è pubblico, il registro entra cifrato (AES-GCM) con una chiave
fatta dal nome del bar: l'app lo apre e lo propone in Oggi e in Impostazioni solo se il bar si chiama così.
Il nome conta senza maiuscole, accenti, spazi e segni, e può stare dentro un nome più lungo: «Centrale»
vale anche per «Bar Centrale da Mario». Il nome non va scritto in nessun file del progetto, se no la cifratura
non serve: tienilo, con il file del registro, fuori dal progetto.
"""
import base64, hashlib, json, os, pathlib, re, sys, unicodedata
from cryptography.hazmat.primitives.ciphers.aead import AESGCM

FILE = pathlib.Path(__file__).resolve().parent / "src" / "registri-pronti.json"

def chiave(nome):
    s = "".join(c for c in unicodedata.normalize("NFD", nome) if unicodedata.category(c) != "Mn").lower()
    return re.sub(r"[^a-z0-9]+", "", s)

def tag(salt, k): return hashlib.sha256(f"bf-registro-tag|{salt}|{k}".encode()).hexdigest()[:16]
def aes(salt, k): return AESGCM(hashlib.sha256(f"bf-registro-chiave|{salt}|{k}".encode()).digest())

def voce(registro, nome):
    """Il registro cifrato per un nome: {t: etichetta, s: sale, iv, d: dati cifrati}."""
    k = chiave(nome)
    if len(k) < 4: sys.exit(f"Nome troppo corto: «{nome}»")
    salt, iv = base64.b64encode(os.urandom(12)).decode(), os.urandom(12)
    dati = json.dumps({"tipo": "registro-haccp", "registro": registro}, ensure_ascii=False, separators=(",", ":")).encode()
    return {"t": tag(salt, k), "s": salt, "iv": base64.b64encode(iv).decode(), "d": base64.b64encode(aes(salt, k).encrypt(iv, dati, None)).decode()}

def apre(v, nome):
    """Il registro di una voce, se il nome è quello giusto; se no None."""
    k = chiave(nome)
    if tag(v["s"], k) != v["t"]: return None
    return json.loads(aes(v["s"], k).decrypt(base64.b64decode(v["iv"]), base64.b64decode(v["d"]), None))["registro"]

def main(args):
    elenco = json.loads(FILE.read_text(encoding="utf-8"))["registri"] if FILE.exists() else []
    togli = args[:1] == ["--togli"]
    if togli: nomi, registro = args[1:], None
    else:
        if len(args) < 2: sys.exit(__doc__)
        obj = json.loads(pathlib.Path(args[0]).read_text(encoding="utf-8"))
        registro, nomi = obj.get("registro", obj) if obj.get("tipo") == "registro-haccp" else obj, args[1:]
        if not (registro.get("pulizie") or registro.get("temperature")): sys.exit("Nel file non c'è un registro HACCP.")
    prima = len(elenco)
    elenco = [v for v in elenco if not any(tag(v["s"], chiave(n)) == v["t"] for n in nomi)]   # un nome ha un registro solo
    if registro is not None: elenco += [voce(registro, n) for n in nomi]
    FILE.write_text(json.dumps({"registri": elenco}, indent=2) + "\n", encoding="utf-8")
    print(f"{'Tolti' if togli else 'Registri preparati'}: {len(elenco)} nel file ({prima} prima). Ora: python3 build.py")

if __name__ == "__main__":
    main(sys.argv[1:])
