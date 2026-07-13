/// <reference lib="webworker" />
import { precacheAndRoute, createHandlerBoundToURL } from 'workbox-precaching';
import { NavigationRoute, registerRoute } from 'workbox-routing';
import { CacheFirst, StaleWhileRevalidate } from 'workbox-strategies';
import { ExpirationPlugin } from 'workbox-expiration';
import { clientsClaim } from 'workbox-core';

declare const self: ServiceWorkerGlobalScope;

// registerType: 'autoUpdate' → assume o controle assim que instala.
self.skipWaiting();
clientsClaim();

// Precache do app shell (lista injetada pelo vite-plugin-pwa no build).
precacheAndRoute(self.__WB_MANIFEST);

// SPA: navegações offline caem no index.html (React Router assume as rotas).
// GET /compartilhar também cai aqui (o POST é tratado abaixo, antes de tudo).
registerRoute(new NavigationRoute(createHandlerBoundToURL('/index.html')));

// Google Fonts (Inter): CSS com revalidação; arquivos de fonte com cache longo.
registerRoute(
  ({ url }) => url.origin === 'https://fonts.googleapis.com',
  new StaleWhileRevalidate({ cacheName: 'google-fonts-css' }),
);
registerRoute(
  ({ url }) => url.origin === 'https://fonts.gstatic.com',
  new CacheFirst({
    cacheName: 'google-fonts-arquivos',
    plugins: [new ExpirationPlugin({ maxEntries: 20, maxAgeSeconds: 60 * 60 * 24 * 365 })],
  }),
);

// ── Web Share Target ───────────────────────────────────────────────────────
// O manifest declara POST multipart em /compartilhar. Aqui interceptamos esse
// POST, guardamos o payload (arquivo do boleto + texto) num cache e redirecionamos
// para GET /compartilhar?compartilhado=1, que a SPA abre em "Adicionar gasto".
const SHARE_CACHE = 'share-target-v1';

self.addEventListener('fetch', (event: FetchEvent) => {
  const url = new URL(event.request.url);
  if (event.request.method !== 'POST' || url.pathname !== '/compartilhar') return;

  event.respondWith(
    (async () => {
      try {
        const form = await event.request.formData();
        const arquivo = form.get('arquivo');
        const texto = ['title', 'text', 'url']
          .map((k) => form.get(k))
          .filter((v): v is string => typeof v === 'string' && v.length > 0)
          .join(' ');

        const cache = await caches.open(SHARE_CACHE);
        if (arquivo instanceof File && arquivo.size > 0) {
          await cache.put(
            'shared-file',
            new Response(arquivo, {
              headers: {
                'content-type': arquivo.type || 'application/octet-stream',
                'x-filename': encodeURIComponent(arquivo.name || 'boleto'),
              },
            }),
          );
        } else {
          await cache.delete('shared-file');
        }
        await cache.put('shared-text', new Response(texto));
      } catch {
        // Se algo falhar, ainda abrimos a tela — o usuário lança manualmente.
      }
      return Response.redirect('/compartilhar?compartilhado=1', 303);
    })(),
  );
});
