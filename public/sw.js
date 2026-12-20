const CACHE_NAME = 'voznota-cache-v3';

const resolveAppPath = (relativePath) =>
  new URL(relativePath, self.location.href).pathname;

const INDEX_PATH = resolveAppPath('./index.html');

const APP_SHELL_ASSETS = [
  resolveAppPath('./'),
  INDEX_PATH,
  resolveAppPath('./manifest.json'),
  resolveAppPath('./icon.svg'),
  resolveAppPath('./icon-maskable.svg'),
  resolveAppPath('./pwa-192x192.png'),
  resolveAppPath('./pwa-512x512.png'),
  resolveAppPath('./apple-touch-icon.png'),
];

const STATIC_MEDIA_PATHS = [
  resolveAppPath('./manifest.json'),
  resolveAppPath('./icon.svg'),
  resolveAppPath('./icon-maskable.svg'),
  resolveAppPath('./pwa-192x192.png'),
  resolveAppPath('./pwa-512x512.png'),
  resolveAppPath('./pwa-maskable-512x512.png'),
  resolveAppPath('./apple-touch-icon.png'),
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(CACHE_NAME)
      .then((cache) =>
        Promise.allSettled(
          APP_SHELL_ASSETS.map((asset) => cache.add(asset)),
        ),
      )
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((key) => key !== CACHE_NAME)
            .map((key) => caches.delete(key)),
        ),
      )
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (event) => {
  const { request } = event;

  if (request.method !== 'GET') {
    return;
  }

  let url;
  try {
    url = new URL(request.url);
  } catch {
    return;
  }

  // Mantém cache apenas para arquivos da própria origem
  if (url.origin !== self.location.origin) {
    return;
  }

  // Navegação: network-first com fallback para index.html offline
  if (request.mode === 'navigate') {
    event.respondWith(
      fetch(request)
        .then((response) => {
          if (response && response.ok) {
            const copy = response.clone();
            void caches.open(CACHE_NAME).then((cache) => cache.put(INDEX_PATH, copy));
          }
          return response;
        })
        .catch(() => caches.match(INDEX_PATH)),
    );
    return;
  }

  // Ícones e manifesto: cache-first
  if (STATIC_MEDIA_PATHS.includes(url.pathname)) {
    event.respondWith(
      caches.match(request).then((cachedResponse) => {
        if (cachedResponse) {
          return cachedResponse;
        }
        return fetch(request).then((networkResponse) => {
          if (networkResponse && networkResponse.ok && networkResponse.type === 'basic') {
            const copy = networkResponse.clone();
            void caches.open(CACHE_NAME).then((cache) => cache.put(request, copy));
          }
          return networkResponse;
        });
      }),
    );
    return;
  }

  // Código, estilos e demais recursos do app: network-first com fallback em cache offline
  event.respondWith(
    fetch(request)
      .then((networkResponse) => {
        if (
          networkResponse &&
          networkResponse.ok &&
          networkResponse.type === 'basic'
        ) {
          const copy = networkResponse.clone();
          void caches.open(CACHE_NAME).then((cache) => cache.put(request, copy));
        }
        return networkResponse;
      })
      .catch(() => caches.match(request)),
  );
});
