/** Labs: one small picture per sort, showing the values as they really are at that moment. */
import { COLUMN } from '../app/frames'
import { MARK, type Surface } from './scene'

/** More pictures than this are too small to show anything: one then stands for several sorts. */
export const MAX_TILES = 48

export interface Tiles {
  width: number
  height: number
  /** How many sorts there are in all, and how many of them are finished. */
  total: number
  done: number
  /** The values before and after a sort, and of the sort under way if one is being shown. */
  before: Uint32Array
  after: Uint32Array
  current: Uint32Array | null
  /** Positions being touched in the sort under way. */
  marks: readonly number[]
  /** The number of values, and so the largest of them. */
  length: number
  colour: string
}

const WAITING_ALPHA = 0.3

export function drawTiles(surface: Surface, tiles: Tiles): void {
  const { width, height, total, before, after, current, marks, length, colour } = tiles
  const cells = Math.min(total, MAX_TILES)
  const across = Math.min(cells, Math.max(1, Math.round(Math.sqrt((cells * width) / height / 2))))
  const rows = Math.ceil(cells / across)
  const gap = cells > 1 ? Math.max(2, Math.round(width / 200)) : 0
  const wide = Math.max(1, Math.floor((width - gap * (across - 1)) / across))
  const high = Math.max(1, Math.floor((height - gap * (rows - 1)) / rows))
  const finished = Math.floor((Math.min(tiles.done, total) * cells) / total)

  for (let cell = 0; cell < cells; cell += 1) {
    const left = (cell % across) * (wide + gap)
    const top = Math.floor(cell / across) * (high + gap)
    const running = cell === finished && current !== null
    const columns = cell < finished ? after : running ? current : before
    const count = columns.length / COLUMN
    // One bar per pixel at most: more values than that are sampled.
    const bars = Math.min(count, wide)
    surface.globalAlpha = cell < finished || running ? 1 : WAITING_ALPHA
    surface.fillStyle = colour
    for (let bar = 0; bar < bars; bar += 1) {
      const value = columns[Math.floor((bar * count) / bars) * COLUMN + 2]!
      const from = Math.floor((bar * wide) / bars)
      const size = Math.max(1, Math.round((value / length) * high))
      surface.fillRect(left + from, top + high - size, Math.max(1, Math.floor(((bar + 1) * wide) / bars) - from), size)
    }
    if (!running) continue
    surface.fillStyle = MARK
    for (const position of marks) {
      const from = Math.floor((position * wide) / length)
      surface.fillRect(left + from, top, Math.max(2, Math.floor(wide / length)), high)
    }
  }
  surface.globalAlpha = 1
}
