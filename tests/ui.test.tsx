import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { Provider } from 'react-redux'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { asColumns, clearFrame, showFrame, trailFrame } from '../src/app/frames'
import { NO_MARKS } from '../src/app/replay'
import { commands } from '../src/app/commands'
import { raceSlice } from '../src/app/race'
import { settingsSlice } from '../src/app/settings'
import { App } from '../src/ui/App'
import { setUp } from './fakes'

const context = {
  clearRect: vi.fn(),
  fillRect: vi.fn(),
  beginPath: vi.fn(),
  arc: vi.fn(),
  fill: vi.fn(),
  stroke: vi.fn(),
  fillStyle: '',
  strokeStyle: '',
  lineWidth: 1,
  globalAlpha: 1,
  drawImage: vi.fn(),
  createImageData: (width: number, height: number) => ({ data: new Uint8ClampedArray(width * height * 4) }),
  putImageData: vi.fn(),
}
let frames: FrameRequestCallback[] = []
let still = false
let resizes: (() => void)[] = []

beforeEach(() => {
  frames = []
  still = false
  vi.stubGlobal('matchMedia', () => ({
    get matches() {
      return still
    },
  }))
  vi.stubGlobal('devicePixelRatio', 1)
  context.fillRect.mockClear()
  context.arc.mockClear()
  resizes = []
  vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(100)
  vi.spyOn(Element.prototype, 'clientWidth', 'get').mockReturnValue(100)
  vi.stubGlobal('requestAnimationFrame', (callback: FrameRequestCallback) => frames.push(callback))
  vi.stubGlobal('cancelAnimationFrame', vi.fn())
  vi.stubGlobal(
    'ResizeObserver',
    class {
      constructor(callback: () => void) {
        resizes.push(callback)
      }
      observe = vi.fn()
      disconnect = vi.fn()
    },
  )
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(context as never)
})

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

function start(...parameters: Parameters<typeof setUp>) {
  const app = setUp(...parameters)
  app.controller.open()
  render(
    <Provider store={app.store}>
      <App />
    </Provider>,
  )
  // Nearly everything beyond the start is behind this one button.
  fireEvent.click(screen.getByRole('button', { name: 'Settings' }))
  return app
}

const button = (name: string) => screen.getByRole<HTMLButtonElement>('button', { name })
const press = (key: string, target: Element | Window = window, options: KeyboardEventInit = {}) =>
  act(() => void fireEvent.keyDown(target, { key, ...options }))
const paint = () => act(() => frames.splice(0).forEach((callback) => callback(performance.now() + 50)))

describe('app', () => {
  it('says that it starts when the files are already on the device', () => {
    start({}, true)
    expect(screen.getByText('Starting Rust…')).toBeTruthy()
    expect(screen.getByText('Starting Python…')).toBeTruthy()
    expect(screen.getAllByText('Starting')).toHaveLength(2)
  })

  it('shows loading, then a whole race with its verdict', () => {
    const app = start()
    expect(screen.getByText('Loading Rust…')).toBeTruthy()
    expect(screen.getByText('Loading Python… about 6 MB, once')).toBeTruthy()
    expect(button('Start race').disabled).toBe(true)
    act(() => app.ready('rust'))
    expect(screen.getAllByText('Making data…')).toHaveLength(1)
    act(() => {
      app.ready('python')
      app.prepared('rust')
      app.prepared('python')
    })
    fireEvent.click(button('Start race'))
    expect(screen.getAllByText('Measuring')).toHaveLength(2)
    expect(screen.getByText(/Stop the run to change/)).toBeTruthy()
    fireEvent.click(button('Stop'))
    act(() => {
      for (const side of ['rust', 'python'] as const) {
        app.ready(side)
        app.prepared(side, undefined, true)
      }
    })
    fireEvent.click(button('Start race'))
    act(() => {
      app.done('rust', 10)
      app.done('python', 420)
    })
    expect(screen.getByText('Slow motion 400×')).toBeTruthy()
    act(() => {
      app.store.dispatch(commands.tick(6000))
    })
    expect(screen.getByText('fast-forwarding')).toBeTruthy()
    fireEvent.click(button('Skip'))
    fireEvent.change(screen.getByLabelText('Replay speed'), { target: { value: 'slow' } })
    expect(app.store.getState().settings.pace).toBe('slow')
    fireEvent.click(button('Watch again'))
    expect(screen.getByText('Slow motion 800×')).toBeTruthy()
    fireEvent.click(button('Skip'))
    expect(screen.getByText('Rust was 42× faster')).toBeTruthy()
    expect(screen.getByText('Both did exactly the same work.')).toBeTruthy()
    // Once for both.
    expect(screen.getAllByText('Comparisons')).toHaveLength(1)
    expect(screen.queryByText(/^Python \d/)).toBeNull()
    expect(button('Run again')).toBeTruthy()
  })

  it('pauses the replay and winds it with the timeline', () => {
    const app = start()
    expect(screen.queryByLabelText('Timeline')).toBeNull()
    act(() => {
      for (const side of ['rust', 'python'] as const) {
        app.ready(side)
        app.prepared(side, undefined, true)
      }
    })
    fireEvent.click(button('Start race'))
    act(() => {
      app.done('rust', 10)
      app.done('python', 420)
    })
    const slider = screen.getByLabelText<HTMLInputElement>('Timeline')
    fireEvent.click(button('Pause'))
    expect(app.store.getState().race.playing).toBe(false)
    fireEvent.click(button('Resume'))
    expect(app.store.getState().race.playing).toBe(true)
    press(' ')
    expect(app.store.getState().race.playing).toBe(false)
    fireEvent.change(slider, { target: { value: '500' } })
    expect(screen.getByText('50 % of the replay')).toBeTruthy()
    press(' ')
    expect(app.store.getState().race.playing).toBe(true)
    fireEvent.click(button('Skip'))
    expect(screen.getByText('100 % of the replay')).toBeTruthy()
    fireEvent.change(slider, { target: { value: '0' } })
    expect(button('Resume')).toBeTruthy()
  })

  it('winds through the steps', () => {
    const app = start({ mode: 'step' })
    act(() => {
      for (const side of ['rust', 'python'] as const) {
        app.ready(side)
        app.prepared(side, undefined, true)
      }
    })
    fireEvent.change(screen.getByLabelText('Timeline'), { target: { value: '2' } })
    expect(screen.getByText('Step 2 of 4')).toBeTruthy()
  })

  function finish(
    rust: number,
    python: number,
    extra: { comparisons?: number | null; runs?: number; pythonWrites?: number } = {},
  ) {
    const app = start()
    act(() => {
      for (const side of ['rust', 'python'] as const) {
        const comparisons = extra.comparisons === undefined ? 1 : extra.comparisons
        app.store.dispatch(
          raceSlice.actions.finished({
            side,
            comparisons,
            writes: side === 'python' ? (extra.pythonWrites ?? 1) : 1,
            elapsed: side === 'rust' ? rust : python,
            runs: extra.runs ?? 1,
            sorted: true,
          }),
        )
      }
    })
    return app
  }

  it('words the odd results honestly', () => {
    finish(1, 30)
    expect(screen.getByText('Rust was too quick to time')).toBeTruthy()
    expect(screen.getByText(/Use more values/)).toBeTruthy()
    cleanup()
    finish(1, 30, { runs: 4 })
    expect(screen.getByText(/Python took 30 ms. Both did/)).toBeTruthy()
    cleanup()
    finish(60, 30, { pythonWrites: 2, runs: 4 })
    expect(screen.getByText('Python was 2.0× faster')).toBeTruthy()
    expect(screen.getByText('Warning: the work differs.')).toBeTruthy()
    expect(screen.getByText('Python 2')).toBeTruthy()
    expect(screen.getAllByText(/average of 4 runs/)).toHaveLength(2)
    cleanup()
    finish(10, 30, { comparisons: null })
    expect(screen.getByText('The built-in sorts cannot be counted.')).toBeTruthy()
    cleanup()
    const app = finish(1, 30)
    act(() => void app.store.dispatch(raceSlice.actions.running('rust')))
    expect(screen.getByText('Measuring')).toBeTruthy()
  })

  it('names the button after the mode', () => {
    const app = start({ mode: 'labs' })
    act(() => {
      app.ready('rust')
      app.prepared('rust')
    })
    expect(button('Start').disabled).toBe(false)
    act(() => void app.store.dispatch(settingsSlice.actions.modeChosen('race')))
    act(() => {
      app.ready('rust')
      app.prepared('rust')
    })
    expect(button('Start race')).toBeTruthy()
  })

  it('keeps the settings folded away until they are asked for', () => {
    start()
    expect(button('Settings').getAttribute('aria-expanded')).toBe('true')
    fireEvent.click(button('Settings'))
    expect(button('Settings').getAttribute('aria-expanded')).toBe('false')
    expect(screen.queryByLabelText('Seed')).toBeNull()
    expect(screen.getByLabelText('Algorithm')).toBeTruthy()
  })

  it('puts the code into each lane', () => {
    start()
    fireEvent.click(button('Code'))
    expect(screen.getAllByRole('region', { name: /Source code/ })).toHaveLength(2)
  })

  it('runs the show with its own buttons', () => {
    const app = start()
    act(() => {
      for (const side of ['rust', 'python'] as const) {
        app.ready(side)
        app.prepared(side)
      }
    })
    fireEvent.click(button('Play all'))
    expect(screen.getByText(/^1 of \d+ · Bubble sort/)).toBeTruthy()
    expect(screen.getByText('Recording…')).toBeTruthy()
    act(() => {
      for (const side of ['rust', 'python'] as const) app.prepared(side, undefined, true)
    })
    expect(screen.getByText('0 of 4')).toBeTruthy()
    expect(screen.getByText('Measuring…')).toBeTruthy()
    act(() => {
      app.done('rust', 10)
      app.done('python', 420)
    })
    expect(screen.getByText('Rust was 42× faster')).toBeTruthy()
    fireEvent.click(button('Pause'))
    fireEvent.click(button('Resume'))
    fireEvent.click(button('Next'))
    expect(screen.getByText(/^2 of /)).toBeTruthy()
    fireEvent.click(button('End show'))
    fireEvent.click(screen.getByRole('radio', { name: 'Step' }))
    fireEvent.click(button('Play all'))
    expect(button('End show')).toBeTruthy()
  })

  it('shows an error with a way out', () => {
    const app = start()
    act(() => app.worker('python').reply({ type: 'failed', id: null, message: 'no network' }))
    expect(screen.getByRole('alert').textContent).toContain('Python stopped: no network')
    fireEvent.click(button('Restart Python'))
    expect(app.workers.python).toHaveLength(2)
  })

  it('changes the settings through its controls', () => {
    const app = start()
    const settings = () => app.store.getState().settings
    fireEvent.change(screen.getByLabelText('Algorithm'), { target: { value: 'merge' } })
    fireEvent.change(screen.getByLabelText('Data'), { target: { value: 'reversed' } })
    fireEvent.change(screen.getByRole('slider', { name: /^Values/ }), { target: { value: '0' } })
    expect(settings()).toMatchObject({ algorithm: 'merge', distribution: 'reversed', length: 16 })
    const seed = screen.getByLabelText<HTMLInputElement>('Seed')
    fireEvent.change(seed, { target: { value: '12a3' } })
    fireEvent.keyDown(seed, { key: 'Enter' })
    expect(settings().seed).toBe(123)
    fireEvent.change(seed, { target: { value: '9' } })
    fireEvent.keyDown(seed, { key: 'Escape' })
    fireEvent.keyDown(seed, { key: 'a' })
    fireEvent.blur(seed)
    expect(settings().seed).toBe(123)
    fireEvent.click(button('New'))
    expect(settings().seed).not.toBe(123)
    fireEvent.click(screen.getByRole('radio', { name: 'Step' }))
    expect(settings().mode).toBe('step')
  })

  it('steps through a sort, by button and by key', () => {
    const app = start({ mode: 'step', speed: 1000 })
    expect(button('Play').disabled).toBe(true)
    act(() => {
      app.ready('rust')
      app.ready('python')
      app.prepared('rust', 1, true)
      app.prepared('python', 1, true)
    })
    const position = () => app.store.getState().race.position
    fireEvent.click(button('Step'))
    expect(screen.getAllByText('Paused')).toHaveLength(2)
    press('.')
    press('r')
    expect(position()).toBe(0)
    press(' ')
    expect(screen.getAllByText('Playing')).toHaveLength(2)
    press(' ')
    fireEvent.click(button('Play'))
    fireEvent.click(button('Pause'))
    press(' ')
    paint()
    expect(position()).toBe(4)
    expect(screen.getByText('Both sorted')).toBeTruthy()
    expect(screen.getAllByText('Sorted')).toHaveLength(2)
    fireEvent.click(button('Play again'))
    fireEvent.click(button('Step'))
    fireEvent.click(button('Restart'))
    expect(position()).toBe(0)
    fireEvent.change(screen.getByLabelText('Steps per second'), { target: { value: '10' } })
    expect(app.store.getState().settings.speed).toBe(10)
  })

  it('starts and stops with the space bar, but not from a control', () => {
    const app = start()
    act(() => {
      app.ready('rust')
      app.prepared('rust')
    })
    const active = () => app.store.getState().race.active
    press(' ', screen.getByLabelText('Data'))
    press(' ', window, { ctrlKey: true })
    press(' ', window, { repeat: true })
    press('.')
    expect(active()).toBe(false)
    press(' ')
    expect(active()).toBe(true)
    press(' ')
    expect(active()).toBe(false)
  })

  it('draws what the frames say in every view, and again after a resize', () => {
    const app = start()
    paint()
    act(() => {
      showFrame('rust', asColumns(new Uint32Array([2, 1])), 2)
      showFrame('rust', asColumns(new Uint32Array([2, 1])), 2)
    })
    paint()
    expect(context.arc.mock.calls.length).toBeGreaterThanOrEqual(2)
    context.arc.mockClear()
    act(() => resizes.forEach((resize) => resize()))
    expect(context.arc.mock.calls.length).toBeGreaterThanOrEqual(2)
    for (const name of ['Bars', 'Wheel', 'Picture', 'Circle']) {
      fireEvent.click(screen.getByRole('radio', { name }))
      paint()
    }
    expect(app.store.getState().settings.view).toBe('dots')
    expect(context.fillRect).toHaveBeenCalled()
  })

  it('animates a swap and a trail until both are over', () => {
    start({ view: 'bars', colouring: 'calm' })
    paint()
    const columns = asColumns(new Uint32Array([2, 1]))
    const marks = { ...NO_MARKS, swap: [0, 1] as [number, number] }
    act(() => showFrame('rust', columns, 2, { marks }))
    act(() => frames.splice(0).forEach((frame) => frame(1000)))
    expect(frames.length).toBeGreaterThan(0)
    act(() => frames.splice(0).forEach((frame) => frame(2000)))
    expect(frames).toHaveLength(0)
    act(() => trailFrame('rust', asColumns(new Uint32Array([1, 2])), 2))
    act(() => frames.splice(0).forEach((frame) => frame(3000)))
    expect(frames.length).toBeGreaterThan(0)
    act(() => frames.splice(0).forEach((frame) => frame(4000)))
    expect(frames).toHaveLength(0)
    still = true
    act(() => showFrame('rust', columns, 2, { marks }))
    act(() => frames.splice(0).forEach((frame) => frame(5000)))
    expect(frames).toHaveLength(0)
  })

  it('sends a wave over a finished side, unless motion is reduced', () => {
    const app = start()
    act(() => showFrame('rust', asColumns(new Uint32Array([1, 2])), 2))
    paint()
    const finish = () =>
      act(() => {
        app.store.dispatch(
          raceSlice.actions.finished({ side: 'rust', comparisons: 1, writes: 1, elapsed: 9, runs: 1, sorted: true }),
        )
      })
    finish()
    act(() => frames.splice(0).forEach((frame) => frame(performance.now() + 500)))
    expect(frames.length).toBeGreaterThan(0)
    act(() => frames.splice(0).forEach((frame) => frame(performance.now() + 5000)))
    expect(frames).toHaveLength(0)
  })

  it('switches sound and volume, colours and order', () => {
    const unlock = vi.fn()
    const app = start()
    app.services.synth = { unlock, close: vi.fn() }
    const settings = () => app.store.getState().settings
    fireEvent.click(button('Sound'))
    expect(settings().sound).toBe(false)
    expect(button('Sound').getAttribute('aria-pressed')).toBe('false')
    expect(unlock).toHaveBeenCalled()
    fireEvent.change(screen.getByLabelText('Volume'), { target: { value: '0.8' } })
    fireEvent.change(screen.getByLabelText('Colours'), { target: { value: 'calm' } })
    fireEvent.change(screen.getByLabelText('Order'), { target: { value: 'down' } })
    expect(settings()).toMatchObject({ volume: 0.8, colouring: 'calm', descending: true })
  })

  it('explains the marks of the view and mode', () => {
    const app = start({ mode: 'step' })
    expect(screen.getByText('Disc: swapped')).toBeTruthy()
    fireEvent.click(screen.getByRole('radio', { name: 'Bars' }))
    expect(screen.getByText('White bar: swapped')).toBeTruthy()
    act(() => void app.store.dispatch(settingsSlice.actions.modeChosen('race')))
    expect(screen.getByText('Glow: changed just now')).toBeTruthy()
  })

  it('draws an empty lane', () => {
    start()
    paint()
    act(() => clearFrame('rust'))
    context.clearRect.mockClear()
    paint()
    expect(context.clearRect).toHaveBeenCalled()
  })

  it('manages without a canvas', () => {
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null)
    expect(() => start()).not.toThrow()
  })
})
