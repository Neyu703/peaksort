import { beforeEach, describe, expect, it, vi } from 'vitest'
import { asColumns, clearFrame, showFrame, trailFrame } from '../src/app/frames'
import { recall, remember } from '../src/app/memory'
import { raceSlice } from '../src/app/race'
import { NO_MARKS } from '../src/app/replay'
import { defaultSettings, settingsSlice } from '../src/app/settings'
import { createStore } from '../src/app/store'
import { createSynth, pitch, voiced } from '../src/audio/sound'

function audio() {
  const started: { type: string; frequency: number; pan: number }[] = []
  const node = () => ({ connect: (next: unknown) => next })
  const context = {
    state: 'running',
    currentTime: 0,
    destination: {},
    resume: vi.fn(() => Promise.resolve()),
    close: vi.fn(() => Promise.resolve()),
    createGain: () => ({
      ...node(),
      gain: {
        value: 0,
        setValueAtTime: vi.fn(),
        linearRampToValueAtTime: vi.fn(),
        exponentialRampToValueAtTime: vi.fn(),
      },
    }),
    createDynamicsCompressor: node,
    createStereoPanner: () => ({ ...node(), pan: { value: 0 } }),
    createOscillator() {
      let panner = { pan: { value: 0 } }
      const oscillator = {
        type: '',
        frequency: { value: 0 },
        connect(envelope: { connect: (next: unknown) => unknown }) {
          return {
            connect: (next: typeof panner) => {
              panner = next
              return envelope.connect(next)
            },
          }
        },
        start: () =>
          started.push({ type: oscillator.type, frequency: oscillator.frequency.value, pan: panner.pan.value }),
        stop: vi.fn(),
      }
      return oscillator
    },
  }
  return { context, started }
}

describe('notes', () => {
  it('rise with the value along a pentatonic scale', () => {
    expect(pitch(1, 100)).toBeCloseTo(130.81)
    expect(pitch(100, 100)).toBeGreaterThan(1700)
    expect(pitch(0, 100)).toBeCloseTo(130.81)
    expect(pitch(500, 100)).toBe(pitch(100, 100))
  })

  it('belong to what was touched, else to what changed', () => {
    const columns = asColumns(new Uint32Array([5, 6, 7]))
    const base = {
      columns,
      length: 3,
      marks: NO_MARKS,
      sorted: null,
      heat: new Float32Array(3),
      last: null,
      ranges: [],
    }
    expect(voiced({ ...base, marks: { ...NO_MARKS, swap: [1, 2] } }, () => 0)).toBe(6)
    expect(voiced({ ...base, marks: { ...NO_MARKS, write: 2 } }, () => 0)).toBe(7)
    expect(voiced({ ...base, marks: { ...NO_MARKS, compare: [0, 1] } }, () => 0)).toBe(5)
    expect(voiced({ ...base, heat: new Float32Array([0, 0.5, 1]) }, () => 0)).toBe(7)
    expect(voiced(base, () => 0)).toBeNull()
    expect(voiced({ ...base, columns: new Uint32Array() }, () => 0)).toBeNull()
  })
})

describe('synth', () => {
  beforeEach(() => {
    clearFrame('rust')
    clearFrame('python')
  })

  function set(sound = true) {
    let time = 0
    const store = createStore({ ...defaultSettings, sound })
    const { context, started } = audio()
    const make = vi.fn(() => context as unknown as AudioContext)
    const synth = createSynth(
      store,
      make,
      () => (time += 100),
      () => 0,
    )
    const touch = () => showFrame('rust', asColumns(new Uint32Array([1, 2])), 2, { marks: { ...NO_MARKS, write: 0 } })
    return { store, synth, context, started, make, touch }
  }

  it('is silent until unlocked and while switched off', () => {
    const off = set(false)
    off.synth.unlock()
    off.touch()
    expect(off.make).not.toHaveBeenCalled()
    const on = set()
    on.touch()
    on.store.dispatch(settingsSlice.actions.volumeChosen(1))
    expect(on.started).toHaveLength(0)
    on.synth.close()
    off.synth.close()
  })

  it('plays each side in its own voice, not too often', () => {
    const { synth, started, touch, make, context } = set()
    synth.unlock()
    synth.unlock()
    expect(make).toHaveBeenCalledTimes(1)
    touch()
    trailFrame('python', asColumns(new Uint32Array([1, 2])), 2)
    showFrame('python', asColumns(new Uint32Array([2, 1])), 2, { marks: { ...NO_MARKS, write: 0 } })
    expect(started.map((tone) => [tone.type, tone.pan])).toEqual([
      ['triangle', -0.6],
      ['sine', 0.6],
    ])
    synth.close()
    expect(context.close).toHaveBeenCalled()
  })

  it('holds back tones that come too fast', () => {
    const store = createStore()
    const { context, started } = audio()
    const synth = createSynth(
      store,
      () => context as unknown as AudioContext,
      () => 1000,
      () => 0,
    )
    synth.unlock()
    const touch = () => showFrame('rust', asColumns(new Uint32Array([1])), 1, { marks: { ...NO_MARKS, write: 0 } })
    touch()
    touch()
    expect(started).toHaveLength(1)
    synth.close()
    synth.close()
  })

  it('ends a race and a replay with a run and a chord', () => {
    const { synth, started, store, context } = set()
    synth.unlock()
    const { actions } = raceSlice
    store.dispatch(actions.running('rust'))
    store.dispatch(actions.showing({ scale: 1, sides: ['rust'] }))
    store.dispatch(actions.finished({ side: 'rust', comparisons: 1, writes: 1, elapsed: 1, runs: 1, sorted: true }))
    expect(started).toHaveLength(16)
    store.dispatch(settingsSlice.actions.modeChosen('step'))
    store.dispatch(actions.prepared({ side: 'python', steps: 3 }))
    store.dispatch(actions.moved({ position: 3, counts: {} }))
    expect(started).toHaveLength(32)
    store.dispatch(settingsSlice.actions.volumeChosen(0.1))
    context.state = 'suspended'
    store.dispatch(actions.moved({ position: 0, counts: {} }))
    store.dispatch(actions.moved({ position: 3, counts: {} }))
    expect(started).toHaveLength(32)
    synth.close()
  })
})

describe('memory', () => {
  const setItem = vi.fn<(key: string, value: string) => void>()
  const storage = (value: string | null): Storage => ({ getItem: () => value, setItem }) as unknown as Storage

  it('brings back what was chosen, and nothing odd', () => {
    expect(recall(storage('{"view":"bars","pace":"slow","colouring":"calm","sound":false,"volume":1}'))).toMatchObject({
      view: 'bars',
      colouring: 'calm',
      sound: false,
      volume: 1,
    })
    expect(recall(storage('{"view":"cube","colouring":3,"sound":"no","volume":7}'))).toEqual(defaultSettings)
    for (const value of ['nonsense', '5', 'null', null]) expect(recall(storage(value))).toEqual(defaultSettings)
    expect(recall(undefined)).toEqual(defaultSettings)
  })

  it('stores changes to those choices only, and survives a full storage', () => {
    const store = createStore()
    const full = storage(null)
    remember(store, full)
    store.dispatch(settingsSlice.actions.viewChosen('wheel'))
    store.dispatch(settingsSlice.actions.seedChosen(3))
    expect(setItem).toHaveBeenCalledTimes(1)
    setItem.mockImplementation(() => {
      throw new Error('full')
    })
    expect(() => store.dispatch(settingsSlice.actions.soundToggled())).not.toThrow()
    remember(store, undefined)
    store.dispatch(settingsSlice.actions.soundToggled())
  })
})
