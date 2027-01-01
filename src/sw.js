// Each build caches its own complete set of files, so versions never mix.
const PREFIX = 'peaksort-'
const CACHE = PREFIX + '__BUILD__'
const FILES = __FILES__
// Python is most of the download and rarely changes, so it outlives a build. The worker keeps its memory image here too.
const PYTHON = __PYTHON__
const PYTHON_FILES = __PYTHON_FILES__

async function complete(name, files) {
  const cache = await caches.open(name)
  const found = await Promise.all(files.map((file) => cache.match(file, { ignoreVary: true })))
  // 'no-cache' revalidates with the server, so an unchanged file is not downloaded twice.
  await cache.addAll(files.filter((_, at) => !found[at]).map((file) => new Request(file, { cache: 'no-cache' })))
}

async function find(wanted) {
  for (const name of [CACHE, PYTHON]) {
    const hit = await (await caches.open(name)).match(wanted, { ignoreVary: true })
    if (hit) return hit
  }
}

addEventListener('install', (event) => {
  event.waitUntil(Promise.all([complete(CACHE, FILES), complete(PYTHON, PYTHON_FILES)]).then(() => skipWaiting()))
})

addEventListener('activate', (event) => {
  // Other apps live on the same origin: touch only our own caches.
  const old = (key) => key.startsWith(PREFIX) && key !== CACHE && key !== PYTHON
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
  event.respondWith(find(wanted).then((hit) => hit ?? fetch(request)))
})
