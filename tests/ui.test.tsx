import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { Provider } from 'react-redux'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { showFrame } from '../src/app/frames'
import { raceSlice } from '../src/app/race'
import { settingsSlice } from '../src/app/settings'
import { App } from '../src/ui/App'
import { drawFrame, type Surface } from '../src/ui/draw'
import { setUp } from './fakes'

const context = { clearRect: vi.fn(), fillRect: vi.fn(), fillStyle: '', globalAlpha: 1 }
let frames: FrameRequestCallback[] = []
let resizes: (() => void)[] = []

beforeEach(() => {
  frames = []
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
  return app
}

const button = (name: string) => screen.getByRole<HTMLButtonElement>('button', { name })
const press = (key: string, target: Element | Window = window, options: KeyboardEventInit = {}) =>
  act(() => void fireEvent.keyDown(target, { key, ...options }))
const paint = () => act(() => frames.splice(0).forEach((callback) => callback(performance.now() + 50)))

describe('app', () => {
  it('shows loading, then a whole race with its verdict', () => {
    const app = start()
    expect(screen.getByText('Loading Rust…')).toBeTruthy()
    expect(screen.getByText('Loading Python… about 12 MB, once')).toBeTruthy()
    expect(button('Start race').disabled).toBe(true)
    act(() => app.ready('rust'))
    expect(screen.getAllByText('Making data…')).toHaveLength(1)
    act(() => {
      app.ready('python')
      app.prepared('rust')
      app.prepared('python')
    })
    fireEvent.click(button('Start race'))
    expect(screen.getAllByText('Sorting')).toHaveLength(2)
    expect(screen.getByText(/Stop the run to change/)).toBeTruthy()
    fireEvent.click(button('Stop'))
    act(() => {
      for (const side of ['rust', 'python'] as const) {
        app.ready(side)
        app.prepared(side)
      }
    })
    fireEvent.click(button('Start race'))
    act(() => {
      app.done('rust', 10)
      app.done('python', 420)
    })
    expect(screen.getByText('Rust was 42× faster')).toBeTruthy()
    expect(screen.getByText('Both did exactly the same work.')).toBeTruthy()
    expect(button('Run again')).toBeTruthy()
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
    expect(screen.getByText(/Use Measure/)).toBeTruthy()
    cleanup()
    finish(60, 30, { pythonWrites: 2, runs: 4 })
    expect(screen.getByText('Python was 2.0× faster')).toBeTruthy()
    expect(screen.getByText('Warning: the work differs.')).toBeTruthy()
    expect(screen.getAllByText('average of 4 runs')).toHaveLength(2)
    cleanup()
    finish(10, 30, { comparisons: null })
    expect(screen.getByText('The built-in sorts cannot be counted.')).toBeTruthy()
    cleanup()
    const app = finish(1, 30)
    act(() => void app.store.dispatch(settingsSlice.actions.modeChosen('measure')))
    act(() => {
      for (const side of ['rust', 'python'] as const) {
        app.store.dispatch(
          raceSlice.actions.finished({ side, comparisons: 1, writes: 1, elapsed: 1, runs: 1, sorted: true }),
        )
      }
    })
    expect(screen.getByText(/Python took 1.0 ms. Both did/)).toBeTruthy()
    act(() => void app.store.dispatch(raceSlice.actions.running('rust')))
    expect(screen.getByText('Measuring')).toBeTruthy()
  })

  it('names the button after the mode', () => {
    const app = start({ mode: 'measure' })
    act(() => {
      app.ready('rust')
      app.prepared('rust')
    })
    expect(button('Start measuring').disabled).toBe(false)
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
    fireEvent.change(screen.getByRole('slider'), { target: { value: '0' } })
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
    fireEvent.click(screen.getByRole('radio', { name: 'Measure' }))
    expect(settings().mode).toBe('measure')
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

  it('draws what the frames say, also after a resize', () => {
    start()
    paint()
    context.fillRect.mockClear()
    act(() => {
      showFrame('rust', new Uint32Array([1, 2]), 2)
      showFrame('rust', new Uint32Array([1, 2]), 2)
    })
    paint()
    expect(context.fillRect).toHaveBeenCalledTimes(2)
    act(() => resizes.forEach((resize) => resize()))
    expect(context.fillRect.mock.calls.length).toBeGreaterThanOrEqual(4)
  })

  it('manages without a canvas', () => {
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null)
    expect(() => start()).not.toThrow()
  })
})

describe('drawing', () => {
  const colours = { bar: 'bar', compare: 'compare', write: 'write' }
  function draw(
    columns: number[],
    length: number,
    width: number,
    marks = { compare: null as [number, number] | null, write: null as number | null },
  ) {
    const calls: [string, number, number, number, number, number][] = []
    const surface: Surface = {
      fillStyle: '',
      globalAlpha: 1,
      clearRect: () => undefined,
      fillRect(x, y, w, h) {
        calls.push([this.fillStyle as string, this.globalAlpha, x, y, w, h])
      },
    }
    drawFrame(surface, { columns: new Uint32Array(columns), length, marks }, width, 100, colours)
    return calls
  }

  it('draws nothing without data', () => {
    expect(draw([], 0, 10)).toEqual([])
    expect(draw([1, 1], 0, 10)).toEqual([])
  })

  it('draws solid minima, faint maxima and marked positions', () => {
    expect(draw([1, 2], 2, 10)).toEqual([
      ['bar', 1, 0, 50, 9, 50],
      ['bar', 0.45, 0, 0, 9, 50],
    ])
    const marked = draw([1, 1, 2, 2, 1, 2], 3, 6, { compare: [0, 0], write: null })
    expect(marked[0]![0]).toBe('compare')
    expect(marked[1]).toEqual(['compare', 1, 0, 0, 2, 3])
    expect(draw([1, 2], 2, 10, { compare: null, write: 0 }).map((call) => call.slice(0, 2))).toEqual([
      ['write', 1],
      ['write', 1],
      ['write', 1],
    ])
  })

  it('skips columns that have no pixel of their own', () => {
    expect(draw([1, 1, 1, 1], 2, 1)).toHaveLength(1)
  })
})
