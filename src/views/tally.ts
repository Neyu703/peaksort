/** One cell per sort, filled as the sorts finish. Draws only rectangles, however many sorts there are. */
import type { Surface } from './scene'

export interface Tally {
  width: number
  height: number
  /** How many cells there are. */
  total: number
  /** How many are filled, the fraction standing for the sort under way. */
  filled: number
  colour: string
}

/** Below this side length in pixels cells blur into a solid field, which is then drawn as one. */
const SMALLEST_CELL = 6
const EMPTY_ALPHA = 0.16

export function drawTally(surface: Surface, { width, height, total, filled, colour }: Tally): void {
  const columns = Math.min(total, Math.max(1, Math.ceil(Math.sqrt((total * width) / height))))
  const rows = Math.ceil(total / columns)
  const across = width / columns
  const down = height / rows
  const done = Math.min(total, Math.floor(filled))
  const share = done < total ? filled - done : 0
  surface.fillStyle = colour

  if (Math.min(across, down) >= SMALLEST_CELL) {
    const gap = Math.max(1, Math.round(Math.min(across, down) / 10))
    for (let cell = 0; cell < total; cell += 1) {
      const left = (cell % columns) * across
      const top = Math.floor(cell / columns) * down
      surface.globalAlpha = cell < done ? 1 : EMPTY_ALPHA
      surface.fillRect(left, top, across - gap, down - gap)
      if (cell !== done || !share) continue
      surface.globalAlpha = 1
      surface.fillRect(left, top, (across - gap) * share, down - gap)
    }
  } else {
    surface.globalAlpha = EMPTY_ALPHA
    surface.fillRect(0, 0, width, height)
    surface.globalAlpha = 1
    const full = Math.floor(done / columns)
    surface.fillRect(0, 0, width, full * down)
    surface.fillRect(0, full * down, (done - full * columns) * across, down)
  }
  surface.globalAlpha = 1
}
