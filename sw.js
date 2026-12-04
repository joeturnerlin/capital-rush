// The deploy script stamps VERSION from the runtime files. A waiting worker keeps
// a complete new release ready without changing the files under an open game.
const VERSION = 'capital-rush-deploy-51a3652b1a39fab679a7c58c4779e72f89dc64a7c810a3f4c6bb54464f04178e';
const FILES = [
  './', 'index.html', 'styles.css', 'manifest.webmanifest', 'mnemonics/mnemonics.json',
  'src/main.js', 'src/game.js', 'src/lesson.js', 'src/audio.js', 'src/fx.js', 'src/map.js', 'src/matcher.js',
  'src/mnem.js', 'src/voice.js', 'audio/voice/index.json', 'src/scheduler.js', 'src/store.js', 'src/data/capitals.js', 'vendor/data/world.js',
  'vendor/fonts/fredoka-latin-500-normal.woff2', 'vendor/fonts/fredoka-latin-700-normal.woff2', 'vendor/fonts/lilita-one-latin-400-normal.woff2',
  'icons/apple-touch-icon.png', 'icons/icon-192.png', 'icons/icon-512.png', 'icons/icon-maskable-512.png', 'icons/julian-walk.png',
];
const scopeSuffix = ':' + self.registration.scope;
const cacheName = VERSION + scopeSuffix;

self.addEventListener('install', (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(cacheName);
    const request = (file) => new Request(new URL(file, self.registration.scope), { cache: 'reload' });
    await cache.addAll(FILES.map(request));
    // Old tabs keep this release's voice assets even if a newer deploy drops a line.
    const index = await (await cache.match(request('audio/voice/index.json'))).json();
    await cache.addAll([...new Set(Object.values(index))].map((file) => request('audio/voice/' + file)));
  })());
});
self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    for (const key of await caches.keys()) {
      if (key === 'capital-rush-v1' || key === 'capital-rush-v2' || (key !== cacheName && key.startsWith('capital-rush-') && key.endsWith(scopeSuffix))) {
        await caches.delete(key);
      }
    }
    await self.clients.claim();
  })());
});
self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET' || !request.url.startsWith(self.registration.scope)) return;
  event.respondWith((async () => {
    const cache = await caches.open(cacheName);
    const hit = await cache.match(request, { ignoreSearch: true });
    if (hit) return hit;
    return fetch(request);
  })());
});
