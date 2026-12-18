/* CONTROLE DE PRODUÇÃO — service-worker.js
   Para publicar uma nova versão: altere VERSAO abaixo. O aplicativo avisa
   "Nova versão disponível" e atualiza quando o usuário tocar em ATUALIZAR. */
const VERSAO = '2.0.4';
const CACHE = 'controle-producao-v' + VERSAO;
const ARQUIVOS = [
  './', './index.html', './manifest.json',
  './css/style.css',
  './js/lib/jszip.min.js', './js/lib/jspdf.umd.min.js',
  './js/db.js', './js/motor.js', './js/xlsx.js', './js/pdf.js', './js/backup.js', './js/app.js',
  './Controle_Producao_Entregas.xlsx',
  './icons/icon-192.png', './icons/icon-512.png', './icons/icon-maskable-512.png', './icons/apple-touch-icon.png'
];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(ARQUIVOS.map((u) => new Request(u, { cache: 'reload' })))));
  /* sem skipWaiting automático: evita recarregar no meio de um lançamento */
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys().then((ks) => Promise.all(ks.filter((k) => (k.startsWith('memoria-de-producao-') || k.startsWith('controle-producao-')) && k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('message', (e) => { if (e.data === 'PULAR_ESPERA') self.skipWaiting(); });

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== location.origin) return;
  /* planilha modelo: sempre tenta a rede primeiro (assim, trocar a planilha no GitHub basta); sem rede usa a cópia guardada */
  if (new URL(req.url).pathname.endsWith('.xlsx')) {
    e.respondWith(
      fetch(req, { cache: 'no-cache' }).then((r) => {
        if (r && r.ok) { const copia = r.clone(); caches.open(CACHE).then((c) => c.put(req, copia)); }
        return r;
      }).catch(() => caches.match(req, { ignoreSearch: true }))
    );
    return;
  }
  e.respondWith(
    caches.match(req, { ignoreSearch: true }).then((c) => {
      if (c) return c;
      return fetch(req).catch(() => (req.mode === 'navigate' ? caches.match('./index.html') : Response.error()));
    })
  );
});
