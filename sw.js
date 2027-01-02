// Service worker FOSTETIK: simpan semua file inti agar aplikasi bisa dibuka tanpa internet.
const CACHE = 'fostetik-v45';

const CORE = [
  '/',
  '/index.html',
  '/css/styles.css',
  '/js/app.js',
  '/js/processor.js',
  '/js/zip.js',
  '/js/pdf.js',
  '/js/quota.js',
  '/js/prefs.js',
  '/js/renamer.js',
  '/js/renamer-ui.js',
  '/js/image-apps.js',
  '/js/image-apps.min.js',
  '/js/site.js',
  '/robots.txt',
  '/sitemap.xml',
  '/llms.txt',
  '/manifest.webmanifest',
  '/icons/favicon.ico',
  '/icons/logo.png',
  '/icons/logo.webp',
  '/icons/icon-192.png',
  '/icons/icon-512.png',
  '/icons/icon-maskable-512.png',
  '/icons/apple-touch-icon.png',
  '/fonts/plus-jakarta-sans-400.woff2',
  '/fonts/plus-jakarta-sans-500.woff2',
  '/fonts/plus-jakarta-sans-600.woff2',
  '/fonts/plus-jakarta-sans-700.woff2',
  '/fonts/plus-jakarta-sans-800.woff2',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(CACHE)
      .then((cache) => cache.addAll(CORE))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((key) => key !== CACHE).map((key) => caches.delete(key))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  if (url.pathname.startsWith('/api/')) return;

  event.respondWith(
    (async () => {
      const cache = await caches.open(CACHE);

      // Halaman utama dan semua alamat aplikasi: coba internet dulu, lalu pakai simpanan saat offline.
      if (req.mode === 'navigate') {
        try {
          const res = await fetch(req);
          if (res && res.ok) {
            cache.put('/index.html', res.clone()).catch(() => {});
            return res;
          }
          throw new Error('respons tidak ok');
        } catch (err) {
          const fallback = (await cache.match('/index.html')) || (await cache.match('/'));
          if (fallback) return fallback;
          throw err;
        }
      }

      const cached = await cache.match(req, { ignoreSearch: true });
      if (cached) return cached;
      try {
        const res = await fetch(req);
        if (res && res.ok && res.type === 'basic') {
          cache.put(req, res.clone()).catch(() => {});
        }
        return res;
      } catch (err) {
        const fallback = await cache.match('/index.html');
        if (fallback) return fallback;
        throw err;
      }
    })()
  );
});
