// Synapz Music service worker — makes the web app installable and lets the
// shell open without a network.
//
// It caches the APP, never the MUSIC. Audio comes from Audius and YouTube and
// is streamed as it always was; nothing here stores a track.
//
// Two strategies, chosen so a deploy can never strand someone on an old build:
//
//   • Page navigations are network-first. Online, you always get the current
//     index.html (and with it the current hashed bundle names). The cached copy
//     is only a fallback for when the network is down.
//   • Hashed build assets under /assets/ are cache-first. Their file names
//     change whenever their content does, so a cached one can never be stale.
//
// The cached index.html and the bundles it names are saved together, so the
// offline copy is always one complete build.
//
// Everything else — /api, /yt, the catalog JSON, and every cross-origin request
// — goes straight to the network untouched.

const VERSION = 'synapz-v2'
const EXTRAS = ['/manifest.webmanifest', '/icon.svg', '/icon-192.png', '/icon-512.png']

// Keep a page as the offline shell, together with the bundles it loads: on a
// first visit those load before this worker is in control, so its fetch handler
// never sees them. Any page that names no bundles (/privacy) is not the app.
async function saveShell(res) {
  const html = await res.clone().text()
  const bundles = [...new Set(html.match(/\/assets\/[^"']+/g))]
  if (!bundles.length) return
  const cache = await caches.open(VERSION)
  const current = await cache.match('/')
  if (current && (await current.text()) === html) return

  const before = await cache.keys()
  const has = await Promise.all(bundles.map((url) => cache.match(url)))
  await cache.addAll(bundles.filter((_, i) => !has[i]))
  await cache.put('/', res)
  // Old bundles are never requested again once a deploy replaces them, but they
  // would sit in the cache forever. The page only names the bundles it starts
  // with; the ones loaded later are named inside those.
  const code = await Promise.all(bundles.map(async (url) => (await cache.match(url)).text()))
  const inUse = html + code.join()
  for (const req of before) {
    const path = new URL(req.url).pathname
    if (path.startsWith('/assets/') && !inUse.includes(path.slice('/assets/'.length)))
      await cache.delete(req)
  }
}

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(VERSION)
      // Best-effort: one missing file must not block the worker installing.
      .then((cache) =>
        Promise.all([
          ...EXTRAS.map((url) => cache.add(url).catch(() => {})),
          fetch('/', { cache: 'reload' })
            .then((res) => res.ok && saveShell(res))
            .catch(() => {}),
        ]),
      )
      .then(() => self.skipWaiting()),
  )
})

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== VERSION).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  )
})

self.addEventListener('fetch', (event) => {
  const req = event.request
  if (req.method !== 'GET') return
  const url = new URL(req.url)
  if (url.origin !== self.location.origin) return
  if (url.pathname.startsWith('/api/') || url.pathname.startsWith('/yt/')) return

  if (req.mode === 'navigate') {
    event.respondWith(
      fetch(req)
        .then((res) => {
          // Every app route is the same single-page shell, so one cached copy
          // under "/" serves them all offline.
          if (res.ok) event.waitUntil(saveShell(res.clone()).catch(() => {}))
          return res
        })
        .catch(() => caches.match('/').then((hit) => hit || Response.error())),
    )
    return
  }

  if (url.pathname.startsWith('/assets/')) {
    event.respondWith(
      caches.match(req).then(
        (hit) =>
          hit ||
          fetch(req).then((res) => {
            if (res.ok) {
              const copy = res.clone()
              caches.open(VERSION).then((cache) => cache.put(req, copy))
            }
            return res
          }),
      ),
    )
  }
})
