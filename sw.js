const CACHE = 'daystudy-shell-v13';
const SHELL = [
  './ui/mobile.css',
  './ui/motion.css',
  './ui/motion.js',
  './ui/ribbons.js',
  './ui/applause.png',
  './ui/panels.css',
  './ui/cards.css',
  './ui/cards.js',
  './ui/skin-policy.js',
  './ui/skins.js',
  './ui/skins.css',
  ...Array.from({ length: 9 }, (_, i) => `./ui/skins/${i + 1}.jpg`),
  ...Array.from({ length: 10 }, (_, i) => `./ui/skins/r${i + 1}.jpg`),
  './ui/dusk.webp',
  './ui/panels.js',
  './ui/settings.js',
  './ui/updates.js',
  './ui/common.js',
  './ui/model.js',
  './ui/tasks.js',
  './ui/charts.js',
  './ui/focus.js',
  './ui/device.js',
  './ui/profile.js',
  './ui/main.js',
  './index.html',
  './study.js',
  './ambience.js',
  './ui/audio/clock.ogg',
  './ui/audio/rain.ogg',
  './ui/room.js',
  './ui/calendar.js',
  './manifest.json',
  './icons/icon-192.png',
  './icons/icon-512.png',
];
const assetUrls = new Set(SHELL.map((path) => new URL(path, self.registration.scope).href));

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(SHELL)));
});
self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((key) => key.startsWith('daystudy-shell-') && key !== CACHE)
            .map((key) => caches.delete(key)),
        ),
      ),
  );
});
self.addEventListener('fetch', (event) => {
  if (event.request.method !== 'GET') return;
  const url = new URL(event.request.url);
  if (url.origin !== self.location.origin) return;
  const home = new URL(self.registration.scope);
  const isHome =
    event.request.mode === 'navigate' &&
    (url.pathname === home.pathname || url.pathname === home.pathname + 'index.html');
  if (!isHome && !assetUrls.has(url.href)) return;
  // Serve the HTML and its assets from the same installed shell version.
  event.respondWith(
    caches
      .open(CACHE)
      .then(
        async (cache) => (await cache.match(isHome ? './index.html' : event.request)) || fetch(event.request),
      ),
  );
});
