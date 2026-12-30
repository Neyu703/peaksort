import { columnCount, isTouched, MARK, marked, readColumn, type Draw } from './scene'

/** The place of the `d`-th step of a Hilbert curve on a square of `side` cells, a power of two. */
export function hilbert(side: number, d: number): [number, number] {
  let x = 0
  let y = 0
  let rest = d
  for (let size = 1; size < side; size *= 2) {
    const right = 1 & (rest >> 1)
    const down = 1 & (rest ^ right)
    if (down === 0) {
      if (right === 1) {
        x = size - 1 - x
        y = size - 1 - y
      }
      ;[x, y] = [y, x]
    }
    x += size * right
    y += size * down
    rest >>= 2
  }
  return [x, y]
}

/** A sunset over mountains, computed rather than loaded: it needs no file and works offline. */
export function scenery(u: number, v: number): string {
  const sun = Math.hypot(u - 0.68, v - 0.4)
  const far = 0.62 + 0.1 * Math.sin(u * 9 + 1) + 0.05 * Math.sin(u * 23)
  const near = 0.78 + 0.08 * Math.sin(u * 6 + 4) + 0.04 * Math.sin(u * 17 + 2)
  if (v > near) return `rgb(${22 + 30 * u},30,${54 + 20 * u})`
  if (v > far) return `rgb(${60 + 50 * u},48,96)`
  if (sun < 0.15) return `rgb(255,${236 - 500 * sun},140)`
  const glow = Math.max(0, 1 - sun * 2.2)
  return `rgb(${40 + 215 * v + 40 * glow},${50 + 110 * v + 60 * glow},${150 - 40 * v})`
}

interface Layout {
  side: number
  /** Cell of each step along the curve. */
  cells: [number, number][]
  colours: string[]
}

const layouts = new Map<number, Layout>()

function layout(columns: number): Layout {
  let side = 2
  while (side * side < columns && side < 64) side *= 2
  let found = layouts.get(side)
  if (!found) {
    const cells = Array.from({ length: side * side }, (_, step) => hilbert(side, step))
    found = { side, cells, colours: cells.map(([x, y]) => scenery((x + 0.5) / side, (y + 0.5) / side)) }
    layouts.set(side, found)
  }
  return found
}

/**
 * A scrambled picture that sorting puts together again. Every value stands for a run of cells along
 * a Hilbert curve, so the picture grows in patches instead of line by line.
 */
export const drawPicture: Draw = (surface, { frame, width, height, descending, sweep }) => {
  const count = columnCount(frame)
  const { side, cells, colours } = layout(count)
  const total = side * side
  const edge = Math.floor(Math.min(width, height))
  const cell = edge / side
  const [left, top] = [(width - edge) / 2, (height - edge) / 2]
  const marks = marked(frame)

  for (let step = 0; step < total; step += 1) {
    const column = Math.floor((step * count) / total)
    const { sample } = readColumn(frame, column)
    if (!sample) continue
    const [x, y] = cells[step]!
    const rank = (descending ? frame.length - sample : sample - 1) / frame.length
    // The same offset within the run of cells the value belongs to.
    const offset = step - Math.ceil((column * total) / count)
    const source = Math.min(total - 1, Math.floor(rank * total) + offset)
    const warmth = Math.max(frame.heat[column]!, sweep >= 0 && Math.abs(step / total - sweep) < 0.05 ? 1 : 0)

    surface.globalAlpha = 1
    surface.fillStyle = isTouched(marks, column) || column === marks.pivot ? MARK : colours[source]!
    surface.fillRect(left + x * cell, top + y * cell, Math.ceil(cell), Math.ceil(cell))
    if (warmth > 0) {
      surface.globalAlpha = warmth * 0.45
      surface.fillStyle = MARK
      surface.fillRect(left + x * cell, top + y * cell, Math.ceil(cell), Math.ceil(cell))
    }
  }
  surface.globalAlpha = 1
}
