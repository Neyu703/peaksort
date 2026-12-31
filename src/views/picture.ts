import { columnCount, MARK, marked, sampleAt, type Draw } from './scene'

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
export function scenery(u: number, v: number, seed = 0): string {
  // The seed moves the sun and the ridges: another seed, another evening.
  const turn = ((seed % 997) / 997) * Math.PI * 2
  const sun = Math.hypot(u - 0.5 - 0.25 * Math.cos(turn), v - 0.4)
  const far = 0.62 + 0.1 * Math.sin(u * 9 + 1 + turn) + 0.05 * Math.sin(u * 23 + 2 * turn)
  const near = 0.78 + 0.08 * Math.sin(u * 6 + 4 - turn) + 0.04 * Math.sin(u * 17 + 2 + 3 * turn)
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

const layouts = new Map<string, Layout>()

let source: (u: number, v: number, seed: number) => string = scenery

/** Replaces the picture that is scrambled, or brings the sunset back. */
export function setPicture(next: ((u: number, v: number) => string) | null): void {
  source = next ?? scenery
  layouts.clear()
}

function layout(columns: number, seed: number): Layout {
  let side = 2
  while (side * side < columns && side < 64) side *= 2
  const key = `${side}:${seed}`
  let found = layouts.get(key)
  if (!found) {
    const cells = Array.from({ length: side * side }, (_, step) => hilbert(side, step))
    found = { side, cells, colours: cells.map(([x, y]) => source((x + 0.5) / side, (y + 0.5) / side, seed)) }
    // One seed at a time is enough to keep.
    if (layouts.size > 8) layouts.clear()
    layouts.set(key, found)
  }
  return found
}

/**
 * A scrambled picture that sorting puts together again. Every value stands for a run of cells along
 * a Hilbert curve, so the picture grows in patches instead of line by line.
 */
export const drawPicture: Draw = (surface, { frame, width, height, descending, sweep, seed = 0 }) => {
  const count = columnCount(frame)
  const { side, cells, colours } = layout(count, seed)
  const total = side * side
  const edge = Math.floor(Math.min(width, height))
  const cell = edge / side
  // Whole pixels: smoothed edges of thousands of patches are what costs time on a phone.
  const size = Math.ceil(cell)
  const [left, top] = [(width - edge) / 2, (height - edge) / 2]
  const marks = marked(frame)

  for (let step = 0; step < total; step += 1) {
    const column = Math.floor((step * count) / total)
    const sample = sampleAt(frame, column)
    if (!sample) continue
    const [x, y] = cells[step]!
    const rank = (descending ? frame.length - sample : sample - 1) / frame.length
    // The same offset within the run of cells the value belongs to.
    const offset = step - Math.ceil((column * total) / count)
    const at = Math.min(total - 1, Math.floor(rank * total) + offset)
    const warmth = Math.max(frame.heat[column]!, sweep >= 0 && Math.abs(step / total - sweep) < 0.05 ? 1 : 0)

    surface.globalAlpha = 1
    // Swapped or pivot: white. Written: black. Compared: a white square inside the patch.
    const written = column === marks.write
    const white = marks.swap.includes(column) || column === marks.pivot
    surface.fillStyle = white ? MARK : written ? '#000000' : colours[at]!
    const [across, down] = [Math.round(left + x * cell), Math.round(top + y * cell)]
    surface.fillRect(across, down, size, size)
    if (marks.compare.includes(column)) {
      surface.fillStyle = MARK
      surface.fillRect(left + (x + 0.25) * cell, top + (y + 0.25) * cell, cell / 2, cell / 2)
    }
    if (warmth > 0) {
      surface.globalAlpha = warmth * 0.45
      surface.fillStyle = MARK
      surface.fillRect(across, down, size, size)
    }
  }
  surface.globalAlpha = 1
}
