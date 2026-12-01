#!/usr/bin/env bash
# Costruisce espeak-ng in WebAssembly per le voci neurali di Barista Flow, con dentro solo i dati dell'italiano.
#
#   costruisci.sh SORGENTE NOME USCITA
#
# SORGENTE  una copia di espeak-ng al commit voluto, per esempio
#             git clone https://github.com/espeak-ng/espeak-ng && git -C espeak-ng checkout 724808c5a83f9ef95fdd0db886ba7ba537ff224a
#             (voci addestrate con Piper 1.5 o successivo)
#             git clone https://github.com/rhasspy/espeak-ng && git -C espeak-ng checkout 8593723f10cfd9befd50de447f14bf0a9d2a14a4
#             (voci di prima: per l'italiano dà gli stessi fonemi di 0f65aa3, quello di piper-phonemize)
# NOME      il nome dei file e della funzione che crea il modulo: espeak-it-NOME.js / .wasm, creaEspeakNOME
# USCITA    dove scriverli (in Barista Flow: vendor/espeak)
#
# Servono cmake, un compilatore C (per compilare i dati di espeak sul computer) ed Emscripten (emcc ed emcmake nel PATH;
# i file in vendor/espeak sono fatti con Emscripten 3.1.50). NATIVO=cartella usa una compilazione già fatta per i dati.
set -euo pipefail
SRC=$(realpath "$1"); NOME=$2; OUT=$(realpath -m "$3"); QUI=$(dirname "$(realpath "$0")")
LAVORO=${LAVORO:-$(mktemp -d)}
J=$(nproc)
OPZIONI=(-DCMAKE_BUILD_TYPE=Release -DENABLE_TESTS=OFF -DUSE_ASYNC=OFF -DUSE_MBROLA=OFF -DUSE_LIBSONIC=OFF -DUSE_LIBPCAUDIO=OFF
         -DUSE_KLATT=OFF -DUSE_SPEECHPLAYER=OFF -DEXTRA_cmn=OFF -DEXTRA_ru=OFF -DEXTRA_yue=OFF)

# 1. i dati (fonemi, intonazioni, dizionario italiano): li compila espeak-ng stesso, sul computer. Il dizionario italiano
#    legge alcune parole in un'altra lingua (chat e iPad in inglese, e qualcuna in francese, spagnolo, tedesco, russo):
#    servono anche quei dizionari, altrimenti espeak le compita
NATIVO=${NATIVO:-$LAVORO/nativo}
if [ ! -f "$NATIVO/espeak-ng-data/it_dict" ]; then
  cmake -S "$SRC" -B "$NATIVO" "${OPZIONI[@]}" -DCMAKE_C_FLAGS="-D_FILE_OFFSET_BITS=64 -DN_PATH_HOME=4096"
  cmake --build "$NATIVO" -j"$J"
fi
DATI="$LAVORO/dati/espeak-ng-data"
rm -rf "$LAVORO/dati"; mkdir -p "$DATI/lang/roa"
cp "$NATIVO/espeak-ng-data/"{phontab,phonindex,phondata,intonations,it_dict,en_dict,fr_dict,es_dict,de_dict,ru_dict} "$DATI/"
cp "$SRC/espeak-ng-data/lang/roa/it" "$DATI/lang/roa/"

# 2. la libreria in WebAssembly: solo quello che serve per i fonemi. La libc di Emscripten (musl) dichiara iswalnum & co.
#    anche in <wchar.h>: si legge per primo, prima delle macro di espeak (src/include/compat/wctype.h), come con glibc
rm -rf "$LAVORO/wasm"; mkdir -p "$LAVORO/incl"
printf '#include <wchar.h>\n' > "$LAVORO/incl/prima.h"
emcmake cmake -S "$SRC" -B "$LAVORO/wasm" "${OPZIONI[@]}" -DBUILD_SHARED_LIBS=OFF -DCOMPILE_INTONATIONS=OFF \
  -DESPEAK_COMPAT=OFF -DCMAKE_C_FLAGS="-DN_PATH_HOME=4096 -include $LAVORO/incl/prima.h"
cmake --build "$LAVORO/wasm" -j"$J" --target espeak-ng
LIB=$(find "$LAVORO/wasm" -name libespeak-ng.a | head -1); UCD=$(find "$LAVORO/wasm" -name libucd.a | head -1)

# 3. il modulo: il ponte, la libreria e i dati dentro il .wasm; si crea con creaEspeakNOME({wasmBinary})
mkdir -p "$OUT"
emcc -O2 "$QUI/ponte.c" -I"$SRC/src/include" "$LIB" "$UCD" -o "$OUT/espeak-it-$NOME.js" --no-entry \
  -sMODULARIZE=1 -sEXPORT_NAME="creaEspeak$NOME" -sENVIRONMENT=web -sALLOW_MEMORY_GROWTH=1 -sSTACK_SIZE=1048576 \
  -sEXPORTED_FUNCTIONS=_bf_avvia,_bf_voce,_bf_fonemi,_malloc,_free -sEXPORTED_RUNTIME_METHODS=stringToNewUTF8,UTF8ToString \
  --embed-file "$DATI@/espeak-ng-data"
ls -l "$OUT/espeak-it-$NOME".*
