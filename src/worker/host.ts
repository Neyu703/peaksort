import { MAX_SNAPSHOTS } from '../app/recording'
import type { Progress } from './protocol'

/** What Python hands over: a proxy of an `array.array`. */
export interface Buffer {
  toJs: () => unknown
}

/** The interface `rust/src/web.rs` and `python/peaksort/engine.py` call. */
export interface Host {
  start: () => void
  due: () => boolean
  frame: (columns: Uint32Array | Buffer, comparisons: number, writes: number) => void
  elapsed: () => number
}

export function toUint32(values: Uint32Array | Buffer): Uint32Array {
  // Rust hands over a view into the Wasm memory, which cannot be sent on: copy it.
  const plain = values instanceof Uint32Array ? values.slice() : values.toJs()
  if (!(plain instanceof Uint32Array)) throw new TypeError('expected unsigned 32-bit values')
  return plain
}

/** The one clock for both languages: time spent on pictures does not count as sorting. */
export function createHost(live: boolean, now: () => number, show: (progress: Progress) => void): Host {
  let startedAt = 0
  let paused = 0
  // Long runs would be recorded far too often: every time the limit is reached, half as often.
  let asked = 0
  let stride = 1
  let taken = 0
  let pausedAt: number | null = null

  return {
    start() {
      startedAt = now()
      paused = 0
      asked = taken = 0
      stride = 1
      pausedAt = null
    },
    due() {
      if (!live) return false
      asked += 1
      if (asked % stride) return false
      taken += 1
      if (taken >= MAX_SNAPSHOTS) {
        taken = MAX_SNAPSHOTS / 2
        stride *= 2
      }
      pausedAt = now()
      return true
    },
    frame(columns, comparisons, writes) {
      const elapsed = (pausedAt ?? now()) - startedAt - paused
      show({ columns: toUint32(columns), comparisons, writes, elapsed })
      if (pausedAt === null) return
      paused += now() - pausedAt
      pausedAt = null
    },
    elapsed: () => now() - startedAt - paused,
  }
}
