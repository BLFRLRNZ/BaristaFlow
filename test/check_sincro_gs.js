// Prova la sincronizzazione nello script del bar (apps-script/fatture-dalla-posta.gs) fuori da Google, con un Drive in
// memoria: registro delle modifiche a pezzi, le proprie modifiche che non tornano, risposte a blocchi, l'ultima modifica
// che vince, archivio.json rifatto di notte con la copia del giorno nel formato del backup, copie vecchie e registro
// vecchio nel cestino, dispositivo fermo da troppo, file spariti dal Drive (si riparte con un'epoca nuova), Drive pieno.
const fs = require('fs'), path = require('path');
const {crea, driveFinto} = require('./gs_sandbox');

const SRC = fs.readFileSync(path.join(__dirname, '..', 'apps-script', 'fatture-dalla-posta.gs'), 'utf8');
const KEY = 'Ab3dEf6hIj9kLm2nOp5qRs8t';
let fails = 0;
const check = (ok, msg) => { console.log((ok ? 'OK   ' : 'FAIL ') + msg); if (!ok) fails++; };

const day = 864e5;
let NOW = Date.UTC(2026, 10, 24, 9, 0);   // 10:00 in Italia
const props = new Map(), triggers = [], drive = driveFinto();
const s = crea(SRC.replace('__CHIAVE__', KEY), {now: () => NOW, props, triggers, drive});
const post = body => JSON.parse(s.doPost({parameter: {}, postData: {contents: JSON.stringify({...body, k: KEY})}}).t);
const indice = () => s.leggi('sincro');
const A = 'telefono-aaaa', B = 'computer-bbbb';
const T = k => Date.UTC(2026, 10, 24, 8, 0) + k * 1000;   // le ore delle modifiche: quella mattina, k secondi dopo le 9
const giro = (disp, da, epoca, cambi = []) => post({op: 'sincro', disp, nome: disp.split('-')[0], da, epoca, cambi});
const tutto = (disp, da, epoca) => {   // riceve a blocchi finché ce n'è
  let r, voci = [], n = 0;
  do { r = giro(disp, da, epoca); voci.push(...r.voci); da = r.fino; n++; } while (r.altro && n < 100);
  return {voci, da, n, r};
};
const notte = (y, m, d) => { NOW = Date.UTC(y, m, d, 2, 30); s.controllo(); };   // 03:30 in Italia
const json = f => JSON.parse(f.testo);

/* ---------- il primo dispositivo ---------- */
let st = post({op: 'sincro-stato'});
check(st.ok && st.seq === 0 && st.epoca === '' && st.versione === 4, 'all’inizio lo script non ha dati, e dice la versione 4');
let r = giro(A, 0, '', [['fornitori', 'f1', {nome: 'Molino del Borgo'}, T(10)], ['articoli', 'a1', {nome: 'Farina'}, T(10)], ['articoli', 'a2', {nome: 'Burro'}, T(10)]]);
const E = r.epoca;
check(r.ok && r.seq === 3 && r.presi === 3 && r.voci.length === 0 && r.fino === 3 && !r.altro && /^[0-9a-f]{12}$/.test(E) && !r.nuovaEpoca, 'il primo dispositivo manda tre modifiche: numerate 1-3, nessuna da ricevere');
check(triggers.some(t => t.fn === 'controllo' && t.m === 15), 'alla prima modifica si installa il controllo ogni 15 minuti (serve alla copia di notte)');
check(drive.trova('modifiche-1.json', 'Sincronizzazione').length === 1 && [...drive.cartelle.values()].some(c => c.nome === 'Barista Flow'), 'nel Drive: Barista Flow → Sincronizzazione → modifiche-1.json');
check(r.dispositivi[A].nome === 'telefono' && r.dispositivi[A].visto === NOW, 'il dispositivo resta segnato, con il nome e quando si è visto');

/* ---------- il secondo dispositivo ---------- */
r = giro(B, 0, '');
check(r.voci.length === 3 && r.voci.map(v => v[0]).join() === '1,2,3' && r.voci[0][5] === A && r.voci[0][1] === 'fornitori' && r.fino === 3 && r.epoca === E, 'il secondo dispositivo riceve le tre modifiche, con chi le ha fatte');
r = giro(B, 3, E, [['articoli', 'a1', {nome: 'Farina 00'}, T(20)], ['articoli', 'a2', null, T(20)]]);
check(r.voci.length === 0 && r.fino === 5 && r.seq === 5, 'le proprie modifiche non tornano indietro');
r = giro(A, 3, E);
check(r.voci.length === 2 && r.voci[0][3].nome === 'Farina 00' && r.voci[1][3] === null && r.fino === 5, 'il primo riceve la modifica e la cancellazione dell’altro');
r = giro(A, 5, E);
check(r.voci.length === 0 && r.fino === 5 && !r.altro, 'senza novità: niente da ricevere');

/* ---------- modifiche non valide ---------- */
check(giro('x', 0, E).errore === 'dispositivo non valido' && post({op: 'sincro', da: 0}).ok === false, 'senza un dispositivo valido non si sincronizza');
r = giro(A, 5, E, [['Fornitori', 'x', {}, 1], ['articoli', '', {}, 1], ['articoli', 'a3', [1], 1], ['articoli', 'a4', 'testo', 1], ['articoli', 'a5', {}, '1'], ['articoli', 'a6', {nome: 'Zucchero'}, T(30)], 'niente']);
check(r.presi === 1 && r.seq === 6, 'le modifiche fatte male si scartano, le buone passano');

/* ---------- registro a pezzi, risposte a blocchi ---------- */
s.SINC.pezzo = 700; s.SINC.risposta = 800;
r = giro(A, 6, E, Array.from({length: 20}, (_, i) => ['movimenti', 'm' + i, {q: i, nota: 'x'.repeat(30)}, T(40 + i)]));
const px = indice().pezzi;
check(r.seq === 26 && px.length >= 4 && px.every((p, i) => !i || p.da === px[i - 1].a + 1) && px[px.length - 1].a === 26 && px.every(p => p.byte <= 760), `il registro si spezza in ${px.length} pezzi contigui, nessuno oltre misura`);
let t = tutto(B, 5, E);
check(t.n > 1 && t.voci.length === 21 && t.voci.every((v, i) => !i || v[0] > t.voci[i - 1][0]) && t.da === 26 && t.voci[0][1] === 'articoli', `il secondo li riceve a blocchi (${t.n} giri), in ordine, fino all’ultimo`);
const dalTerzo = tutto(B, 13, E);
check(dalTerzo.voci[0][0] === 14 && dalTerzo.da === 26, 'da un punto qualsiasi del registro si riparte dal successivo');

/* ---------- l'ultima modifica vince, anche se arriva prima ---------- */
giro(A, 26, E, [['fornitori', 'f2', {nome: 'Dal telefono'}, T(50)], ['fornitori', 'f1', {nome: 'Modifica vecchia'}, T(5)]]);
giro(B, 28, E, [['fornitori', 'f2', {nome: 'Dal computer'}, T(50)], ['ricette', 'r1', {nome: 'Crema'}, T(60)]]);
giro(A, 28, E, [['ricette', 'r1', {nome: 'Crema pasticcera'}, T(55)]]);

/* ---------- di notte: archivio.json, la copia del giorno ---------- */
NOW = Date.UTC(2026, 10, 25, 1, 30); s.controllo();   // 02:30: ancora presto
check(!indice().archivio && !drive.trova(/^Barista Flow /).length, 'prima delle 3 la copia non parte');
notte(2026, 10, 25);
let x = indice();
const arch = json(drive.file.get(x.archivio));
const v = (c, id) => arch.voci.find(e => e[0] === c && e[1] === id);
check(x.base === 31 && arch.base === 31 && x.copia === '2026-11-25', 'alle 3:30 si rifà archivio.json fino all’ultima modifica');
check(v('articoli', 'a1')[2].nome === 'Farina 00' && v('articoli', 'a2')[2] === null && v('fornitori', 'f1')[2].nome === 'Molino del Borgo', 'vince la modifica più recente; la cancellazione resta segnata; una modifica vecchia arrivata dopo non conta');
check(v('fornitori', 'f2')[2].nome === 'Dal telefono' && v('ricette', 'r1')[2].nome === 'Crema', 'a parità di ora vince il dispositivo con il nome dopo; altrimenti la più recente, anche se arrivata prima');
const copia = drive.trova('Barista Flow 2026-11-25.json', 'Copie');
const cj = copia.length && json(copia[0]);
check(copia.length === 1 && cj.app === 'barista-flow' && cj.versione === 1 && Array.isArray(cj.dati.articoli), 'nel Drive: Barista Flow → Copie → «Barista Flow 2026-11-25.json», nel formato del backup dell’app');
check(cj.dati.articoli.map(a => a.id).sort().join() === 'a1,a6' && cj.dati.articoli.find(a => a.id === 'a1').nome === 'Farina 00' && cj.dati.movimenti.length === 20 && !cj.dati.articoli.some(a => a.id === 'a2'), 'nella copia gli elementi con il loro id, senza i cancellati');
notte(2026, 10, 25);
check(drive.trova(/^Barista Flow /, 'Copie').length === 1 && indice().base === 31, 'la stessa notte non si rifà');
st = post({op: 'sincro-stato'});
check(st.n === 25 && st.base === 31 && st.copia === '2026-11-25' && /^https:\/\/drive\.google\.com\/drive\/folders\//.test(st.cartella) && Object.keys(st.dispositivi).length === 2, 'lo stato: elementi, ultima copia, link alla cartella, dispositivi');

/* ---------- tutti i dati a pagine (dispositivo nuovo) ---------- */
s.SINC.pagina = 7;
let p0 = post({op: 'istantanea', pagina: 0}), tutte = [...p0.voci];
for (let i = 1; i < p0.pagine; i++) tutte.push(...post({op: 'istantanea', pagina: i}).voci);
check(p0.base === 31 && p0.pagine === Math.ceil(arch.voci.length / 7) && tutte.length === arch.voci.length && new Set(tutte.map(e => e[0] + '/' + e[1])).size === tutte.length, `tutti i dati in ${p0.pagine} pagine, ciascuno una volta`);
r = giro('tablet-cccc', 31, E);
check(r.voci.length === 0 && r.fino === 31, 'dopo le pagine, il registro riparte da lì');

/* ---------- un mese dopo: registro vecchio nel cestino, dispositivo fermo da troppo ---------- */
NOW = Date.UTC(2026, 11, 27, 9, 0);
giro(A, 31, E, [['articoli', 'a7', {nome: 'Latte'}, NOW]]);
notte(2026, 11, 28);
x = indice();
check(x.pezzi.length === 1 && x.pezzi[0].a === 32 && x.base === 32 && px.every(p => drive.file.get(p.id).trashed), 'i pezzi del registro più vecchi di 30 giorni, già in archivio.json, vanno nel cestino');
r = giro(B, 26, E);
check(r.daCapo === true && r.voci.length === 0 && r.fino === 26, 'un dispositivo fermo da prima del registro rimasto riceve l’avviso di riprendere tutti i dati');
r = giro(B, 31, E);
check(!r.daCapo && r.voci.length === 1 && r.voci[0][2] === 'a7' && r.fino === 32, 'uno fermo da dopo riprende dal registro');

/* ---------- copie: 30 giorni, poi una al mese per un anno ---------- */
const g0 = Date.UTC(2026, 11, 29);
for (let i = 0; i < 75; i++) { const d = new Date(g0 + i * day); giro(A, indice().seq, E, [['movimenti', 'n' + i, {q: i}, +d]]); notte(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()); }
const copie = drive.trova(/^Barista Flow \d/, 'Copie').map(f => f.nome.slice(13, 23)).sort();
const ultimo = copie[copie.length - 1];
check(ultimo === '2027-03-13' && copie.filter(d => d > '2027-02-11').length === 30, `restano le copie degli ultimi 30 giorni (fino al ${ultimo})`);
check(['2026-11-25', '2026-12-28', '2027-01-01', '2027-02-01'].every(d => copie.includes(d)) && !copie.includes('2026-12-29') && !copie.includes('2027-01-15'), 'e la prima di ogni mese: ' + copie.filter(d => d <= '2027-02-11').join(', '));

/* ---------- i cancellati restano segnati per più di un anno ---------- */
const arch2 = json(drive.file.get(indice().archivio));
check(arch2.voci.some(e => e[1] === 'a2' && e[2] === null) && arch2.voci.some(e => e[1] === 'a1'), 'dopo tre mesi il segno della cancellazione c’è ancora (per un dispositivo fermo a lungo)');

/* ---------- copia adesso ---------- */
NOW = Date.UTC(2027, 2, 13, 15, 0);
giro(A, indice().seq, E, [['fornitori', 'f9', {nome: 'Ultimo arrivato'}, NOW]]);
st = post({op: 'copia-ora'});
const oggi = drive.trova('Barista Flow 2027-03-13.json', 'Copie');
check(st.ok && st.copia === '2027-03-13' && oggi.length === 1 && json(oggi[0]).dati.fornitori.some(f => f.id === 'f9'), '«Fai una copia adesso» rifà la copia di oggi con le ultime modifiche');

NOW = Date.UTC(2028, 0, 5, 15, 0);   // più di 400 giorni dopo la cancellazione
post({op: 'copia-ora'});
check(!json(drive.file.get(indice().archivio)).voci.some(e => e[1] === 'a2'), 'dopo più di un anno il segno esce da archivio.json');

/* ---------- file spariti dal Drive: si riparte con un'epoca nuova ---------- */
giro(A, indice().seq, E, [['articoli', 'a7b', {nome: 'Panna'}, NOW]]);   // un pezzo di registro nuovo, dopo un anno di quiete
x = indice();
for (const p of x.pezzi) drive.file.delete(p.id);
drive.file.get(x.archivio).trashed = true;
r = giro(A, x.seq, E, [['articoli', 'a8', {nome: 'Uova'}, NOW]]);
check(r.ok && r.epoca !== E && r.nuovaEpoca === true && r.seq === 1 && r.presi === 1, 'il registro non c’è più: epoca nuova, la modifica entra nel registro nuovo');
const E2 = r.epoca;
r = giro(B, 99, E);
check(r.nuovaEpoca === true && r.voci.length === 1 && r.voci[0][2] === 'a8' && r.fino === 1, 'l’altro dispositivo lo scopre alla prima sincronizzazione e riparte da capo');
st = post({op: 'sincro-stato'});
check(st.epoca === E2 && st.copia === '2028-01-05' && drive.trova(/^Barista Flow \d/, 'Copie').map(f => f.nome.slice(13, 23)).sort().join() === '2027-01-01,2027-02-01,2027-03-01,2028-01-05', 'le copie già fatte restano (dopo un anno, una al mese)');

/* ---------- Drive pieno ---------- */
drive.limite = drive.usato() + 50;
r = giro(A, 1, E2, Array.from({length: 30}, (_, i) => ['movimenti', 'p' + i, {q: i, nota: 'y'.repeat(40)}, NOW + i]));
check(r.ok === false && /Spazio/.test(r.errore) && indice().seq === 1, 'Drive pieno: la richiesta fallisce con il motivo e il registro non avanza');
drive.limite = Infinity;
r = giro(A, 1, E2, [['movimenti', 'p0', {q: 0}, NOW]]);
check(r.ok && r.seq >= 2, 'liberato lo spazio, riparte');

console.log(`\n${fails} controlli falliti`);
process.exit(fails ? 1 : 0);
