import type { Config } from '../core/types'

export interface Trace {
  values: Uint32Array
  /** Triples: kind, index, other index or value. */
  events: Int32Array
}

export type ToWorker =
  | { type: 'init'; base: string }
  | { type: 'prepare'; id: number; config: Config; trace: boolean }
  | { type: 'go'; id: number; live: boolean; budget: number }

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
