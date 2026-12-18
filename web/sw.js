/* Network-first cache of the app shell so the hosted web version works offline. */
const CACHE = 'quizzy-v3';
const SHELL = ['./', 'index.html', 'css/style.css', 'js/store.js', 'js/parser.js', 'js/sources.js',
  'js/lightbox.js', 'js/sample.js', 'js/app.js', 'icon.svg', 'icon-512.png', 'manifest.webmanifest'];

self.addEventListener('install', e => e.waitUntil(caches.open(CACHE).then(c => c.addAll(SHELL)).then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(self.clients.claim()));
self.addEventListener('fetch', e => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin) return; // quiz images go straight to the network
  e.respondWith(
    fetch(e.request)
      .then(res => { const copy = res.clone(); caches.open(CACHE).then(c => c.put(e.request, copy)); return res; })
      .catch(() => caches.match(e.request))
  );
});
