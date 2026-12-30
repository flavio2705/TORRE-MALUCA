'use strict';
/* Torre Maluca — service worker do PWA.
 *
 * Estratégia:
 * - Página do jogo (navegação / index.html): REDE PRIMEIRO. Com internet,
 *   sempre pega a versão nova (e atualiza o cache); sem internet, abre a
 *   última versão guardada — dá pra jogar offline.
 * - Arquivos do app (manifesto, ícones, fontes): cache primeiro com
 *   atualização em segundo plano (stale-while-revalidate) — abre rápido.
 * - /api/* (conta, loja, pagamento, feedback): NUNCA cacheia, sempre rede.
 *   Sem internet a chamada falha e o jogo mostra o recado de offline.
 *
 * Ao mudar os arquivos guardados, suba a versão do cache (v1 -> v2...)
 * para limpar o cache antigo na ativação.
 */
const CACHE = 'torre-maluca-v1';
const PRECACHE = [
  '/',
  '/index.html',
  '/manifest.webmanifest',
  '/icon-192.png',
  '/icon-512.png',
  '/icon-maskable-512.png',
  '/apple-touch-icon.png',
];

self.addEventListener('install', event => {
  event.waitUntil(
    caches.open(CACHE)
      .then(cache => cache.addAll(PRECACHE))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', event => {
  event.waitUntil(
    caches.keys()
      .then(keys => Promise.all(
        keys.filter(k => k !== CACHE).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

function isPageRequest(url, request) {
  return request.mode === 'navigate'
    || url.pathname === '/'
    || url.pathname === '/index.html';
}

async function networkFirst(request) {
  const cache = await caches.open(CACHE);
  try {
    const fresh = await fetch(request);
    if (fresh && fresh.ok) cache.put(request, fresh.clone());
    return fresh;
  } catch (err) {
    const cached = await cache.match(request, { ignoreSearch: true })
      || await cache.match('/index.html')
      || await cache.match('/');
    if (cached) return cached;
    throw err;
  }
}

async function staleWhileRevalidate(request, event) {
  const cache = await caches.open(CACHE);
  const cached = await cache.match(request);
  const network = fetch(request)
    .then(fresh => {
      if (fresh && (fresh.ok || fresh.type === 'opaque')) {
        cache.put(request, fresh.clone());
      }
      return fresh;
    })
    .catch(() => null);
  if (cached) {
    event.waitUntil(network);
    return cached;
  }
  const fresh = await network;
  if (fresh) return fresh;
  throw new Error('offline');
}

self.addEventListener('fetch', event => {
  const { request } = event;
  if (request.method !== 'GET') return; // POST etc.: rede direta

  const url = new URL(request.url);

  // Conta, loja, pagamento, feedback: sempre rede, nunca cache.
  if (url.origin === self.location.origin && url.pathname.startsWith('/api/')) {
    return;
  }

  // Página do jogo: rede primeiro (atualização chega), cache é o offline.
  if (url.origin === self.location.origin && isPageRequest(url, request)) {
    event.respondWith(networkFirst(request));
    return;
  }

  // Manifesto/ícones do app e fontes do Google: cache + atualiza atrás.
  const isAppFile = url.origin === self.location.origin
    && (url.pathname === '/manifest.webmanifest'
      || url.pathname === '/sw.js'
      || url.pathname.endsWith('.png'));
  const isFont = url.hostname === 'fonts.googleapis.com'
    || url.hostname === 'fonts.gstatic.com';
  if (isAppFile || isFont) {
    event.respondWith(staleWhileRevalidate(request, event));
    return;
  }

  // Qualquer outro GET da própria origem: rede primeiro, cache de reserva.
  if (url.origin === self.location.origin) {
    event.respondWith(networkFirst(request));
  }
});
