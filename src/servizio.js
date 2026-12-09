/* ---------- abbonamento: il Barista Flow del bar chiede al ponte come sta il suo abbonamento ----------
   Con l'indirizzo del servizio e il codice del bar (gli stessi della lettura con Claude) l'app chiede al ponte, all'avvio,
   ogni dieci minuti in cui resta aperta e quando torna in primo piano (se l'ultima domanda ha più di due minuti: un avviso
   appena pubblicato si vede riaprendo l'app), lo stato dell'abbonamento, cosa sa fare il ponte (l'assistente, Claude sulle
   fatture: un ponte appena aggiornato si vede subito) e gli avvisi di chi gestisce il servizio. L'ultima risposta
   resta in questo browser: senza rete vale quella, e scollegare la lettura non la cancella. Prima della scadenza c'è un
   promemoria in Oggi; limitato si fermano la lettura con Claude e le fatture dalla posta; sospeso l'app va in sola
   lettura, con i dati sempre visibili ed esportabili. Gli avvisi delle scadenze dei prodotti non si fermano mai. */
const SERV = {busy: false, last: 0, timer: 0};
/* L'attivazione: finita la prova con i dati di esempio, Barista Flow chiede l'indirizzo del servizio e il codice del bar
   (Impostazioni → Servizio e collegamenti → Attivazione del servizio, o direttamente registrando il bar). Senza, l'app
   resta in sola lettura come da sospesa: si vede tutto e si esporta, non si registra niente di nuovo. Vale solo dove il
   ponte si raggiunge (l'app pubblicata sul sito): su claude.ai no. */
const attivato = () => { const c = claudeCfg(); return !!(c && c.url && c.codice); };
const daAttivare = () => claudeOk() && !attivato() && allLoaded() && !countSample() && (registered() || ownCount() > 0);
const servCache = () => { try { const x = JSON.parse(lsGet('bf-servizio') || 'null'); return x && typeof x === 'object' && x.servizio ? x : null; } catch { return null; } };
const servStato = () => (S.mode === 'local' && servCache()?.servizio.stato) || 'attivo';
const servLimitato = () => servStato() !== 'attivo';   // limitato o sospeso
const appVersione = () => document.querySelector('meta[name="barista-versione"]')?.content || '';
// un avviso chiuso con la X resta chiuso finché chi gestisce il servizio non ne cambia il testo: corretto, ricompare.
// Le X di prima segnavano solo il codice dell'avviso: quelle valgono per ogni testo
const avvisoFirma = a => { let h = 2166136261; for (const ch of a.testo) h = Math.imul(h ^ ch.codePointAt(0), 16777619) >>> 0; return `${a.id}:${h.toString(36)}`; };
const avvisiLetti = () => { try { const x = JSON.parse(lsGet('bf-avvisi-letti') || '[]'); return Array.isArray(x) ? x : []; } catch { return []; } };
const servData = iso => {   // 1° dicembre, 31 gennaio 2027
  if (!validIso(iso)) return '';
  const d = new Date(+iso.slice(0, 4), +iso.slice(5, 7) - 1, +iso.slice(8, 10));
  return d.toLocaleDateString('it-IT', iso.slice(0, 4) === today().slice(0, 4) ? {day: 'numeric', month: 'long'} : {day: 'numeric', month: 'long', year: 'numeric'}).replace(/^1 /, '1° ');
};

/* --- la risposta del ponte --- */
function servSalva(j) {   // null: il ponte non conosce più questo codice
  if (!j) { if (servStato() === 'attivo') lsSet('bf-servizio', ''); }   // via i promemoria; un limite o una sospensione restano finché il bar non mette un codice valido
  else {
    const s = j.servizio && typeof j.servizio === 'object' ? j.servizio : {stato: 'attivo', fase: 'libero'};   // un ponte di prima: niente abbonamenti
    const p = s.prossimo && validIso(s.prossimo.data) ? {fase: String(s.prossimo.fase || ''), data: s.prossimo.data} : null;
    lsSet('bf-servizio', JSON.stringify({
      servizio: {stato: ['attivo', 'limitato', 'sospeso'].includes(s.stato) ? s.stato : 'attivo', fase: String(s.fase || ''), coperto: validIso(s.coperto) ? s.coperto : '',
        entro: validIso(s.entro) ? s.entro : '', giorni: +s.giorni || 0, prossimo: p, primo: !!s.primo, gratis: !!s.gratis, manuale: !!s.manuale},
      avvisi: (Array.isArray(j.avvisi) ? j.avvisi : []).slice(0, 5).map(a => ({id: String(a?.id || '').slice(0, 40), testo: String(a?.testo || '').slice(0, 280), importante: !!a?.importante})).filter(a => a.id && a.testo),
      contatto: String(j.contatto || '').slice(0, 140), t: Date.now(),
      // l'assistente: c'è dal ponte versione 8, con il servizio attivo e un tetto di domande al mese
      assistente: j.assistente === true, assistenteTetto: +j.assistenteTetto || 0, assistenteRimaste: Number.isFinite(+j.assistenteRimaste) ? +j.assistenteRimaste : null,
      fatture: j.fatture === true,   // Claude sulle fatture: dal ponte versione 10, con il servizio attivo
      chiusura: j.chiusura === true,   // la lettura della chiusura di cassa (Prima nota): dal ponte versione 13, con il servizio attivo
      versione: +j.versione || 0,
      // la chat Aiuto, per i bar senza l'assistente nel piano: dal ponte versione 11
      aiuto: j.aiuto === true, aiutoTetto: +j.aiutoTetto || 0, aiutoRimaste: Number.isFinite(+j.aiutoRimaste) ? +j.aiutoRimaste : null}));
  }
  servApplica();
}
// 'ok', 'codice' (codice cambiato o bar tolto dal ponte), 'rete' (vale l'ultima risposta) o null (niente da chiedere, o già in corso)
async function servCheck(force, eta = 10 * 60e3) {   // senza force solo se l'ultima domanda ha più di eta
  const c = claudeCfg();
  if (!claudeOk() || !c?.url || !c?.codice) return null;
  if (!navigator.onLine) return 'rete';
  if (SERV.busy || (!force && Date.now() - SERV.last < eta)) return null;
  SERV.busy = true; SERV.last = Date.now(); bump();   // «Controllo…» sui pulsanti
  try { servSalva(await claudeReq(c)); anaInvia(); return 'ok'; }
  catch (e) {
    if (e?.code === 'codice') { servSalva(null); return 'codice'; }
    return 'rete';
  } finally { SERV.busy = false; bump(); }
}
/* prima di un lavoro che dipende da cosa sa fare il ponte (Claude sulle fatture, l'assistente): la sua risposta, se è più
   vecchia di due minuti si richiede. Una richiesta già in corso si aspetta */
async function servFresco(eta = 120e3) {
  for (let i = 0; SERV.busy && i < 60; i++) await sleep(250);
  if (Date.now() - SERV.last > eta) await servCheck(true);
}
function servApplica(quieto) {   // sospeso o da attivare: sola lettura, come per chi non ha il permesso di scrivere
  const blocca = servStato() === 'sospeso' || daAttivare();
  if (blocca && !S.ro) { S.ro = true; S.roServizio = true; }
  else if (!blocca && S.roServizio) { S.ro = false; S.roServizio = false; }
  document.body.classList.toggle('ro', S.ro);
  if (!quieto) bump();   // da paint() si controlla soltanto: si sta già ridisegnando
}
function servBoot() {   // all'avvio vale subito l'ultima risposta; appena l'archivio è caricato si chiede al ponte
  servApplica();
  let n = 0;
  const t = setInterval(() => { if (allLoaded() || ++n > 80) { clearInterval(t); servCheck(true); } }, 250);
  // ogni dieci minuti: il giro è di cinque, e la prima domanda è partita un attimo dopo l'avvio
  SERV.timer = setInterval(() => { if (document.visibilityState === 'visible') servCheck(false, 9 * 60e3); }, 5 * 60e3);
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') servCheck(false, 2 * 60e3); });
}
/* L'anagrafica del bar va al ponte (dalla versione 16), per l'anagrafica dei clienti di chi gestisce il servizio: così
   non riscrive a mano quello che il bar ha già scritto registrandosi. Parte quando i dati del bar cambiano e a ogni
   controllo del servizio se non sono ancora arrivati (un ponte appena aggiornato, la rete che mancava); in questo browser
   resta l'impronta dell'ultima mandata, con indirizzo e codice: un codice nuovo li rimanda. Solo a bar registrato. */
const ANA = {busy: false, timer: 0};
const anaDati = () => { const c = cfg(); return {nome: c.nome, ragione: c.ragione, piva: c.piva, referente: c.referente, telefono: c.telefono, email: c.email, indirizzo: c.indirizzo}; };
const anaTelOk = v => !v || /^[+0-9 ()./-]{5,30}$/.test(v);
const anaEmailOk = v => !v || /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(v);
function anaPresto() { clearTimeout(ANA.timer); ANA.timer = setTimeout(anaInvia, 1500); }
async function anaInvia() {
  const c = claudeCfg();
  if (ANA.busy || !claudeOk() || !c?.url || !c?.codice || !registered() || (+servCache()?.versione || 0) < 16 || !navigator.onLine) return;
  const d = anaDati(), imp = JSON.stringify([c.url, c.codice, d]);
  if (lsGet('bf-anagrafica') === imp) return;
  ANA.busy = true;
  try { await claudeReq(c, {cosa: 'anagrafica', dati: d}); lsSet('bf-anagrafica', imp); }
  catch { /* si riprova al prossimo controllo del servizio */ }
  finally { ANA.busy = false; }
}
async function servRicontrolla() {
  const r = await servCheck(true);
  if (r === 'rete') toast(navigator.onLine ? 'Il servizio non risponde: riprova tra poco.' : 'Sei senza connessione: per controllare l’abbonamento serve la rete.', true);
  else if (r === 'codice') toast(claudeErr({code: 'codice'}), true);
  else if (r === 'ok') { const m = servMessaggio(); toast(m ? m.t + '.' : 'Abbonamento in regola.', servLimitato()); }
}

/* --- quello che il bar legge --- */
function servMessaggio() {
  const c = servCache();
  if (!c || S.mode !== 'local') return null;
  const s = c.servizio, d = servData, chi = c.contatto ? `${s.manuale ? 'Per informazioni' : 'Per rinnovare'}: ${c.contatto}.` : 'Senti chi ti ha installato Barista Flow.';
  const poi = s.prossimo?.fase === 'limitato' ? ` Dal ${d(s.prossimo.data)} si fermano la lettura con Claude e le fatture dalla posta.`
    : s.prossimo?.fase === 'sospeso' ? ` Dal ${d(s.prossimo.data)} l’app va in sola lettura.` : '';
  if (s.stato === 'sospeso') return {tono: 'bad', ancora: true, t: 'Barista Flow è in sola lettura',
    d: `${s.manuale ? 'Il servizio è sospeso.' : 'L’abbonamento è scaduto.'} Puoi vedere ed esportare i tuoi dati, ma non registrarne di nuovi. ${chi}`};
  if (s.stato === 'limitato') return {tono: 'bad', ancora: true, t: s.manuale ? 'Servizio limitato' : s.gratis ? 'Prova gratuita finita' : 'Abbonamento scaduto',
    d: `La lettura con Claude e le fatture dalla posta sono ferme.${poi} ${chi}`};
  if (s.manuale) return null;   // attivo per scelta di chi gestisce il servizio
  if (s.fase === 'ritardo') return {tono: 'warn', ancora: true, t: s.gratis ? 'Prova gratuita finita' : 'Abbonamento da rinnovare',
    d: `${s.gratis ? `La prova gratuita è finita il ${d(s.coperto)}.` : `${s.primo ? 'Il primo canone' : 'Il rinnovo'} andava pagato entro il ${d(s.entro)}.`}${poi} ${chi}`};
  if (s.fase === 'scadenza') return {tono: 'warn', t: s.gratis ? 'Prova gratuita in scadenza' : s.primo ? 'Primo canone' : 'Abbonamento in scadenza',
    d: `${s.gratis ? (s.giorni === 0 ? 'La prova gratuita è finita ieri: il primo canone va pagato oggi.' : `La prova gratuita finisce il ${d(s.coperto)}.`)
      : s.primo ? (s.giorni === 0 ? 'Il primo canone va pagato oggi.' : `Il primo canone va pagato entro il ${d(s.entro)}.`)
      : s.giorni === 0 ? 'Il rinnovo va pagato oggi.' : `L’abbonamento è pagato fino al ${d(s.coperto)}.`} ${chi}`};
  return null;
}
// l'invito ad attivare il servizio: in cima a Oggi e alle Impostazioni
function attivaBox() {
  if (!daAttivare()) return '';
  return `<div class="note serv bad attiva" role="status">${IC.alert}<span><b>Attiva il servizio per continuare</b> La prova è finita: per registrare acquisti, produzioni e lotti serve l’attivazione, con l’indirizzo e il codice che ti dà chi ti ha installato Barista Flow. Intanto puoi vedere ed esportare i tuoi dati.
    <button type="button" class="btn sm pri" data-act="claude-setup">Attiva il servizio</button></span></div>`;
}
// in cima a Oggi: lo stato dell'abbonamento e gli avvisi di chi gestisce il servizio
function servNote() {
  if (daAttivare()) return attivaBox();
  const m = servMessaggio(), c = servCache(), letti = avvisiLetti();
  const av = (c && S.mode === 'local' ? c.avvisi : []).filter(a => !letti.includes(a.id) && !letti.includes(avvisoFirma(a)));
  return (m ? `<div class="note serv ${m.tono}" role="status">${m.tono === 'bad' ? IC.alert : IC.clock}<span><b>${esc(m.t)}</b> ${esc(m.d)}${m.ancora
      ? ` <button type="button" class="lnk" data-act="serv-check" ${SERV.busy ? 'disabled' : ''}>${SERV.busy ? 'Controllo…' : 'Controlla di nuovo'}</button>` : ''}</span></div>` : '') +
    av.map(a => `<div class="note avviso${a.importante ? ' bad' : ''}">${a.importante ? IC.alert : IC.info}<span>${esc(a.testo)}</span><button type="button" class="iconbtn x" data-act="avviso-letto" data-id="${esc(avvisoFirma(a))}" aria-label="Ho letto, togli l’avviso">${IC.x}</button></div>`).join('');
}
// in Impostazioni → Servizio e collegamenti → Attivazione del servizio: una riga sull'abbonamento
function servRiga() {
  const c = servCache(); if (!c || S.mode !== 'local') return '';
  const s = c.servizio, m = servMessaggio(), quando = c.t ? ` Controllato ${fmtWhen(c.t)}.` : '';
  if (m) return `<p class="note serv ${m.tono}">${m.tono === 'bad' ? IC.alert : IC.clock}<span><b>${esc(m.t)}</b> ${esc(m.d)}${esc(quando)}</span></p>`;
  if (s.fase === 'regola' && s.coperto) return `<p class="muted">${s.gratis ? 'Prova gratuita' : 'Abbonamento in regola'} fino al ${esc(servData(s.coperto))}.${esc(quando)}</p>`;
  return '';
}
function avvisoLetto(b) {
  const id = b.dataset.id, l = avvisiLetti().filter(x => x !== id);
  l.push(id); lsSet('bf-avvisi-letti', JSON.stringify(l.slice(-50)));
  bump();
}
