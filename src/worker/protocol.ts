import type { Config } from '../core/types'

export interface Trace {
  values: Uint32Array
  /** Six numbers each: kind, source line, a, b, x, y. See `rust/src/tracker.rs`. */
  events: Int32Array
}

export type ToWorker =
  | { type: 'init'; base: string }
  | { type: 'prepare'; id: number; config: Config; trace: boolean }
  /** `tick` is the number of operations between two snapshots, 0 for a run without any. */
  /** With `rounds`, Python sorts exactly that often and reports after each sort. */
  | { type: 'go'; id: number; tick: number; budget: number; rounds?: number }

export interface Progress {
  columns: Uint32Array
  comparisons: number
  writes: number
  elapsed: number
}

export interface Done {
  /** `null` for the built-in sorts. */
  comparisons: number | null
  writes: number | null
  /** Milliseconds per run. */
  elapsed: number
  runs: number
  sorted: boolean
}

export type FromWorker =
  | { type: 'ready'; runtime: string }
  | { type: 'prepared'; id: number; columns: Uint32Array; trace: Trace | null }
  | ({ type: 'frame'; id: number } & Progress)
  | ({ type: 'done'; id: number } & Done)
  | { type: 'failed'; id: number | null; message: string }
