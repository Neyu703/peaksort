import type { Side } from '../core/types'
import type { Marks } from './replay'

/** What a lane draws. Kept outside the store: typed arrays at 30 pictures a second do not belong there. */
export interface Frame {
  /** Minimum and maximum per column. */
  columns: Uint32Array
  length: number
  marks: Marks
}

const NO_MARKS: Marks = { compare: null, write: null }
const EMPTY: Frame = { columns: new Uint32Array(), length: 0, marks: NO_MARKS }

const frames: Record<Side, Frame> = { rust: EMPTY, python: EMPTY }
const listeners: Record<Side, Set<() => void>> = { rust: new Set(), python: new Set() }

export function readFrame(side: Side): Frame {
  return frames[side]
}

export function showFrame(side: Side, columns: Uint32Array, length: number, marks: Marks = NO_MARKS): void {
  frames[side] = { columns, length, marks }
  for (const listener of listeners[side]) listener()
}

export function clearFrame(side: Side): void {
  showFrame(side, EMPTY.columns, 0)
}

export function watchFrame(side: Side, listener: () => void): () => void {
  listeners[side].add(listener)
  return () => void listeners[side].delete(listener)
}

/** Raw values as columns, one per value. */
export function asColumns(values: Uint32Array): Uint32Array {
  const columns = new Uint32Array(values.length * 2)
  values.forEach((value, index) => columns.fill(value, index * 2, index * 2 + 2))
  return columns
}
