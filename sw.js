/* Çevrimdışı çalışma: uygulama kabuğunu önbellekler. Sürüm değişince eski önbellek silinir. */
const CACHE = 'yks-asistan-v8';
const FILES = ['./', 'index.html', 'index_eski.html', 'styles.css', 'styles-yeni.css', 'data.js', 'engine.js', 'app.js', 'app-yeni.js', 'manifest.webmanifest', 'icon.svg'];
self.addEventListener('install', e => { e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES)).then(() => self.skipWaiting())); });
self.addEventListener('activate', e => { e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim())); });
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return; // GitHub eşitleme istekleri önbelleğe alınmaz
  // Ağ öncelikli (güncellemeler gelsin), ağ yoksa önbellek.
  e.respondWith(fetch(e.request).then(r => { const copy = r.clone(); caches.open(CACHE).then(c => c.put(e.request, copy)); return r; })
    .catch(() => caches.match(e.request, { ignoreSearch: true }).then(r => r || caches.match('index.html'))));
});
