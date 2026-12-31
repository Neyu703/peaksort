import { beforeEach, describe, expect, it, vi } from 'vitest'
import { asColumns, readFrame, showFrame, trailFrame, type Frame } from '../src/app/frames'
import { NO_MARKS, type Marks } from '../src/app/replay'
import { drawBars } from '../src/views/bars'
import { drawDots, drawWheel } from '../src/views/circle'
import { oklch, rainbow, RAINBOW, single } from '../src/views/colours'
import { drawPicture, hilbert, pixel, scenery, setPicture } from '../src/views/picture'
import type { Draw, Scene, Surface } from '../src/views/scene'
import { fakeMosaic } from './fakes'

interface Call {
  op: 'rect' | 'arc'
  colour: string
  alpha: number
  numbers: number[]
}

function frame(values: number[], details: Partial<Frame> = {}): Frame {
  return {
    columns: asColumns(new Uint32Array(values)),
    length: values.length,
    marks: NO_MARKS,
    sorted: null,
    heat: new Float32Array(values.length),
    last: null,
    ranges: [],
    ...details,
  }
}

function draw(view: Draw, shown: Frame, scene: Partial<Scene> = {}): Call[] {
  const calls: Call[] = []
  const surface: Surface = {
    fillStyle: '',
    strokeStyle: '',
    globalAlpha: 1,
    imageSmoothingEnabled: true,
    drawImage: () => undefined,
    lineWidth: 1,
    clearRect: () => undefined,
    beginPath: () => undefined,
    fill: () => undefined,
    stroke: () => undefined,
    arc(x, y, radius, from, to) {
      calls.push({
        op: 'arc',
        colour: this.fillStyle as string,
        alpha: this.globalAlpha,
        numbers: [x, y, radius, from, to],
      })
    },
    fillRect(...numbers) {
      calls.push({ op: 'rect', colour: this.fillStyle as string, alpha: this.globalAlpha, numbers })
    },
  }
  view(surface, {
    frame: shown,
    width: 200,
    height: 200,
    paint: (value) => `c${value}`,
    descending: false,
    glide: 1,
    sweep: -1,
    ...scene,
  })
  return calls
}

const marks = (part: Partial<Marks>): Marks => ({ ...NO_MARKS, ...part })
const white = (calls: Call[]) => calls.filter((call) => call.colour === '#ffffff')

describe('colours', () => {
  it('turns OKLCH into screen colours', () => {
    expect(oklch(0, 0, 0)).toBe('rgb(0,0,0)')
    expect(oklch(1, 0, 0)).toBe('rgb(255,255,255)')
    expect(oklch(0.7, 0.4, 30)).toMatch(/^rgb\(255,0,\d+\)$/)
    expect(RAINBOW).toHaveLength(360)
  })

  it('paints by value or in one colour', () => {
    const paint = rainbow(4)
    expect([paint(1), paint(4), paint(0), paint(9)]).toEqual([RAINBOW[0], RAINBOW[270], RAINBOW[0], RAINBOW[359]])
    expect(single('red')(3)).toBe('red')
  })
})

describe('bars', () => {
  it('draws solid minima and faint maxima for groups', () => {
    const many = Array.from({ length: 400 }, (_, i) => i + 1)
    const calls = draw(drawBars, frame(many))
    expect(calls.length).toBeGreaterThan(200)
    expect([calls[0]!.alpha, calls[1]!.alpha]).toEqual([1, 0.45])
  })

  it('gives every mark its own shape', () => {
    const shown = frame([1, 2, 3, 4], {
      marks: marks({ compare: [0, 1], swap: [2, 3], write: 0, pivot: 1, select: 2, range: [1, 3] }),
      sorted: new Uint8Array([1, 0, 0, 1]),
      heat: new Float32Array([0, 0, 0, 1]),
    })
    const calls = draw(drawBars, shown)
    // Bar 0 and 3 lie outside the part being worked on.
    expect(calls[0]).toMatchObject({ alpha: 0.3, colour: '#ffffff' })
    expect(white(calls).length).toBeGreaterThan(30)
    expect(white(calls).some((call) => call.alpha === 0.55)).toBe(true)
  })

  it('slides swapped bars in and lets a wave pass', () => {
    const shown = frame([2, 1], { marks: marks({ swap: [0, 1] }) })
    const start = draw(drawBars, shown, { glide: 0 })
    const end = draw(drawBars, shown)
    expect(start[0]!.numbers[0]).toBe(end[1]!.numbers[0])
    expect(start[1]!.numbers[0]).toBe(end[0]!.numbers[0])
    expect(draw(drawBars, frame([1, 2]), { sweep: 0 })[0]!.colour).toBe('#ffffff')
  })
})

describe('dots', () => {
  const radius = (call: Call) => Math.hypot(call.numbers[0]! - 100, call.numbers[1]! - 100)

  it('puts sorted values on a ring and misplaced ones inside', () => {
    const sorted = draw(drawDots, frame([1, 2, 3, 4]))
    expect(sorted.map(radius).map(Math.round)).toEqual([94, 94, 94, 94])
    const opposite = draw(drawDots, frame([3, 4, 1, 2]))
    expect(opposite.map(radius).map(Math.round)).toEqual([0, 0, 0, 0])
    const down = draw(drawDots, frame([4, 3, 2, 1]), { descending: true })
    expect(radius(down[0]!)).toBeCloseTo(94)
  })

  it('enlarges what is touched, rings the pivot and skips removed values', () => {
    const calls = draw(
      drawDots,
      frame([1, 0, 3, 4], {
        marks: marks({ write: 0, pivot: 2, range: [0, 1] }),
        heat: new Float32Array([0, 0, 0, 1]),
      }),
    )
    expect(calls.filter((call) => call.colour === '#000000')).toHaveLength(1)
    expect(calls.some((call) => call.alpha === 0.55)).toBe(true)
    expect(calls.some((call) => call.alpha === 0.8)).toBe(true)
  })

  it('thins out very many dots', () => {
    const many = Array.from({ length: 4000 }, (_, i) => i + 1)
    expect(draw(drawDots, frame(many)).length).toBeLessThanOrEqual(1600)
  })

  it('ends with a white tail and a ring that drifts off', () => {
    const shown = frame([1, 2, 3, 4])
    expect(white(draw(drawDots, shown, { sweep: 0.4 })).length).toBeGreaterThan(0)
    const last = draw(drawDots, shown, { sweep: 0.9 }).at(-1)!
    expect(last.numbers[2]).toBeGreaterThan(94)
    draw(drawDots, shown, { sweep: 1 })
  })
})

describe('wheel', () => {
  it('draws a slice per value, longer marked ones on top', () => {
    const plain = draw(drawWheel, frame([1, 2, 3, 4]))
    expect(plain).toHaveLength(8)
    const calls = draw(
      drawWheel,
      frame([1, 2, 3, 4], { marks: marks({ compare: [0, 0], write: 3, pivot: 1, range: [1, 2] }) }),
      {
        sweep: 0.9,
      },
    )
    expect(white(calls).length).toBeGreaterThan(2)
    expect(calls.some((call) => call.alpha === 0.55)).toBe(true)
    expect(draw(drawWheel, frame([1, 2, 3, 4]), { sweep: 0.2 }).some((call) => call.alpha < 0.6)).toBe(true)
  })

  it('makes do with 720 slices', () => {
    const many = Array.from({ length: 4000 }, (_, i) => i + 1)
    // A small wheel has fewer slices, a large one never more than 720.
    expect(draw(drawWheel, frame(many))).toHaveLength(360)
    expect(draw(drawWheel, frame(many), { width: 500, height: 500 })).toHaveLength(738)
    expect(draw(drawWheel, frame(many), { width: 2000, height: 2000 })).toHaveLength(1440)
  })
})

describe('picture', () => {
  it('walks a Hilbert curve over every cell, one neighbour at a time', () => {
    const cells = Array.from({ length: 64 }, (_, d) => hilbert(8, d))
    expect(new Set(cells.map(String)).size).toBe(64)
    for (let i = 1; i < cells.length; i += 1) {
      expect(Math.abs(cells[i]![0] - cells[i - 1]![0]) + Math.abs(cells[i]![1] - cells[i - 1]![1])).toBe(1)
    }
  })

  it('computes its picture', () => {
    const colours = new Set([scenery(0.68, 0.4), scenery(0.1, 0.1), scenery(0.5, 0.7), scenery(0.5, 0.95)])
    expect(colours.size).toBe(4)
  })

  let mosaic: ReturnType<typeof fakeMosaic>
  beforeEach(() => {
    vi.restoreAllMocks()
    mosaic = fakeMosaic()
    // Forgets the canvases of earlier tests.
    setPicture(null)
  })

  const pixels = (shown: Frame, scene: Partial<Scene> = {}): number[] => {
    draw(drawPicture, shown, scene)
    return mosaic.shown.pixels
  }

  it('packs a colour into a pixel', () => {
    expect(pixel('rgb(1,2.4,3)')).toBe(0xff030201)
    expect(pixel('rgb(255,-4,300)')).toBe(0xffff00ff)
  })

  it('is whole when sorted and scrambled otherwise', () => {
    const sorted = pixels(frame([1, 2, 3, 4]))
    expect(sorted).toHaveLength(4)
    expect(pixels(frame([1, 2, 3, 4]))).toEqual(sorted)
    expect(pixels(frame([4, 3, 2, 1]))).not.toEqual(sorted)
    expect(pixels(frame([4, 3, 2, 1]), { descending: true })).toEqual(sorted)
  })

  it('shows marks, the trail and the wave, and leaves removed values blank', () => {
    const plain = pixels(frame([1, 2, 3, 4]))
    const shown = frame([1, 0, 3, 4], {
      marks: marks({ swap: [0, 0], write: 2, compare: [2, 3] }),
      heat: new Float32Array([0, 0, 0, 1]),
    })
    const marked = pixels(shown)
    expect(marked).toContain(0xffffffff)
    expect(marked).toContain(0xff000000)
    expect(marked).toContain(0)
    expect(marked.some((colour) => colour !== 0 && !plain.includes(colour))).toBe(true)
    expect(draw(drawPicture, shown)).toHaveLength(2)
    expect(pixels(frame([1, 2, 3, 4]), { sweep: 0 })).not.toEqual(plain)
    const many = Array.from({ length: 4096 }, (_, i) => i + 1)
    expect(pixels(frame(many))).toHaveLength(4096)
  })

  it('draws nothing where there is no canvas to prepare the picture on', () => {
    mosaic.spy.mockReturnValue(null)
    expect(draw(drawPicture, frame([2, 1], { marks: marks({ compare: [0, 1] }) }))).toEqual([])
  })
})

describe('trail', () => {
  it('lights up what changed since the last picture', () => {
    showFrame('python', asColumns(new Uint32Array([1, 2])), 2)
    trailFrame('python', asColumns(new Uint32Array([1, 1])), 2)
    expect(Array.from(readFrame('python').heat)).toEqual([0, 1])
    trailFrame('python', asColumns(new Uint32Array([1, 1])), 2)
    expect(Array.from(readFrame('python').heat)).toEqual([0, 1])
    trailFrame('python', asColumns(new Uint32Array([1])), 1)
    expect(Array.from(readFrame('python').heat)).toEqual([0])
  })
})
