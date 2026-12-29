const SHELL = 'lifeos-shell-v1';

self.addEventListener('install', event => {
  event.waitUntil((async () => {
    const cache = await caches.open(SHELL);
    const root = await fetch('/', { cache: 'reload' });
    if (!root.ok) throw new Error('App shell unavailable');
    const html = await root.clone().text();
    const assets = [...html.matchAll(/(?:src|href)="(\/assets\/[^"]+)"/g)].map(match => match[1]);
    await cache.addAll(['/InterVariable.woff2', '/icon.svg', '/apple-touch-icon.png', '/manifest.webmanifest', ...assets]);
    await cache.put('/', root);
  })());
});

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    const names = await caches.keys();
    await Promise.all(names.filter(name => name !== SHELL).map(name => caches.delete(name)));
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', event => {
  const { request } = event;
  const url = new URL(request.url);
  if (request.method !== 'GET' || url.origin !== self.location.origin ||
      url.pathname === '/api' || url.pathname.startsWith('/api/')) return;
  const navigation = request.mode === 'navigate';
  if (!navigation && !/^\/(assets\/|InterVariable\.woff2$|icon\.svg$|apple-touch-icon\.png$|manifest\.webmanifest$)/.test(url.pathname)) return;

  event.respondWith((async () => {
    const key = navigation ? '/' : request;
    try {
      const response = await fetch(request);
      if (response.ok && (navigation ? url.pathname === '/' : true)) {
        try {
          const cache = await caches.open(SHELL);
          await cache.put(key, response.clone());
        } catch (error) {
          console.warn('App shell cache unavailable', error);
        }
      }
      if (response.status < 500) return response;
      return await caches.match(key) ?? response;
    } catch {
      return await caches.match(key) ?? Response.error();
    }
  })());
});
