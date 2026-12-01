# espeak-ng in WebAssembly

Questi file trasformano il testo in fonemi per le voci neurali dell'assistente (`src/neurale.js`). Sono
[espeak-ng](https://github.com/espeak-ng/espeak-ng) compilato in WebAssembly con Emscripten, con dentro solo i dati che
servono all'italiano. Ogni voce di Piper va letta con i fonemi della versione di espeak con cui è stata addestrata:

| File | Sorgente | Voci |
|---|---|---|
| `espeak-it-724808c.js`, `.wasm` | espeak-ng, commit [724808c5a83f9ef95fdd0db886ba7ba537ff224a](https://github.com/espeak-ng/espeak-ng/tree/724808c5a83f9ef95fdd0db886ba7ba537ff224a) (3 aprile 2026), quello di Piper 1.5 e successivi | addestrate con Piper 1.5 o dopo (`piper_version` 1.5 o più): Serena, Paola nuova |
| `espeak-it-8593723.js`, `.wasm` | rhasspy/espeak-ng, commit [8593723f10cfd9befd50de447f14bf0a9d2a14a4](https://github.com/rhasspy/espeak-ng/tree/8593723f10cfd9befd50de447f14bf0a9d2a14a4) (27 novembre 2023); per l'italiano dà gli stessi fonemi di 0f65aa3, quello di piper-phonemize | quelle di prima: Paola 1.0, Aurora, Leonardo, Giorgio, Riccardo |

Dentro ogni modulo ci sono il ponte `tools/espeak-wasm/ponte.c`, la libreria senza la parte audio (niente MBROLA, Klatt,
speech-player, sonic, pcaudio, thread) e i dati: `phontab`, `phonindex`, `phondata`, `intonations`, `it_dict`,
`lang/roa/it`, più i dizionari `en`, `fr`, `es`, `de` e `ru` per le parole che il dizionario italiano legge in un'altra
lingua (chat, iPad…).

**Rifarli**: `tools/espeak-wasm/costruisci.sh SORGENTE NOME vendor/espeak`, con il sorgente al commit della tabella (le
istruzioni sono in cima allo script; questi sono fatti con Emscripten 3.1.50). `tools/espeak-wasm/riferimento.py` rifà
`test/espeak-riferimento.json` da espeak compilato sul computer; `test/test_espeak.py` controlla che i moduli diano gli
stessi fonemi, frase per frase.

**Licenza**: espeak-ng e ucd-tools (che c'è dentro) sono software libero sotto la GNU General Public License, versione 3
o successiva (`COPYING`), © i loro autori; le tabelle Unicode di ucd-tools hanno la licenza Unicode (`COPYING.UCD`).
Il sorgente corrispondente di questi file è quello dei due commit qui sopra più la cartella `tools/espeak-wasm`, sotto
la stessa licenza.
