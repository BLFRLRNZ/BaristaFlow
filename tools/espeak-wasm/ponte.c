/* Barista Flow: il ponte fra JavaScript ed espeak-ng, compilato in WebAssembly insieme a espeak-ng (GPL-3.0-or-later).
   Fa quello che fa Piper 1.5 in src/piper/espeakbridge.c: per ogni proposizione del testo i fonemi IPA e il terminatore
   (la punteggiatura che la chiude e se finisce la frase). Il resto (parentesi delle lingue, punteggiatura, NFD, id)
   lo fa src/neurale.js, come phonemize_espeak.py. */
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <emscripten/emscripten.h>
#include <espeak-ng/speak_lib.h>

static char *buf = NULL;
static size_t cap = 0, len = 0;

static int aggiungi(const char *s, size_t n) {
  if (len + n + 1 > cap) {
    size_t nuova = cap ? cap : 4096;
    while (nuova < len + n + 1) nuova *= 2;
    char *b = realloc(buf, nuova);
    if (!b) return -1;
    buf = b;
    cap = nuova;
  }
  memcpy(buf + len, s, n);
  len += n;
  buf[len] = 0;
  return 0;
}

/* una volta sola: i dati di espeak (una cartella espeak-ng-data). Restituisce la frequenza (>0) o un errore (<=0) */
EMSCRIPTEN_KEEPALIVE int bf_avvia(const char *dati) {
  return espeak_Initialize(AUDIO_OUTPUT_SYNCHRONOUS, 0, dati, espeakINITIALIZE_DONT_EXIT);
}

/* la lingua, per esempio "it": 0 se va bene */
EMSCRIPTEN_KEEPALIVE int bf_voce(const char *nome) {
  return espeak_SetVoiceByName(nome) == EE_OK ? 0 : -1;
}

/* i fonemi del testo (UTF-8): per ogni proposizione «fonemi \x1f terminatore \x1e», con il terminatore in decimale
   com'è (Piper ne guarda i bit 0x000FFFFF). NULL se manca la memoria. Il risultato vale fino alla chiamata dopo. */
EMSCRIPTEN_KEEPALIVE const char *bf_fonemi(const char *testo) {
  const void *p = testo;
  char num[24];
  len = 0;
  if (aggiungi("", 0)) return NULL;
  while (p != NULL) {
    int terminatore = 0;
    const char *f = espeak_TextToPhonemesWithTerminator(&p, espeakCHARS_AUTO, espeakPHONEMES_IPA, &terminatore);
    if (f && aggiungi(f, strlen(f))) return NULL;
    int n = snprintf(num, sizeof num, "\x1f%d\x1e", terminatore);
    if (aggiungi(num, (size_t)n)) return NULL;
  }
  return buf;
}
