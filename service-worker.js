/* MEMÓRIA DE PRODUÇÃO — service-worker.js
   Para publicar uma nova versão: altere VERSAO abaixo. O aplicativo avisa
   "Nova versão disponível" e atualiza quando o usuário tocar em ATUALIZAR. */
const VERSAO = '1.0.0';
const CACHE = 'memoria-de-producao-v' + VERSAO;
const ARQUIVOS = [
  './', './index.html', './manifest.json',
  './css/style.css',
  './js/db.js', './js/vision.js', './js/backup.js', './js/app.js',
  './icons/icon-192.png', './icons/icon-512.png', './icons/icon-maskable-512.png', './icons/apple-touch-icon.png'
];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(ARQUIVOS.map((u) => new Request(u, { cache: 'reload' })))));
  /* sem skipWaiting automático: evita recarregar no meio de um lançamento */
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys().then((ks) => Promise.all(ks.filter((k) => k.startsWith('memoria-de-producao-') && k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('message', (e) => { if (e.data === 'PULAR_ESPERA') self.skipWaiting(); });

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== location.origin) return;
  e.respondWith(
    caches.match(req, { ignoreSearch: true }).then((c) => {
      if (c) return c;
      return fetch(req).catch(() => (req.mode === 'navigate' ? caches.match('./index.html') : Response.error()));
    })
  );
});
