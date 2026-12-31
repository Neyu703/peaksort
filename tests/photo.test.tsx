import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { Provider } from 'react-redux'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { asColumns } from '../src/app/frames'
import { NO_MARKS } from '../src/app/replay'
import { settingsSlice } from '../src/app/settings'
import { createStore } from '../src/app/store'
import { Toolbar } from '../src/ui/Toolbar'
import { drawDots, drawWheel } from '../src/views/circle'
import { drawPicture, setPicture } from '../src/views/picture'
import type { Scene, Surface } from '../src/views/scene'

const { actions } = settingsSlice

afterEach(() => {
  cleanup()
  setPicture(null)
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

function surface() {
  const painted: string[] = []
  const fake: Surface = {
    fillStyle: '',
    strokeStyle: '',
    globalAlpha: 1,
    lineWidth: 1,
    clearRect: () => undefined,
    beginPath: () => undefined,
    arc: () => undefined,
    stroke: () => void painted.push(`stroke ${fake.strokeStyle as string}`),
    fill: () => void painted.push(`fill ${fake.fillStyle as string}`),
    fillRect: () => void painted.push(`rect ${fake.fillStyle as string}`),
  }
  return { fake, painted }
}

function scene(marks: Partial<typeof NO_MARKS>, seed?: number): Scene {
  return {
    frame: {
      columns: asColumns(new Uint32Array([4, 2, 3, 1])),
      length: 4,
      marks: { ...NO_MARKS, ...marks },
      sorted: null,
      heat: new Float32Array(4),
      last: null,
      ranges: [],
    },
    width: 100,
    height: 100,
    paint: () => 'paint',
    descending: false,
    glide: 1,
    sweep: -1,
    ...(seed === undefined ? {} : { seed }),
  }
}

describe('marks', () => {
  const draw = (view: typeof drawDots, marks: Partial<typeof NO_MARKS>) => {
    const { fake, painted } = surface()
    view(fake, scene(marks))
    return painted
  }

  it('differ in shape between compared, written and swapped', () => {
    expect(draw(drawDots, { compare: [0, 1] })).toContain('stroke #ffffff')
    expect(draw(drawDots, { write: 0 })).toContain('rect #ffffff')
    expect(draw(drawDots, { swap: [0, 1] }).filter((call) => call === 'fill #ffffff')).toHaveLength(2)
    expect(draw(drawDots, { pivot: 0 })).toContain('fill #000000')
    const compared = draw(drawWheel, { compare: [0, 1] })
    const swapped = draw(drawWheel, { swap: [0, 1] })
    expect(compared.filter((call) => call === 'fill #ffffff')).toHaveLength(2)
    expect(compared.filter((call) => call === 'fill paint')).toHaveLength(4)
    expect(swapped.filter((call) => call === 'fill paint')).toHaveLength(2)
    expect(draw(drawPicture, { write: 0 })).toContain('rect #000000')
    expect(draw(drawPicture, { compare: [0, 1] })).toContain('rect #ffffff')
  })
})

describe('the picture', () => {
  const colours = (seed: number) => {
    const { fake, painted } = surface()
    drawPicture(fake, scene({}, seed))
    return painted.join()
  }

  it('is another one for another seed', () => {
    expect(colours(1)).not.toBe(colours(500))
    for (let seed = 2; seed < 12; seed += 1) colours(seed)
    expect(colours(1)).toBe(colours(1))
  })

  it('cannot be chosen for few distinct values', () => {
    const store = createStore()
    store.dispatch(actions.viewChosen('picture'))
    store.dispatch(actions.distributionChosen('few'))
    expect(store.getState().settings.view).toBe('dots')
    store.dispatch(actions.viewChosen('picture'))
    expect(store.getState().settings.view).toBe('dots')
    render(
      <Provider store={store}>
        <Toolbar />
      </Provider>,
    )
    expect(screen.getByRole<HTMLInputElement>('radio', { name: 'Picture' }).disabled).toBe(true)
  })

  it('takes a photo from the device, says when it cannot, and goes back', async () => {
    const image = { width: 200, height: 100, close: vi.fn() }
    const decode = vi.fn().mockResolvedValue(image)
    vi.stubGlobal('createImageBitmap', decode)
    const context = { drawImage: vi.fn(), getImageData: () => ({ data: new Uint8ClampedArray(64 * 64 * 4).fill(7) }) }
    const canvas = vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(context as never)
    const store = createStore()
    store.dispatch(actions.viewChosen('picture'))
    render(
      <Provider store={store}>
        <Toolbar />
      </Provider>,
    )
    const input = screen.getByLabelText<HTMLInputElement>('Use your own photo')
    const choose = (files: File[]) =>
      act(() => {
        fireEvent.change(input, { target: { files } })
        return Promise.resolve()
      })
    await choose([new File(['x'], 'a.png')])
    expect(context.drawImage).toHaveBeenCalledWith(image, 50, 0, 100, 100, 0, 0, 64, 64)
    expect(store.getState().settings.photo).toBe(1)
    const { fake, painted } = surface()
    drawPicture(fake, scene({}))
    expect(painted).toContain('rect rgb(7,7,7)')
    fireEvent.click(screen.getByRole('button', { name: 'Sunset' }))
    expect(store.getState().settings.photo).toBe(0)

    await choose([])
    canvas.mockReturnValue(null)
    await choose([new File(['x'], 'b.png')])
    expect(screen.getByRole('alert').textContent).toContain('could not be read')
    expect(store.getState().settings.photo).toBe(0)
  })
})
