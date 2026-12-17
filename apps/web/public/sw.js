/* AidCare service worker — offline emergency guidance (FR-OFF-03) and the offline app shell (FR-OFF-01).
 * It caches: the static /emergency page, the HTML shells of /app (patients) and /app/sync, and Next's immutable /_next/static
 * files. Those pages are static and load all data in the browser, so their HTML holds no patient data. It never caches API
 * responses or any other page, and it only handles same-origin GET requests. */
const CACHE = 'aid-static-v3';
const GUIDE = '/emergency';
const SHELLS = [GUIDE, '/app', '/app/sync'];
const ASSETS = ['/fonts/poppins-400-latin.woff2', '/fonts/poppins-500-latin.woff2', '/fonts/poppins-600-latin.woff2', '/fonts/inter-latin.woff2', '/fonts/inter-dotbelow.woff2', '/fonts/inter-ext.woff2'];

self.addEventListener('install', (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    for (const page of SHELLS) {
      try {
        const res = await fetch(page, { cache: 'reload' });
        if (!res.ok) continue;
        await cache.put(page, res.clone());
        const html = await res.text();
        const assets = [...new Set([...html.matchAll(/["'(](\/_next\/static\/[^"'()\s]+)/g)].map((m) => m[1]))];
        await Promise.all(assets.map((u) => cache.add(u).catch(() => undefined)));   // a missing asset must not block install
      } catch { /* the guidance page still installs if a shell cannot be fetched */ }
    }
    await Promise.all(ASSETS.map((u) => cache.add(u).catch(() => undefined)));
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

  if (url.pathname.startsWith('/_next/static/') || ASSETS.includes(url.pathname)) {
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
        if (SHELLS.includes(url.pathname) && res.ok) (await caches.open(CACHE)).put(url.pathname, res.clone());
        return res;
      } catch {
        // Offline: a cached shell for that page, or — for any other page — the guidance page instead of a browser error.
        const shell = SHELLS.includes(url.pathname) ? await caches.match(url.pathname) : undefined;
        return shell ?? (await caches.match(GUIDE)) ?? Response.error();
      }
    })());
  }
});
