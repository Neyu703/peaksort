import { createSlice, type PayloadAction } from '@reduxjs/toolkit'
import type { Side } from '../core/types'
import type { Done } from '../worker/protocol'

export type Status = 'loading' | 'starting' | 'preparing' | 'ready' | 'running' | 'done' | 'failed'

export interface Lane {
  status: Status
  runtime: string
  error: string
  comparisons: number | null
  writes: number | null
  elapsed: number | null
  runs: number
  /** Length of the recorded trace in step mode. */
  steps: number
}

export interface Race {
  lanes: Record<Side, Lane>
  /** A run was asked for and at least one side has not finished it. */
  active: boolean
  position: number
  playing: boolean
  /** The measured runs being played back, or `null`. */
  show: Show | null
  /** How far the playback is along its timeline, 0 to 1, or `null` without one. */
  scrub: number | null
  /** There are two finished runs that can be watched (again). */
  watchable: boolean
  /** Which algorithm of the show is on, or `null` outside the show. */
  tour: number | null
  /** How far both sides are in Labs, or `null` without a Labs run. */
  lab: LabProgress | null
}

export interface LabProgress {
  python: number
  /** How far Python is into its next sort, 0 to 1. */
  share: number
  rust: number
  /** Rust's final count, once it is known. */
  total: number | null
}

export type Counts = Record<Side, number>

export interface Show {
  /** Milliseconds on screen per measured millisecond. */
  scale: number
  hurried: Record<Side, boolean>
}

export const UNSORTED = 'The result is not sorted.'

const lane: Lane = {
  status: 'loading',
  runtime: '',
  error: '',
  comparisons: null,
  writes: null,
  elapsed: null,
  runs: 1,
  steps: 0,
}

export const initialRace: Race = {
  lanes: { rust: lane, python: lane },
  active: false,
  position: 0,
  playing: false,
  show: null,
  scrub: null,
  watchable: false,
  tour: null,
  lab: null,
}

function reset(target: Lane): void {
  Object.assign(target, { error: '', comparisons: null, writes: null, elapsed: null, runs: 1, steps: 0 })
}

export const raceSlice = createSlice({
  name: 'race',
  initialState: initialRace,
  reducers: {
    /** `local`: the files are on the device, so nothing is downloaded. */
    loading(state, { payload }: PayloadAction<{ side: Side; local: boolean }>) {
      reset(state.lanes[payload.side])
      state.lanes[payload.side].status = payload.local ? 'starting' : 'loading'
    },
    loaded(state, { payload }: PayloadAction<{ side: Side; runtime: string }>) {
      state.lanes[payload.side].runtime = payload.runtime
    },
    preparing(state, { payload }: PayloadAction<Side>) {
      reset(state.lanes[payload])
      state.lanes[payload].status = 'preparing'
    },
    prepared(state, { payload }: PayloadAction<{ side: Side; steps: number }>) {
      const target = state.lanes[payload.side]
      target.status = 'ready'
      target.steps = payload.steps
      if (payload.steps) Object.assign(target, { comparisons: 0, writes: 0 })
    },
    /** How long a run takes, measured beside the steps on show. */
    timed(state, { payload }: PayloadAction<{ side: Side; elapsed: number; runs: number }>) {
      const { side, ...time } = payload
      Object.assign(state.lanes[side], time)
    },
    started(state) {
      state.active = true
      state.watchable = false
      state.scrub = null
    },
    /** Playback begins: the sides taking part go back to the start of their runs. */
    showing(state, { payload }: PayloadAction<{ scale: number; sides: Side[] }>) {
      state.active = true
      state.playing = true
      state.scrub = 0
      state.show = { scale: payload.scale, hurried: { rust: false, python: false } }
      for (const side of payload.sides) {
        const target = state.lanes[side]
        Object.assign(target, { status: 'running', elapsed: 0 })
        if (target.comparisons !== null) Object.assign(target, { comparisons: 0, writes: 0 })
      }
    },
    shown(
      state,
      {
        payload,
      }: PayloadAction<{
        side: Side
        hurried: boolean
        elapsed: number
        comparisons: number | null
        writes: number | null
      }>,
    ) {
      const { side, hurried, ...progress } = payload
      // Winding back takes a finished side back into its run.
      Object.assign(state.lanes[side], progress, { status: 'running' })
      if (state.show) state.show.hurried[side] = hurried
    },
    scrubbed(state, { payload }: PayloadAction<number | null>) {
      state.scrub = payload
    },
    running(state, { payload }: PayloadAction<Side>) {
      const target = state.lanes[payload]
      reset(target)
      Object.assign(target, { status: 'running', comparisons: 0, writes: 0, elapsed: 0 })
    },
    progressed(state, { payload }: PayloadAction<{ side: Side } & Pick<Done, 'comparisons' | 'writes' | 'elapsed'>>) {
      const { side, ...progress } = payload
      Object.assign(state.lanes[side], progress)
    },
    finished(state, { payload }: PayloadAction<{ side: Side } & Done>) {
      const { side, sorted, ...done } = payload
      Object.assign(state.lanes[side], done, {
        status: sorted ? 'done' : 'failed',
        error: sorted ? '' : UNSORTED,
      })
    },
    failed(state, { payload }: PayloadAction<{ side: Side; message: string }>) {
      state.lanes[payload.side].status = 'failed'
      state.lanes[payload.side].error = payload.message
    },
    labbed(state, { payload }: PayloadAction<LabProgress | null>) {
      state.lab = payload
    },
    toured(state, { payload }: PayloadAction<number | null>) {
      state.tour = payload
      state.active = payload !== null
    },
    stopped(state) {
      // The settings stay locked for as long as the show goes on.
      state.active = state.tour !== null
      state.playing = false
      state.show = null
    },
    recorded(state, { payload }: PayloadAction<boolean>) {
      state.watchable = payload
    },
    played(state, { payload }: PayloadAction<boolean>) {
      state.playing = payload
    },
    moved(
      state,
      {
        payload,
      }: PayloadAction<{ position: number; counts: Partial<Record<Side, { comparisons: number; writes: number }>> }>,
    ) {
      state.position = payload.position
      for (const side of ['rust', 'python'] as const) {
        const counts = payload.counts[side]
        if (counts) Object.assign(state.lanes[side], counts)
      }
    },
  },
})

/**
 * What both sides did, as one number: the same algorithm on the same data takes the same work.
 * While one side is ahead its count is shown. Both numbers only if they end up different.
 */
export function sharedCount(race: Race, kind: 'comparisons' | 'writes', stepping: boolean): number | null | Counts {
  const { rust, python } = race.lanes
  const counts = { rust: rust[kind], python: python[kind] }
  if (counts.rust === null || counts.python === null) return counts.rust ?? counts.python
  const level = stepping || (rust.status === 'done' && python.status === 'done')
  return level && counts.rust !== counts.python
    ? { rust: counts.rust, python: counts.python }
    : Math.max(counts.rust, counts.python)
}

/** Steps until the longer trace ends. */
export function totalSteps(race: Race): number {
  return Math.max(race.lanes.rust.steps, race.lanes.python.steps)
}
