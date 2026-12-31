import type { Trace } from '../worker/protocol'

export const EVENT = 6
export const Kind = { compare: 0, write: 1, scratch: 2, swap: 3, pivot: 4, range: 5, sorted: 6, select: 7 } as const

export interface Marks {
  compare: [number, number] | null
  swap: [number, number] | null
  write: number | null
  pivot: number | null
  select: number | null
  /** The part being worked on, end excluded. */
  range: [number, number] | null
}

export const NO_MARKS: Marks = { compare: null, swap: null, write: null, pivot: null, select: null, range: null }

/** A part of the array the algorithm has worked on, end excluded. */
export interface Range {
  start: number
  end: number
  /** How many of the earlier ranges it lies inside. */
  depth: number
}

/** The last counted operation, for the code view. */
export interface Operation {
  kind: number
  line: number
  a: number
  b: number
  x: number
  y: number
}

export interface Replay {
  /** The array as it looks after `position` steps. */
  values: Uint32Array
  /** 1 where a value has reached its final place. */
  sorted: Uint8Array
  readonly steps: number
  readonly position: number
  readonly comparisons: number
  readonly writes: number
  readonly marks: Marks
  readonly last: Operation | null
  /** Every range so far, oldest first. */
  readonly ranges: readonly Range[]
  /** Moves to a step, forwards or back to any earlier one. */
  seek: (position: number) => void
}

export function countSteps(events: Int32Array): number {
  let steps = 0
  for (let at = 0; at < events.length; at += EVENT) if (events[at]! <= Kind.swap) steps += 1
  return steps
}

export function createReplay(trace: Trace): Replay {
  const { events } = trace
  const steps = countSteps(events)
  const values = trace.values.slice()
  const sorted = new Uint8Array(values.length)
  let marks: Marks = { ...NO_MARKS }
  let last: Operation | null = null
  let ranges: Range[] = []
  let open: Range[] = []
  let at = 0
  let position = 0
  let comparisons = 0
  let writes = 0

  function rewind(): void {
    values.set(trace.values)
    sorted.fill(0)
    marks = { ...NO_MARKS }
    last = null
    ranges = []
    open = []
    at = position = comparisons = writes = 0
  }

  /** Applies the next event and says whether it was a step. */
  function apply(): boolean {
    // Read one by one: a view of the event would be a new object for every step of a replay.
    const kind = events[at]!
    const line = events[at + 1]!
    const a = events[at + 2]!
    const b = events[at + 3]!
    const x = events[at + 4]!
    const y = events[at + 5]!
    at += EVENT
    switch (kind) {
      case Kind.pivot:
        marks.pivot = a
        return false
      case Kind.select:
        marks.select = a
        return false
      case Kind.range: {
        while (open.length && !(open.at(-1)!.start <= a && b <= open.at(-1)!.end)) open.pop()
        const range = { start: a, end: b, depth: open.length }
        open.push(range)
        ranges.push(range)
        marks.range = [a, b]
        marks.pivot = null
        return false
      }
      case Kind.sorted:
        sorted.fill(1, a, b)
        return false
    }
    marks.compare = marks.swap = marks.write = null
    last = { kind, line, a, b, x, y }
    if (kind === Kind.compare) {
      comparisons += 1
      marks.compare = [a, b]
    } else if (kind === Kind.swap) {
      writes += 2
      const first = values[a]!
      values[a] = values[b]!
      values[b] = first
      marks.swap = [a, b]
      // The pivot is a value: its mark travels with it.
      if (marks.pivot === a) marks.pivot = b
      else if (marks.pivot === b) marks.pivot = a
    } else {
      writes += 1
      marks.write = a
      if (kind === Kind.write) values[a] = b
    }
    return true
  }

  return {
    values,
    sorted,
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
    get last() {
      return last
    },
    get ranges() {
      return ranges
    },
    seek(target) {
      const goal = Math.max(0, Math.min(steps, Math.floor(target)))
      if (goal < position) rewind()
      while (position < goal) if (apply()) position += 1
      // At the end the closing marks count too, and nothing is being touched any more.
      if (position === steps && at < events.length) {
        while (at < events.length) apply()
      }
      if (position === steps) {
        marks = { ...NO_MARKS }
        sorted.fill(1)
      }
    },
  }
}
