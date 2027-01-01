import { cleanup, fireEvent, render, screen, act } from '@testing-library/react'
import { Provider } from 'react-redux'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createLabRun, MAX_PLAY_MS, MIN_PLAY_MS, playbackLength, SLICE_MS } from '../src/app/labs'
import { commands } from '../src/app/commands'
import { createController } from '../src/app/controller'
import { settingsSlice } from '../src/app/settings'
import { createStore, type Services } from '../src/app/store'
import { lengthsFor } from '../src/core/catalogue'
import type { Side } from '../src/core/types'
import { App } from '../src/ui/App'
import { drawTally } from '../src/views/tally'
import type { Surface } from '../src/views/scene'
import type { Done, FromWorker, ToWorker } from '../src/worker/protocol'

const { actions } = settingsSlice

const done = (elapsed: number, runs = 1): Done => ({ comparisons: 5, writes: 6, elapsed, runs, sorted: true })

describe('a labs run', () => {
  it('lets Rust follow Python, sort for sort of real time', () => {
    const run = createLabRun(10)
    expect(run.next('python')).toBe(0)
    expect(run.next('rust')).toBeNull()
    run.reach('python', { time: 500, runs: 5, comparisons: 5, writes: 6 })
    expect(run.next('python')).toBeNull()
    expect(run.next('rust')).toBe(SLICE_MS)
    run.add('rust', done(1, 470))
    expect(run.next('rust')).toBeCloseTo(30, 1)
    expect(run.over()).toBe(false)
    run.reach('python', { time: 1000, runs: 10, comparisons: 5, writes: 6 })
    expect(run.over()).toBe(false)
    run.add('rust', done(1, 540))
    expect(run.over()).toBe(true)
    // What the last slice did beyond Python's time does not count.
    expect(run.result('rust')).toMatchObject({ runs: 1000, elapsed: 1 })
    expect(run.result('python')).toMatchObject({ runs: 10, elapsed: 100 })
    expect(run.at(250)).toMatchObject({ python: 2, share: 0.5, rust: 250 })
    expect(run.at(Infinity)).toEqual({ time: 1000, python: 10, share: 0, rust: 1000 })
  })

  it('plays back in real time within limits', () => {
    expect(playbackLength(10)).toBe(MIN_PLAY_MS)
    expect(playbackLength(9000)).toBe(9000)
    expect(playbackLength(1_000_000)).toBe(MAX_PLAY_MS)
  })

  it('keeps the inputs small enough for a hundred sorts', () => {
    expect(lengthsFor('bubble', 'labs').at(-1)).toBe(1024)
    expect(lengthsFor('quick', 'labs').at(-1)).toBe(10_000)
  })
})

describe('the tally', () => {
  function rects(total: number, filled: number, width = 100, height = 100) {
    const calls: [number, number, number, number, number][] = []
    const surface = {
      fillStyle: '',
      globalAlpha: 1,
      fillRect(this: { globalAlpha: number }, x: number, y: number, w: number, h: number) {
        calls.push([this.globalAlpha, x, y, w, h])
      },
    } as unknown as Surface
    drawTally(surface, { width, height, total, filled, colour: 'c' })
    return calls
  }

  it('draws a cell per sort, the one under way partly filled', () => {
    const calls = rects(4, 1.5)
    expect(calls).toHaveLength(5)
    expect(calls.filter(([alpha]) => alpha === 1)).toHaveLength(2)
    expect(calls.at(2)![3]).toBeLessThan(calls.at(1)![3])
    expect(rects(4, 4).every(([alpha]) => alpha === 1)).toBe(true)
  })

  it('draws thousands of sorts as one field', () => {
    const calls = rects(10_000, 5050)
    expect(calls).toHaveLength(3)
    expect(calls.slice(1)).toEqual([
      [1, 0, 0, 100, 50],
      [1, 0, 50, 50, 1],
    ])
  })
})

/** The app with workers that only answer when told to, in Labs. */
function labs() {
  const services: Services = { controller: null }
  const store = createStore({ ...settingsSlice.getInitialState(), mode: 'labs' }, services)
  const sent: Record<Side, ToWorker[]> = { rust: [], python: [] }
  const replies = {} as Record<Side, (message: FromWorker) => void>
  const crashes = {} as Record<Side, (reason: string) => void>
  const page = { hidden: false }
  const controller = createController(
    store,
    (side, reply, crash) => {
      replies[side] = reply
      crashes[side] = crash
      return { send: (message) => sent[side].push(message), close: () => undefined }
    },
    'base/',
    () => false,
    () => page.hidden,
  )
  services.controller = controller
  controller.open()

  const last = (side: Side) => sent[side].at(-1)!
  const id = (side: Side) => (last(side) as { id: number }).id
  const load = (side: Side) => {
    replies[side]({ type: 'ready', runtime: side })
    replies[side]({ type: 'prepared', id: id(side), columns: new Uint32Array([1, 1]), trace: null })
  }
  const lap = (time: number) =>
    replies.python({
      type: 'frame',
      id: id('python'),
      columns: new Uint32Array(),
      comparisons: 5,
      writes: 6,
      elapsed: time,
    })
  const answer = (side: Side, result: Done) => replies[side]({ type: 'done', id: id(side), ...result })
  const goes = (side: Side) => sent[side].filter((message) => message.type === 'go').length
  /** Both measured: Python ten times 10 ms, Rust 100 sorts of 1 ms. */
  const measure = (from = 1) => {
    for (let round = from; round <= 10; round += 1) lap(round * 10)
    answer('python', done(10, 10))
    // Bounded: a run that never ends must fail the test, not hang it.
    for (let slice = 0; slice < 20 && store.getState().race.show === null; slice += 1) answer('rust', done(1, 100))
  }
  return { store, controller, page, load, lap, answer, goes, measure, last, crashes, replies, id }
}

describe('labs', () => {
  it('measures both, plays the run back and can show it again', () => {
    const app = labs()
    app.load('rust')
    app.load('python')
    app.controller.start()
    expect(app.last('python')).toMatchObject({ type: 'go', budget: 0, rounds: 10 })
    app.lap(10)
    // The picture at the end of a slice of Rust is not a sort of its own.
    const picture = { columns: new Uint32Array(), comparisons: 5, writes: 6, elapsed: 1 }
    app.replies.rust({ type: 'frame', id: app.id('rust'), ...picture })
    expect(app.last('rust')).toMatchObject({ type: 'go', tick: 0, budget: expect.any(Number) as number })
    expect(app.store.getState().race.lab).toMatchObject({ python: 1, total: null })
    app.measure(2)
    app.controller.tick(MIN_PLAY_MS / 2)
    expect(app.store.getState().race.lab).toMatchObject({ python: 5, rust: 50, total: 100 })
    app.controller.tick(MIN_PLAY_MS)
    const { lanes, active, watchable } = app.store.getState().race
    expect(lanes.python).toMatchObject({ status: 'done', runs: 10, elapsed: 10 })
    expect(lanes.rust).toMatchObject({ status: 'done', runs: 100, elapsed: 1 })
    expect([active, watchable]).toEqual([false, true])
    app.controller.watch()
    expect(app.store.getState().race.show).not.toBeNull()
    app.controller.stop()
    expect(app.store.getState().race.lab).toMatchObject({ python: 10, rust: 100 })
    app.store.dispatch(actions.roundsChosen(100))
    expect(app.store.getState().race.lab).toBeNull()
  })

  it('gives a hidden page no further runs until it is back', () => {
    const app = labs()
    app.load('rust')
    app.load('python')
    app.controller.start()
    app.page.hidden = true
    app.lap(10)
    expect(app.goes('rust')).toBe(0)
    app.page.hidden = false
    app.store.dispatch(commands.resume())
    expect(app.goes('rust')).toBe(1)
  })

  it('needs both sides, and can be stopped while measuring', () => {
    const app = labs()
    app.load('rust')
    app.replies.python({ type: 'failed', id: null, message: 'no' })
    app.controller.start()
    expect(app.goes('rust')).toBe(0)
    app.controller.retry('python')
    app.load('python')
    app.controller.start()
    app.lap(10)
    app.answer('rust', done(1, 100))
    app.controller.stop()
    const { active, lab, lanes } = app.store.getState().race
    expect([active, lab, lanes.rust.status]).toEqual([false, null, 'ready'])
  })

  it('gives up when a side fails, crashes or does not sort', () => {
    for (const how of ['unsorted', 'failed', 'crash'] as const) {
      const app = labs()
      app.load('rust')
      app.load('python')
      app.controller.start()
      app.lap(10)
      if (how === 'unsorted') app.answer('rust', { ...done(1), sorted: false })
      else if (how === 'failed') app.replies.rust({ type: 'failed', id: app.id('rust'), message: 'broke' })
      else app.crashes.rust('gone')
      const { active, lab, lanes } = app.store.getState().race
      expect([active, lab, lanes.rust.status]).toEqual([false, null, 'failed'])
      // What still arrives from the other side is of no use any more.
      app.lap(20)
      app.answer('python', done(10, 10))
      expect(app.store.getState().race.show).toBeNull()
    }
  })
})

describe('labs on screen', () => {
  let still = false
  const context = { fillRect: vi.fn(), fillStyle: '', globalAlpha: 1 }

  beforeEach(() => {
    still = false
    vi.stubGlobal('matchMedia', () => ({ matches: still }))
    vi.stubGlobal('requestAnimationFrame', () => 1)
    vi.stubGlobal('cancelAnimationFrame', vi.fn())
    vi.stubGlobal(
      'ResizeObserver',
      class {
        observe = vi.fn()
        disconnect = vi.fn()
      },
    )
    vi.spyOn(Element.prototype, 'clientWidth', 'get').mockReturnValue(100)
    vi.spyOn(Element.prototype, 'clientHeight', 'get').mockReturnValue(100)
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(context as never)
  })

  afterEach(() => {
    cleanup()
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
  })

  function show() {
    const app = labs()
    render(
      <Provider store={app.store}>
        <App />
      </Provider>,
    )
    act(() => {
      app.load('rust')
      app.load('python')
    })
    return app
  }

  it('counts the sorts and says how often each side sorted', () => {
    const app = show()
    expect(screen.queryByRole('group', { name: 'View' })).toBeNull()
    fireEvent.change(screen.getByLabelText('Python sorts'), { target: { value: '1' } })
    fireEvent.change(screen.getByLabelText('Python sorts'), { target: { value: '10' } })
    // The first answers are for the data of the setting before.
    act(() => {
      for (const side of ['rust', 'python'] as const) {
        app.load(side)
        app.load(side)
      }
    })
    fireEvent.click(screen.getByRole('button', { name: 'Start' }))
    act(() => app.measure())
    expect(screen.getByText('Slow motion 60×')).toBeTruthy()
    act(() => {
      app.store.dispatch(commands.tick(MIN_PLAY_MS))
    })
    expect(screen.getByText('Rust 100 sorts, Python 10')).toBeTruthy()
    expect(screen.getByText('10× as often in the same 100 ms of sorting.')).toBeTruthy()
    expect(screen.getByText('10 of 10 sorts')).toBeTruthy()
    expect(screen.getByText('100 sorts')).toBeTruthy()
    const resumed = vi.spyOn(app.controller, 'resume')
    const hidden = vi.spyOn(document, 'hidden', 'get').mockReturnValue(true)
    fireEvent(document, new Event('visibilitychange'))
    hidden.mockReturnValue(false)
    fireEvent(document, new Event('visibilitychange'))
    expect(resumed).toHaveBeenCalledTimes(1)
  })

  it('says when it was too quick, and skips the motion for those who want none', () => {
    still = true
    const app = show()
    fireEvent.click(screen.getByRole('button', { name: 'Start' }))
    act(() => {
      app.answer('python', done(0, 10))
    })
    expect(app.last('rust')).toMatchObject({ type: 'go', budget: 0 })
    act(() => app.answer('rust', done(0)))
    expect(app.store.getState().race.show).toBeNull()
    expect(screen.getByText(/Too quick to compare/)).toBeTruthy()
  })

  it('warns that a single sort is a shaky measure', () => {
    still = true
    const app = show()
    fireEvent.change(screen.getByLabelText('Python sorts'), { target: { value: '1' } })
    act(() => {
      for (const side of ['rust', 'python'] as const) app.load(side)
    })
    fireEvent.click(screen.getByRole('button', { name: 'Start' }))
    act(() => app.answer('python', done(20)))
    act(() => app.answer('rust', done(1, 20)))
    expect(screen.getByText(/One sort can be off by twice/)).toBeTruthy()
  })

  it('draws nothing on a canvas without a size', () => {
    vi.spyOn(Element.prototype, 'clientHeight', 'get').mockReturnValue(0)
    context.fillRect.mockClear()
    show()
    expect(context.fillRect).not.toHaveBeenCalled()
  })

  it('draws nothing without a canvas', () => {
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null)
    context.fillRect.mockClear()
    show()
    expect(context.fillRect).not.toHaveBeenCalled()
  })
})
