import { describe, expect, it, vi } from 'vitest'
import { createHandler, type Engine, type Job } from '../src/worker/handler'
import { MAX_SNAPSHOTS } from '../src/app/recording'
import { createHost, toUint32, type Host } from '../src/worker/host'
import type { FromWorker, ToWorker } from '../src/worker/protocol'
import { mountPython, type Interpreter, type Proxy } from '../src/worker/python'

function clock(...times: number[]): () => number {
  return () => times.shift() ?? 1000
}

describe('host', () => {
  it('does not count the time spent on pictures', () => {
    const shown = vi.fn()
    // start, due, frame end, elapsed
    const host = createHost(true, clock(0, 50, 80, 100), shown)
    host.start()
    expect(host.due()).toBe(true)
    host.frame(new Uint32Array([1]), 2, 3)
    expect(shown).toHaveBeenCalledWith({ columns: new Uint32Array([1]), comparisons: 2, writes: 3, elapsed: 50 })
    expect(host.elapsed()).toBe(70)
  })

  it('takes pictures half as often each time there are too many', () => {
    const host = createHost(true, () => 0, vi.fn())
    host.start()
    const taken = Array.from({ length: MAX_SNAPSHOTS * 3 }, () => host.due()).filter(Boolean).length
    expect(taken).toBeLessThan(MAX_SNAPSHOTS * 2)
    expect([host.due(), host.due()]).toContain(false)
  })

  it('wants no pictures while measuring, and reads the clock for the last one', () => {
    const shown = vi.fn()
    const host = createHost(false, clock(5, 25), shown)
    host.start()
    expect(host.due()).toBe(false)
    host.frame({ toJs: () => new Uint32Array([7]) }, 0, 0)
    expect(shown).toHaveBeenCalledWith({ columns: new Uint32Array([7]), comparisons: 0, writes: 0, elapsed: 20 })
  })

  it('copies views and rejects other types', () => {
    const view = new Uint32Array([1, 2])
    expect(toUint32(view)).not.toBe(view)
    expect(() => toUint32({ toJs: () => [1] })).toThrow(TypeError)
  })
})

function fakeJob(result: number[]): Job {
  return {
    values: () => new Uint32Array([2, 1]),
    columns: () => new Uint32Array([2, 2, 1, 1]),
    run: (host: Host) => {
      host.start()
      host.frame(new Uint32Array([1, 1]), 1, 2)
      return result
    },
    trace: () => new Int32Array([0, 1, 0]),
    free: vi.fn(),
  }
}

const config = { algorithm: 'quick', length: 2, distribution: 'random', seed: 1, descending: false } as const

function serve(load: () => Promise<Engine>) {
  const posted: FromWorker[] = []
  const handle = createHandler(
    load,
    (message) => posted.push(message),
    () => 0,
  )
  return { posted, send: (message: ToWorker) => handle(message) }
}

describe('handler', () => {
  it('prepares, runs and reports', async () => {
    const jobs = [fakeJob([3, 4, 5, 1, 1]), fakeJob([-1, -1, 2, 8, 0]), fakeJob([-1, -1, 0, 1, 0])]
    const prepared = [...jobs]
    const { posted, send } = serve(() => Promise.resolve({ runtime: 'fake', prepare: () => prepared.shift()! }))
    await send({ type: 'init', base: '' })
    await send({ type: 'prepare', id: 1, config, trace: true })
    await send({ type: 'go', id: 1, tick: 100, budget: 0 })
    await send({ type: 'prepare', id: 2, config, trace: false })
    await send({ type: 'go', id: 2, tick: 0, budget: 500 })
    await send({ type: 'prepare', id: 3, config, trace: false })
    await send({ type: 'go', id: 3, tick: 0, budget: 500 })

    expect(jobs[0]!.free).toHaveBeenCalled()
    expect(posted.map((message) => message.type)).toEqual([
      'ready',
      'prepared',
      'frame',
      'done',
      'prepared',
      'frame',
      'done',
      'prepared',
      'frame',
      'done',
    ])
    expect(posted[1]).toMatchObject({ trace: { values: new Uint32Array([2, 1]) } })
    expect(posted[3]).toEqual({ type: 'done', id: 1, comparisons: 3, writes: 4, elapsed: 5, runs: 1, sorted: true })
    expect(posted[4]).toMatchObject({ trace: null })
    expect(posted[6]).toEqual({
      type: 'done',
      id: 2,
      comparisons: null,
      writes: null,
      elapsed: 2,
      runs: 8,
      sorted: false,
    })
    expect(posted[9]).toMatchObject({ comparisons: null, runs: 1, sorted: false })
  })

  it('reports a failed load and anything asked of it afterwards', async () => {
    const { posted, send } = serve(() => Promise.reject(new Error('offline')))
    await send({ type: 'init', base: '' })
    await send({ type: 'prepare', id: 1, config, trace: false })
    expect(posted).toEqual([
      { type: 'failed', id: null, message: 'offline' },
      { type: 'failed', id: 1, message: 'the engine is not loaded' },
    ])
  })

  it('refuses to run what was not prepared, and passes on odd errors', async () => {
    const prepare = (): Job => {
      // eslint-disable-next-line @typescript-eslint/only-throw-error -- Python and Wasm may throw anything.
      throw 'out of memory'
    }
    const { posted, send } = serve(() => Promise.resolve({ runtime: 'fake', prepare }))
    await send({ type: 'go', id: 9, tick: 100, budget: 0 })
    await send({ type: 'init', base: '' })
    await send({ type: 'go', id: 9, tick: 100, budget: 0 })
    await send({ type: 'prepare', id: 2, config, trace: false })
    expect(posted.map((message) => (message.type === 'failed' ? message.message : message.type))).toEqual([
      'the engine is not loaded',
      'ready',
      'nothing is prepared for this run',
      'out of memory',
    ])
  })
})

describe('python bridge', () => {
  const proxy = (value: unknown): Proxy => ({ toJs: () => value, destroy: vi.fn() })

  function interpreter(parts: { trace?: unknown; run?: unknown }) {
    const job = {
      values: () => proxy(new Uint32Array([1])),
      columns: () => proxy(new Uint32Array([1, 1])),
      run: () => proxy(parts.run ?? [1, 2, 3, 4, 1]),
      trace: () => proxy(parts.trace ?? new Int32Array([1, 2, 3])),
      destroy: vi.fn(),
    }
    const writeFile = vi.fn()
    const python: Interpreter = {
      FS: { mkdirTree: vi.fn(), writeFile },
      runPython: (code) => (code.includes('platform') ? '3.14.0' : () => job),
    }
    return { python, job, writeFile }
  }

  it('mounts the package and converts what comes back', () => {
    const { python, job, writeFile } = interpreter({})
    const engine = mountPython(python, { '../x/sorts.py': 'code' })
    expect(writeFile).toHaveBeenCalledWith('/home/pyodide/peaksort/sorts.py', 'code')
    expect(engine.runtime).toContain('CPython 3.14.0')
    const made = engine.prepare(config)
    expect(made.values()).toEqual(new Uint32Array([1]))
    expect(made.columns()).toEqual(new Uint32Array([1, 1]))
    expect(made.run({} as Host, 0, 0, 0)).toEqual([1, 2, 3, 4, 1])
    expect(made.trace()).toEqual(new Int32Array([1, 2, 3]))
    made.free()
    expect(job.destroy).toHaveBeenCalled()
  })

  it('rejects unexpected types', () => {
    const bad = mountPython(interpreter({ trace: [1], run: ['x'] }).python, {}).prepare(config)
    expect(() => bad.trace()).toThrow(TypeError)
    expect(() => bad.run({} as Host, 0, 0, 0)).toThrow(TypeError)
  })
})
