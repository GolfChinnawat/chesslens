/* global assets, version, shell */
const scope = new URL(self.registration.scope)
const prefix = 'chesslens-offline:' + scope.pathname + ':'
const cacheName = prefix + version
const files = new Set(assets.map((path) => new URL(path, scope).href))
const home = new URL(shell, scope).href
const assetsPath = new URL('assets/', scope).pathname
const indexPath = new URL('index.html', scope).pathname
const routeKeys = new Set(['view', 'room', 'online', 'lang', 'source', 'v'])

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(cacheName)
      .then((cache) =>
        cache.addAll(
          [...files].map((url) => new Request(url, { cache: 'reload' })),
        ),
      )
      .then(() => self.skipWaiting()),
  )
})

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      const older = (await caches.keys()).filter(
        (key) => key.startsWith(prefix) && key !== cacheName,
      )
      // Open tabs can still request chunks from the previous app shell.
      await Promise.all(older.slice(0, -1).map((key) => caches.delete(key)))
      await self.clients.claim()
    })(),
  )
})

self.addEventListener('fetch', (event) => {
  const request = event.request
  if (request.method !== 'GET') return
  const url = new URL(request.url)
  if (url.origin !== scope.origin) return

  const appNavigation =
    request.mode === 'navigate' &&
    (url.pathname === scope.pathname || url.pathname === indexPath) &&
    [...url.searchParams.keys()].every((key) => routeKeys.has(key))

  if (appNavigation) {
    event.respondWith(
      (async () => {
        let onlineResponse
        try {
          onlineResponse = await fetch(request, {
            cache: 'no-cache',
            signal: AbortSignal.timeout(3000),
          })
          if (onlineResponse.ok) return onlineResponse
        } catch {
          // The installed app remains available when the network is unavailable.
        }
        const cache = await caches.open(cacheName)
        return (await cache.match(home)) ?? onlineResponse ?? Response.error()
      })(),
    )
  } else if (files.has(url.href) || url.pathname.startsWith(assetsPath)) {
    event.respondWith(
      (async () => {
        const current = await caches.open(cacheName)
        // Preloaded static files can carry Vary: Origin when served by Vite.
        // Module requests may send Origin even though the install fetch did not.
        const cached = await current.match(request, { ignoreVary: files.has(url.href) })
        if (cached) return cached
        if (url.pathname.startsWith(assetsPath)) {
          for (const key of await caches.keys()) {
            if (!key.startsWith(prefix) || key === cacheName) continue
            const older = await caches.match(request, { cacheName: key })
            if (older) return older
          }
        }
        return fetch(request)
      })(),
    )
  }
})
