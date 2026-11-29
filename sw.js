// Offline cache for the home-screen app. Serves from cache first, refreshes the cache in the background,
// so a new version shows up the next time the app is opened. Bump VERSION to drop old caches.
const VERSION = 'capital-rush-v2';
const FILES = [
  './', 'index.html', 'styles.css', 'manifest.webmanifest', 'mnemonics/mnemonics.json',
  'src/main.js', 'src/game.js', 'src/lesson.js', 'src/audio.js', 'src/fx.js', 'src/map.js', 'src/matcher.js',
  'src/mnem.js', 'src/voice.js', 'audio/voice/index.json', 'src/scheduler.js', 'src/store.js', 'src/data/capitals.js', 'vendor/data/world.js',
  'vendor/fonts/fredoka-latin-500-normal.woff2', 'vendor/fonts/fredoka-latin-700-normal.woff2', 'vendor/fonts/lilita-one-latin-400-normal.woff2',
  'icons/apple-touch-icon.png', 'icons/icon-192.png', 'icons/icon-512.png',
];
self.addEventListener('install', (e) => { e.waitUntil(caches.open(VERSION).then((c) => c.addAll(FILES)).then(() => self.skipWaiting())); });
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== VERSION).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
  e.respondWith(caches.open(VERSION).then(async (cache) => {
    const hit = await cache.match(e.request, { ignoreSearch: true });
    const fresh = fetch(e.request).then((r) => { if (r.ok) cache.put(e.request, r.clone()); return r; }).catch(() => hit);
    return hit || fresh;
  }));
});
