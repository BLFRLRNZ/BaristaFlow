/* Barista Flow: lavoro senza rete. Prima prova la rete (così l'app è sempre aggiornata), se manca usa la copia salvata.
   Alla rete chiede sempre se il file è cambiato, invece di fidarsi della copia del browser: un aggiornamento arriva alla prima apertura. */
const CACHE = 'barista-flow-v3';
const CORE = ['./', './index.html', './manifest.webmanifest', './icone/icon.svg', './icone/icon-192.png', './icone/icon-512.png'];
self.addEventListener('install', e => { e.waitUntil(caches.open(CACHE).then(c => c.addAll(CORE)).then(() => self.skipWaiting())); });
// le voci dell'assistente (barista-flow-voci) restano: pesano decine di MB e si scaricano una volta sola
self.addEventListener('activate', e => { e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== CACHE && !k.startsWith('barista-flow-voci')).map(k => caches.delete(k)))).then(() => self.clients.claim())); });
self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== location.origin) return;
  if (url.pathname.includes('/vendor/espeak/')) return;   // espeak delle voci: lo tiene già la cache delle voci, una copia basta
  const fresh = req.mode === 'navigate' ? fetch(req.url, {cache: 'no-cache', credentials: 'same-origin'}) : fetch(req, {cache: 'no-cache'});
  e.respondWith(fresh.then(res => {
    if (res.ok || res.type === 'opaque') { const copy = res.clone(); caches.open(CACHE).then(c => c.put(req, copy)); }
    return res;
  }).catch(async () => (await caches.match(req)) || (req.mode === 'navigate' ? await caches.match('./index.html') : undefined) || Response.error()));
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
