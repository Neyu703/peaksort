import { COLUMN } from '../app/frames'
import { columnCount, isIdle, MARK, marked, type Draw } from './scene'

/**
 * One bar per value, or per group of values: solid up to the smallest in the group, faint up to the
 * largest, so that order shows even when a bar stands for thousands of values.
 *
 * The marks differ in shape as well as brightness. Swapped: the whole bar turns white. Compared: white
 * bar with a square above. Written: white cap. Pointer: triangle below. Pivot: dashed line.
 * Outside the current part: dimmed. In its final place: underlined.
 */
export const drawBars: Draw = (surface, { frame, width, height, paint, glide, sweep }) => {
  const count = columnCount(frame)
  const { columns, length, sorted, heat } = frame
  const bars = Math.min(count, Math.max(1, Math.floor(width)))
  const marks = marked(frame)
  const floor = height - Math.max(4, Math.round(height / 40))
  const top = Math.max(5, Math.round(height / 30))
  const room = floor - top
  const barOf = (column: number): number => (column < 0 ? -1 : Math.floor((column * bars) / count))
  const [compare, swap] = [marks.compare.map(barOf), marks.swap.map(barOf)]
  const [write, pivot, select] = [barOf(marks.write), barOf(marks.pivot), barOf(marks.select)]
  const step = width / bars
  const gap = step >= 4 ? Math.max(1, Math.round(step / 8)) : 0

  for (let bar = 0; bar < bars; bar += 1) {
    const first = Math.ceil((bar * count) / bars)
    const end = Math.ceil(((bar + 1) * count) / bars)
    // Straight from the array: an object per value and picture would keep the garbage collector busy.
    const sample = columns[first * COLUMN + 2]!
    let low = columns[first * COLUMN]!
    let high = columns[first * COLUMN + 1]!
    let warmth = heat[first]!
    for (let column = first + 1; column < end; column += 1) {
      low = Math.min(low, columns[column * COLUMN]!)
      high = Math.max(high, columns[column * COLUMN + 1]!)
      warmth = Math.max(warmth, heat[column]!)
    }

    let left = Math.floor(bar * step)
    const thickness = Math.max(1, Math.floor((bar + 1) * step) - left - gap)
    // Two swapped bars slide from each other's place into their own.
    const partner = swap[0] === bar ? swap[1] : swap[1] === bar ? swap[0] : undefined
    if (partner !== undefined && glide < 1) left += Math.round((partner - bar) * step * (1 - glide))

    const lowest = Math.round((low / length) * room)
    const highest = Math.round((high / length) * room)
    const swapped = swap.includes(bar)
    const compared = compare.includes(bar)
    const swept = sweep >= 0 && Math.abs(bar / bars - sweep) < 0.04
    const alpha = isIdle(frame, first) ? 0.3 : 1

    surface.globalAlpha = alpha
    surface.fillStyle = swapped || compared || swept ? MARK : paint(sample)
    surface.fillRect(left, floor - lowest, thickness, lowest)
    if (highest > lowest) {
      surface.globalAlpha = alpha * 0.45
      surface.fillRect(left, floor - highest, thickness, highest - lowest)
    }
    surface.globalAlpha = 1
    surface.fillStyle = MARK
    if (bar === write) surface.fillRect(left, floor - highest, thickness, Math.max(2, Math.round(height / 50)))
    if (compared) surface.fillRect(left, 0, Math.max(3, thickness), top - 2)
    if (bar === select) {
      for (let row = 0; row < height - floor; row += 1) {
        surface.fillRect(left + thickness / 2 - row, floor + row, Math.max(1, row * 2), 1)
      }
    }
    if (bar === pivot) {
      for (let y = 0; y < floor; y += 8) surface.fillRect(left + thickness / 2 - 1, y, 2, 4)
    }
    if (sorted?.[Math.floor((first * length) / count)]) surface.fillRect(left, height - 2, thickness, 2)
    if (warmth > 0) {
      surface.globalAlpha = warmth * 0.55
      surface.fillRect(left, floor - highest, thickness, highest)
    }
  }
  surface.globalAlpha = 1
}
