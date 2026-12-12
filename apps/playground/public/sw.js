const CACHE_NAME = 'prismvue-playground-v1';
const PREVIEW_ORIGIN = 'https://preview.prismvue.dev';

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => {
      return cache.addAll([
        '/',
        '/index.html',
        '/src/main.ts',
        '/src/styles/main.css',
      ]);
    })
  );
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((cacheNames) => {
      return Promise.all(
        cacheNames
          .filter((name) => name !== CACHE_NAME)
          .map((name) => caches.delete(name))
      );
    })
  );
  self.clients.claim();
});

self.addEventListener('fetch', (event) => {
  const url = new URL(event.request.url);
  
  if (url.pathname.startsWith('/preview/') || url.pathname.startsWith('/@fs/')) {
    event.respondWith(handlePreviewRequest(event.request));
    return;
  }
  
  event.respondWith(
    caches.match(event.request).then((response) => {
      return response || fetch(event.request);
    })
  );
});

async function handlePreviewRequest(request) {
  const url = new URL(request.url);
  const path = url.pathname.replace('/preview/', '').replace('/@fs/', '');
  
  try {
    const response = await fetch(request);
    return response;
  } catch (error) {
    return new Response('Not found', { status: 404 });
  }
}

self.addEventListener('message', (event) => {
  if (event.data.type === 'SKIP_WAITING') {
    self.skipWaiting();
  }
});