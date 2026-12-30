import type { Trace } from '../worker/protocol'

export interface Marks {
  compare: [number, number] | null
  write: number | null
}

export interface Replay {
  /** The array as it looks after `position` steps. */
  values: Uint32Array
  readonly steps: number
  readonly position: number
  readonly comparisons: number
  readonly writes: number
  readonly marks: Marks
  /** Moves to a step, forwards or back to any earlier one. */
  seek: (position: number) => void
}

const COMPARE = 0
const WRITE = 1

export function createReplay(trace: Trace): Replay {
  const { events } = trace
  const steps = events.length / 3
  const values = trace.values.slice()
  let position = 0
  let comparisons = 0
  let writes = 0
  let marks: Marks = { compare: null, write: null }

  function apply(step: number): void {
    const kind = events[step * 3]!
    const index = events[step * 3 + 1]!
    const other = events[step * 3 + 2]!
    if (kind === COMPARE) {
      comparisons += 1
      marks = { compare: [index, other], write: null }
      return
    }
    writes += 1
    marks = { compare: null, write: index }
    if (kind === WRITE) values[index] = other
  }

  return {
    values,
    steps,
    get position() {
      return position
    },
    get comparisons() {
      return comparisons
    },
    get writes() {
      return writes
    },
    get marks() {
      return marks
    },
    seek(target) {
      const goal = Math.max(0, Math.min(steps, Math.floor(target)))
      if (goal < position) {
        values.set(trace.values)
        position = comparisons = writes = 0
        marks = { compare: null, write: null }
      }
      for (; position < goal; position += 1) apply(position)
    },
  }
}
