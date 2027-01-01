import { columnCount, MARK, marked, sampleAt, type Draw, type Surface } from './scene'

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

/** One pixel per cell: scaled up in one go, this is far cheaper than thousands of rectangles. */
interface Mosaic {
  side: number
  canvas: HTMLCanvasElement
  context: CanvasRenderingContext2D
  image: ImageData
  /** The same memory as the image, one number per pixel. */
  pixels: Uint32Array
}

interface Layout {
  side: number
  /** Cell of each step along the curve. */
  cells: [number, number][]
  /** Colour of each step, packed as a pixel. */
  colours: Uint32Array
}

const WHITE = 0xffffffff
const BLACK = 0xff000000

const layouts = new Map<string, Layout>()
/**
 * One per lane, never shared: a browser may copy a canvas later than it was asked to, and a lane
 * would then show what the other side has painted in the meantime.
 */
const mosaics = new WeakMap<Surface, Mosaic>()

let source: (u: number, v: number, seed: number) => string = scenery

/** Replaces the picture that is scrambled, or brings the sunset back. */
export function setPicture(next: ((u: number, v: number) => string) | null): void {
  source = next ?? scenery
  layouts.clear()
}

/** An `rgb()` colour as a pixel. Canvas pixels are little-endian: red is the lowest byte. */
export function pixel(colour: string): number {
  const [red, green, blue] = colour
    .slice(4, -1)
    .split(',')
    .map((part) => Math.round(Math.max(0, Math.min(255, Number(part)))))
  return (BLACK | (blue! << 16) | (green! << 8) | red!) >>> 0
}

/** `from` with white laid over it, `amount` from 0 to 1. */
function whiten(from: number, amount: number): number {
  const red = from & 255
  const green = (from >>> 8) & 255
  const blue = (from >>> 16) & 255
  return (
    (BLACK |
      (Math.round(blue + (255 - blue) * amount) << 16) |
      (Math.round(green + (255 - green) * amount) << 8) |
      Math.round(red + (255 - red) * amount)) >>>
    0
  )
}

function mosaicFor(surface: Surface, side: number): Mosaic | null {
  const kept = mosaics.get(surface)
  if (kept?.side === side) return kept
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = side
  const context = canvas.getContext('2d')
  if (!context) return null
  const image = context.createImageData(side, side)
  const mosaic = { side, canvas, context, image, pixels: new Uint32Array(image.data.buffer) }
  mosaics.set(surface, mosaic)
  return mosaic
}

function layout(columns: number, seed: number): Layout {
  let side = 2
  while (side * side < columns && side < 64) side *= 2
  const key = `${side}:${seed}`
  let found = layouts.get(key)
  if (!found) {
    const cells = Array.from({ length: side * side }, (_, step) => hilbert(side, step))
    const colours = Uint32Array.from(cells, ([x, y]) => pixel(source((x + 0.5) / side, (y + 0.5) / side, seed)))
    found = { side, cells, colours }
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
  const mosaic = mosaicFor(surface, side)
  if (!mosaic) return
  const { canvas, context, image, pixels } = mosaic
  const total = side * side
  const edge = Math.floor(Math.min(width, height))
  const cell = edge / side
  const left = Math.round((width - edge) / 2)
  const top = Math.round((height - edge) / 2)
  const marks = marked(frame)

  for (let step = 0; step < total; step += 1) {
    const column = Math.floor((step * count) / total)
    const sample = sampleAt(frame, column)
    const [x, y] = cells[step]!
    const place = y * side + x
    if (!sample) {
      pixels[place] = 0
      continue
    }
    const rank = (descending ? frame.length - sample : sample - 1) / frame.length
    // The same offset within the run of cells the value belongs to.
    const offset = step - Math.ceil((column * total) / count)
    const at = Math.min(total - 1, Math.floor(rank * total) + offset)
    const warmth = Math.max(frame.heat[column]!, sweep >= 0 && Math.abs(step / total - sweep) < 0.05 ? 1 : 0)

    // Swapped or pivot: white. Written: black. Compared: a white square inside the patch.
    let colour = colours[at]!
    if (column === marks.write) colour = BLACK
    if (marks.swap.includes(column) || column === marks.pivot) colour = WHITE
    pixels[place] = warmth > 0 ? whiten(colour, warmth * 0.45) : colour
  }
  context.putImageData(image, 0, 0)

  surface.globalAlpha = 1
  // Hard edges: smoothing would blur the patches into each other.
  surface.imageSmoothingEnabled = false
  surface.drawImage(canvas, left, top, edge, edge)

  surface.fillStyle = MARK
  for (const column of marks.compare) {
    const end = Math.ceil(((column + 1) * total) / count)
    for (let step = Math.ceil((column * total) / count); step < end; step += 1) {
      const [x, y] = cells[step]!
      surface.fillRect(left + (x + 0.25) * cell, top + (y + 0.25) * cell, cell / 2, cell / 2)
    }
  }
}
