const cacheName = 'bench-quest-v2.6.1';
const shell = ['./', './index.html', './style.css', './app.js', './app.webmanifest', './icon-192.png', './icon-512.png'];
self.addEventListener('install', event => event.waitUntil((async () => {
  const cache = await caches.open(cacheName);
  await cache.addAll(shell.map(url => new Request(new URL(url, self.registration.scope), {cache:'reload'})));
  await self.skipWaiting();
})()));
self.addEventListener('activate', event => event.waitUntil((async () => {
  const keys = await caches.keys();
  await Promise.all(keys.filter(key => key.startsWith('bench-quest-') && key !== cacheName).map(key => caches.delete(key)));
  await self.clients.claim();
})()));
self.addEventListener('fetch', event => {
  const request = event.request;
  const url = new URL(request.url);
  if (request.method !== 'GET' || url.origin !== self.location.origin) return;
  const page = request.mode === 'navigate';
  const asset = shell.find(path => new URL(path, self.registration.scope).pathname === url.pathname);
  if (!page && !asset) return;
  event.respondWith((async () => {
    const cache = await caches.open(cacheName);
    const fallback = new URL(page ? './index.html' : asset, self.registration.scope);
    try {
      const response = await fetch(request, {cache:'no-cache'});
      if (response.ok) await cache.put(fallback, response.clone());
      return response;
    } catch (error) {
      const stored = await cache.match(fallback);
      if (stored) return stored;
      throw error;
    }
  })());
});
