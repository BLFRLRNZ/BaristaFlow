"""I fonemi di riferimento per i test (test/espeak-riferimento.json): un corpus italiano passato da espeak-ng compilato sul
computer, con la stessa procedura di Piper 1.5 (src/piper/espeakbridge.c e phonemize_espeak.py, senza i vowel_clusters,
che il test applica da sé). Per ogni testo, le frasi: i fonemi uniti in una stringa (i "fonemi" di Piper sono i suoi
caratteri, dopo la NFD).

  python3 riferimento.py CORPUS.txt USCITA.json NOME LIBRERIA DATI

NOME è la versione (724808c, 8593723), LIBRERIA la libespeak-ng.so compilata da quei sorgenti, DATI la cartella che
contiene espeak-ng-data. Si lancia una volta per versione: USCITA si aggiorna (gli altri campi, come la mappa degli id
e i vowel_clusters per il test, restano). Il corpus è corpus.txt, qui accanto."""
import ctypes, json, os, re, sys, unicodedata

CLAUSE_TYPE_SENTENCE = 0x00080000
PUNTI = {40 | 0x00080000: ".", 40 | 0x00002000 | 0x00080000: "?", 45 | 0x00003000 | 0x00080000: "!",
         20 | 0x00001000 | 0x00040000: ",", 30 | 0x00040000: ":", 30 | 0x00001000 | 0x00040000: ";"}

def frasi_di(L, testo):
    buf = ctypes.create_string_buffer(testo.encode("utf-8"))
    p = ctypes.c_void_p(ctypes.addressof(buf))
    frasi, frase = [], []
    while p.value is not None:
        t = ctypes.c_int(0)
        f = (L.espeak_TextToPhonemesWithTerminator(ctypes.byref(p), 0, 0x02, ctypes.byref(t)) or b"").decode("utf-8")
        term = t.value & 0x000FFFFF
        punto = PUNTI.get(term, "")
        s = re.sub(r"\([^)]+\)", "", f) + punto
        if punto in (",", ":", ";"): s += " "
        frase.extend(unicodedata.normalize("NFD", s))
        if (term & CLAUSE_TYPE_SENTENCE) == CLAUSE_TYPE_SENTENCE: frasi.append(frase); frase = []
    if frase: frasi.append(frase)
    if frasi and not frasi[-1]: frasi.pop()
    return ["".join(f) for f in frasi]

def main(corpus, uscita, nome, libreria, dati):
    L = ctypes.CDLL(libreria)
    L.espeak_Initialize.argtypes = [ctypes.c_int, ctypes.c_int, ctypes.c_char_p, ctypes.c_int]
    L.espeak_SetVoiceByName.argtypes = [ctypes.c_char_p]
    L.espeak_TextToPhonemesWithTerminator.argtypes = [ctypes.POINTER(ctypes.c_void_p), ctypes.c_int, ctypes.c_int, ctypes.POINTER(ctypes.c_int)]
    L.espeak_TextToPhonemesWithTerminator.restype = ctypes.c_char_p
    if L.espeak_Initialize(2, 0, dati.encode(), 0x8000) <= 0: sys.exit("espeak non parte")
    if L.espeak_SetVoiceByName(b"it") != 0: sys.exit("manca la voce it")
    testi = [r.strip() for r in open(corpus, encoding="utf-8") if r.strip()]
    rif = json.load(open(uscita, encoding="utf-8")) if os.path.exists(uscita) else {"casi": [{"testo": t} for t in testi]}
    if [c["testo"] for c in rif["casi"]] != testi: sys.exit("il corpus non è quello di " + uscita)
    for c in rif["casi"]: c[nome] = frasi_di(L, c["testo"])
    with open(uscita, "w", encoding="utf-8") as f: json.dump(rif, f, ensure_ascii=False, indent=0)

if __name__ == "__main__":
    main(*sys.argv[1:6])
