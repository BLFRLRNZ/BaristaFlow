// L'aggiornamento a distanza dello script del bar (apps-script/fatture-dalla-posta.gs), fuori da Google: lo script
// installato (questa versione) scarica da GitHub una versione più nuova, la controlla, la tiene nel Drive e da lì in
// poi la esegue al posto suo, con la stessa chiave. Prova anche: le stesse risposte e i controlli ogni 15 minuti dalla
// nuova, la cache che scade, il file tolto o cambiato nel Drive (risponde di nuovo l'installata), le versioni più
// vecchie, con permessi nuovi (a mano), che non partono o che si rompono (non si reinstallano), la rete che non va.
const fs = require('fs'), path = require('path');
const {crea, driveFinto} = require('./gs_sandbox');

const SRC = fs.readFileSync(path.join(__dirname, '..', 'apps-script', 'fatture-dalla-posta.gs'), 'utf8');
const KEY = 'Ab3dEf6hIj9kLm2nOp5qRs8t';
let fails = 0;
const check = (ok, msg) => { console.log((ok ? 'OK   ' : 'FAIL ') + msg); if (!ok) fails++; };

const V = +SRC.match(/^var VERSIONE = (\d+);/m)[1];
const RAW = 'https://raw.githubusercontent.com/BLFRLRNZ/BaristaFlow/main/apps-script/fatture-dalla-posta.gs';
const PAGES = 'https://blfrlrnz.github.io/BaristaFlow/apps-script/fatture-dalla-posta.gs';
check(SRC.includes(`'${RAW}'`) && SRC.includes(`'${PAGES}'`) && /^var BASE = 1;$/m.test(SRC), `lo script si aggiorna da GitHub (repository e sito di Barista Flow), BASE 1, versione ${V}`);

// le versioni «pubblicate» da provare: la prossima con un'operazione nuova e il controllo segnato
const pubblicata = (v, extra = {}) => {
  let s = SRC.replace(/^var VERSIONE = \d+;/m, `var VERSIONE = ${v};`);
  s = s.replace("    else if (p.op === 'aggiorna')", `    else if (p.op === 'ciao') out = {ok: true, ciao: 'sono la ' + VERSIONE, chiave: CHIAVE.slice(0, 4), installata: installata().versione};\n    else if (p.op === 'aggiorna')`);
  s = s.replace('function controllo() {\n', `function controllo() {\n  scrivi('controllo-da', VERSIONE);\n`);
  if (extra.base) s = s.replace(/^var BASE = \d+;/m, `var BASE = ${extra.base};`);
  if (extra.rotta) s += '\n' + extra.rotta;
  return s;
};

let NOW = Date.UTC(2026, 11, 2, 9, 0);
const props = new Map(), triggers = [], drive = driveFinto();
const s = crea(SRC.replace('__CHIAVE__', KEY), {now: () => NOW, props, triggers, drive});
// ogni richiesta è un'esecuzione nuova, come su Google: le variabili dello script ripartono (qui il contesto resta)
const nuovaEsecuzione = () => { s.NUOVA = undefined; };
const post = body => { nuovaEsecuzione(); return JSON.parse(s.doPost({parameter: {}, postData: {contents: JSON.stringify({...body, k: KEY})}}).t); };
const get = q => { nuovaEsecuzione(); return JSON.parse(s.doGet({parameter: {k: KEY, ...q}}).t); };
const serve = (testo, code = 200) => { s.servi = {[RAW]: {testo, code}, [PAGES]: {testo, code}}; };
const agg = () => s.leggi('aggiornamento');
const nelDrive = () => [...drive.file.values()].filter(f => /^Script del bar/.test(f.nome));

// 0. niente di nuovo
serve(SRC);
let r = post({op: 'aggiorna'});
check(r.ok && r.gia === true && r.versione === V && !agg() && nelDrive().length === 0, `pubblicata la stessa versione: niente da fare (${JSON.stringify(r)})`);
check(post({op: 'ciao'}).errore === undefined && post({op: 'sincro-stato'}).versione === V, 'risponde l’installata');

// 1. la versione nuova: scaricata, controllata, nel Drive, e da lì risponde lei
serve(pubblicata(V + 1));
const n0 = s.serviti || 0;
r = post({op: 'aggiorna'});
check(r.ok && r.nuova === V + 1 && r.prima === V && r.installata === V && r.versione === V, `aggiorna: dalla ${V} alla ${V + 1} (${JSON.stringify(r)})`);
const a = agg(), f = nelDrive();
check(a && a.v === V + 1 && f.length === 1 && f[0].id === a.file && /versione \d+ \(non cancellare\)/.test(f[0].nome) && (drive.cartelle.get(f[0].padre) || {}).nome === 'Barista Flow' && /^[0-9a-f]{64}$/.test(a.sha),
      `la versione nuova nel Drive, cartella «Barista Flow», con la sua impronta (${f.map(x => x.nome)})`);
check(f[0].testo.includes(`var CHIAVE = ${JSON.stringify(KEY)};`) && !f[0].testo.includes("'__CHIAVE__'"), 'con la chiave del bar al posto del segnaposto');
check((s.serviti || 0) - n0 === 1, 'scaricata una volta sola (dal repository; il sito serve se il repository non risponde)');
r = post({op: 'ciao'});
check(r.ok && r.ciao === `sono la ${V + 1}` && r.chiave === KEY.slice(0, 4) && r.installata === V && r.versione === V + 1, `adesso risponde la ${V + 1}, con la stessa chiave (${JSON.stringify(r)})`);
check(get({op: 'vapid'}).versione === V + 1 && post({op: 'sincro-stato'}).versione === V + 1, 'anche nelle richieste GET e nelle altre');
nuovaEsecuzione();
r = JSON.parse(s.doPost({parameter: {}, postData: {contents: JSON.stringify({op: 'ciao', k: 'sbagliata-sbagliata-sbagliata'})}}).t);
check(r.errore === 'chiave' && r.versione === V + 1, 'con la chiave sbagliata: no, anche dalla nuova');
nuovaEsecuzione(); s.controllo();
check(s.leggi('controllo-da') === V + 1, 'il controllo ogni 15 minuti lo fa la nuova');
check(s.VERSIONE === V && typeof s.nuova === 'function', 'le variabili dell’installata restano sue: la nuova gira in una funzione a parte');
r = post({op: 'aggiorna'});
check(r.ok && r.gia === true && r.versione === V + 1 && agg().file === a.file, 'riaggiornare con la stessa pubblicata: niente');

// 2. la cache scade: si rilegge dal Drive; il file cambiato o tolto: risponde l'installata, e si può riscaricare
s.cache.clear();
check(post({op: 'ciao'}).versione === V + 1 && s.cache.size >= 1, 'cache scaduta: la nuova si rilegge dal Drive (e torna in cache)');
s.cache.clear(); drive.file.get(a.file).testo += '\n// cambiato a mano';
r = post({op: 'ciao'});
check(r.versione === V && r.ciao === undefined, `il file cambiato non torna con l’impronta: risponde l’installata (${r.versione})`);
drive.file.get(a.file).trashed = true; s.cache.clear();
check(post({op: 'sincro-stato'}).versione === V, 'il file nel cestino: risponde l’installata');
r = post({op: 'aggiorna'});
check(r.ok && r.nuova === V + 1 && agg().file !== a.file && post({op: 'ciao'}).versione === V + 1, 'riaggiornando torna la nuova, con un file nuovo');
check(nelDrive().filter(x => !x.trashed).length === 1, 'nel Drive resta un file solo');

// 3. quello che non si installa
const prima = agg().file;
serve(pubblicata(V - 1).replace(/^var VERSIONE = \d+;/m, `var VERSIONE = ${V};`));
check(post({op: 'aggiorna'}).gia === true, 'una versione non più nuova di quella che risponde: niente');
serve(pubblicata(V + 2, {base: 2}));
r = post({op: 'aggiorna'});
check(r.ok === false && r.errore === 'aggiornamento' && r.motivo === 'a mano' && r.nuova === V + 2 && agg().file === prima, `permessi nuovi (BASE 2): va copiata a mano, resta la ${V + 1} (${r.motivo})`);
serve(pubblicata(V + 2).replace('function rispondi(p) {', 'function rispondi(p) { ((('));
r = post({op: 'aggiorna'});
check(r.motivo === 'non parte' && /Unexpected|token|missing/i.test(r.dettagli) && agg().file === prima, `codice che non si compila: non si installa (${r.dettagli})`);
serve(pubblicata(V + 2, {rotta: 'var ROTTA = nonEsiste.proprio;'}));
r = post({op: 'aggiorna'});
check(r.motivo === 'non parte' && /nonEsiste/.test(r.dettagli) && agg().file === prima, 'codice che si rompe partendo: non si installa');
serve('<!DOCTYPE html><title>404</title>');
check(post({op: 'aggiorna'}).motivo === 'non è lo script', 'una pagina che non è lo script: no');
serve('', 404);
r = post({op: 'aggiorna'});
check(r.motivo === 'scaricare' && /404/.test(r.dettagli), `GitHub non lo dà: «scaricare» (${r.dettagli})`);
s.servi = {[RAW]: {errore: 'Address unavailable'}, [PAGES]: {testo: pubblicata(V + 2)}};
r = post({op: 'aggiorna'});
check(r.ok && r.nuova === V + 2 && post({op: 'ciao'}).versione === V + 2, 'il repository non risponde: si scarica dal sito');

// 4. una versione che si rompe rispondendo: si torna all'installata e quella non si reinstalla
serve(pubblicata(V + 3).replace('function doPost(e) {\n', 'function doPost(e) {\n  if (JSON.parse((e && e.postData && e.postData.contents) || "{}").op === "ciao") throw new Error("rotta apposta");\n'));
check(post({op: 'aggiorna'}).nuova === V + 3, `installata la ${V + 3}`);
const rompe = () => { try { post({op: 'ciao'}); return false; } catch (err) { return /rotta apposta/.test(err.message); } };
check(rompe() && rompe() && !agg().rotto, 'si rompe rispondendo: l’errore arriva come prima, e una o due volte può essere Google');
check(rompe() && agg().rotto === 'rotta apposta', `la terza in dieci minuti: la ${V + 3} è segnata rotta`);
r = post({op: 'ciao'});
check(r.versione === V && r.ciao === undefined, `da lì risponde l’installata (${r.versione})`);
check(post({op: 'sincro-stato'}).versione === V, 'e resta l’installata');
r = post({op: 'aggiorna'});
check(r.ok === false && r.motivo === 'rotta' && r.nuova === V + 3, 'la stessa versione rotta non si reinstalla');
serve(pubblicata(V + 4));
check(post({op: 'aggiorna'}).nuova === V + 4 && post({op: 'ciao'}).versione === V + 4, 'la versione dopo, aggiustata, sì');

// 5. copiata a mano una versione più nuova di quella scaricata: risponde la copiata
const s2 = crea(pubblicata(V + 9).replace('__CHIAVE__', KEY), {now: () => NOW, props, triggers, drive});
r = JSON.parse(s2.doPost({parameter: {}, postData: {contents: JSON.stringify({op: 'ciao', k: KEY})}}).t);
check(r.versione === V + 9 && r.installata === V + 9, 'copiata a mano una versione più nuova: risponde lei, la scaricata non serve più');

console.log(`\n${fails} controlli falliti`);
process.exit(fails ? 1 : 0);
