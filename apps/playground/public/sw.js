const CACHE_NAME = 'prismvue-playground-v2';
const PRECACHE_URLS = ['/', '/index.html', '/manifest.webmanifest'];

/** @type {Array<{ method: string; path: string; status: number; delayMs?: number; headers?: Record<string, string>; body: unknown }>} */
let apiMocks = [];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(PRECACHE_URLS).catch(() => undefined))
  );
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((cacheNames) =>
      Promise.all(
        cacheNames
          .filter((name) => name !== CACHE_NAME)
          .map((name) => caches.delete(name))
      )
    )
  );
  self.clients.claim();
});

function matchApiMock(request) {
  const url = new URL(request.url);
  if (!url.pathname.startsWith('/api/')) return null;
  const method = request.method.toUpperCase();
  return (
    apiMocks.find(
      (m) =>
        (m.method === '*' || m.method.toUpperCase() === method) &&
        (m.path === url.pathname ||
          (m.path.endsWith('*') && url.pathname.startsWith(m.path.slice(0, -1))))
    ) || null
  );
}

self.addEventListener('fetch', (event) => {
  const request = event.request;
  const url = new URL(request.url);

  // F087: Local API mock interception for /api/* routes
  const mock = matchApiMock(request);
  if (mock) {
    event.respondWith(
      new Promise((resolve) => {
        const respond = () => {
          const bodyText =
            typeof mock.body === 'string' ? mock.body : JSON.stringify(mock.body ?? {});
          resolve(
            new Response(bodyText, {
              status: mock.status || 200,
              headers: {
                'Content-Type': 'application/json',
                'X-PrismVue-Mock': 'true',
                ...(mock.headers || {}),
              },
            })
          );
        };
        if (mock.delayMs && mock.delayMs > 0) {
          setTimeout(respond, mock.delayMs);
        } else {
          respond();
        }
      })
    );
    return;
  }

  if (url.pathname.startsWith('/preview/') || url.pathname.startsWith('/@fs/')) {
    event.respondWith(handlePreviewRequest(request));
    return;
  }

  // F232: Stale-while-revalidate / offline-first strategy for GET requests
  if (request.method === 'GET' && url.origin === self.location.origin) {
    event.respondWith(
      caches.match(request).then((cached) => {
        const networkFetch = fetch(request)
          .then((response) => {
            if (response && response.ok && response.type === 'basic') {
              const clone = response.clone();
              caches.open(CACHE_NAME).then((cache) => cache.put(request, clone));
            }
            return response;
          })
          .catch(() => cached || new Response('Offline', { status: 503 }));
        return cached || networkFetch;
      })
    );
  }
});

async function handlePreviewRequest(request) {
  try {
    return await fetch(request);
  } catch {
    return new Response('Not found', { status: 404 });
  }
}

self.addEventListener('message', (event) => {
  const data = event.data || {};
  if (data.type === 'SKIP_WAITING') {
    self.skipWaiting();
  } else if (data.type === 'SET_API_MOCKS' && Array.isArray(data.mocks)) {
    apiMocks = data.mocks;
  } else if (data.type === 'CLEAR_CACHE') {
    caches.delete(CACHE_NAME);
  } else if (data.type === 'PING' && event.ports?.[0]) {
    event.ports[0].postMessage({ type: 'PONG', timestamp: Date.now() });
  }
});
