import { columnCount, isIdle, MARK, marked, sampleAt, type Draw, type Scene, type Surface } from './scene'

const TURN = Math.PI * 2
/** Outside the part being worked on: dimmer, but still a picture one can read. */
const IDLE = 0.55

/** Swapped: a disc. Written: a square. Compared: a ring. */
type Shape = 'disc' | 'square' | 'ring'

/** More dots than this only blur into each other on a phone. */
export const DOTS = 1600

function geometry({ width, height }: Scene): { x: number; y: number; radius: number } {
  return { x: width / 2, y: height / 2, radius: Math.min(width, height) * 0.47 }
}

/** After the finishing wave has gone round, a thin ring drifts off. */
function puff(surface: Surface, scene: Scene): void {
  if (scene.sweep <= 0.75) return
  const { x, y, radius } = geometry(scene)
  const spread = (scene.sweep - 0.75) / 0.25
  surface.globalAlpha = Math.max(0, 1 - spread) * 0.6
  surface.strokeStyle = MARK
  surface.lineWidth = 2
  surface.beginPath()
  surface.arc(x, y, radius * (1 + spread * 0.08), 0, TURN)
  surface.stroke()
}

/** How bright the passing wave makes a place on the circle, 0 to 1. */
function wake(scene: Scene, place: number): number {
  if (scene.sweep < 0) return 0
  const behind = scene.sweep / 0.75 - place
  return behind >= 0 && behind < 0.2 ? 1 - behind / 0.2 : 0
}

/**
 * The angle is the position, the hue the value, and the distance from the middle says how close
 * the value is to where it belongs: shuffled is a disc, sorted a ring.
 */
export const drawDots: Draw = (surface, scene) => {
  const { frame, paint, descending } = scene
  const count = columnCount(frame)
  const stride = Math.max(1, Math.ceil(count / DOTS))
  const dots = Math.ceil(count / stride)
  const marks = marked(frame)
  const { x, y, radius } = geometry(scene)
  const size = Math.max(1.8, Math.min(radius / 14, (radius * TURN) / dots))

  const dot = (column: number, scale: number, colour: string, alpha: number, shape: Shape = 'disc'): void => {
    const sample = sampleAt(frame, column)
    if (!sample) return
    const place = column / count
    const target = (descending ? frame.length - sample : sample - 1) / frame.length
    const apart = Math.abs(target - place)
    const distance = radius * (1 - 2 * Math.min(apart, 1 - apart))
    const angle = place * TURN - Math.PI / 2
    const across = x + Math.cos(angle) * distance
    const down = y + Math.sin(angle) * distance
    const reach = size * scale
    surface.globalAlpha = alpha
    surface.fillStyle = colour
    if (shape === 'square') {
      surface.fillRect(across - reach, down - reach, reach * 2, reach * 2)
      return
    }
    surface.beginPath()
    surface.arc(across, down, reach, 0, TURN)
    if (shape === 'disc') surface.fill()
    else {
      surface.strokeStyle = colour
      surface.lineWidth = Math.max(1.5, size * 0.7)
      surface.stroke()
    }
  }

  for (let column = 0; column < count; column += stride) {
    const warmth = Math.max(frame.heat[column]!, wake(scene, column / count))
    const colour = paint(sampleAt(frame, column))
    dot(column, 1, colour, isIdle(frame, column) ? IDLE : 1)
    if (warmth > 0) dot(column, 1 + warmth * 0.5, MARK, warmth * 0.8)
  }
  // Marked places come last, on top, whether or not their column has a dot of its own.
  for (let column = 0; column < count; column += 1) {
    if (marks.swap.includes(column)) dot(column, 2.2, MARK, 1)
    else if (marks.write === column) dot(column, 1.8, MARK, 1, 'square')
    else if (marks.compare.includes(column)) dot(column, 2.6, MARK, 1, 'ring')
    else if (column === marks.pivot || column === marks.select) {
      dot(column, 3, MARK, 1)
      dot(column, 1.8, '#000000', 1)
      dot(column, 1, paint(sampleAt(frame, column)), 1)
    }
  }
  puff(surface, scene)
  surface.globalAlpha = 1
}

/** A white piece of a ring between two angles. */
function tick(surface: Surface, x: number, y: number, inner: number, outer: number, from: number, to: number): void {
  surface.globalAlpha = 1
  surface.fillStyle = MARK
  surface.beginPath()
  surface.arc(x, y, outer, from, to)
  surface.arc(x, y, inner, to, from, true)
  surface.fill()
}

/** Width of a wheel slice at the rim, in canvas pixels, and how many there are at least. */
const SLICE_PIXELS = 4
const MIN_SLICES = 180

/** Values as slices of a wheel: sorted, the colours run once around it. */
export const drawWheel: Draw = (surface, scene) => {
  const { frame, paint } = scene
  const count = columnCount(frame)
  const marks = marked(frame)
  const { x, y, radius } = geometry(scene)
  // A slice thinner than a few pixels at the rim cannot be told from its neighbour, but costs as much.
  const slices = Math.min(count, 720, Math.max(MIN_SLICES, Math.floor((radius * TURN) / SLICE_PIXELS)))

  for (let slice = 0; slice < slices; slice += 1) {
    const column = Math.floor((slice * count) / slices)
    const next = Math.floor(((slice + 1) * count) / slices)
    let swapped = false
    let written = false
    let compared = false
    let pointed = false
    for (let at = column; at < next; at += 1) {
      swapped ||= marks.swap.includes(at)
      written ||= marks.write === at
      compared ||= marks.compare.includes(at)
      pointed ||= at === marks.pivot || at === marks.select
    }
    const sample = sampleAt(frame, column)
    const from = (slice / slices) * TURN - Math.PI / 2
    // A little overlap closes the hairline between neighbours.
    const to = ((slice + 1) / slices) * TURN - Math.PI / 2 + 0.004
    const reach = radius * (0.35 + 0.65 * (sample / frame.length))
    const warmth = Math.max(frame.heat[column]!, wake(scene, slice / slices))

    surface.globalAlpha = isIdle(frame, column) ? IDLE : 1
    surface.fillStyle = swapped ? MARK : paint(sample)
    surface.beginPath()
    surface.arc(x, y, swapped ? radius * 1.04 : reach, from, to)
    surface.arc(x, y, radius * 0.12, to, from, true)
    surface.fill()
    // Compared sticks out beyond the rim, written sits in the hole in the middle.
    // Slices are hair thin: the mark is a little wider, or nobody sees it.
    if (compared) tick(surface, x, y, radius * 1.01, radius * 1.1, from - 0.02, to + 0.02)
    if (written) tick(surface, x, y, radius * 0.02, radius * 0.12, from - 0.02, to + 0.02)
    if (pointed || warmth > 0) {
      surface.globalAlpha = pointed ? 1 : warmth * 0.6
      surface.fillStyle = MARK
      surface.beginPath()
      surface.arc(x, y, radius * (pointed ? 1.06 : 1), from, to)
      surface.arc(x, y, radius * (pointed ? 0.95 : 0.9), to, from, true)
      surface.fill()
    }
  }
  puff(surface, scene)
  surface.globalAlpha = 1
}
