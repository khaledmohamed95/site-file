const CACHE = 'site-file-v2';
const ASSETS = ['./', './index.html', './app.js', './app.css', './manifest.webmanifest',
    './icon-192.png', './icon-512.png', './icon-maskable-512.png', './apple-touch-icon.png'];

self.addEventListener('install', (event) => {
    event.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(ASSETS)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (event) => {
    event.waitUntil(caches.keys()
        .then((keys) => Promise.all(keys.filter((key) => key !== CACHE).map((key) => caches.delete(key))))
        .then(() => self.clients.claim()));
});

self.addEventListener('fetch', (event) => {
    const request = event.request;
    if (request.method !== 'GET') return;
    const url = new URL(request.url);
    if (url.origin !== self.location.origin) return;
    event.respondWith((async () => {
        const cache = await caches.open(CACHE);
        const cached = await cache.match(request, { ignoreSearch: true });
        if (cached) {
            fetch(request).then((response) => { if (response.ok) cache.put(request, response.clone()); }).catch(() => {});
            return cached;
        }
        try {
            const response = await fetch(request);
            if (response.ok && response.type === 'basic') cache.put(request, response.clone());
            return response;
        } catch (error) {
            const fallback = await cache.match('./index.html');
            if (fallback) return fallback;
            throw error;
        }
    })());
});
