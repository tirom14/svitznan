/* Офлайн-кеш: гра працює без інтернету після першого відкриття з сайту */
const CACHE = 'math-owl-cache-v0.4.1';
const FILES = ['./', './index.html', './style.css', './game.js', './manifest.json', './icon.svg'];
self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET') return;
  /* звук/відео й чужі сайти браузер бере сам (Range-запити та зовнішні картинки не чіпаємо) */
  if (e.request.destination === 'audio' || e.request.destination === 'video' || e.request.headers.has('range') || new URL(e.request.url).origin !== self.location.origin) return;
  /* спершу мережа з перевіркою свіжості (cache:'no-cache' — щоб хостинг/браузер не віддавали застарілі файли), без мережі — кеш */
  e.respondWith(fetch(e.request, { cache: 'no-cache' }).then((r) => {
    const copy = r.clone();
    caches.open(CACHE).then((c) => c.put(e.request, copy));
    return r;
  }).catch(() => caches.match(e.request, { ignoreSearch: true }).then((m) => m || caches.match('./index.html'))));
});
