/* AidCare service worker — offline emergency guidance only (FR-OFF-03).
 * It caches exactly two things: the static /emergency page (with its CSS/JS) and Next's immutable /_next/static files.
 * It never caches API responses, patient data or any other page, and it only handles same-origin GET requests. */
const CACHE = 'aid-static-v1';
const GUIDE = '/emergency';

self.addEventListener('install', (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    const res = await fetch(GUIDE, { cache: 'reload' });
    await cache.put(GUIDE, res.clone());
    const html = await res.text();
    const assets = [...new Set([...html.matchAll(/["'(](\/_next\/static\/[^"'()\s]+)/g)].map((m) => m[1]))];
    await Promise.all(assets.map((u) => cache.add(u).catch(() => undefined)));       // a missing asset must not block install
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    for (const k of await caches.keys()) if (k !== CACHE) await caches.delete(k);
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  if (url.pathname.startsWith('/_next/static/')) {
    event.respondWith((async () => {
      const cache = await caches.open(CACHE);
      const hit = await cache.match(req);
      if (hit) return hit;
      const res = await fetch(req);
      if (res.ok) cache.put(req, res.clone());
      return res;
    })());
    return;
  }

  if (req.mode === 'navigate') {
    event.respondWith((async () => {
      try {
        const res = await fetch(req);
        if (url.pathname === GUIDE && res.ok) (await caches.open(CACHE)).put(GUIDE, res.clone());
        return res;
      } catch {
        // Offline: the guidance page itself, or — for any other page — the guidance page instead of a browser error.
        return (await caches.match(GUIDE)) ?? Response.error();
      }
    })());
  }
});
