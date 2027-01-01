/** One side's finished run, ready to be shown at any speed: real steps or snapshots. */
import type { Side } from '../core/types'
import type { Done, Progress, Trace } from '../worker/protocol'
import { asColumns, showFrame, trailFrame } from './frames'
import { createReplay } from './replay'

/** More snapshots than this are thinned out: nobody sees the difference. */
export const MAX_SNAPSHOTS = 300

export interface Shown {
  comparisons: number | null
  writes: number | null
}

export interface Recording {
  /** Draws the state after `share` of the run and returns the counts at that point. */
  show: (share: number) => Shown
}

export function traceRecording(side: Side, trace: Trace, result: Done): Recording {
  const replay = createReplay(trace)
  return {
    show(share) {
      const back = share * replay.steps < replay.position
      replay.seek(share * replay.steps)
      const { values, marks, sorted, last } = replay
      const columns = asColumns(values)
      const details = { marks: { ...marks }, sorted, last }
      if (back || !share) showFrame(side, columns, values.length, details)
      else trailFrame(side, columns, values.length, details)
      return share >= 1 ? result : { comparisons: replay.comparisons, writes: replay.writes }
    },
  }
}

export function snapshotRecording(
  side: Side,
  start: Uint32Array,
  snapshots: Progress[],
  length: number,
  result: Done,
): Recording {
  const total = snapshots.at(-1)?.elapsed ?? 0
  let shown = -1
  return {
    show(share) {
      let index = -1
      if (share >= 1) index = snapshots.length - 1
      else while (index + 1 < snapshots.length && snapshots[index + 1]!.elapsed <= share * total) index += 1
      const snapshot = snapshots[index]
      if (!snapshot) showFrame(side, start, length)
      else if (index < shown) showFrame(side, snapshot.columns, length)
      else if (index > shown) trailFrame(side, snapshot.columns, length)
      shown = index
      if (share >= 1) return result
      const counted = result.comparisons !== null
      return {
        comparisons: counted ? (snapshot?.comparisons ?? 0) : null,
        writes: counted ? (snapshot?.writes ?? 0) : null,
      }
    },
  }
}

/** Adds a snapshot and drops every other one once there are too many. */
export function keep(snapshots: Progress[], next: Progress): Progress[] {
  snapshots.push(next)
  return snapshots.length < MAX_SNAPSHOTS ? snapshots : snapshots.filter((_, index) => index % 2 === 1)
}
