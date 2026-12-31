/* Legt alle Spieldateien auf dem Gerät ab.
   WICHTIG: Bei jeder Änderung an einer Datei VERSION erhöhen, sonst bleibt die alte Fassung aktiv. */
const VERSION = 'v1';
const PREFIX = 'schachtrainer-';
const CACHE = PREFIX + VERSION;
const FILES = [
  './', 'index.html', 'app.js', 'engine.js', 'scenarios.js', 'scene.js', 'scene2d.js', 'sound.js', 'pwa.js', 'manifest.webmanifest',
  'vendor/three.module.js',
  'vendor/jsm/objects/Reflector.js',
  ...['EffectComposer', 'RenderPass', 'UnrealBloomPass', 'OutputPass', 'ShaderPass', 'MaskPass', 'Pass'].map(n => `vendor/jsm/postprocessing/${n}.js`),
  ...['CopyShader', 'LuminosityHighPassShader', 'OutputShader'].map(n => `vendor/jsm/shaders/${n}.js`),
  'fonts/cinzel-latin-600-normal.woff2', 'fonts/cinzel-latin-800-normal.woff2',
  'fonts/eb-garamond-latin-400-normal.woff2', 'fonts/eb-garamond-latin-600-normal.woff2',
  'icons/icon-192.png', 'icons/icon-512.png', 'icons/maskable-512.png', 'icons/apple-180.png'
];

self.addEventListener('install', e => {
  // 'reload' umgeht den Browser-Zwischenspeicher, damit keine alten Dateien übernommen werden
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES.map(f => new Request(f, { cache: 'reload' })))));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys()
    .then(keys => Promise.all(keys.filter(k => k.startsWith(PREFIX) && k !== CACHE).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});
self.addEventListener('fetch', e => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || !url.href.startsWith(self.registration.scope)) return;
  e.respondWith(caches.open(CACHE).then(async c => {
    const hit = await c.match(e.request, { ignoreSearch: true })
      || (e.request.mode === 'navigate' ? await c.match('index.html') : undefined);
    return hit || fetch(e.request);
  }));
});
