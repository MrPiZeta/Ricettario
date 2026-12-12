// Service worker: app disponibile offline + riceve le condivisioni (testo, link, screenshot).
const CACHE = 'ricettario-v3';
const FILES = ['./', './index.html', './app.js', './parser.js', './ocr.js', './manifest.webmanifest',
  './icons/icon-192.png', './icons/icon-512.png', './icons/icon-maskable-512.png'];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(keys => Promise.all(
    keys.filter(k => k !== CACHE && k !== 'ricettario-condivisi').map(k => caches.delete(k))
  )).then(() => self.clients.claim()));
});

async function receiveShare(request) {
  const form = await request.formData();
  const files = form.getAll('immagini').filter(f => f && f.size);
  const c = await caches.open('ricettario-condivisi');
  await Promise.all(files.map((f, i) => c.put('file-' + i, new Response(f, { headers: { 'content-type': f.type || 'image/png' } }))));
  const text = [form.get('title'), form.get('text')].filter(Boolean).join('\n');
  await c.put('meta', new Response(JSON.stringify({ files: files.length, text, url: form.get('url') || '' }),
    { headers: { 'content-type': 'application/json' } }));
  return Response.redirect('./index.html#/nuova/condiviso', 303);
}

self.addEventListener('fetch', e => {
  const url = new URL(e.request.url);
  if (e.request.method === 'POST' && url.pathname.endsWith('/condividi')) {
    e.respondWith(receiveShare(e.request));
    return;
  }
  if (e.request.method !== 'GET' || url.origin !== location.origin) return;
  // I file pesanti del motore di lettura non cambiano: prima la cache
  if (url.pathname.includes('/ocr/')) {
    e.respondWith(caches.match(e.request).then(hit => hit || fetch(e.request).then(res => {
      if (res.ok) { const copy = res.clone(); caches.open(CACHE).then(c => c.put(e.request, copy)); }
      return res;
    })));
    return;
  }
  // Per il resto prima la rete (così gli aggiornamenti arrivano), poi la cache se sei offline
  e.respondWith(
    fetch(e.request).then(res => {
      if (res.ok) { const copy = res.clone(); caches.open(CACHE).then(c => c.put(e.request, copy)); }
      return res;
    }).catch(() => caches.match(e.request, { ignoreSearch: true }).then(r => r || caches.match('./index.html')))
  );
});
