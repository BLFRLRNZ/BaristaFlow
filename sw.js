/* Barista Flow: lavoro senza rete, e apertura veloce anche con la rete lenta.
   L'app (la pagina): se c'è una copia salvata, la rete ha 2,5 secondi per darla tutta; se non ce la fa (rete lenta, Wi-Fi
   che non porta a Internet, segnale debole nel locale) si apre la copia salvata e la nuova finisce di scaricarsi intanto,
   per la prossima apertura: l'app dice «C'è una versione nuova» (checkVersion) e «Aggiorna» la apre subito. Prima la pagina
   aspettava la rete senza limite, ed era la schermata nera all'apertura.
   Si salva solo una pagina che è davvero l'app: una risposta sbagliata del sito (404, 500, una pagina d'errore) non
   sostituisce la copia buona, e nemmeno una risposta vecchia arrivata tardi (partita prima di quella già salvata).
   '/', 'index.html' e con '?…' sono la stessa pagina, salvata una volta sola: quello che scarica checkVersion è quello che si apre.
   Il resto (icone, caratteri, librerie): la copia salvata subito, e intanto si chiede alla rete se è cambiato. Quello che
   l'app chiede esplicitamente fresco (cache: 'no-cache', come checkVersion) va prima alla rete. */
const CACHE = 'barista-flow-v4';
const ATTESA = 2500;
const BASE = new URL('./', location.href).pathname, PAGINA = new URL('./index.html', location.href).href;
const CORE = ['./index.html', './manifest.webmanifest', './icone/icon.svg', './icone/icon-192.png', './icone/icon-512.png'];
const PARTITA = new Map();   // indirizzo salvato → quando era partita la richiesta che l'ha portato
self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(CORE.map(u => new Request(u, {cache: 'reload'})))).then(() => self.skipWaiting()));
});
// le voci dell'assistente (barista-flow-voci) restano: pesano decine di MB e si scaricano una volta sola
self.addEventListener('activate', e => { e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== CACHE && !k.startsWith('barista-flow-voci')).map(k => caches.delete(k)))).then(() => self.clients.claim())); });
self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== location.origin) return;
  if (url.pathname.includes('/vendor/espeak/')) return;   // espeak delle voci: lo tiene già la cache delle voci, una copia basta
  const pagina = req.mode === 'navigate', fresco = ['no-cache', 'no-store', 'reload'].includes(req.cache), partita = Date.now();
  const app = url.pathname === BASE || url.pathname === BASE + 'index.html', chiave = app ? PAGINA : req.url;
  let buona = false;   // la risposta della rete si può usare (e salvare)
  // dalla rete, tutta: si risolve quando è letta fino in fondo e salvata
  const rete = (pagina ? fetch(req.url, {cache: 'no-cache', credentials: 'same-origin'}) : fetch(req, {cache: 'no-cache'})).then(async res => {
    if (!res.ok) return res;
    const corpo = await res.arrayBuffer(), testata = new Headers(res.headers);
    ['content-encoding', 'content-length', 'transfer-encoding'].forEach(h => testata.delete(h));   // il corpo qui è già decompresso
    const copia = () => new Response(corpo, {status: res.status, statusText: res.statusText, headers: testata});
    buona = !app || new TextDecoder().decode(corpo).includes('name="barista-versione"');
    if (buona && !(PARTITA.get(chiave) > partita)) {
      PARTITA.set(chiave, partita);
      await (await caches.open(CACHE)).put(chiave, copia());
    }
    return copia();
  });
  e.waitUntil(rete.then(() => {}, () => {}));   // la copia nuova finisce di salvarsi anche se si risponde con quella di prima
  e.respondWith((async () => {
    const propria = await caches.match(chiave), salvata = propria || (pagina ? await caches.match(PAGINA) : undefined);
    if (!salvata) return rete.catch(() => Response.error());
    if (!propria) return rete.catch(() => salvata);   // un'altra pagina, mai salvata: si aspetta la rete, e senza rete si apre l'app
    const meglio = res => (buona ? res : salvata);
    if (!pagina && !fresco) return salvata;
    if (!pagina) return rete.then(meglio, () => salvata);
    return Promise.race([rete.then(meglio, () => salvata), new Promise(ok => setTimeout(() => ok(salvata), ATTESA))]);
  })());
});

/* notifiche di Barista Flow, mandate dallo script di Google anche quando l'app è chiusa */
self.addEventListener('push', e => {
  let d = {};
  try { d = e.data ? e.data.json() : {}; } catch { d = {body: e.data ? e.data.text() : ''}; }
  e.waitUntil(self.registration.showNotification(d.title || 'Barista Flow', {
    body: d.body || 'Apri Barista Flow per vedere cosa c’è da fare oggi.',
    tag: d.tag || 'barista-flow', icon: 'icone/icon-192.png', badge: 'icone/icon-192.png',
    data: {url: d.url || './#oggi'}
  }));
});
self.addEventListener('notificationclick', e => {
  e.notification.close();
  const url = new URL((e.notification.data && e.notification.data.url) || './#oggi', self.registration.scope);
  e.waitUntil(self.clients.matchAll({type: 'window', includeUncontrolled: true}).then(list => {
    const c = list.find(w => w.url.startsWith(self.registration.scope));
    if (c) { c.postMessage({tipo: 'apri', hash: url.hash}); return c.focus(); }
    return self.clients.openWindow(url.href);
  }));
});
