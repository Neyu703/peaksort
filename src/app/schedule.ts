/** How the two measured runs are played back on one time scale. Pure arithmetic, no clock. */
import type { Side } from '../core/types'

export type Pace = 'slow' | 'normal' | 'real'

/** How long the faster side is on show. */
const LEAD_MS: Record<Exclude<Pace, 'real'>, number> = { slow: 8000, normal: 4000 }
/** Time to take in that one side has finished, before the other one hurries up. */
export const HOLD_MS = 800
/** At most this long for what is left after that. */
export const REST_MS = 5000

export interface Moment {
  /** How much of its run a side has shown, 0 to 1. */
  share: number
  /** Running faster than the common scale. */
  hurried: boolean
}

export interface Schedule {
  /** Milliseconds on screen per measured millisecond. */
  scale: number
  /** Milliseconds on screen until both sides have arrived. */
  length: number
  at: (side: Side, clock: number) => Moment
}

/** `times` are the measured milliseconds per run of the sides that take part. */
export function createSchedule(times: Partial<Record<Side, number>>, pace: Pace): Schedule {
  // A time of zero is only the clock's granularity.
  const measured = Object.values(times).map((time) => Math.max(time, 0.001))
  const scale = pace === 'real' ? 1 : LEAD_MS[pace] / Math.min(...measured)
  const boundary = Math.min(...measured) * scale + HOLD_MS

  const longest = Math.max(...measured) * scale

  return {
    scale,
    length: pace === 'real' ? longest : Math.min(longest, boundary + REST_MS),
    at(side, clock) {
      const natural = Math.max(times[side] ?? 0, 0.001) * scale
      if (pace === 'real' || natural <= boundary + REST_MS || clock <= boundary) {
        return { share: Math.min(1, clock / natural), hurried: false }
      }
      const reached = boundary / natural
      const share = Math.min(1, reached + ((1 - reached) * (clock - boundary)) / REST_MS)
      return { share, hurried: share < 1 }
    },
  }
}

const whole = new Intl.NumberFormat('en-GB', { maximumSignificantDigits: 2 })

/** What the playback speed is called, so that nobody takes it for the real one. */
export function describeScale(scale: number): string {
  if (scale >= 1.5) return `Slow motion ${whole.format(scale)}×`
  if (scale <= 1 / 1.5) return `Sped up ${whole.format(1 / scale)}×`
  return 'Real speed'
}
