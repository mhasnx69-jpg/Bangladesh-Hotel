// Only public, non-personal files are cached here. Pages, API responses, invoices and
// booking codes always go to the network and never enter the cache.
const CACHE = 'kollol-public-v2'
const SHELL = ['/offline.html', '/icon-192.png']

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL)))
  self.skipWaiting()
})

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((k) => k.startsWith('kollol-public-') && k !== CACHE)
            .map((k) => caches.delete(k))
        )
      )
  )
  self.clients.claim()
})

// Build files carry a content hash in their name, so a cached copy is always correct.
async function cacheFirst(request) {
  const hit = await caches.match(request)
  if (hit) return hit
  const response = await fetch(request)
  if (response.ok) (await caches.open(CACHE)).put(request, response.clone())
  return response
}

// Photos may be replaced in place: show the cached one now, refresh it for next time.
async function staleWhileRevalidate(event) {
  const cache = await caches.open(CACHE)
  const hit = await cache.match(event.request)
  const refresh = fetch(event.request)
    .then((response) => {
      if (response.ok) cache.put(event.request, response.clone())
      return response
    })
    .catch(() => hit)
  if (hit) {
    event.waitUntil(refresh)
    return hit
  }
  return refresh
}

self.addEventListener('fetch', (event) => {
  const { request } = event
  if (request.method !== 'GET') return
  const url = new URL(request.url)
  if (url.origin !== self.location.origin) return

  if (request.mode === 'navigate') {
    event.respondWith(fetch(request).catch(() => caches.match('/offline.html')))
  } else if (url.pathname.startsWith('/_next/static/')) {
    event.respondWith(cacheFirst(request))
  } else if (url.pathname.startsWith('/images/') && url.pathname.endsWith('.webp')) {
    event.respondWith(staleWhileRevalidate(event))
  }
})
