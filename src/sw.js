// Each build caches its own complete set of files, so versions never mix.
const PREFIX = 'sort-race-'
const CACHE = PREFIX + '__BUILD__'
const FILES = __FILES__

addEventListener('install', (event) => {
  // 'no-cache' revalidates with the server, so an unchanged file is not downloaded twice.
  const fresh = FILES.map((file) => new Request(file, { cache: 'no-cache' }))
  event.waitUntil(
    caches
      .open(CACHE)
      .then((cache) => cache.addAll(fresh))
      .then(() => skipWaiting()),
  )
})

addEventListener('activate', (event) => {
  // Other apps live on the same origin: touch only our own caches.
  const old = (key) => key.startsWith(PREFIX) && key !== CACHE
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter(old).map((key) => caches.delete(key))))
      .then(() => clients.claim()),
  )
})

addEventListener('fetch', (event) => {
  const { request } = event
  if (request.method !== 'GET') return
  const wanted = request.mode === 'navigate' ? './' : request
  event.respondWith(
    caches
      .open(CACHE)
      .then((cache) => cache.match(wanted, { ignoreVary: true }))
      .then((hit) => hit ?? fetch(request)),
  )
})
