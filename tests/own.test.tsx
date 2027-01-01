import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { Provider } from 'react-redux'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { STUCK } from '../src/app/controller'
import { recall } from '../src/app/memory'
import { settingsSlice } from '../src/app/settings'
import { OPPONENTS, TOUR } from '../src/core/catalogue'
import { EXAMPLE_SORT, OWN_TIMEOUT_MS, SOURCE_LIMIT } from '../src/core/own'
import { App } from '../src/ui/App'
import { createHandler } from '../src/worker/handler'
import { setUp } from './fakes'

const { actions } = settingsSlice

beforeEach(() => {
  vi.useFakeTimers()
  vi.stubGlobal(
    'ResizeObserver',
    class {
      observe(): void {}
      disconnect(): void {}
    },
  )
  vi.stubGlobal('matchMedia', () => ({ matches: false }))
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null)
})

afterEach(() => {
  cleanup()
  vi.useRealTimers()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

function own(settings: Parameters<typeof setUp>[0] = {}) {
  const app = setUp({ algorithm: 'own', ...settings })
  app.controller.open()
  app.ready('rust')
  app.ready('python')
  return app
}

describe('a sort of one’s own', () => {
  it('goes to Python, while Rust gets the opponent', () => {
    const { last, store } = own()
    expect(last('python')).toMatchObject({ config: { algorithm: 'own', source: EXAMPLE_SORT } })
    expect(last('rust')).toMatchObject({ config: { algorithm: 'quick' } })
    expect(last('rust')).not.toHaveProperty('config.source')
    store.dispatch(actions.codeToggled())
    expect(store.getState().settings.code).toBe(false)
    expect(TOUR).not.toContain('own')
    expect(OPPONENTS.map((entry) => entry.id)).not.toContain('own')
  })

  it('gives up on a sort that hangs, and does not try it again by itself', () => {
    const { controller, prepared, ready, workers, lanes, last, done, store } = own()
    prepared('rust')
    vi.advanceTimersByTime(OWN_TIMEOUT_MS)
    expect(workers.python).toHaveLength(2)
    expect(lanes().python).toMatchObject({ status: 'failed', error: STUCK })
    ready('python')
    expect(workers.python.at(-1)!.sent).toHaveLength(1)
    expect(lanes().python.status).toBe('failed')
    // Rust goes on alone.
    controller.start()
    done('rust')
    controller.stop()
    expect(store.getState().race.active).toBe(false)
    store.dispatch(actions.sourceChosen('def sort(a):\n    pass\n'))
    expect(last('python')).toMatchObject({ type: 'prepare', config: { source: 'def sort(a):\n    pass\n' } })
  })

  it('forgets the error as soon as there is new code, even while the new worker still loads', () => {
    const { lanes, store } = own()
    vi.advanceTimersByTime(OWN_TIMEOUT_MS)
    store.dispatch(actions.sourceChosen('def sort(a): pass'))
    expect(lanes().python).toMatchObject({ status: 'starting', error: '' })
  })

  it('watches a run as well, until it answers', () => {
    const { controller, prepared, done, workers, lanes } = own({ mode: 'measure' })
    prepared('rust')
    prepared('python')
    controller.start()
    done('rust')
    done('python')
    vi.advanceTimersByTime(OWN_TIMEOUT_MS)
    expect(workers.python).toHaveLength(1)
    controller.start()
    vi.advanceTimersByTime(OWN_TIMEOUT_MS)
    expect(workers.python).toHaveLength(2)
    expect(lanes().python.error).toBe(STUCK)
  })

  it('replaces a worker that may be stuck when the code changes', () => {
    const { store, workers } = own()
    store.dispatch(actions.sourceChosen('def sort(a): pass'))
    expect(workers.python).toHaveLength(2)
    expect(workers.rust).toHaveLength(1)
  })

  it('takes every finished sort in Labs as a sign of life', () => {
    const { controller, prepared, worker, job, workers } = own({ mode: 'labs', length: 16 })
    prepared('rust')
    prepared('python')
    controller.start()
    const sorted = () =>
      worker('python').reply({
        type: 'frame',
        id: job('python'),
        columns: new Uint32Array(3),
        comparisons: 1,
        writes: 1,
        elapsed: 1,
      })
    vi.advanceTimersByTime(OWN_TIMEOUT_MS - 1)
    sorted()
    vi.advanceTimersByTime(OWN_TIMEOUT_MS - 1)
    expect(workers.python).toHaveLength(1)
    vi.advanceTimersByTime(1)
    expect(workers.python).toHaveLength(2)
  })

  it('is written in a box and only used once confirmed', () => {
    const app = setUp()
    app.controller.open()
    render(
      <Provider store={app.store}>
        <App />
      </Provider>,
    )
    expect(screen.queryByLabelText('Your Python sort')).toBeNull()
    fireEvent.change(screen.getByLabelText('Algorithm'), { target: { value: 'own' } })
    act(() => {
      app.ready('rust')
      app.ready('python')
    })
    const box = screen.getByLabelText<HTMLTextAreaElement>('Your Python sort')
    const button = (name: string) => screen.getByRole<HTMLButtonElement>('button', { name })
    expect(button('Use this code').disabled).toBe(true)
    expect(button('Back to the example').disabled).toBe(true)
    fireEvent.change(screen.getByLabelText('Rust runs'), { target: { value: 'merge' } })
    expect(app.store.getState().settings.opponent).toBe('merge')

    fireEvent.change(box, { target: { value: 'def sort(a):' } })
    box.setSelectionRange(box.value.length, box.value.length)
    fireEvent.keyDown(box, { key: 'Enter' })
    expect(box.value).toBe('def sort(a):\n    ')
    fireEvent.keyDown(box, { key: 'Tab' })
    fireEvent.keyDown(box, { key: 'Tab', shiftKey: true })
    expect(box.value).toBe('def sort(a):\n        ')
    fireEvent.keyDown(box, { key: 'x' })
    box.focus()
    fireEvent.keyDown(box, { key: 'Escape' })
    expect(document.activeElement).not.toBe(box)
    box.setSelectionRange(0, box.value.length)
    fireEvent.change(box, { target: { value: 'pass' } })
    box.setSelectionRange(4, 4)
    fireEvent.keyDown(box, { key: 'Enter' })
    expect(box.value).toBe('pass\n')

    expect(app.store.getState().settings.source).toBe(EXAMPLE_SORT)
    fireEvent.click(button('Use this code'))
    expect(app.store.getState().settings.source).toBe('pass\n')
    // The first code was never answered, so its worker was replaced.
    act(() => app.ready('python'))
    act(() => {
      vi.advanceTimersByTime(OWN_TIMEOUT_MS)
    })
    expect(screen.getAllByText(STUCK, { exact: false }).length).toBeGreaterThan(0)
    expect(box.getAttribute('aria-invalid')).toBe('true')
    fireEvent.click(button('Back to the example'))
    expect(box.value).toBe(EXAMPLE_SORT)
    expect(app.store.getState().settings.source).toBe(EXAMPLE_SORT)
  })

  it('says that the two did not do the same work', () => {
    const app = own()
    render(
      <Provider store={app.store}>
        <App />
      </Provider>,
    )
    act(() => {
      app.prepared('rust')
      app.prepared('python')
      app.controller.start()
      app.done('rust', 10)
      app.done('python', 100)
      app.controller.stop()
    })
    expect(screen.getByText('Your Python sort against Rust’s Quicksort: not the same work.')).toBeTruthy()
  })

  it('remembers the code, unless it is too long', () => {
    const stored = (source: unknown) => ({ getItem: () => JSON.stringify({ source }) }) as unknown as Storage
    expect(recall(stored('mine')).source).toBe('mine')
    expect(recall(stored('x'.repeat(SOURCE_LIMIT + 1))).source).toBe(EXAMPLE_SORT)
    expect(recall(stored(7)).source).toBe(EXAMPLE_SORT)
  })

  it('shows only the last line of a Python traceback', async () => {
    const posted: unknown[] = []
    const handle = createHandler(
      () => Promise.reject(new Error('Traceback (most recent call last):\n  File "x"\nValueError: line 2: oh\n')),
      (message) => posted.push(message),
      () => 0,
    )
    await handle({ type: 'init', base: '' })
    expect(posted).toEqual([{ type: 'failed', id: null, message: 'line 2: oh' }])
  })
})
