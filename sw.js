'use strict';
/* Torre Maluca — service worker do PWA.
 *
 * Estratégia:
 * - Página do jogo (navegação / index.html): REDE PRIMEIRO, sem cache HTTP
 *   (no-store). Com internet, sempre pega a versão nova (e atualiza o
 *   cache); sem internet, abre a última versão guardada — joga offline.
 * - Arquivos do app (manifesto, ícones, fontes): cache primeiro com
 *   atualização em segundo plano (stale-while-revalidate) — abre rápido.
 * - /api/* (conta, loja, pagamento, feedback): NUNCA cacheia, sempre rede.
 *   Sem internet a chamada falha e o jogo mostra o recado de offline.
 *
 * Atualização automática: o install usa skipWaiting e o activate limpa
 * caches antigos e assume as páginas (clients.claim); a página escuta a
 * troca de controle e recarrega sozinha (sem interromper partida).
 * A cada publicação, suba a versão do cache (v2 -> v3...) para o app
 * instalado detectar a versão nova mesmo se só o index.html mudar —
 * e a página também confere o ETag da página ao abrir/voltar ao app.
 */
const CACHE = 'torre-maluca-v3';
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
      // cache:'reload' ignora o cache HTTP: precache sempre com a
      // versão recém-publicada, nunca com arquivo velho.
      .then(cache => cache.addAll(
        PRECACHE.map(u => new Request(u, { cache: 'reload' }))))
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
    // no-store: a página nova nunca fica presa em cache HTTP velho.
    const fresh = await fetch(request.url, { cache: 'no-store' });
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
  if (request.method !== 'GET') return; // POST/HEAD etc.: rede direta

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
  // (sw.js fora: quem busca o service worker é o navegador, sempre fresco.)
  const isAppFile = url.origin === self.location.origin
    && (url.pathname === '/manifest.webmanifest'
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
