import type { Frame } from '../app/frames'

export interface Colours {
  bar: string
  compare: string
  write: string
}

/** The part of the canvas API that drawing needs. */
export type Surface = Pick<CanvasRenderingContext2D, 'clearRect' | 'fillRect' | 'fillStyle' | 'globalAlpha'>

/**
 * One bar per column: solid up to the smallest value in it, faint up to the largest,
 * so that order shows even when a column stands for thousands of values.
 */
export function drawFrame(context: Surface, frame: Frame, width: number, height: number, colours: Colours): void {
  context.clearRect(0, 0, width, height)
  const { columns, length, marks } = frame
  const count = columns.length / 2
  if (!count || !length) return

  const column = (index: number) => Math.floor((index * count) / length)
  const comparing = marks.compare?.map(column) ?? []
  const writing = marks.write === null ? -1 : column(marks.write)

  for (let i = 0; i < count; i += 1) {
    const left = Math.floor((i * width) / count)
    const right = Math.floor(((i + 1) * width) / count)
    // Decided once for all bars, or uneven widths would show as stripes.
    const gap = width / count >= 4 ? 1 : 0
    // More columns than pixels: a second bar in the same place would darken the faint part.
    if (right === left) continue
    const thickness = Math.max(1, right - left - gap)
    const low = Math.max(1, Math.round((columns[i * 2]! / length) * height))
    const high = Math.max(1, Math.round((columns[i * 2 + 1]! / length) * height))
    const marked = comparing.includes(i) ? colours.compare : i === writing ? colours.write : null

    context.fillStyle = marked ?? colours.bar
    context.globalAlpha = 1
    context.fillRect(left, height - low, thickness, low)
    if (high > low) {
      context.globalAlpha = marked ? 1 : 0.45
      context.fillRect(left, height - high, thickness, high - low)
    }
    if (marked) {
      // A tick at the top edge finds the bar even when it is short, without relying on colour.
      context.globalAlpha = 1
      context.fillRect(left, 0, thickness, Math.max(3, Math.round(height / 40)))
    }
  }
  context.globalAlpha = 1
}
