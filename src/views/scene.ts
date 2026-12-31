import { COLUMN, type Frame } from '../app/frames'
import type { Paint } from './colours'

/** The part of the canvas API that the views need. */
export type Surface = Pick<
  CanvasRenderingContext2D,
  | 'arc'
  | 'beginPath'
  | 'clearRect'
  | 'fill'
  | 'fillRect'
  | 'fillStyle'
  | 'globalAlpha'
  | 'lineWidth'
  | 'stroke'
  | 'strokeStyle'
>

/** Everything a view needs for one picture. Views are pure: the same scene gives the same picture. */
export interface Scene {
  frame: Frame
  width: number
  height: number
  paint: Paint
  descending: boolean
  /** Which generated picture the picture view shows. */
  seed?: number
  /** A swap still on its way, from 0 (old places) to 1 (new places). */
  glide: number
  /** The finishing wave, from 0 to 1, or -1 when there is none. */
  sweep: number
}

export type Draw = (surface: Surface, scene: Scene) => void

export const MARK = '#ffffff'

export interface Column {
  low: number
  high: number
  sample: number
}

export function columnCount(frame: Frame): number {
  return frame.columns.length / COLUMN
}

export function readColumn(frame: Frame, index: number): Column {
  const at = index * COLUMN
  return { low: frame.columns[at]!, high: frame.columns[at + 1]!, sample: frame.columns[at + 2]! }
}

/** The sample alone, without building an object: this is asked thousands of times a picture. */
export function sampleAt(frame: Frame, index: number): number {
  return frame.columns[index * COLUMN + 2]!
}

/** Which column shows an array position. */
export function columnOf(frame: Frame, position: number): number {
  return Math.floor((position * columnCount(frame)) / frame.length)
}

export interface Marked {
  compare: number[]
  swap: number[]
  write: number
  pivot: number
  select: number
}

/** The marks, translated from array positions to columns. */
export function marked(frame: Frame): Marked {
  const column = (position: number | null): number => (position === null ? -1 : columnOf(frame, position))
  const { marks } = frame
  return {
    compare: marks.compare?.map(column) ?? [],
    swap: marks.swap?.map(column) ?? [],
    write: column(marks.write),
    pivot: column(marks.pivot),
    select: column(marks.select),
  }
}

/** Whether a column lies outside the part being worked on. */
export function isIdle(frame: Frame, column: number): boolean {
  const { range } = frame.marks
  if (!range) return false
  return column < columnOf(frame, range[0]) || column > columnOf(frame, range[1] - 1)
}
