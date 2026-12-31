const count = new Intl.NumberFormat('en-GB')

export function formatCount(value: number | null): string {
  return value === null ? '–' : count.format(value)
}

export function formatLength(length: number): string {
  if (length >= 1_000_000) return `${length / 1_000_000} million`
  return count.format(length)
}

export function formatTime(milliseconds: number | null): string {
  if (milliseconds === null) return '–'
  if (milliseconds >= 10_000) return `${(milliseconds / 1000).toFixed(1)} s`
  if (milliseconds >= 1000) return `${(milliseconds / 1000).toFixed(2)} s`
  if (milliseconds >= 10) return `${milliseconds.toFixed(0)} ms`
  if (milliseconds >= 1) return `${milliseconds.toFixed(1)} ms`
  return `${Math.round(milliseconds * 1000)} µs`
}

/** Below this a single run is mostly clock granularity: browsers round to as much as 1 ms. */
export const MEASURABLE_MS = 5

export interface Result {
  elapsed: number
  runs: number
}

/** How many times faster Rust was, or `null` if the times are too short to compare. */
export function factor(rust: Result, python: Result): number | null {
  if (rust.elapsed * rust.runs < MEASURABLE_MS || rust.elapsed <= 0) return null
  return python.elapsed / rust.elapsed
}

export function formatFactor(value: number): string {
  return `${value >= 10 ? Math.round(value) : value.toFixed(1)}×`
}
