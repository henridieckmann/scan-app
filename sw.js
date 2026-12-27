const V = 'scan-6', LIB = 'scan-lib-1';
const SHELL = ['./', 'index.html', 'style.css', 'app.js', 'image.js', 'store.js', 'pdf.js', 'ocr.js', 'scan-worker.js', 'edge-worker.js', 'manifest.webmanifest', 'icons/icon-180.png', 'icons/icon-512.png'];
const LIBS = ['vendor/tesseract.min.js', 'vendor/worker.min.js', 'vendor/deu.traineddata.gz', 'vendor/tesseract-core-simd-lstm.wasm.js', 'vendor/tesseract-core-relaxedsimd-lstm.wasm.js'];
self.addEventListener('install', e => e.waitUntil((async () => {
  await (await caches.open(V)).addAll(SHELL.map(u => new Request(u, { cache: 'reload' })));
  const l = await caches.open(LIB);
  for (const u of LIBS) if (!await l.match(u)) await l.add(u);
  self.skipWaiting();
})()));
self.addEventListener('activate', e => e.waitUntil((async () => {
  for (const k of await caches.keys()) if (k.startsWith('scan-') && k !== V && k !== LIB) await caches.delete(k);
  await self.clients.claim();
})()));
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
  e.respondWith((async () => (await (await caches.open(V)).match(e.request, { ignoreSearch: true })) || (await (await caches.open(LIB)).match(e.request, { ignoreSearch: true })) || fetch(e.request))());
});
