import type { Side } from '../core/types'
import { NO_MARKS, type Marks, type Operation, type Range } from './replay'

/** Numbers per column in a snapshot: smallest, largest, sample. */
export const COLUMN = 3

/** What a lane draws. Kept outside the store: typed arrays at 30 pictures a second do not belong there. */
export interface Frame {
  columns: Uint32Array
  length: number
  marks: Marks
  /** 1 where a value is in its final place, if that is known. */
  sorted: Uint8Array | null
  /** Per column, how recently it changed between two pictures: the trail of a race. */
  heat: Float32Array
  last: Operation | null
  ranges: readonly Range[]
}

const EMPTY: Frame = {
  columns: new Uint32Array(),
  length: 0,
  marks: NO_MARKS,
  sorted: null,
  heat: new Float32Array(),
  last: null,
  ranges: [],
}

const frames: Record<Side, Frame> = { rust: EMPTY, python: EMPTY }
const listeners: Record<Side, Set<() => void>> = { rust: new Set(), python: new Set() }

/** The input of a run and what came out of it, for views that show many runs at once. */
export interface Ends {
  before: Uint32Array
  after: Uint32Array
}

const ends: Record<Side, Ends | null> = { rust: null, python: null }

export function readEnds(side: Side): Ends | null {
  return ends[side]
}

export function keepEnds(side: Side, next: Ends | null): void {
  ends[side] = next
}

export function readFrame(side: Side): Frame {
  return frames[side]
}

function publish(side: Side, frame: Frame): void {
  frames[side] = frame
  for (const listener of listeners[side]) listener()
}

/** A still picture: new data or a step of a replay. */
export function showFrame(
  side: Side,
  columns: Uint32Array,
  length: number,
  details: Partial<Pick<Frame, 'marks' | 'sorted' | 'last' | 'ranges'>> = {},
): void {
  publish(side, { ...EMPTY, columns, length, heat: new Float32Array(columns.length / COLUMN), ...details })
}

/** The next picture of a running sort: what changed since the last one lights up. */
export function trailFrame(
  side: Side,
  columns: Uint32Array,
  length: number,
  details: Partial<Pick<Frame, 'marks' | 'sorted' | 'last' | 'ranges'>> = {},
): void {
  const before = frames[side]
  const heat = new Float32Array(columns.length / COLUMN)
  if (before.columns.length === columns.length) {
    heat.set(before.heat)
    for (let i = 0; i < heat.length; i += 1) {
      const at = i * COLUMN
      const changed =
        columns[at] !== before.columns[at] ||
        columns[at + 1] !== before.columns[at + 1] ||
        columns[at + 2] !== before.columns[at + 2]
      if (changed) heat[i] = 1
    }
  }
  publish(side, { ...EMPTY, columns, length, heat, ...details })
}

export function clearFrame(side: Side): void {
  ends[side] = null
  publish(side, EMPTY)
}

export function watchFrame(side: Side, listener: () => void): () => void {
  listeners[side].add(listener)
  return () => void listeners[side].delete(listener)
}

/** Raw values as columns, one per value. */
export function asColumns(values: Uint32Array): Uint32Array {
  const columns = new Uint32Array(values.length * COLUMN)
  for (let index = 0; index < values.length; index += 1) {
    const at = index * COLUMN
    columns[at] = columns[at + 1] = columns[at + 2] = values[index]!
  }
  return columns
}
