import { readFrame, watchFrame, type Frame } from '../app/frames'
import { COLUMN } from '../app/frames'
import type { AppStore } from '../app/store'
import { SIDES, type Side } from '../core/types'

/** Steps of a major pentatonic scale: whatever follows whatever, it does not clash. */
const SCALE = [0, 2, 4, 7, 9]
const OCTAVES = 4
const LOWEST = 130.81
/** At most this many tones per second and side: more cannot be told apart. */
const GAP_MS = 45
const TONE_S = 0.09
/** C major, for a sorted array. */
const CHORD = [523.25, 659.26, 783.99, 1046.5]

/** The pitch of a value from 1 to `length`. */
export function pitch(value: number, length: number): number {
  const notes = SCALE.length * OCTAVES
  const note = Math.min(notes - 1, Math.max(0, Math.floor(((value - 1) / length) * notes)))
  return LOWEST * 2 ** (Math.floor(note / SCALE.length) + SCALE[note % SCALE.length]! / 12)
}

/** The value a picture is "about": what was just touched, else one of the places that changed. */
export function voiced(frame: Frame, random: () => number): number | null {
  const count = frame.columns.length / COLUMN
  if (!count) return null
  const sample = (position: number): number =>
    frame.columns[Math.floor((position * count) / frame.length) * COLUMN + 2]!
  const { marks } = frame
  const position = marks.swap?.[0] ?? marks.write ?? marks.compare?.[0]
  if (position !== undefined) return sample(position)
  const warm: number[] = []
  frame.heat.forEach((heat, column) => heat === 1 && warm.push(column))
  if (!warm.length) return null
  return frame.columns[warm[Math.floor(random() * warm.length)]! * COLUMN + 2]!
}

export interface Synth {
  /** To be called from a tap or key press, or iOS stays silent. */
  unlock: () => void
  close: () => void
}

/** Rust sounds on the left as a triangle wave, Python on the right as a sine. */
const VOICE: Record<Side, { pan: number; wave: OscillatorType }> = {
  rust: { pan: -0.6, wave: 'triangle' },
  python: { pan: 0.6, wave: 'sine' },
}

export function createSynth(
  store: AppStore,
  makeContext: () => AudioContext,
  now: () => number,
  random: () => number,
): Synth {
  let context: AudioContext | null = null
  let master: GainNode | null = null
  const played: Record<Side, number> = { rust: 0, python: 0 }

  function tone(side: Side, frequency: number, delay: number, length: number, loudness: number): void {
    // Only reached once `audible` has seen a running context.
    const [audio, output] = [context!, master!]
    const start = audio.currentTime + delay
    const oscillator = audio.createOscillator()
    const envelope = audio.createGain()
    const panner = audio.createStereoPanner()
    oscillator.type = VOICE[side].wave
    oscillator.frequency.value = frequency
    panner.pan.value = VOICE[side].pan
    envelope.gain.setValueAtTime(0, start)
    envelope.gain.linearRampToValueAtTime(loudness, start + 0.012)
    envelope.gain.exponentialRampToValueAtTime(0.001, start + length)
    oscillator.connect(envelope).connect(panner).connect(output)
    oscillator.start(start)
    oscillator.stop(start + length)
  }

  const audible = (): boolean => store.getState().settings.sound && context?.state === 'running'

  function hear(side: Side): void {
    // Labs has no sound switch on screen, so it stays quiet.
    if (!audible() || store.getState().settings.mode === 'labs') return
    const time = now()
    if (time - played[side] < GAP_MS) return
    const frame = readFrame(side)
    const value = voiced(frame, random)
    if (value === null) return
    played[side] = time
    // Higher tones seem louder: take them down a little.
    const frequency = pitch(value, frame.length)
    tone(side, frequency, 0, TONE_S, 0.22 * Math.min(1, 440 / frequency) ** 0.4)
  }

  /** A run up the scale and a chord, once a side has finished. */
  function finale(side: Side): void {
    if (!audible()) return
    for (let step = 1; step <= 12; step += 1) tone(side, pitch(step, 12), step * 0.035, 0.12, 0.12)
    for (const frequency of CHORD) tone(side, frequency, 0.5, 0.7, 0.08)
  }

  const unwatch = SIDES.map((side) => watchFrame(side, () => hear(side)))
  let before = store.getState()
  const unsubscribe = store.subscribe(() => {
    const state = store.getState()
    if (master) master.gain.value = state.settings.volume
    for (const side of SIDES) {
      const lane = state.race.lanes[side]
      const earlier = before.race.lanes[side]
      const raced = lane.status === 'done' && earlier.status === 'running' && before.race.show !== null
      const stepped = lane.steps > 0 && state.race.position >= lane.steps && before.race.position < lane.steps
      if (raced || stepped) finale(side)
    }
    before = state
  })

  return {
    unlock() {
      if (!store.getState().settings.sound) return
      if (!context) {
        context = makeContext()
        master = context.createGain()
        master.gain.value = store.getState().settings.volume
        // Keeps many voices at once from clipping.
        const limiter = context.createDynamicsCompressor()
        master.connect(limiter).connect(context.destination)
      }
      void context.resume()
    },
    close() {
      unsubscribe()
      for (const stop of unwatch) stop()
      void context?.close()
      context = null
    },
  }
}
