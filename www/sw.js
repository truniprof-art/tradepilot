// Service worker для веб/PWA-версії: усе працює офлайн (cache-first для статики)
const CACHE = 'tradepilot-v1.4.0';
const ASSETS = [
  './', 'index.html', 'manifest.webmanifest', 'css/app.css',
  'js/app.js', 'js/store.js', 'js/db.js', 'js/util.js', 'js/ui.js', 'js/charts.js', 'js/native.js', 'js/io.js', 'js/sync.js',
  'js/views/common.js', 'js/views/home.js', 'js/views/outlets.js', 'js/views/outlet.js', 'js/views/plan.js', 'js/views/stats.js', 'js/views/more.js', 'js/views/tasks.js',
  'vendor/capacitor.js', 'vendor/xlsx.full.min.js', 'vendor/jspdf.umd.min.js', 'vendor/jspdf.plugin.autotable.min.js',
  'fonts/fira-xc-cyrillic-600.woff2', 'fonts/fira-xc-cyrillic-700.woff2', 'fonts/fira-xc-latin-600.woff2', 'fonts/fira-xc-latin-700.woff2', 'fonts/DejaVuSans.ttf', 'fonts/DejaVuSans-Bold.ttf',
  'icons/icon-192.png', 'icons/icon-512.png', 'icons/icon-maskable-512.png',
];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(ASSETS)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== location.origin) return; // запити до сервера синхронізації не кешуємо
  e.respondWith(
    caches.match(req, { ignoreSearch: true }).then((hit) => hit || fetch(req).then((res) => {
      if (res.ok) { const copy = res.clone(); caches.open(CACHE).then((c) => c.put(req, copy)); }
      return res;
    }).catch(() => caches.match('index.html')))
  );
});
