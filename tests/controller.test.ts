import { describe, expect, it, vi } from 'vitest'
import { asColumns, readFrame, watchFrame } from '../src/app/frames'
import { connectWith, type WorkerLike } from '../src/app/connect'
import { keepStorage, registerWorker } from '../src/app/offline'
import { MEASURE_MS, SHOW_SECONDS, snapshotTick, TIMELINE, TIMING_MS, TOUR_HOLD_MS } from '../src/app/controller'
import { TOUR } from '../src/core/catalogue'
import { createReplay } from '../src/app/replay'
import { commands } from '../src/app/commands'
import { raceSlice } from '../src/app/race'
import { settingsSlice } from '../src/app/settings'
import { createStore } from '../src/app/store'
import { events, setUp } from './fakes'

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
    expect(last('rust')).toEqual({ type: 'go', id: 1, tick: 100, budget: 0 })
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
    done('rust')
    expect(lanes().rust.status).toBe('running')
    done('python')
    // Both are measured: now they are played back.
    expect(store.getState().race.show).not.toBeNull()
    controller.stop()
    expect(store.getState().race.active).toBe(false)
    expect(lanes().python.status).toBe('done')
  })

  it('does not wait for a side that is still loading, and lets it run when it arrives', () => {
    const { controller, prepared, ready, last, done, store } = open({ mode: 'measure' })
    ready('rust')
    prepared('rust')
    controller.start()
    expect(last('rust')).toMatchObject({ type: 'go', tick: 0, budget: MEASURE_MS })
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
    expect(store.getState().race.lanes.rust.status).toBe('done')
    expect(workers.rust).toHaveLength(1)
    expect(workers.python).toHaveLength(2)
    expect(workers.python[0]!.closed).toBe(true)
    expect(store.getState().race.active).toBe(false)
    // A late answer of the replaced worker changes nothing.
    workers.python[0]!.reply({ type: 'failed', id: 1, message: 'late' })
    workers.python[0]!.crash('late')
    // Its files are here already.
    expect(store.getState().race.lanes.python.status).toBe('starting')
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
    // Only Rust has a run to show.
    controller.stop()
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
    store.dispatch(actions.lengthChosen(500))
    expect(workers.rust).toHaveLength(2)
    expect(workers.python).toHaveLength(2)
  })
})

describe('stepping', () => {
  function stepping() {
    const app = loaded({ mode: 'step', speed: 2 })
    expect(app.last('rust')).toMatchObject({ type: 'prepare', trace: true })
    app.prepared('rust', 1, true)
    return app
  }

  it('jumps to any step of the timeline and pauses there', () => {
    const { controller, store, prepared } = loaded({ mode: 'step' })
    prepared('rust', 1, true)
    prepared('python', 1, true)
    controller.play()
    controller.seek(2)
    expect(store.getState().race).toMatchObject({ position: 2, playing: false })
    controller.seek(0)
    expect(store.getState().race.position).toBe(0)
  })

  it('replays both traces in step', () => {
    const { controller, store, lanes, prepared } = stepping()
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

describe('the time in step mode', () => {
  const timing = () => {
    const app = loaded({ mode: 'step' })
    app.prepared('rust', 1, true)
    return app
  }

  it('is measured beside the steps, whose picture and counts stay as they are', () => {
    const { last, worker, done, lanes } = timing()
    expect(last('rust')).toEqual({ type: 'go', id: 1, tick: 0, budget: TIMING_MS })
    const shown = readFrame('rust')
    const columns = new Uint32Array([9, 9, 9])
    worker('rust').reply({ type: 'frame', id: 1, columns, comparisons: 9, writes: 9, elapsed: 9 })
    done('rust', 3)
    expect(readFrame('rust')).toBe(shown)
    expect(lanes().rust).toMatchObject({ elapsed: 3, comparisons: 0, status: 'ready' })
  })

  it('does not cost a worker when other data is wanted meanwhile', () => {
    const { store, workers, done, last, lanes } = timing()
    store.dispatch(actions.seedChosen(3))
    done('rust', 3, 1)
    expect(workers.rust).toHaveLength(1)
    expect(last('rust')).toMatchObject({ type: 'prepare', config: { seed: 3 } })
    expect(lanes().rust.elapsed).toBeNull()
  })

  it('fails with an unsorted result', () => {
    const { worker, lanes } = timing()
    worker('rust').reply({ type: 'done', id: 1, comparisons: 1, writes: 1, elapsed: 1, runs: 1, sorted: false })
    expect(lanes().rust.status).toBe('failed')
  })
})

describe('playing a whole run', () => {
  it('fits it into a few seconds', () => {
    const { controller, store, prepared } = loaded({ mode: 'step', speed: 0 })
    prepared('rust', 1, true)
    controller.play()
    controller.tick(SHOW_SECONDS * 500)
    expect(store.getState().race.position).toBe(2)
  })
})

describe('playing a race back', () => {
  /** Both measured: Rust in 10 ms, Python in 400 ms. */
  function measured(settings: Parameters<typeof setUp>[0] = {}) {
    const app = loaded(settings)
    app.prepared('rust', 1, true)
    app.prepared('python', 1, true)
    app.controller.start()
    app.done('rust', 10)
    app.done('python', 400)
    return app
  }

  it('times small inputs like a measurement and shows their real steps afterwards', () => {
    const { controller, store, lanes, last } = measured()
    expect(last('rust')).toMatchObject({ tick: 0, budget: MEASURE_MS })
    expect(store.getState().race.show).toMatchObject({ scale: 400 })
    expect(lanes().rust).toMatchObject({ status: 'running', elapsed: 0, comparisons: 0 })
    controller.tick(2000)
    expect(lanes().rust).toMatchObject({ elapsed: 5, comparisons: 1, writes: 1 })
    controller.tick(2000)
    expect(lanes().rust).toMatchObject({ status: 'done', elapsed: 10 })
    expect(lanes().python.status).toBe('running')
    controller.tick(1000)
    expect(store.getState().race.show!.hurried.python).toBe(true)
    controller.tick(10_000)
    expect(lanes().python).toMatchObject({ status: 'done', elapsed: 400 })
    expect(store.getState().race).toMatchObject({ active: false, show: null, watchable: true })
  })

  it('can be skipped, watched again and slowed down', () => {
    const { controller, store, lanes } = measured()
    store.dispatch(actions.paceChosen('slow'))
    expect(store.getState().race.show).toMatchObject({ scale: 800 })
    controller.watch()
    controller.stop()
    expect(lanes().python.status).toBe('done')
    store.dispatch(actions.paceChosen('real'))
    expect(store.getState().race.show).toBeNull()
    controller.watch()
    expect(store.getState().race.show).toMatchObject({ scale: 1 })
    controller.tick(10)
    expect(lanes().rust.status).toBe('done')
    store.dispatch(actions.seedChosen(7))
    expect(store.getState().race).toMatchObject({ show: null, watchable: false })
    controller.watch()
    expect(store.getState().race.active).toBe(false)
  })

  it('winds the replay back and forth, also after it is over', () => {
    const { controller, store, lanes } = measured()
    const race = () => store.getState().race
    controller.tick(2000)
    controller.pause()
    controller.tick(2000)
    expect(lanes().rust.elapsed).toBe(5)
    controller.seek(0)
    expect(race()).toMatchObject({ scrub: 0, playing: false, active: true })
    expect(lanes().rust).toMatchObject({ status: 'running', elapsed: 0 })
    controller.play()
    controller.tick(4000)
    expect(lanes().rust.status).toBe('done')
    controller.seek(0)
    expect(lanes().rust.status).toBe('running')
    controller.stop()
    expect(race()).toMatchObject({ scrub: 1, active: false, show: null })
    // Already at the end: nothing to show again.
    controller.seek(TIMELINE)
    expect(race().active).toBe(false)
    controller.seek(0)
    expect(race()).toMatchObject({ scrub: 0, active: true, playing: false })
    expect(lanes().python.elapsed).toBe(0)
    controller.seek(TIMELINE)
    expect(race()).toMatchObject({ scrub: 1, active: false })
    expect(lanes().python).toMatchObject({ status: 'done', elapsed: 400 })
  })

  it('changes the pace of a finished replay without starting it again', () => {
    const { controller, store } = measured()
    controller.stop()
    store.dispatch(actions.paceChosen('slow'))
    expect(store.getState().race).toMatchObject({ scrub: 1, active: false, show: null })
  })

  it('has no timeline to wind once the data is gone', () => {
    const { controller, store, worker } = measured()
    controller.stop()
    worker('rust').crash('gone')
    expect(store.getState().race.scrub).toBeNull()
    controller.seek(0)
    expect(store.getState().race.active).toBe(false)
  })

  it('records large inputs from snapshots while they are measured', () => {
    const { controller, store, prepared, done, worker, job, lanes, last } = loaded({ length: 100_000 })
    prepared('rust')
    prepared('python')
    controller.start()
    expect(last('rust')).toMatchObject({ tick: snapshotTick(100_000), budget: 0 })
    for (const side of ['rust', 'python'] as const) {
      worker(side).reply({
        type: 'frame',
        id: job(side),
        columns: new Uint32Array([5, 5, 5]),
        comparisons: 9,
        writes: 8,
        elapsed: 10,
      })
      done(side, 10)
    }
    expect(store.getState().race.show).not.toBeNull()
    controller.tick(100_000)
    expect(lanes().rust.status).toBe('done')
  })

  it('takes the pictures for a replay after measuring, and keeps the measured times', () => {
    const { controller, store, prepared, done, worker, job, lanes, last } = loaded({
      length: 100_000,
      mode: 'measure',
    })
    prepared('rust')
    prepared('python')
    controller.start()
    worker('rust').reply({
      type: 'frame',
      id: job('rust'),
      columns: new Uint32Array([4, 4, 4]),
      comparisons: 1,
      writes: 1,
      elapsed: 10,
    })
    expect(readFrame('rust').columns).toEqual(new Uint32Array([4, 4, 4]))
    done('rust', 10)
    done('python', 400)
    expect(lanes().rust.status).toBe('done')
    expect(store.getState().race).toMatchObject({ active: false, watchable: true })
    controller.watch()
    expect(last('rust')).toMatchObject({ tick: snapshotTick(100_000), budget: 0 })
    for (const side of ['rust', 'python'] as const) {
      worker(side).reply({
        type: 'frame',
        id: job(side),
        columns: new Uint32Array([5, 5, 5]),
        comparisons: 9,
        writes: 8,
        elapsed: 99,
      })
      done(side, 99)
    }
    expect(store.getState().race.show).not.toBeNull()
    controller.stop()
    expect(lanes().rust.elapsed).toBe(10)
  })

  it('plays a run without any picture as a jump to the end', () => {
    const { controller, store, prepared, done, lanes } = loaded({ length: 100_000 })
    prepared('rust')
    prepared('python')
    controller.start()
    done('rust')
    done('python')
    controller.tick(100_000)
    expect(store.getState().race.active).toBe(false)
    expect(lanes().rust.status).toBe('done')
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
      commands.watch(),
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
    const replay = createReplay({ values: new Uint32Array([2, 1]), events: events([1, 0, 1], [1, 1, 2], [0, 0, 1]) })
    replay.seek(99)
    expect([replay.position, replay.values[0], replay.marks.compare, replay.last?.kind]).toEqual([3, 1, null, 0])
    expect(Array.from(replay.sorted)).toEqual([1, 1])
    replay.seek(2)
    expect([replay.comparisons, replay.writes, replay.marks.write]).toEqual([0, 2, 1])
    replay.seek(-1)
    expect([replay.position, replay.values[0], replay.last]).toEqual([0, 2, null])
    expect(replay.steps).toBe(3)
  })

  it('keeps track of the marks, which are not steps', () => {
    // range, pivot, pointer, swap, scratch, sorted, swap back, closing mark
    const replay = createReplay({
      values: new Uint32Array([3, 1, 2]),
      events: events([5, 0, 3], [4, 0, 0], [7, 2, 0], [3, 0, 1], [2, 2, 9], [6, 2, 3], [3, 0, 1], [6, 0, 2]),
    })
    const back = createReplay({
      values: new Uint32Array([2, 1]),
      events: events([4, 1, 0], [3, 0, 1], [4, 1, 0], [3, 1, 0]),
    })
    back.seek(1)
    expect(back.marks.pivot).toBe(0)
    const elsewhere = createReplay({
      values: new Uint32Array([2, 1, 3]),
      events: events([4, 2, 0], [3, 0, 1], [0, 0, 1]),
    })
    elsewhere.seek(1)
    expect(elsewhere.marks.pivot).toBe(2)
    back.seek(2)
    expect(back.marks.pivot).toBeNull()
    createReplay({
      values: new Uint32Array([2, 1]),
      events: events([0, 0, 1]),
    })
    expect(replay.steps).toBe(3)
    replay.seek(1)
    expect(replay.marks).toMatchObject({ range: [0, 3], pivot: 1, select: 2, swap: [0, 1] })
    expect([Array.from(replay.values), replay.writes]).toEqual([[1, 3, 2], 2])
    replay.seek(2)
    expect([replay.marks.write, replay.marks.swap, replay.values[2]]).toEqual([2, null, 2])
    expect(Array.from(replay.sorted)).toEqual([0, 0, 0])
    replay.seek(3)
    expect([replay.marks.range, replay.writes]).toEqual([null, 5])
    expect(Array.from(replay.sorted)).toEqual([1, 1, 1])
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

  it('asks to keep the offline files only once installed', () => {
    const persist = vi.fn().mockRejectedValue(new Error('blocked'))
    const storage = { persist } as unknown as StorageManager
    keepStorage(storage, false)
    expect(persist).not.toHaveBeenCalled()
    keepStorage(storage, true)
    keepStorage(undefined, true)
    expect(persist).toHaveBeenCalledTimes(1)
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

describe('the show of all algorithms', () => {
  function showing() {
    const app = loaded({ view: 'bars' })
    app.prepared('rust')
    app.prepared('python')
    app.controller.tour()
    return app
  }
  const both = (app: ReturnType<typeof showing>) => {
    app.prepared('rust', app.job('rust'), true)
    app.prepared('python', app.job('python'), true)
  }

  it('plays one after the other and keeps the settings locked', () => {
    const app = showing()
    const { controller, store } = app
    expect(store.getState().race).toMatchObject({ tour: 0, active: true, playing: false })
    expect(store.getState().settings).toMatchObject({ algorithm: TOUR[0], mode: 'step', speed: 0 })
    controller.tour()
    controller.skip()
    expect(store.getState().race.tour).toBe(1)
    // The workers are still busy with the first algorithm: its answer only leads to the next.
    both(app)
    expect(store.getState().race.playing).toBe(false)
    both(app)
    expect(store.getState().race.playing).toBe(true)
    controller.tick(SHOW_SECONDS * 1000)
    expect(store.getState().race).toMatchObject({ tour: 1, playing: true })
    controller.tick(10)
    expect(store.getState().race.tour).toBe(1)
    controller.tick(TOUR_HOLD_MS)
    expect(store.getState().race.tour).toBe(2)
  })

  it('brings back the earlier settings when it ends, but keeps the chosen look', () => {
    const app = showing()
    const { controller, store } = app
    store.dispatch(actions.viewChosen('wheel'))
    controller.endTour()
    expect(store.getState().settings).toMatchObject({ algorithm: 'quick', mode: 'race', view: 'wheel' })
    expect(store.getState().race).toMatchObject({ tour: null, active: false, playing: false })
    controller.endTour()
    controller.skip()
    expect(store.getState().race.tour).toBeNull()
  })

  it('ends after the last one, and goes on without a side that failed', () => {
    const app = showing()
    const { controller, store, worker, job, prepared } = app
    worker('python').reply({ type: 'failed', id: job('python'), message: 'memory' })
    prepared('rust', job('rust'), true)
    expect(store.getState().race.playing).toBe(true)
    for (let i = 0; i < TOUR.length; i += 1) controller.skip()
    expect(store.getState().race.tour).toBeNull()
  })
})
