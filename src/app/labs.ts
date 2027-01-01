/**
 * Labs: Python sorts a chosen number of times, Rust as often as it can in the same sorting time.
 * Every sort is a real one. The bookkeeping is pure: the controller sends the runs and keeps the clock.
 */
import type { Side } from '../core/types'
import type { Done } from '../worker/protocol'

export const ROUNDS = [1, 10, 100] as const
export type Rounds = (typeof ROUNDS)[number]

/** Rust works in slices this long at most, so that it can be told when Python is through. */
export const SLICE_MS = 100
/** So many operations that no snapshot is taken within a sort, only between two. */
export const BETWEEN_SORTS = 2 ** 30
/** The playback takes the real time, but never so short that nothing can be seen, nor much longer than this. */
export const MIN_PLAY_MS = 6000
export const MAX_PLAY_MS = 20_000

/** How far one side got after some sorting time. */
interface Sample {
  time: number
  runs: number
}

export interface Total extends Pick<Done, 'comparisons' | 'writes'> {
  /** Sorting time of all runs, in milliseconds. */
  time: number
  runs: number
}

export interface Moment {
  /** Sorting time that has passed, in milliseconds. */
  time: number
  /** Finished sorts of Python, and how far it is into the next one, 0 to 1. */
  python: number
  share: number
  /** Finished sorts of Rust, and how far it is into the next one. */
  rust: number
  rustShare: number
}

export interface LabRun {
  rounds: Rounds
  /** The budget of the side's next run, or `null` if it has nothing to do right now. */
  next: (side: Side) => number | null
  /** One more stretch of runs of a side. */
  add: (side: Side, done: Done) => void
  /** Where a side stands after all its runs so far. */
  reach: (side: Side, total: Total) => void
  over: () => boolean
  /** Totals of a side: all its sorts, and the average time of one. */
  result: (side: Side) => Done
  at: (time: number) => Moment
}

export function createLabRun(rounds: Rounds): LabRun {
  const history: Record<Side, Sample[]> = { rust: [{ time: 0, runs: 0 }], python: [{ time: 0, runs: 0 }] }
  const counts: Partial<Record<Side, Pick<Done, 'comparisons' | 'writes'>>> = {}
  const last = (side: Side): Sample => history[side].at(-1)!
  // Sums of averages are off by a hair: that must not ask for one more run.
  const behind = (): number => last('python').time - last('rust').time - 0.001

  function reach(side: Side, { time, runs, comparisons, writes }: Total): void {
    history[side].push({ time, runs })
    counts[side] = { comparisons, writes }
  }

  return {
    rounds,
    reach,
    next(side) {
      // Python gets all its sorts at once.
      if (side === 'python') return last('python').runs ? null : 0
      // A Python too quick for the clock still gets one sort of Rust to stand against it.
      if (last('python').runs && !last('rust').runs) return Math.max(0, Math.min(SLICE_MS, behind()))
      return behind() > 0 ? Math.min(SLICE_MS, behind()) : null
    },
    add(side, { comparisons, writes, elapsed, runs }) {
      const before = last(side)
      reach(side, { time: before.time + elapsed * runs, runs: before.runs + runs, comparisons, writes })
    },
    over: () => last('python').runs >= rounds && last('rust').runs > 0 && behind() <= 0,
    result(side) {
      const { time, runs } = last(side)
      // Only the sorts of Rust that fit into Python's time count, not what its last slice did beyond.
      const fitting = side === 'rust' ? this.at(Infinity).rust : runs
      return { ...counts[side]!, elapsed: time / runs, runs: fitting, sorted: true }
    },
    at(wanted) {
      const time = Math.min(wanted, last('python').time)
      const reached = (side: Side): { runs: number; share: number } => {
        const samples = history[side]
        const index = samples.findIndex((sample) => sample.time > time)
        if (index < 0) return { runs: last(side).runs, share: 0 }
        const from = samples[index - 1]!
        const to = samples[index]!
        const exact = from.runs + ((to.runs - from.runs) * (time - from.time)) / (to.time - from.time)
        return { runs: Math.floor(exact), share: exact % 1 }
      }
      const python = reached('python')
      const over = time >= last('python').time
      // Rust's last slice overshoots a little: only what fits into Python's time counts.
      return {
        time,
        python: over ? last('python').runs : python.runs,
        share: over ? 0 : python.share,
        rust: reached('rust').runs,
        rustShare: over ? 0 : reached('rust').share,
      }
    },
  }
}

/** Milliseconds on screen for a run that took `total` milliseconds. */
export function playbackLength(total: number): number {
  return Math.max(MIN_PLAY_MS, Math.min(MAX_PLAY_MS, total))
}
