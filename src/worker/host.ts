import type { Progress } from './protocol'

/** At most this often a running sort is interrupted for a picture. */
export const FRAME_MS = 33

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
  let shownAt = 0
  let pausedAt: number | null = null

  return {
    start() {
      startedAt = now()
      shownAt = startedAt
      paused = 0
      pausedAt = null
    },
    due() {
      if (!live) return false
      const time = now()
      if (time - shownAt < FRAME_MS) return false
      pausedAt = time
      return true
    },
    frame(columns, comparisons, writes) {
      const elapsed = (pausedAt ?? now()) - startedAt - paused
      show({ columns: toUint32(columns), comparisons, writes, elapsed })
      if (pausedAt === null) return
      shownAt = now()
      paused += shownAt - pausedAt
      pausedAt = null
    },
    elapsed: () => now() - startedAt - paused,
  }
}
