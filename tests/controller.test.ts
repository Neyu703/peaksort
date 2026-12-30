import { describe, expect, it, vi } from 'vitest'
import { asColumns, readFrame, watchFrame } from '../src/app/frames'
import { connectWith, type WorkerLike } from '../src/app/connect'
import { registerWorker } from '../src/app/offline'
import { MEASURE_MS } from '../src/app/controller'
import { createReplay } from '../src/app/replay'
import { commands } from '../src/app/commands'
import { raceSlice } from '../src/app/race'
import { settingsSlice } from '../src/app/settings'
import { createStore } from '../src/app/store'
import { setUp } from './fakes'

const { actions } = settingsSlice

function open(...parameters: Parameters<typeof setUp>) {
  const app = setUp(...parameters)
  app.controller.open()
  return app
}

function loaded(...parameters: Parameters<typeof setUp>) {
  const app = open(...parameters)
  app.ready('rust')
  app.ready('python')
  return app
}

describe('racing', () => {
  it('sends both off once both have their data', () => {
    const { controller, prepared, ready, last, lanes, done, store, worker, job } = open()
    expect(last('python')).toEqual({ type: 'init', base: 'base/' })
    ready('rust')
    prepared('rust')
    ready('python')
    controller.start()
    // Python has no data yet, so Rust waits for it.
    expect(last('rust').type).toBe('prepare')
    prepared('python')
    expect(last('rust')).toEqual({ type: 'go', id: 1, live: true, budget: 0 })
    expect(last('python').type).toBe('go')
    worker('rust').reply({
      type: 'frame',
      id: job('rust'),
      columns: new Uint32Array([3, 3]),
      comparisons: 1,
      writes: 2,
      elapsed: 3,
    })
    expect(lanes().rust).toMatchObject({ status: 'running', comparisons: 1, elapsed: 3 })
    expect(readFrame('rust').columns).toEqual(new Uint32Array([3, 3]))
    done('rust')
    expect(store.getState().race.active).toBe(true)
    done('python')
    expect(store.getState().race.active).toBe(false)
    expect(lanes().python.status).toBe('done')
  })

  it('does not wait for a side that is still loading, and lets it run when it arrives', () => {
    const { controller, prepared, ready, last, done, store } = open({ mode: 'measure' })
    ready('rust')
    prepared('rust')
    controller.start()
    expect(last('rust')).toMatchObject({ type: 'go', live: false, budget: MEASURE_MS })
    done('rust')
    expect(store.getState().race.active).toBe(true)
    ready('python')
    prepared('python')
    expect(last('python').type).toBe('go')
    done('python')
    expect(store.getState().race.active).toBe(false)
  })

  it('stops by replacing only the workers that are still sorting', () => {
    const { controller, prepared, done, workers, store, ready } = loaded()
    prepared('rust')
    prepared('python')
    controller.start()
    done('rust')
    controller.stop()
    expect(workers.rust).toHaveLength(1)
    expect(workers.python).toHaveLength(2)
    expect(workers.python[0]!.closed).toBe(true)
    expect(store.getState().race.active).toBe(false)
    // A late answer of the replaced worker changes nothing.
    workers.python[0]!.reply({ type: 'failed', id: 1, message: 'late' })
    workers.python[0]!.crash('late')
    expect(store.getState().race.lanes.python.status).toBe('loading')
    ready('python')
  })

  it('reports failures and crashes, and lets the other side finish', () => {
    const { controller, prepared, worker, job, lanes, done, store } = loaded()
    prepared('rust')
    prepared('python')
    controller.start()
    worker('python').reply({ type: 'failed', id: job('python'), message: 'memory' })
    expect(lanes().python).toMatchObject({ status: 'failed', error: 'memory' })
    done('rust')
    expect(store.getState().race.active).toBe(false)
    controller.start()
    worker('rust').crash('gone')
    expect(lanes().rust.status).toBe('failed')
    controller.start()
    expect(store.getState().race.active).toBe(false)
    controller.retry('rust')
    expect(lanes().rust.status).toBe('loading')
  })

  it('marks a result that is not sorted as failed', () => {
    const { controller, prepared, worker, job, lanes } = loaded()
    prepared('rust')
    prepared('python')
    controller.start()
    worker('rust').reply({
      type: 'done',
      id: job('rust'),
      comparisons: 1,
      writes: 1,
      elapsed: 1,
      runs: 1,
      sorted: false,
    })
    expect(lanes().rust).toMatchObject({ status: 'failed', error: 'The result is not sorted.' })
  })

  it('reports a worker that could not load', () => {
    const { worker, lanes } = open()
    worker('python').reply({ type: 'failed', id: null, message: 'no network' })
    expect(lanes().python.error).toBe('no network')
  })

  it('ignores steps and starts that do not fit the mode', () => {
    const { controller, store } = open({ mode: 'step' })
    controller.start()
    controller.play()
    controller.tick(100)
    expect(store.getState().race).toMatchObject({ active: false, playing: false })
  })
})

describe('changing the data', () => {
  it('asks a busy worker only once, for the latest settings', () => {
    const { store, worker, prepared, last, job } = loaded()
    store.dispatch(actions.seedChosen(1))
    store.dispatch(actions.seedChosen(2))
    expect(worker('rust').sent).toHaveLength(2)
    prepared('rust', 1)
    expect(last('rust')).toMatchObject({ type: 'prepare', config: { seed: 2 } })
    // An outdated failure also just leads to the next preparation.
    worker('python').reply({ type: 'failed', id: 1, message: 'old' })
    expect(job('python')).toBe(job('rust'))
    // Speed is not data.
    store.dispatch(actions.speedChosen(100))
    expect(job('rust')).toBe(3)
  })

  it('replaces a worker that is still sorting the old data', () => {
    const { store, controller, prepared, workers } = loaded()
    prepared('rust')
    prepared('python')
    controller.start()
    store.dispatch(raceSlice.actions.stopped())
    store.dispatch(actions.lengthChosen(1000))
    expect(workers.rust).toHaveLength(2)
    expect(workers.python).toHaveLength(2)
  })
})

describe('stepping', () => {
  function stepping() {
    const app = loaded({ mode: 'step', speed: 2 })
    app.prepared('rust', 1, true)
    return app
  }

  it('replays both traces in step', () => {
    const { controller, store, lanes, prepared, last } = stepping()
    expect(last('rust')).toMatchObject({ trace: true })
    controller.step()
    expect(lanes().rust).toMatchObject({ comparisons: 1, writes: 0, steps: 4 })
    controller.step()
    // Python arrives late and catches up.
    prepared('python', 1, true)
    expect(lanes().python).toMatchObject({ comparisons: 1, writes: 1 })
    controller.play()
    controller.tick(100)
    expect(store.getState().race.position).toBe(2)
    controller.tick(500)
    expect(store.getState().race.position).toBe(3)
    controller.pause()
    expect(store.getState().race.playing).toBe(false)
    controller.play()
    controller.tick(5000)
    expect(store.getState().race).toMatchObject({ position: 4, playing: false })
    expect(readFrame('rust').columns).toEqual(asColumns(new Uint32Array([1, 2])))
    controller.play()
    expect(store.getState().race.position).toBe(0)
    controller.step()
    controller.restart()
    expect(lanes().rust).toMatchObject({ comparisons: 0, writes: 0 })
  })
})

describe('commands', () => {
  it('reach the controller, and do nothing without one', () => {
    const app = setUp()
    const spy = vi.spyOn(app.controller, 'start')
    app.controller.open()
    app.store.dispatch(commands.start())
    expect(spy).toHaveBeenCalled()
    for (const command of [
      commands.stop(),
      commands.play(),
      commands.pause(),
      commands.step(),
      commands.restart(),
      commands.tick(1),
      commands.retry('rust'),
    ]) {
      app.store.dispatch(command)
    }
    expect(app.workers.rust.length).toBeGreaterThan(1)
    expect(() => createStore().dispatch(commands.start())).not.toThrow()
  })
})

describe('replay', () => {
  it('seeks forwards, back and no further than the ends', () => {
    const replay = createReplay({
      values: new Uint32Array([2, 1]),
      events: new Int32Array([1, 0, 1, 2, 1, 0, 0, 0, 1]),
    })
    replay.seek(99)
    expect([replay.position, replay.values[0], replay.marks]).toEqual([3, 1, { compare: [0, 1], write: null }])
    replay.seek(2)
    expect([replay.comparisons, replay.writes, replay.marks]).toEqual([0, 2, { compare: null, write: 1 }])
    replay.seek(-1)
    expect([replay.position, replay.values[0]]).toEqual([0, 2])
    expect(replay.steps).toBe(3)
  })
})

describe('plumbing', () => {
  it('tells listeners about new frames until they leave', () => {
    const listener = vi.fn()
    const unwatch = watchFrame('rust', listener)
    const { store } = loaded()
    store.dispatch(actions.seedChosen(5))
    expect(listener).toHaveBeenCalled()
    listener.mockClear()
    unwatch()
    store.dispatch(actions.seedChosen(6))
    expect(listener).not.toHaveBeenCalled()
  })

  it('wires a real worker to the controller', () => {
    const fake: WorkerLike = { postMessage: vi.fn(), terminate: vi.fn(), onmessage: null, onerror: null }
    const receive = vi.fn()
    const crash = vi.fn()
    const link = connectWith(() => fake)('rust', receive, crash)
    link.send({ type: 'init', base: '' })
    fake.onmessage!({ data: { type: 'ready', runtime: 'x' } } as never)
    fake.onerror!({ message: 'boom' } as ErrorEvent)
    fake.onerror!({ message: '' } as ErrorEvent)
    link.close()
    expect(fake.postMessage).toHaveBeenCalled()
    expect(fake.terminate).toHaveBeenCalled()
    expect(receive).toHaveBeenCalledWith({ type: 'ready', runtime: 'x' })
    expect(crash.mock.calls).toEqual([['boom'], ['The worker stopped unexpectedly.']])
  })

  it('registers the service worker and survives without it', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined)
    const register = vi.fn().mockRejectedValue(new Error('blocked'))
    registerWorker({ register } as unknown as ServiceWorkerContainer)
    registerWorker(undefined)
    await vi.waitFor(() => expect(warn).toHaveBeenCalled())
    expect(register).toHaveBeenCalledWith('./sw.js', { updateViaCache: 'none' })
  })

  it('keeps settings within their limits', () => {
    const store = createStore()
    store.dispatch(actions.modeChosen('step'))
    store.dispatch(actions.algorithmChosen('builtin'))
    expect(store.getState().settings.mode).toBe('race')
    store.dispatch(actions.modeChosen('step'))
    expect(store.getState().settings.mode).toBe('race')
    store.dispatch(actions.distributionChosen('few'))
    store.dispatch(actions.seedChosen(1e12))
    expect(store.getState().settings).toMatchObject({ distribution: 'few', seed: 999_999_999 })
  })
})
