import { afterEach, describe, expect, it, vi } from 'vitest'
import { imageStore, startPython, type ImageStore } from '../src/worker/runtime'

const image = new Uint8Array([1, 2, 3])

function fakeStore(kept: ArrayBuffer | null) {
  return {
    read: vi.fn<ImageStore['read']>().mockResolvedValue(kept),
    write: vi.fn<ImageStore['write']>().mockResolvedValue(undefined),
    drop: vi.fn<ImageStore['drop']>().mockResolvedValue(undefined),
  }
}

const fakeLoad = () => vi.fn().mockResolvedValue({ makeMemorySnapshot: () => image })

afterEach(() => void vi.restoreAllMocks())

describe('starting python', () => {
  it('keeps an image of the first start and continues from it afterwards', async () => {
    const first = fakeStore(null)
    const load = fakeLoad()
    await startPython('base/', load, first)
    expect(load.mock.calls).toEqual([[{ indexURL: 'base/', _makeSnapshot: true }]])
    expect(first.write).toHaveBeenCalledWith(image)

    const second = fakeStore(image.buffer)
    load.mockClear()
    await startPython('base/', load, second)
    expect(load.mock.calls).toEqual([[{ indexURL: 'base/', _loadSnapshot: image.buffer }]])
    expect(second.write).not.toHaveBeenCalled()
  })

  it('throws an unusable image away and starts from scratch', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined)
    const store = fakeStore(image.buffer)
    store.drop.mockRejectedValue(new Error('blocked'))
    const load = fakeLoad().mockRejectedValueOnce(new Error('other build'))
    await startPython('base/', load, store)
    expect(warn).toHaveBeenCalledTimes(1)
    expect(store.drop).toHaveBeenCalled()
    expect(load).toHaveBeenLastCalledWith({ indexURL: 'base/', _makeSnapshot: true })
    expect(store.write).toHaveBeenCalled()
  })

  it('runs without a place for the image, or without space for it', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined)
    const load = fakeLoad()
    await startPython('base/', load, null)
    expect(load).toHaveBeenLastCalledWith({ indexURL: 'base/' })
    const full = fakeStore(null)
    full.write.mockRejectedValue(new Error('no space left'))
    await expect(startPython('base/', load, full)).resolves.toBeTruthy()
    expect(warn).toHaveBeenCalledTimes(1)
  })
})

describe('image store', () => {
  it('reads, writes and drops the image', async () => {
    const kept = new Map<string, Response>()
    const cache = {
      match: (url: string) => Promise.resolve(kept.get(url)),
      put: (url: string, response: Response) => Promise.resolve(void kept.set(url, response)),
      delete: (url: string) => Promise.resolve(kept.delete(url)),
    }
    const open = vi.fn().mockResolvedValue(cache)
    const store = (await imageStore({ open } as unknown as CacheStorage, 'name', 'image'))!
    expect(open).toHaveBeenCalledWith('name')
    expect(await store.read()).toBeNull()
    await store.write(image)
    expect(new Uint8Array((await store.read())!)).toEqual(image)
    await store.drop()
    expect(await store.read()).toBeNull()
  })

  it('does without one where there is no cache', async () => {
    expect(await imageStore(undefined, 'name', 'image')).toBeNull()
    const open = vi.fn().mockRejectedValue(new Error('blocked'))
    expect(await imageStore({ open } as unknown as CacheStorage, 'name', 'image')).toBeNull()
  })
})
