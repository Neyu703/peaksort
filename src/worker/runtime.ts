/** Where the memory image of a freshly started Python is kept between visits. */
export interface ImageStore {
  read: () => Promise<ArrayBuffer | null>
  write: (image: Uint8Array<ArrayBuffer>) => Promise<void>
  drop: () => Promise<void>
}

interface Options {
  indexURL: string
  _makeSnapshot?: boolean
  _loadSnapshot?: ArrayBuffer
}

/** `null` where the browser offers no cache, for instance without HTTPS. */
export async function imageStore(
  caches: CacheStorage | undefined,
  name: string,
  url: string,
): Promise<ImageStore | null> {
  try {
    const cache = await caches?.open(name)
    if (!cache) return null
    return {
      read: async () => (await cache.match(url))?.arrayBuffer() ?? null,
      write: (image) => cache.put(url, new Response(image)),
      drop: async () => {
        await cache.delete(url)
      },
    }
  } catch {
    return null
  }
}

/**
 * Starting Python takes over a second, continuing from a memory image about a tenth of that.
 * The image is taken on the device after the first start, so it costs no download.
 */
export async function startPython<P extends { makeMemorySnapshot: () => Uint8Array }>(
  base: string,
  load: (options: Options) => Promise<P>,
  store: ImageStore | null,
): Promise<P> {
  if (!store) return load({ indexURL: base })
  try {
    const image = await store.read()
    if (image) return await load({ indexURL: base, _loadSnapshot: image })
  } catch (error) {
    console.warn(error)
    await store.drop().catch(() => undefined)
  }
  const python = await load({ indexURL: base, _makeSnapshot: true })
  try {
    // Finished before Python reports ready, so that no run is timed while the image is written.
    await store.write(new Uint8Array(python.makeMemorySnapshot()))
  } catch (error) {
    // For instance no space left: the next visit starts Python the slow way again.
    console.warn(error)
  }
  return python
}
