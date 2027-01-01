import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { Provider } from 'react-redux'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { asColumns, clearFrame, showFrame } from '../src/app/frames'
import { createReplay, Kind, NO_MARKS, type Operation } from '../src/app/replay'
import { raceSlice } from '../src/app/race'
import { settingsSlice } from '../src/app/settings'
import { createStore } from '../src/app/store'
import { describeOperation } from '../src/code/describe'
import { SOURCES } from '../src/code/sources'
import { CodeView } from '../src/ui/CodeView'
import { Structure } from '../src/ui/Structure'
import { CodeTabs, Toolbar } from '../src/ui/Toolbar'
import { Verdict } from '../src/ui/Verdict'
import { events } from './fakes'

const { actions } = settingsSlice
const operation = (kind: number, a: number, b: number, x = 0, y = 0): Operation => ({ kind, line: 3, a, b, x, y })

beforeEach(() => {
  clearFrame('rust')
})
afterEach(cleanup)

function within(node: React.ReactNode, store = createStore()) {
  render(<Provider store={store}>{node}</Provider>)
  return store
}

describe('words for an operation', () => {
  it('says what was compared, moved or written', () => {
    expect(describeOperation(null, false)).toContain('Press Step')
    expect(describeOperation(operation(Kind.compare, 0, 1, 12, 7), false)).toBe('12 < 7 is false · positions 0 and 1')
    expect(describeOperation(operation(Kind.compare, 0, 1, 12, 7), true)).toBe('12 > 7 is true · positions 0 and 1')
    expect(describeOperation(operation(Kind.swap, 2, 3), false)).toBe('swap positions 2 and 3')
    expect(describeOperation(operation(Kind.write, 2, 9), false)).toBe('position 2 = 9')
    expect(describeOperation(operation(Kind.scratch, 2, 9), false)).toBe('copy 9 from position 2 into the buffer')
  })
})

describe('ranges of a replay', () => {
  it('remember how deep they lie, and start over on the way back', () => {
    const replay = createReplay({
      values: new Uint32Array(8),
      events: events([5, 0, 8], [5, 0, 4], [0, 0, 1], [5, 4, 8], [0, 0, 1]),
    })
    replay.seek(2)
    expect(replay.ranges.map((range) => range.depth)).toEqual([0, 1, 1])
    replay.seek(0)
    expect(replay.ranges).toEqual([])
  })
})

describe('code view', () => {
  it('marks the line that made the last operation and scrolls to it', () => {
    within(<CodeView side="rust" />)
    expect(screen.getByRole('region', { name: /sorts\.rs/ })).toBeTruthy()
    expect(document.querySelector('[aria-current]')).toBeNull()
    act(() => {
      showFrame('rust', asColumns(new Uint32Array([1])), 1, { last: operation(Kind.swap, 0, 0) })
    })
    expect(document.querySelector('[aria-current]')!.textContent).toBe(SOURCES.rust.lines[2])
    expect(screen.getByText('swap positions 0 and 0')).toBeTruthy()
  })
})

describe('structure', () => {
  const ranges = [
    { start: 0, end: 8, depth: 0 },
    { start: 0, end: 4, depth: 1 },
    { start: 0, end: 0.05, depth: 9 },
  ]
  const show = (details: Parameters<typeof showFrame>[3]) =>
    act(() => {
      showFrame('rust', asColumns(new Uint32Array([1, 2, 3, 4, 5, 6, 7, 8])), 8, details)
    })

  it.each(['quick', 'merge'] as const)('draws the levels of %s sort and its pivot', (algorithm) => {
    const store = createStore()
    store.dispatch(actions.algorithmChosen(algorithm))
    within(<Structure side="rust" />, store)
    expect(document.querySelectorAll('path')).toHaveLength(0)
    show({ ranges: ranges.slice(0, 2), marks: { ...NO_MARKS, range: [0, 4], pivot: 2 } })
    expect(document.querySelectorAll('.structure__current')).toHaveLength(1)
    expect(document.querySelectorAll('.structure__pivot')).toHaveLength(1)
    show({ ranges })
    expect(document.querySelectorAll('.structure__current')).toHaveLength(0)
    expect(document.querySelectorAll('path')).toHaveLength(2)
  })

  it('draws the heap as a tree', () => {
    const store = createStore()
    store.dispatch(actions.algorithmChosen('heap'))
    within(<Structure side="rust" />, store)
    show({ marks: { ...NO_MARKS, range: [0, 5], compare: [1, 2] } })
    expect(document.querySelectorAll('circle')).toHaveLength(8)
    expect(document.querySelectorAll('.structure__current')).toHaveLength(2)
    expect(document.querySelectorAll('.structure__out')).toHaveLength(3)
    show({})
    expect(document.querySelectorAll('.structure__out')).toHaveLength(8)
  })

  it('has nothing to show for the others', () => {
    const store = createStore()
    store.dispatch(actions.algorithmChosen('bubble'))
    within(<Structure side="rust" />, store)
    expect(document.querySelector('svg')).toBeNull()
  })
})

describe('code switch', () => {
  it('slows down to single steps and offers one language at a time', () => {
    const store = within(
      <>
        <Toolbar />
        <CodeTabs />
      </>,
    )
    fireEvent.click(screen.getByRole('button', { name: 'Code' }))
    expect(store.getState().settings).toMatchObject({ code: true, mode: 'step', speed: 2, length: 1024 })
    fireEvent.click(screen.getByRole('radio', { name: 'Python' }))
    expect(store.getState().settings.codeSide).toBe('python')
    fireEvent.click(screen.getByRole('button', { name: 'Code' }))
    expect(store.getState().settings.code).toBe(false)
  })

  it('ends with another mode, and the built-in sort has no steps to follow', () => {
    const store = createStore()
    store.dispatch(actions.codeToggled())
    store.dispatch(actions.modeChosen('race'))
    expect(store.getState().settings.code).toBe(false)
    store.dispatch(actions.codeToggled())
    store.dispatch(actions.algorithmChosen('builtin'))
    expect(store.getState().settings).toMatchObject({ code: false, mode: 'race' })
    store.dispatch(actions.codeToggled())
    expect(store.getState().settings.code).toBe(false)
  })
})

describe('stalin sort', () => {
  it('gets no speed verdict', () => {
    const store = createStore()
    store.dispatch(actions.algorithmChosen('stalin'))
    for (const side of ['rust', 'python'] as const) {
      store.dispatch(raceSlice.actions.finished({ side, comparisons: 1, writes: 1, elapsed: 9, runs: 1, sorted: true }))
    }
    within(<Verdict />, store)
    expect(screen.getByText('No winner')).toBeTruthy()
    expect(screen.queryByText(/faster/)).toBeNull()
  })
})
