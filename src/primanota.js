/* ---------- Prima nota: quanto entra, quanto esce e quanto resta ----------
   Gli incassi (raccolta «incassi», un documento per giorno con la data come codice): il totale della chiusura di cassa,
   IVA compresa, e quando ci sono contanti, elettronico, non riscosso, reparti e aliquote; oppure il giorno di chiusura.
   Si scrivono a mano o si leggono con Claude dalla foto della chiusura (ponte dalla versione 13).
   Le spese che non sono merce (raccolta «spese»): bollette, affitto, servizi… registrate da una fattura («Registra come
   spesa» in Importa fatture) o scritte a mano, e le altre entrate (verso: 'entrata').
   La merce sono gli acquisti già registrati: fatture, DDT e scontrini, senza quelli «solo storico prezzi»; i loro importi
   sono già senza IVA. Tutto si confronta senza IVA: l'incasso si scorpora con le aliquote della chiusura o, se mancano,
   con l'IVA sulle vendite delle Impostazioni. È un quadro per il titolare, non la contabilità: quella resta al commercialista. */
const PN_CAT = [['utenze', 'Luce, gas e acqua'], ['telefono', 'Telefono e internet'], ['affitto', 'Affitto'], ['personale', 'Personale'], ['servizi', 'Servizi e consulenze'],
  ['manutenzione', 'Manutenzione e riparazioni'], ['attrezzature', 'Attrezzature'], ['banca', 'Banca e POS'], ['tasse', 'Tasse e contributi'], ['altro', 'Altro']];
const PN_CATN = Object.fromEntries(PN_CAT);
const PN_PAG = [['contanti', 'Contanti'], ['carta', 'Carta o bancomat'], ['bonifico', 'Bonifico'], ['altro', 'Altro']];
const PN_PAGN = Object.fromEntries(PN_PAG);
const PN_IVA = [0, 4, 5, 10, 22];
const PN_FONTE = {foto: 'Letto dalla foto della chiusura', mano: 'Scritto a mano', assistente: 'Registrato con l’assistente'};
const PN_IC = {utenze: IC.bolt, telefono: IC.phone, affitto: IC.shop, personale: IC.user, servizi: IC.doc, manutenzione: IC.wrench, attrezzature: IC.box, banca: IC.card, tasse: IC.doc, altro: IC.receipt};
const PN_MERCE = ['fattura', 'ddt', 'scontrino'];
const PN = {letture: new WeakMap()};

/* --- piccoli aiuti --- */
const r2 = x => Math.round((+x || 0) * 100) / 100;
const pnVuoto = v => String(v ?? '').trim() === '';
const pnNum = v => { const n = pnum(String(v ?? '').replace(/€/g, '').replace(/\.(?=\d{3}(\D|$))/g, '')); return isFinite(n) ? n : NaN; };   // «1.358,50 €» → 1358.5
const pnT = (s, n) => String(s ?? '').replace(/\s+/g, ' ').trim().slice(0, n);
const pnIn = x => x == null || x === '' || !isFinite(+x) ? '' : fmtIn(r2(+x));
const pnMese = () => { const t = today().slice(0, 7), m = UI.pnMese; return /^\d{4}-\d{2}$/.test(m || '') && m <= t ? m : t; };
const pnFine = mese => hcGiorni(mese).pop();
const pnDi = mese => /^\d{4}-0[48]/.test(mese) ? 'Ad' : 'A';   // ad aprile, ad agosto
const pnGiorno = iso => iso === today() ? 'oggi' : iso === addDays(today(), -1) ? 'ieri' : lc1(hcGiornoNome(iso));   // oggi, ieri, lunedì 30 novembre
const pnDiGiorno = iso => iso === today() || iso === addDays(today(), -1) ? `di ${pnGiorno(iso)}` : `del ${fmtD(iso)}`;
const pnSegno = (v, entrata) => `${entrata ? '+' : '−'}${EUR(Math.abs(v))}`;
const pnTondo = v => !isFinite(v) ? '—' : Math.abs(v) >= 1000 ? new Intl.NumberFormat('it-IT', {style: 'currency', currency: 'EUR', maximumFractionDigits: 0}).format(v) : EUR(v);
const pnLeggiOn = () => claudeOn() && servCache()?.chiusura === true;   // la lettura della chiusura: dal ponte versione 13
const pnSpTitolo = s => pnT(s.descrizione, 80) || s.fornitore?.nome || PN_CATN[s.categoria] || (s.verso === 'entrata' ? 'Entrata' : 'Spesa');

/* --- quanto vale ogni cosa, senza IVA --- */
function pnSenzaIva(x) {
  if (!x || x.chiuso) return 0;
  const al = (x.aliquote || []).filter(a => +a.imponibile > 0);
  if (al.length) return r2(al.reduce((t, a) => t + +a.imponibile, 0));
  return r2((+x.totale || 0) / (1 + cfg().iva / 100));
}
function pnSpNetto(s) {
  if (s.imponibile != null && s.imponibile !== '' && isFinite(+s.imponibile)) return r2(+s.imponibile);
  const a = +s.aliquota || 0, i = +s.importo || 0;
  return r2(a > 0 ? i / (1 + a / 100) : i);
}
const pnSpIva = s => s.iva != null && s.iva !== '' && isFinite(+s.iva) ? r2(+s.iva) : r2((+s.importo || 0) - pnSpNetto(s));
const pnMerce = d => PN_MERCE.includes(d.tipo) && !d.soloPrezzi && validIso(d.data);

/* --- i movimenti di un periodo (dal più recente): incassi, merce, spese e altre entrate --- */
function pnMovimenti(da, a) {
  const out = [], dentro = d => validIso(d) && d >= da && d <= a;
  for (const x of S.data.incassi.values()) if (dentro(x.data) && !x.chiuso) out.push({k: 'inc', id: x.id, data: x.data, x, entrata: true, netto: pnSenzaIva(x), lordo: r2(x.totale), ord: 0, t: x.creato || 0});
  for (const d of S.data.documenti.values()) if (pnMerce(d) && dentro(d.data))
    out.push({k: 'doc', id: d.id, data: d.data, d, entrata: false, netto: r2(docTot(d)), daPrezzare: (d.righe || []).some(r => r.importo == null || r.importo === ''), ord: 1, t: d.creato || 0});
  for (const s of S.data.spese.values()) if (dentro(s.data)) out.push({k: 'sp', id: s.id, data: s.data, s, entrata: s.verso === 'entrata', netto: pnSpNetto(s), lordo: r2(s.importo), iva: pnSpIva(s), ord: 2, t: s.creato || 0});
  return out.sort((p, q) => q.data.localeCompare(p.data) || p.ord - q.ord || q.t - p.t);
}
function pnConti(movs) {
  const c = {incLordo: 0, incNetto: 0, giorni: 0, contanti: 0, elettronico: 0, merce: 0, spese: 0, entrate: 0, voci: {}, reparti: {}, daPrezzare: 0};
  for (const m of movs) {
    if (m.k === 'inc') {
      c.incLordo += m.lordo; c.incNetto += m.netto; c.giorni++; c.contanti += +m.x.contanti || 0; c.elettronico += +m.x.elettronico || 0;
      for (const r of m.x.reparti || []) c.reparti[r.nome] = (c.reparti[r.nome] || 0) + (+r.importo || 0);
    } else if (m.k === 'doc') { c.merce += m.netto; if (m.daPrezzare) c.daPrezzare++; }
    else if (m.entrata) c.entrate += m.netto;
    else { c.spese += m.netto; const v = PN_CATN[m.s.categoria] ? m.s.categoria : 'altro'; c.voci[v] = (c.voci[v] || 0) + m.netto; }
  }
  for (const k of ['incLordo', 'incNetto', 'contanti', 'elettronico', 'merce', 'spese', 'entrate']) c[k] = r2(c[k]);
  c.resta = r2(c.incNetto + c.entrate - c.merce - c.spese);
  return c;
}
/* i giorni senza incasso: dal primo incasso registrato a ieri, tolti i giorni di chiusura (anche quelli del registro HACCP) */
const pnInizio = () => { let m = ''; for (const x of S.data.incassi.values()) if (validIso(x.data) && (!m || x.data < m)) m = x.data; return m; };
const pnChiuso = d => !!S.data.incassi.get(d)?.chiuso || !!hcRec(d)?.chiuso;
function pnMancanti(da, a) {
  const ini = pnInizio(), ieri = addDays(today(), -1), out = [];
  if (!ini) return out;
  for (let d = da < ini ? ini : da; d <= a && d <= ieri; d = addDays(d, 1)) if (!S.data.incassi.has(d) && !pnChiuso(d)) out.push(d);
  return out;
}
/* il primo mese con qualcosa da mostrare: per non andare indietro nel vuoto */
function pnPrimoMese() {
  let m = today().slice(0, 7);
  for (const x of S.data.incassi.values()) if (validIso(x.data) && x.data.slice(0, 7) < m) m = x.data.slice(0, 7);
  for (const s of S.data.spese.values()) if (validIso(s.data) && s.data.slice(0, 7) < m) m = s.data.slice(0, 7);
  for (const d of S.data.documenti.values()) if (pnMerce(d) && d.data.slice(0, 7) < m) m = d.data.slice(0, 7);
  return m;
}
/* i reparti dell'ultimo incasso che li aveva (negli ultimi due mesi): il modulo li propone già scritti */
function pnRepartiNoti() {
  const lim = addDays(today(), -60);
  const xs = [...S.data.incassi.values()].filter(x => validIso(x.data) && x.data >= lim && (x.reparti || []).length).sort((a, b) => b.data.localeCompare(a.data));
  return xs.length ? xs[0].reparti.map(r => r.nome).filter(Boolean).slice(0, 12) : [];
}

const pnGiornoProposto = () => { const t = today(), ieri = addDays(t, -1); return new Date().getHours() < 13 && !S.data.incassi.has(ieri) && !pnChiuso(ieri) && S.data.incassi.size ? ieri : t; };
/* --- in «Oggi»: l'incasso di ieri, quando la Prima nota si usa (un incasso nell'ultimo mese) e ieri manca --- */
function pnOggiRiga() {
  if (S.ro) return '';
  const t = today(), ieri = addDays(t, -1), ini = pnInizio();
  if (!ini || ini > ieri || S.data.incassi.has(ieri) || pnChiuso(ieri)) return '';
  if (![...S.data.incassi.values()].some(x => x.data >= addDays(t, -30))) return '';
  return `<div class="row has-act" id="pn-ieri"><button type="button" class="row-main" data-act="new-incasso" data-d="${ieri}">${av(IC.euro, 'amb')}<span class="m"><b>Incasso di ieri</b><span>${pnLeggiOn() ? 'Fotografa la chiusura di cassa o scrivi il totale' : 'Scrivi il totale della chiusura di cassa'}</span></span></button><button type="button" class="btn sm w" data-act="new-incasso" data-d="${ieri}">Registra</button></div>`;
}

/* ---------- la pagina ---------- */
function pnRiga(m) {
  // sul telefono le righe restano corte: i dettagli (contanti, reparti, numero della fattura) si vedono aprendole e sullo schermo largo
  const largo = s => s ? `<span class="pn-wide">${s}</span>` : '';
  if (m.k === 'inc') {
    const x = m.x, cassa = [x.contanti != null ? `contanti ${EUR(+x.contanti)}` : '', x.elettronico != null ? `elettronico ${EUR(+x.elettronico)}` : '', +x.nonRiscosso ? `non riscosso ${EUR(+x.nonRiscosso)}` : ''].filter(Boolean);
    const reps = (x.reparti || []).slice(0, 6).map(r => `<span class="chip">${esc(r.nome)} ${EUR(+r.importo)}</span>`).join('');
    return rigaAz('inc', x.id, 'open-incasso', `${av(IC.euro, 'good')}<span class="m"><b>Incasso${largo(' del giorno')}</b><span>${esc(EUR(m.lordo))} con IVA${largo(esc(cassa.map(s => ' · ' + s).join('')))}</span>${reps ? `<span class="mc pn-wide">${reps}</span>` : ''}</span>
      <span class="s"><span class="q pos">${pnSegno(m.netto, true)}</span></span>`, `Incasso ${pnDiGiorno(x.data)}`);
  }
  if (m.k === 'doc') {
    const d = m.d;
    return rigaAz('doc', d.id, 'open-doc', `${av(DOCAB[d.tipo] || 'DOC', m.daPrezzare ? 'amb' : '')}<span class="m"><b>${esc(fornName(d.fornitoreId) || 'Fornitore non indicato')}</b><span>Merce · ${esc(lc1(TIPI[d.tipo] || 'documento'))}${d.numero ? ' n. ' + esc(d.numero) : ''}</span>${m.daPrezzare ? '<span class="mc"><span class="chip amb">Prezzi da inserire</span></span>' : ''}</span>
      <span class="s"><span class="q">${pnSegno(m.netto)}</span></span>`, docName(d));
  }
  const s = m.s, cat = PN_CATN[s.categoria] ? s.categoria : 'altro', tit = pnSpTitolo(s);
  const altro = [s.fornitore?.nome && norm(s.fornitore.nome) !== norm(tit) ? s.fornitore.nome : '', s.numero ? `fattura n. ${s.numero}` : '', PN_PAGN[s.pagamento] ? PN_PAGN[s.pagamento].toLowerCase() : ''].filter(Boolean);
  return rigaAz('sp', s.id, 'open-spesa', `${av(m.entrata ? IC.euro : PN_IC[cat], m.entrata ? 'good' : '')}<span class="m"><b>${esc(tit)}</b><span>${esc(m.entrata ? 'Altra entrata' : PN_CATN[cat])}${largo(esc(altro.map(x => ' · ' + x).join('')))}</span></span>
    <span class="s"><span class="q${m.entrata ? ' pos' : ''}">${pnSegno(m.netto, m.entrata)}</span>${Math.abs(m.lordo - m.netto) > .004 ? `<small class="muted">${EUR(m.lordo)} con IVA</small>` : ''}</span>`, tit);
}
/* gli incassi giorno per giorno, a barre (con IVA): i giorni chiusi segnati, quelli che mancano vuoti */
function pnGrafico(mese) {
  const t = today(), ini = pnInizio(), giorni = hcGiorni(mese), xs = giorni.map(d => ({d, x: S.data.incassi.get(d)}));
  const max = Math.max(0, ...xs.map(({x}) => x && !x.chiuso ? +x.totale || 0 : 0));
  if (!(max > 0)) return '';
  const alto = xs.filter(({x}) => x && !x.chiuso).sort((p, q) => +q.x.totale - +p.x.totale)[0];
  const bars = xs.map(({d, x}) => {
    const n = +d.slice(8, 10), prima = !x && d < ini, tit = x?.chiuso ? `${n}: chiuso` : x ? `${n}: ${EUR(+x.totale)}` : d >= t || prima ? '' : pnChiuso(d) ? `${n}: chiuso` : `${n}: incasso non registrato`;
    if (x && !x.chiuso) return `<span class="pn-bar" style="--h:${Math.max(3, Math.round(+x.totale / max * 100))}%" title="${esc(tit)}"></span>`;
    return `<span class="pn-bar ${x?.chiuso || (!x && pnChiuso(d)) ? 'chiuso' : d >= t || prima ? 'dopo' : 'vuoto'}"${tit ? ` title="${esc(tit)}"` : ''}></span>`;
  }).join('');
  const nn = giorni.length;
  return `<figure class="pn-graf" aria-label="${esc(`Incassi giorno per giorno, con IVA: il più alto ${EUR(+alto.x.totale)} il ${+alto.d.slice(8, 10)}`)}"><figcaption><span>Incassi giorno per giorno, con IVA</span><span>il più alto ${esc(pnTondo(+alto.x.totale))} il ${+alto.d.slice(8, 10)}</span></figcaption>
    <div class="pn-bars" aria-hidden="true">${bars}</div><div class="pn-assi" aria-hidden="true"><span>1</span><span>${Math.round(nn / 2)}</span><span>${nn}</span></div></figure>`;
}
function vPrimanota() {
  const t = today(), mese = pnMese(), da = mese + '-01', a = pnFine(mese), nome = hcMeseNome(mese), corrente = mese === t.slice(0, 7);
  const movs = pnMovimenti(da, a), c = pnConti(movs), F = ['inc', 'doc', 'sp'].includes(UI.pnF) ? UI.pnF : '';
  const head = `<section id="v-primanota"><div class="ph"><div><h1>Prima nota</h1><p>Gli incassi di ogni giorno e le spese: quanto entra, quanto esce e quanto resta. Importi senza IVA.</p></div>
    <div class="acts w"><button type="button" class="btn pri" data-act="new-incasso">${IC.euro}Incasso del giorno</button><button type="button" class="btn" data-act="new-spesa">${IC.plus}Spesa</button><button type="button" class="btn dl" data-act="pn-excel">${IC.down}Esporta in Excel</button></div></div>
    <div class="subnav">${acqNav('primanota')}</div>
    <div class="pn-mese"><button type="button" class="btn icon" data-act="pn-mese" data-d="-1" aria-label="Mese prima" ${mese <= pnPrimoMese() ? 'disabled' : ''}>${IC.left}</button><b>${esc(cap(nome))}</b><button type="button" class="btn icon" data-act="pn-mese" data-d="1" aria-label="Mese dopo" ${corrente ? 'disabled' : ''}>${IC.right}</button></div>`;
  if (!movs.length) {
    const vuoto = corrente && !S.data.incassi.size && !S.data.spese.size
      ? `Ogni sera registra l’incasso del giorno: ${pnLeggiOn() ? 'fotografa la chiusura di cassa o scrivi il totale' : 'il totale della chiusura di cassa'}. Le fatture della merce ci sono già dagli acquisti; bollette, affitto e servizi si aggiungono come spese.`
      : `Nessun movimento ${pnDi(mese).toLowerCase()} ${nome}.`;
    return head + empty(vuoto, IC.euro) + '</section>';
  }
  const fuori = r2(c.merce + c.spese), dentro = r2(c.incNetto + c.entrate);
  const finding = `${corrente ? 'Finora ' + pnDi(mese).toLowerCase() : pnDi(mese)} ${hcMeseNome(mese).split(' ')[0]} sono entrati ${pnTondo(dentro)} e ne sono usciti ${pnTondo(fuori)}: ${c.resta >= 0 ? 'restano' : 'mancano'} ${pnTondo(Math.abs(c.resta))}.`;
  const manca = pnMancanti(da, a);
  const mancaHTML = manca.length ? `<div class="pn-manca"><span>${IC.alert}${manca.length === 1 ? 'Un giorno senza incasso:' : `${manca.length} giorni senza incasso:`}</span><span class="dchips">${manca.slice(0, 12).map(d => `<button type="button" class="dchip" data-act="new-incasso" data-d="${d}" aria-label="Registra l’incasso del ${fmtD(d)}">${+d.slice(8, 10)}</button>`).join('')}${manca.length > 12 ? `<span class="muted">e altri ${manca.length - 12}</span>` : ''}</span></div>` : '';
  const vis = F ? movs.filter(m => m.k === F) : movs, gruppi = new Map();
  for (const m of vis) { if (!gruppi.has(m.data)) gruppi.set(m.data, []); gruppi.get(m.data).push(m); }
  const lista = [...gruppi].map(([d, ms]) => {
    const saldo = r2(ms.reduce((s, m) => s + (m.entrata ? m.netto : -m.netto), 0));
    return `<div class="grp pn-g"><div class="grp-h"><b>${esc(hcGiornoNome(d))}</b><span class="q${saldo >= 0 ? ' pos' : ''}">${pnSegno(saldo, saldo >= 0)}</span></div><div class="list">${ms.map(pnRiga).join('')}</div></div>`;
  }).join('');
  const VUOTI = {inc: 'Nessun incasso registrato questo mese.', doc: 'Nessun acquisto di merce questo mese.', sp: 'Nessuna spesa questo mese.'};
  return head + `<p class="finding">${esc(finding)}</p>
    <div class="stats pn-stats">
      <div class="stat"><b>${esc(pnTondo(c.incNetto))}</b><span>Incassi${c.giorni ? ` in ${c.giorni === 1 ? '1 giorno' : c.giorni + ' giorni'}` : ''} · ${esc(pnTondo(c.incLordo))} con IVA</span></div>
      <div class="stat"><b>${esc(pnTondo(c.merce))}</b><span>Merce${c.daPrezzare ? ` · ${c.daPrezzare === 1 ? '1 documento' : c.daPrezzare + ' documenti'} senza prezzi` : ''}</span></div>
      <div class="stat"><b>${esc(pnTondo(c.spese))}</b><span>Spese generali${c.entrate ? ` · altre entrate ${esc(pnTondo(c.entrate))}` : ''}</span></div>
      <div class="stat ${c.resta >= 0 ? 'down' : 'up'}"><b>${c.resta < 0 ? '−' : ''}${esc(pnTondo(Math.abs(c.resta)))}</b><span>${c.resta >= 0 ? 'Resta' : 'Manca'}</span></div>
    </div>
    ${pnGrafico(mese)}${mancaHTML}
    <div class="bar pn-filtri">${seg('pnF', [['', 'Tutto'], ['inc', 'Incassi'], ['doc', 'Merce'], ['sp', 'Spese']])}</div>
    ${lista || empty(VUOTI[F], IC.euro)}
    <p class="hint pn-nota">La merce sono gli acquisti (fatture, DDT e scontrini) con gli importi senza IVA. Gli incassi si scorporano con le aliquote della chiusura o, se non ci sono, con l’IVA sulle vendite (${esc(num(cfg().iva))}%, in Impostazioni → Il tuo bar). È un quadro per te: la contabilità resta al commercialista.</p></section>`;
}

/* ---------- l'incasso del giorno ---------- */
function formIncasso(iso, pre) {
  const t = today();
  iso = validIso(iso) ? iso : '';
  const ex = iso ? S.data.incassi.get(iso) : null;
  const st = ex
    ? {data: ex.data, chiuso: !!ex.chiuso, totale: pnIn(ex.totale), contanti: pnIn(ex.contanti), elettronico: pnIn(ex.elettronico), nonRiscosso: pnIn(ex.nonRiscosso),
      reparti: (ex.reparti || []).map(r => ({nome: r.nome || '', importo: pnIn(r.importo)})), aliquote: clone(ex.aliquote || []), documenti: ex.documenti || '', note: ex.note || '', fonte: ex.fonte || 'mano'}
    : {data: iso || pnGiornoProposto(), chiuso: false, totale: '', contanti: '', elettronico: '', nonRiscosso: '', reparti: pnRepartiNoti().map(nome => ({nome, importo: ''})), aliquote: [], documenti: '', note: '', fonte: 'mano'};
  if (pre) Object.assign(st, pre);
  const cifre = () => {   // per i suggerimenti mentre si scrive
    const tot = pnNum(st.totale), ct = pnVuoto(st.contanti) ? null : pnNum(st.contanti), el = pnVuoto(st.elettronico) ? null : pnNum(st.elettronico), nr = pnVuoto(st.nonRiscosso) ? 0 : pnNum(st.nonRiscosso);
    return {tot, ct, el, nr};
  };
  const nettoTxt = () => {
    const {tot} = cifre(); if (!(tot > 0)) return '';
    const n = pnSenzaIva({totale: tot, aliquote: st.aliquote});
    return st.aliquote.some(a => +a.imponibile > 0) ? `Senza IVA ${EUR(n)}, con le aliquote della chiusura.` : `Senza IVA ${EUR(n)}, scorporando l’IVA del ${num(cfg().iva)}% sulle vendite.`;
  };
  const cassaTxt = () => {   // il resto, quando c'è solo una delle due voci
    const {tot, ct, el, nr} = cifre(); if (!(tot > 0)) return '';
    if (ct != null && el == null && ct >= 0 && ct <= tot) return `Il resto, ${EUR(r2(tot - ct - (nr || 0)))}, si segna come elettronico.`;
    if (el != null && ct == null && el >= 0 && el <= tot) return `Il resto, ${EUR(r2(tot - el - (nr || 0)))}, si segna come contanti.`;
    if (ct != null && el != null && Math.abs(r2(ct + el + (nr || 0)) - tot) > .01) return `Contanti ed elettronico fanno ${EUR(r2(ct + el + (nr || 0)))}: il totale è ${EUR(tot)}.`;
    return '';
  };
  const repTxt = () => {
    const xs = st.reparti.filter(r => !pnVuoto(r.importo)).map(r => pnNum(r.importo)).filter(v => v >= 0);
    if (!xs.length) return '';
    const s = r2(xs.reduce((a, b) => a + b, 0)), {tot} = cifre();
    return !(tot > 0) ? `I reparti fanno ${EUR(s)}.` : Math.abs(s - tot) <= .01 ? `I reparti fanno ${EUR(s)}: tornano con il totale.` : `I reparti fanno ${EUR(s)}, il totale è ${EUR(tot)}.`;
  };
  const aggiorna = oo => { for (const [id, f] of [['pn-netto', nettoTxt], ['pn-cassa', cassaTxt], ['pn-rep-som', repTxt]]) { const el = $('#' + id, oo.el); if (el) el.textContent = f(); } };
  const altroTxt = () => { const x = S.data.incassi.get(st.data); return x && (!ex || ex.data !== st.data) ? `C’è già l’incasso ${pnDiGiorno(st.data)}${x.chiuso ? ', segnato come giorno di chiusura' : ` (${EUR(+x.totale)})`}: salvando lo sostituisci.` : ''; };
  const o = {form: true, st, ex, isIncasso: true,
    title: () => ex ? `Incasso ${pnDiGiorno(st.data)}` : 'Incasso del giorno',
    body: () => `${st.chiuso ? '' : pnLeggiBlocco(o)}
      ${dateFld('data', 'Giorno', st.data)}
      <p class="note warn" id="pn-altro" ${altroTxt() ? '' : 'hidden'}>${IC.alert}<span>${esc(altroTxt())}</span></p>
      <label class="chk"><input type="checkbox" data-k="chiuso" ${st.chiuso ? 'checked' : ''}>Quel giorno il bar era chiuso</label>
      ${st.chiuso ? '' : `<label class="fld"><span>Totale della giornata, IVA compresa</span><input type="text" inputmode="decimal" data-k="totale" id="pn-totale" value="${esc(st.totale)}" placeholder="Es. 1358,50" autocomplete="off"><small class="hint" id="pn-netto">${esc(nettoTxt()) || 'Il totale della chiusura di cassa.'}</small></label>
      <div class="g2"><label class="fld"><span>Contanti</span><input type="text" inputmode="decimal" data-k="contanti" value="${esc(st.contanti)}" placeholder="Facoltativo" autocomplete="off"></label>
      <label class="fld"><span>Elettronico</span><input type="text" inputmode="decimal" data-k="elettronico" value="${esc(st.elettronico)}" placeholder="Carte e POS" autocomplete="off"></label></div>
      <p class="hint pn-cassa" id="pn-cassa">${esc(cassaTxt())}</p>
      <h3>Reparti <small class="muted">facoltativi</small></h3>
      ${st.reparti.map((r, i) => `<div class="pn-rep"><input type="text" data-k="reparti.${i}.nome" value="${esc(r.nome)}" placeholder="Reparto" aria-label="Reparto" autocomplete="off"><input type="text" inputmode="decimal" data-k="reparti.${i}.importo" value="${esc(r.importo)}" placeholder="0,00" aria-label="Incasso di ${esc(r.nome || 'questo reparto')}" autocomplete="off"><button type="button" class="btn icon" data-act="pn-rep-via" data-i="${i}" aria-label="Togli il reparto ${esc(r.nome)}">${IC.x}</button></div>`).join('')}
      <p class="pn-rep-acts"><button type="button" class="btn sm" data-act="pn-rep-add">${IC.plus}Aggiungi reparto</button><span class="hint" id="pn-rep-som">${esc(repTxt())}</span></p>
      <details class="pn-altro"${!pnVuoto(st.nonRiscosso) || st.aliquote.length ? ' open' : ''}><summary>Altri dettagli della chiusura</summary>
        <label class="fld"><span>Non riscosso</span><input type="text" inputmode="decimal" data-k="nonRiscosso" value="${esc(st.nonRiscosso)}" placeholder="Per esempio buoni pasto" autocomplete="off"></label>
        ${st.aliquote.length ? `<p class="hint">IVA dalla chiusura: ${esc(st.aliquote.map(a => `${num(+a.aliquota)}% su ${EUR(+a.imponibile)} (imposta ${EUR(+a.imposta)})`).join('; '))}. <button type="button" class="lnk" data-act="pn-aliquote-via">Togli</button></p>` : ''}
      </details>`}
      <label class="fld"><span>Note</span><textarea data-k="note" rows="2" placeholder="Facoltative">${esc(st.note)}</textarea></label>
      <p class="err" id="ferr" role="alert"></p>`,
    foot: () => foot(st.chiuso ? 'Segna il giorno di chiusura' : ex ? 'Salva incasso' : 'Registra incasso'),
    onField: (k, oo) => {
      if (k === 'chiuso') { paintSheet(oo); return; }
      if (k === 'data') { const p = $('#pn-altro', oo.el); if (p) { p.hidden = !altroTxt(); p.lastElementChild.textContent = altroTxt(); } $('.sh-head h2', oo.el).textContent = oo.title(); return; }
      aggiorna(oo);
    },
    onSave: async oo => {
      if (!guard()) return;
      const d = st.data;
      if (!validIso(d)) return ferr(oo, 'Scegli il giorno.');
      if (d > t) return ferr(oo, 'L’incasso si registra per oggi o per un giorno passato.');
      let doc;
      if (st.chiuso) doc = {data: d, chiuso: true, note: String(st.note || '').trim().slice(0, 300), t: Date.now(), creato: ex?.creato || Date.now()};
      else {
        let {tot, ct, el, nr} = cifre();
        if (!(tot > 0)) return ferr(oo, 'Scrivi il totale della giornata.');
        if (tot > 1e6) return ferr(oo, 'Il totale sembra troppo alto: controllalo.');
        for (const [v, n] of [[ct, 'Contanti'], [el, 'Elettronico'], [nr, 'Non riscosso']]) if (v != null && !(v >= 0)) return ferr(oo, `${n}: scrivi un importo valido.`);
        if ((ct || 0) + (el || 0) + (nr || 0) > tot + .01) return ferr(oo, 'Contanti, elettronico e non riscosso superano il totale: controlla.');
        if (ct != null && el == null) el = r2(tot - ct - (nr || 0)); else if (el != null && ct == null) ct = r2(tot - el - (nr || 0));   // il resto
        const reps = st.reparti.filter(r => !pnVuoto(r.nome) || !pnVuoto(r.importo)).map(r => ({nome: pnT(r.nome, 40), importo: pnNum(r.importo)}));
        if (reps.some(r => !r.nome)) return ferr(oo, 'Ogni reparto ha bisogno del suo nome.');
        const vuoti = reps.filter(r => pnVuoto(r.importo) || isNaN(r.importo));
        if (vuoti.length === reps.length) reps.length = 0;   // solo i nomi proposti, senza importi: niente reparti
        else if (vuoti.length) return ferr(oo, `Scrivi l’incasso di ${vuoti.map(r => r.nome).join(', ')}, o togli ${vuoti.length === 1 ? 'il reparto' : 'quei reparti'}.`);
        if (reps.some(r => !(r.importo >= 0))) return ferr(oo, 'Gli importi dei reparti non possono essere negativi.');
        const sr = r2(reps.reduce((s, r) => s + r.importo, 0));
        if (reps.length && Math.abs(sr - tot) > .01 && !(await ask(`I reparti fanno ${EUR(sr)}, il totale è ${EUR(tot)}. Salvo lo stesso?`, 'Salva lo stesso'))) return;
        doc = {data: d, totale: r2(tot), ...(ct != null ? {contanti: r2(ct)} : {}), ...(el != null ? {elettronico: r2(el)} : {}), ...(nr ? {nonRiscosso: r2(nr)} : {}),
          ...(reps.length ? {reparti: reps.map(r => ({nome: r.nome, importo: r2(r.importo)}))} : {}), ...(st.aliquote.length ? {aliquote: st.aliquote} : {}),
          ...(+st.documenti > 0 ? {documenti: Math.round(+st.documenti)} : {}), note: String(st.note || '').trim().slice(0, 300), fonte: PN_FONTE[st.fonte] ? st.fonte : 'mano', t: Date.now(), creato: ex?.creato || Date.now()};
      }
      const altro = S.data.incassi.get(d);
      if (altro && (!ex || ex.data !== d) && !(await ask(`C’è già l’incasso ${pnDiGiorno(d)}${altro.chiuso ? ', segnato come giorno di chiusura' : ` (${EUR(+altro.totale)})`}. Lo sostituisco?`, 'Sostituisci'))) return;
      if (route() === 'primanota') UI.pnMese = d.slice(0, 7);   // la pagina va sul mese dell'incasso, così si vede
      if (!(await put('incassi', d, doc))) return;
      if (ex && ex.data !== d) await del('incassi', ex.data, true);
      oo.dirty = false; closeSheet(); buzz();
      toast(doc.chiuso ? `Segnato: ${pnGiorno(d)} il bar era chiuso` : `Incasso ${pnDiGiorno(d)} registrato: ${EUR(doc.totale)}`);
    }};
  return openSheet(o);
}
function pnLeggiBlocco(o) {
  if (!pnLeggiOn() || S.ro) return '';
  const n = PN.letture.get(o.st);
  return `<div class="leggi pn-leggi">${o.leggo ? `<span class="btn" aria-busy="true">${IC.cam}Sto leggendo la chiusura…</span>`
    : `<label class="btn${n ? '' : ' pri'}">${IC.cam}${n ? 'Leggi un’altra foto' : 'Fotografa la chiusura'}<input type="file" accept="image/*" multiple data-file="chiusura"></label>`}
    ${n ? `<p class="note${n.warn ? ' warn' : ''}">${n.warn ? IC.alert : IC.check}<span>${n.html}</span></p>` : '<p class="hint">Lo scontrino di chiusura di fine giornata: Claude legge totale, contanti, elettronico e reparti. Poi controlli e salvi.</p>'}</div>`;
}
/* --- la foto della chiusura: il ponte la legge con cosa: 'chiusura' e i campi vuoti o lasciati com'erano si riempiono --- */
async function pnLeggiChiusura(o, files) {
  const c = claudeCfg(), st = o.st;
  if (!pnLeggiOn() || o.leggo) return;
  const fs = files.filter(f => !f.type || /^image\//.test(f.type)).slice(0, 3);
  if (!fs.length) { toast('Scegli una foto della chiusura di cassa.', true); return; }
  o.leggo = true; PN.letture.delete(st); paintSheet(o);
  let nota;
  try {
    const foto = [];
    for (const f of fs) foto.push(await claudeFoto(f));
    const j = await claudeReq(c, {cosa: 'chiusura', foto, reparti: pnRepartiNoti()});
    const d = j.dati || {};
    nota = pnNotaChiusura(d, st, j.rimaste);
    if (d.leggibile !== false) {
      if (validIso(d.data) && d.data <= today()) st.data = d.data;
      if (+d.totale > 0) st.totale = pnIn(d.totale);
      st.contanti = +d.contanti > 0 || (+d.totale > 0 && +d.elettronico >= +d.totale) ? pnIn(d.contanti) : '';
      st.elettronico = +d.elettronico > 0 || (+d.totale > 0 && +d.contanti >= +d.totale) ? pnIn(d.elettronico) : '';
      st.nonRiscosso = +d.nonRiscosso > 0 ? pnIn(d.nonRiscosso) : '';
      if ((d.reparti || []).length) {   // i nomi che il bar usa già restano quelli
        const noti = pnRepartiNoti();
        st.reparti = d.reparti.map(r => ({nome: noti.find(n => norm(n) === norm(r.nome)) || r.nome, importo: pnIn(r.importo)}));
      }
      st.aliquote = (d.aliquote || []).filter(a => +a.imponibile > 0).map(a => ({aliquota: +a.aliquota || 0, imponibile: r2(a.imponibile), imposta: r2(a.imposta)}));
      if (+d.documenti > 0) st.documenti = Math.round(+d.documenti);
      st.fonte = 'foto'; o.dirty = true;
    }
    claudeConta(j);
  } catch (e) {
    nota = {warn: true, html: esc(pnErr(e))};
    if (e?.code === 'limitato' || e?.code === 'sospeso') servCheck(true);
    if (e?.j?.rimaste != null) claudeConta(e.j);
  } finally { o.leggo = false; }
  PN.letture.set(st, nota);
  if (stack.includes(o)) { paintSheet(o); $('.sh-head h2', o.el).textContent = o.title(); }
}
function pnErr(e) {
  const c = e?.code, j = e?.j || {};
  if (c === 'tetto') return `Le foto di questo mese sono finite${j.tetto ? ` (${j.tetto})` : ''}: ripartono il primo del mese. Intanto scrivi il totale a mano.`;
  if (c === 'rifiuto') return 'Claude non ha letto questa foto: fotografa solo lo scontrino della chiusura.';
  if (!navigator.onLine && !c) return 'Sei senza connessione: per leggere la chiusura serve la rete. Intanto scrivi il totale a mano.';
  return claudeErr(e);
}
function pnNotaChiusura(d, st, rimaste) {
  if (d.leggibile === false) return {warn: true, html: 'In questa foto non trovo una chiusura di cassa leggibile: rifalla dritta, con tutto lo scontrino e più luce.'};
  const out = [], dub = new Set(d.dubbi || []);
  let warn = false;
  const tot = +d.totale || 0;
  if (!(tot > 0)) { warn = true; out.push('Non trovo il totale della giornata: scrivilo tu.'); }
  else out.push(`Dalla chiusura${validIso(d.data) ? ' del ' + fmtD(d.data) : ''}: totale <b>${esc(EUR(tot))}</b>${+d.contanti > 0 ? `, contanti ${esc(EUR(+d.contanti))}` : ''}${+d.elettronico > 0 ? `, elettronico ${esc(EUR(+d.elettronico))}` : ''}${(d.reparti || []).length ? `, ${d.reparti.length === 1 ? '1 reparto' : d.reparti.length + ' reparti'}` : ''}. Controlla prima di salvare.`);
  if (validIso(d.data) && d.data > today()) { warn = true; out.push(`La data letta (${esc(fmtD(d.data))}) è nel futuro: controlla il giorno.`); }
  else if (!validIso(d.data)) out.push('La data non si legge: controlla il giorno.');
  const dd = ['totale', 'contanti', 'elettronico', 'data', 'reparti'].filter(k => dub.has(k));
  if (dd.length) { warn = true; out.push(`Letto con qualche dubbio: ${dd.join(', ')}. Confronta con lo scontrino.`); }
  const ce = (+d.contanti || 0) + (+d.elettronico || 0) + (+d.nonRiscosso || 0);
  if (tot > 0 && ce > 0 && Math.abs(r2(ce) - tot) > .01 && (+d.contanti > 0) && (+d.elettronico > 0)) { warn = true; out.push(`Contanti ed elettronico fanno ${esc(EUR(r2(ce)))}, il totale ${esc(EUR(tot))}: controlla.`); }
  const sr = r2((d.reparti || []).reduce((s, r) => s + (+r.importo || 0), 0));
  if (tot > 0 && sr > 0 && Math.abs(sr - tot) > .01) { warn = true; out.push(`I reparti fanno ${esc(EUR(sr))}, il totale ${esc(EUR(tot))}.`); }
  if (d.nota) out.push(`Claude: ${esc(d.nota)}`);
  if (rimaste != null && rimaste <= 10) out.push(rimaste ? `Restano ${rimaste} foto questo mese.` : 'Le foto di questo mese sono finite.');
  return {warn, html: out.join(' ')};
}

/* ---------- una spesa (o un'altra entrata) ---------- */
/* pre: i dati già pronti (da una fattura: fornitore, numero, imponibile, IVA, totale, fe); poi: dopo il salvataggio */
function formSpesa(id, pre, poi) {
  const ex = id ? S.data.spese.get(id) : null;
  const st = ex
    ? {verso: ex.verso === 'entrata' ? 'entrata' : 'uscita', data: ex.data, descrizione: ex.descrizione || '', categoria: PN_CATN[ex.categoria] ? ex.categoria : 'altro', importo: pnIn(ex.importo), aliquota: String(+ex.aliquota || 0),
      pagamento: PN_PAGN[ex.pagamento] ? ex.pagamento : '', note: ex.note || '', fornitore: ex.fornitore || null, numero: ex.numero || '', imponibile: ex.imponibile ?? null, iva: ex.iva ?? null, fe: ex.fe || '', file: ex.file || ''}
    : {verso: 'uscita', data: today(), descrizione: '', categoria: 'altro', importo: '', aliquota: '0', pagamento: '', note: '', fornitore: null, numero: '', imponibile: null, iva: null, fe: '', file: '', ...(pre || {})};
  const daFattura = !!(st.fe || (st.imponibile != null && st.numero));
  const nettoTxt = () => {
    if (daFattura) return '';
    const i = pnNum(st.importo); if (!(i > 0)) return 'Senza fattura, o se non sai l’IVA, lascia «Nessuna»: conta tutto l’importo.';
    const n = pnSpNetto({importo: i, aliquota: +st.aliquota});
    return +st.aliquota > 0 ? `Senza IVA ${EUR(n)}, IVA ${EUR(r2(i - n))}.` : 'Senza fattura, o se non sai l’IVA, lascia «Nessuna»: conta tutto l’importo.';
  };
  const o = {form: true, st, ex,
    title: () => ex ? (st.verso === 'entrata' ? 'Entrata' : 'Spesa') : st.verso === 'entrata' ? 'Nuova entrata' : 'Nuova spesa',
    body: () => `${daFattura ? `<p class="note">${IC.receipt}<span>Dalla fattura${st.numero ? ' n. ' + esc(st.numero) : ''}${st.fornitore?.nome ? ' di ' + esc(st.fornitore.nome) : ''}: imponibile ${EUR(+st.imponibile || 0)}, IVA ${EUR(+st.iva || 0)}, totale ${EUR(pnNum(st.importo) || 0)}.</span></p>`
        : `<div class="fld"><span>Cos’è</span>${fseg('verso', st.verso, [['uscita', 'Spesa'], ['entrata', 'Entrata']])}</div>`}
      ${dateFld('data', 'Data', st.data)}
      <label class="fld"><span>Descrizione</span><input type="text" data-k="descrizione" value="${esc(st.descrizione)}" placeholder="${st.verso === 'entrata' ? 'Es. Rinfresco su ordinazione' : 'Es. Bolletta della luce'}" autocomplete="off"></label>
      ${st.verso === 'uscita' ? `<label class="fld"><span>Voce</span><select data-k="categoria">${PN_CAT.map(([v, x]) => opt(v, x, st.categoria)).join('')}</select><small class="hint">La merce per il bar non va qui: sono gli acquisti.</small></label>` : ''}
      ${daFattura ? '' : `<div class="g2"><label class="fld"><span>Importo, IVA compresa</span><input type="text" inputmode="decimal" data-k="importo" value="${esc(st.importo)}" placeholder="0,00" autocomplete="off"></label>
      <label class="fld"><span>IVA compresa</span><select data-k="aliquota">${PN_IVA.map(a => opt(String(a), a ? a + '%' : 'Nessuna', st.aliquota)).join('')}</select></label></div>
      <p class="hint" id="pn-sp-netto" style="margin:-6px 0 14px">${esc(nettoTxt())}</p>`}
      <label class="fld"><span>${st.verso === 'entrata' ? 'Incassata con' : 'Pagata con'}</span><select data-k="pagamento"><option value="">Non indicato</option>${PN_PAG.map(([v, x]) => opt(v, x, st.pagamento)).join('')}</select></label>
      <label class="fld"><span>Note</span><textarea data-k="note" rows="2" placeholder="Facoltative">${esc(st.note)}</textarea></label>
      <p class="err" id="ferr" role="alert"></p>`,
    foot: () => foot(ex ? 'Salva' : st.verso === 'entrata' ? 'Registra entrata' : 'Registra spesa'),
    onField: (k, oo) => {
      if (k === 'verso') { paintSheet(oo); $('.sh-head h2', oo.el).textContent = oo.title(); return; }
      if (k === 'importo' || k === 'aliquota') { const p = $('#pn-sp-netto', oo.el); if (p) p.textContent = nettoTxt(); }
    },
    onSave: async oo => {
      if (!guard()) return;
      if (!validIso(st.data)) return ferr(oo, 'Scegli la data.');
      if (st.data > addDays(today(), 366)) return ferr(oo, 'La data è troppo avanti: controllala.');
      const imp = pnNum(st.importo);
      if (!(imp > 0)) return ferr(oo, 'Scrivi l’importo.');
      if (imp > 1e6) return ferr(oo, 'L’importo sembra troppo alto: controllalo.');
      const descr = pnT(st.descrizione, 120);
      if (!descr && st.verso === 'entrata') return ferr(oo, 'Scrivi che entrata è.');
      const doc = {data: st.data, verso: st.verso, descrizione: descr, ...(st.verso === 'uscita' ? {categoria: PN_CATN[st.categoria] ? st.categoria : 'altro'} : {}), importo: r2(imp),
        ...(daFattura ? {imponibile: r2(+st.imponibile || 0), iva: r2(+st.iva || 0)} : {aliquota: +st.aliquota || 0}),
        pagamento: PN_PAGN[st.pagamento] ? st.pagamento : '', note: String(st.note || '').trim().slice(0, 300),
        ...(st.fornitore?.nome ? {fornitore: {nome: pnT(st.fornitore.nome, 80), piva: pnT(st.fornitore.piva, 20)}} : {}), ...(st.numero ? {numero: pnT(st.numero, 40)} : {}),
        ...(st.fe ? {fe: st.fe} : {}), ...(st.file ? {file: pnT(st.file, 120)} : {}), creato: ex?.creato || Date.now()};
      const nid = ex?.id || uid();
      if (route() === 'primanota') UI.pnMese = doc.data.slice(0, 7) > today().slice(0, 7) ? today().slice(0, 7) : doc.data.slice(0, 7);
      if (!(await put('spese', nid, doc))) return;
      oo.dirty = false; closeSheet(); buzz();
      toast(ex ? 'Salvato' : `${st.verso === 'entrata' ? 'Entrata registrata' : 'Spesa registrata'} nella Prima nota: ${EUR(doc.importo)}`);
      await poi?.(nid, doc);
    }};
  return openSheet(o);
}
/* --- dalla fattura di un fornitore che non è merce (luce, telefono, affitto…): la spesa già compilata --- */
function pnCatIndovina(f) {
  const s = norm(`${f.forn?.nome || ''} ${(f.righe || []).map(r => r.descr).join(' ')}`);
  const R = [['utenze', /\b(energia|luce|gas|acqua|idric|acquedott|elettric|kwh|smc|enel|a2a|hera|edison|iren|acea|plenitude|sorgenia|engie)/], ['telefono', /\b(telefon|internet|fibra|adsl|mobile|sim|tim|telecom|vodafone|wind|fastweb|iliad|tiscali|linkem|eolo)/],
    ['affitto', /\b(affitt|locazion|canone di locazione|pigione)/], ['banca', /\b(commission|pos\b|nexi|sumup|satispay|bancar|banca)/], ['manutenzione', /\b(riparaz|manutenz|assistenza tecnica|intervento tecnico|ricambi)/],
    ['servizi', /\b(commercialist|consulen|paghe|elaborazione|haccp|disinfest|derattizz|sanificaz|pulizi|assicuraz|vigilanza|software|abbonamento)/], ['attrezzature', /\b(noleggio|attrezzatur|macchin|arredo)/], ['tasse', /\b(tassa|tributo|tari|imposta di bollo)/]];
  return (R.find(([, re]) => re.test(s)) || ['altro'])[0];
}
function pnSpesaDaFattura(e, oFattura) {
  if (!guard() || !e?.f) return;
  const f = e.f, righe = f.righe || [], so = oFattura?.st || {};
  const fid = so.forn && so.forn !== '__new' ? so.forn : null, fo = fid ? S.data.fornitori.get(fid) : null;
  const nome = fo?.nome || (so.forn === '__new' && so.fnome) || f.forn?.nome || '', piva = fo?.piva || (so.forn === '__new' && so.fpiva) || f.forn?.piva || '';
  const numero = String(so.numero || f.numero || '').trim(), data = validIso(so.data) ? so.data : validIso(f.data) ? f.data : today();
  const imponibile = f.imponibile != null ? +f.imponibile : r2(righe.reduce((t, r) => t + (+r.totale || 0), 0));
  const iva = f.imposta != null ? +f.imposta : f.totale != null ? r2(+f.totale - imponibile) : 0;
  const totale = f.totale != null ? +f.totale : r2(imponibile + iva);
  if (!(totale > 0)) { toast('In questa fattura non trovo il totale: registra la spesa a mano dalla Prima nota.', true); return; }
  formSpesa(null, {data, descrizione: pnT(nome, 120), categoria: pnCatIndovina({...f, forn: {nome}}), importo: pnIn(totale), imponibile: r2(imponibile), iva: r2(iva),
    fornitore: {nome, piva: fePiva(piva) || ''}, numero, fe: e.key, file: e.file || '', pagamento: ''}, async () => {
    e.done = true; e.spesa = true; feAiMemo(e, 'via');
    if (e.posta) await fePostaClose();
    if (oFattura && stack.includes(oFattura)) { oFattura.dirty = false; while (stack.includes(oFattura)) closeSheet(); }
    refreshSheets(); bump();
  });
}
/* la fattura è già registrata come spesa? (stesso fornitore, numero e data) */
const pnSpesaDi = key => !!key && [...S.data.spese.values()].some(s => s.fe === key);

/* --- eliminare, con Annulla --- */
async function pnElimina(col, id) {
  if (!guard()) return;
  const x = S.data[col].get(id); if (!x) return;
  const cosa = col === 'incassi' ? (x.chiuso ? `il giorno di chiusura ${pnDiGiorno(id)}` : `l’incasso ${pnDiGiorno(id)} (${EUR(+x.totale)})`) : `«${pnSpTitolo(x)}» (${EUR(+x.importo)})`;
  if (!(await ask(`Elimino ${cosa} dalla Prima nota?`, 'Elimina', true))) return;
  if (!(await del(col, id))) return;
  toast(col === 'incassi' ? 'Incasso eliminato' : x.verso === 'entrata' ? 'Entrata eliminata' : 'Spesa eliminata', false, {label: 'Annulla', fn: async () => { if (await put(col, id, strip(x))) toast('Rimesso com’era'); }});
}

/* ---------- Excel: riepilogo, movimenti, incassi e spese per voce ---------- */
function pnExcel(da, a) {
  const asc = pnMovimenti(da, a).sort((p, q) => p.data.localeCompare(q.data) || p.ord - q.ord || p.t - q.t);
  const pagInc = x => [x.contanti != null ? `Contanti ${EUR(+x.contanti)}` : '', x.elettronico != null ? `elettronico ${EUR(+x.elettronico)}` : '', +x.nonRiscosso ? `non riscosso ${EUR(+x.nonRiscosso)}` : ''].filter(Boolean).join(' · ');
  const movimenti = asc.map(m => {
    if (m.k === 'inc') return [m.data, 'Entrata', 'Incasso del giorno', m.x.note || PN_FONTE[m.x.fonte] || 'Chiusura di cassa', '', pagInc(m.x), m.netto, null, r2(m.lordo - m.netto), m.lordo];
    if (m.k === 'doc') return [m.data, 'Uscita', 'Merce', (fornName(m.d.fornitoreId) || 'Fornitore non indicato') + (m.daPrezzare ? ' · prezzi da inserire' : ''), docName(m.d), '', null, m.netto, null, null];
    const s = m.s;
    return [m.data, m.entrata ? 'Entrata' : 'Uscita', m.entrata ? 'Altra entrata' : PN_CATN[s.categoria] || 'Altro', [pnSpTitolo(s), s.fornitore?.piva ? 'P.IVA ' + s.fornitore.piva : '', s.note].filter(Boolean).join(' · '),
      s.numero ? `Fattura n. ${s.numero}` : '', PN_PAGN[s.pagamento] || '', m.entrata ? m.netto : null, m.entrata ? null : m.netto, m.iva || null, m.lordo];
  });
  const c = pnConti(asc);
  const primaNota = {nome: 'Prima nota', colonne: [{titolo: 'Data', tipo: 'data', larghezza: 11}, {titolo: 'Movimento', larghezza: 11}, {titolo: 'Voce', larghezza: 22}, {titolo: 'Descrizione', larghezza: 42},
    {titolo: 'Documento', larghezza: 30}, {titolo: 'Pagamento', larghezza: 34}, {titolo: 'Entrate senza IVA', tipo: 'euro', larghezza: 15}, {titolo: 'Uscite senza IVA', tipo: 'euro', larghezza: 15},
    {titolo: 'IVA', tipo: 'euro', larghezza: 12}, {titolo: 'Totale con IVA', tipo: 'euro', larghezza: 15}],
    righe: movimenti, totali: {etichetta: 'Totale', colonne: [6, 7]},   // IVA e totale con IVA mescolano entrate e uscite: niente somma
    dopo: tot => movimenti.length ? [[], [{t: 'Resta, senza IVA', s: 'b'}, '', '', '', '', '', {f: `${xlRif(6, tot)}-${xlRif(7, tot)}`, v: r2(c.incNetto + c.entrate - c.merce - c.spese), s: XL_STILE.totEuro}]] : []};
  const incs = [...S.data.incassi.values()].filter(x => validIso(x.data) && x.data >= da && x.data <= a).sort((p, q) => p.data.localeCompare(q.data));
  const reps = []; for (const x of incs) for (const r of x.reparti || []) if (r.nome && !reps.some(n => norm(n) === norm(r.nome))) reps.push(r.nome);
  const giornoNome = d => parseIso(d).toLocaleDateString('it-IT', {weekday: 'long', timeZone: 'UTC'});
  const incassi = {nome: 'Incassi', colonne: [{titolo: 'Data', tipo: 'data', larghezza: 11}, {titolo: 'Giorno', larghezza: 11}, {titolo: 'Totale con IVA', tipo: 'euro', larghezza: 15}, {titolo: 'Contanti', tipo: 'euro', larghezza: 13},
    {titolo: 'Elettronico', tipo: 'euro', larghezza: 13}, {titolo: 'Non riscosso', tipo: 'euro', larghezza: 13}, {titolo: 'Senza IVA', tipo: 'euro', larghezza: 13}, ...reps.map(n => ({titolo: n, tipo: 'euro', larghezza: Math.max(12, Math.min(22, n.length + 4))})),
    {titolo: 'Scontrini', tipo: 'numero', larghezza: 10}, {titolo: 'Note', larghezza: 30}, {titolo: 'Da dove', larghezza: 26}],
    righe: incs.map(x => x.chiuso ? [x.data, giornoNome(x.data), null, null, null, null, null, ...reps.map(() => null), null, ['Chiuso', x.note].filter(Boolean).join(' · '), '']
      : [x.data, giornoNome(x.data), r2(x.totale), x.contanti != null ? r2(x.contanti) : null, x.elettronico != null ? r2(x.elettronico) : null, +x.nonRiscosso ? r2(x.nonRiscosso) : null, pnSenzaIva(x),
        ...reps.map(n => { const r = (x.reparti || []).find(y => norm(y.nome) === norm(n)); return r ? r2(r.importo) : null; }), +x.documenti || null, x.note || '', PN_FONTE[x.fonte] || '']),
    totali: {etichetta: 'Totale', colonne: [2, 3, 4, 5, 6, ...reps.map((_, i) => 7 + i), 7 + reps.length]}};
  const mesi = []; for (let m = da.slice(0, 7); m <= a.slice(0, 7); m = hcMeseSposta(m, 1)) mesi.push(m);
  const riep = mesi.map(m => { const k = pnConti(pnMovimenti(m + '-01' < da ? da : m + '-01', pnFine(m) > a ? a : pnFine(m))); return [cap(hcMeseNome(m)), k.incLordo, k.incNetto, k.entrate || null, k.merce, k.spese, k.resta]; });
  const riepilogo = {nome: 'Riepilogo', filtri: false, colonne: [{titolo: 'Mese', larghezza: 18}, {titolo: 'Incassi con IVA', tipo: 'euro', larghezza: 16}, {titolo: 'Incassi senza IVA', tipo: 'euro', larghezza: 16},
    {titolo: 'Altre entrate', tipo: 'euro', larghezza: 14}, {titolo: 'Merce', tipo: 'euro', larghezza: 14}, {titolo: 'Spese generali', tipo: 'euro', larghezza: 15}, {titolo: 'Resta', tipo: 'euro', larghezza: 14}],
    righe: riep, totali: mesi.length > 1 ? {etichetta: 'Totale', colonne: [1, 2, 3, 4, 5, 6]} : null,
    dopo: () => [[], [{t: `${cfg().nome ? cfg().nome + ' · ' : ''}Prima nota dal ${fmtD(da)} al ${fmtD(a)}`, s: 'b'}],
      [{t: 'Importi senza IVA. Gli incassi si scorporano con le aliquote della chiusura di cassa o, se mancano, con l’IVA sulle vendite delle Impostazioni (' + num(cfg().iva) + '%).', s: 'nota'}],
      [{t: 'La merce sono gli acquisti registrati (fatture, DDT e scontrini), senza quelli solo per lo storico dei prezzi. Non è la contabilità del commercialista.', s: 'nota'}],
      [{t: `Esportato da Barista Flow il ${fmtD(today())}.`, s: 'nota'}]]};
  const voci = PN_CAT.map(([v, n]) => { const ss = asc.filter(m => m.k === 'sp' && !m.entrata && (PN_CATN[m.s.categoria] ? m.s.categoria : 'altro') === v); return ss.length ? [n, ss.length, r2(ss.reduce((t, m) => t + m.netto, 0)), r2(ss.reduce((t, m) => t + (m.iva || 0), 0)), r2(ss.reduce((t, m) => t + m.lordo, 0))] : null; }).filter(Boolean);
  const perVoce = {nome: 'Spese per voce', filtri: false, colonne: [{titolo: 'Voce', larghezza: 28}, {titolo: 'Quante', tipo: 'numero', larghezza: 9}, {titolo: 'Senza IVA', tipo: 'euro', larghezza: 14}, {titolo: 'IVA', tipo: 'euro', larghezza: 12}, {titolo: 'Con IVA', tipo: 'euro', larghezza: 14}],
    righe: voci, totali: voci.length ? {etichetta: 'Totale', colonne: [1, 2, 3, 4]} : null};
  return xlsx([riepilogo, primaNota, incassi, perVoce], {titolo: `Prima nota dal ${fmtD(da)} al ${fmtD(a)}`});
}
function sheetPnExcel() {
  const t = today(), mese = pnMese(), anno = mese.slice(0, 4), fine = pnFine(mese) > t ? t : pnFine(mese);
  const st = {per: 'mese', da: mese + '-01', a: fine};
  openSheet({small: true, form: true, st, title: 'Esporta in Excel',
    body: () => `<p class="muted" style="margin-top:0">Un file Excel con il riepilogo, tutti i movimenti, gli incassi giorno per giorno e le spese per voce. Si apre con Excel, Numbers o Fogli Google, e lo puoi mandare al commercialista.</p>
      <div class="fld"><span>Periodo</span>${fseg('per', st.per, [['mese', cap(hcMeseNome(mese))], ['anno', `Tutto il ${anno}`], ['altro', 'Altro']])}</div>
      <div class="g2" ${st.per === 'altro' ? '' : 'hidden'}><label class="fld"><span>Dal</span><input type="date" data-k="da" value="${esc(st.da)}"></label><label class="fld"><span>Al</span><input type="date" data-k="a" value="${esc(st.a)}"></label></div>
      <p class="err" id="ferr" role="alert"></p>`,
    foot: () => `<button type="button" class="btn" data-act="close">Annulla</button><button type="button" class="btn pri" data-act="save">${IC.down}Scarica il file</button>`,
    onField: (k, oo) => { if (k === 'per') paintSheet(oo); },
    onSave: async oo => {
      let da, a, nome;
      if (st.per === 'anno') { da = anno + '-01-01'; a = anno === t.slice(0, 4) ? t : anno + '-12-31'; nome = anno; }
      else if (st.per === 'altro') {
        if (!validIso(st.da) || !validIso(st.a)) return ferr(oo, 'Scegli le due date.');
        [da, a] = st.da <= st.a ? [st.da, st.a] : [st.a, st.da];
        if (daysBetween(da, a) > 3660) return ferr(oo, 'Al massimo dieci anni alla volta.');
        nome = `dal ${fmtD(da)} al ${fmtD(a)}`;
      } else { da = mese + '-01'; a = fine; nome = hcMeseNome(mese); }
      const bytes = pnExcel(da, a);
      oo.dirty = false; closeSheet();
      await saveFile(`Prima nota ${cfg().nome ? cfg().nome + ' ' : ''}${nome}.xlsx`, bytes);
    }});
}
