// Network-first with cache fallback: online you always get fresh files (code + schedule), offline the last copy is used.
// Every response is stamped with x-source (network|cache) and x-fetched-at (when it was last fetched from the network),
// so the app can tell whether THIS open got fresh files. See probeBuild() in app.js.
const CACHE = 'pt-v2';
const SHELL = ['./', 'index.html', 'style.css', 'app.js', 'data/schedule.js', 'manifest.webmanifest', 'icon.svg'];

function stamp(res, source, at) {
  const h = new Headers(res.headers); h.set('x-source', source); h.set('x-fetched-at', at);
  return res.blob().then(b => new Response(b, { status: res.status, statusText: res.statusText, headers: h }));
}

self.addEventListener('install', e => {
  e.waitUntil(
    caches.open(CACHE)
      .then(c => Promise.all(SHELL.map(u => fetch(u, { cache: 'reload' })
        .then(r => r.ok ? stamp(r, 'network', new Date().toISOString()).then(o => c.put(u, o)) : null)
        .catch(() => null))))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', e => {
  e.waitUntil(
    caches.keys().then(keys => Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
  e.respondWith(
    fetch(e.request)
      .then(res => {
        if (!res.ok) return res;
        return stamp(res, 'network', new Date().toISOString()).then(out => {
          const copy = out.clone();   // clone BEFORE the body is consumed by the page
          caches.open(CACHE).then(c => c.put(e.request, copy)).catch(err => console.warn('cache put failed', e.request.url, String(err)));
          return out;
        });
      })
      .catch(() => caches.match(e.request, { ignoreSearch: true }).then(r => {
        if (r) return stamp(r, 'cache', r.headers.get('x-fetched-at') || '');
        // Unknown URL while offline: only navigations fall back to the app shell; other requests fail honestly.
        if (e.request.mode !== 'navigate') return Response.error();
        return caches.match('index.html').then(i => i ? stamp(i, 'cache', i.headers.get('x-fetched-at') || '') : Response.error());
      }))
  );
});
