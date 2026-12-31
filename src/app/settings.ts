import { createSlice, type PayloadAction } from '@reduxjs/toolkit'
import { fitLength, supports } from '../core/catalogue'
import type { Pace } from './schedule'
import type { Algorithm, Colouring, Config, Distribution, Mode, View } from '../core/types'

export interface Settings extends Config {
  mode: Mode
  /** Steps per second in step mode, 0 for "the whole run in a few seconds". */
  speed: number
  view: View
  /** How fast a race is played back. */
  pace: Pace
  colouring: Colouring
  sound: boolean
  /** 0 to 1. */
  volume: number
}

export const SPEEDS = [0, 2, 10, 30, 100, 300, 1000, 3000, 10_000, 30_000]

/** What is remembered between visits: how things look and sound, not what is being sorted. */
export const REMEMBERED = ['view', 'pace', 'colouring', 'sound', 'volume'] as const

export const MAX_SEED = 999_999_999

export const defaultSettings: Settings = {
  algorithm: 'quick',
  length: 1024,
  distribution: 'random',
  seed: 2048,
  descending: false,
  mode: 'race',
  speed: 0,
  view: 'dots',
  pace: 'normal',
  colouring: 'rainbow',
  sound: true,
  volume: 0.4,
}

export const settingsSlice = createSlice({
  name: 'settings',
  initialState: defaultSettings,
  reducers: {
    algorithmChosen(state, { payload }: PayloadAction<Algorithm>) {
      state.algorithm = payload
      if (!supports(payload, state.mode)) state.mode = 'race'
      state.length = fitLength(state.length, payload, state.mode)
    },
    modeChosen(state, { payload }: PayloadAction<Mode>) {
      if (!supports(state.algorithm, payload)) return
      state.mode = payload
      state.length = fitLength(state.length, state.algorithm, payload)
    },
    lengthChosen(state, { payload }: PayloadAction<number>) {
      state.length = fitLength(payload, state.algorithm, state.mode)
    },
    distributionChosen(state, { payload }: PayloadAction<Distribution>) {
      state.distribution = payload
    },
    seedChosen(state, { payload }: PayloadAction<number>) {
      state.seed = Math.max(0, Math.min(MAX_SEED, Math.floor(payload)))
    },
    speedChosen(state, { payload }: PayloadAction<number>) {
      state.speed = payload
    },
    orderChosen(state, { payload }: PayloadAction<boolean>) {
      state.descending = payload
    },
    paceChosen(state, { payload }: PayloadAction<Pace>) {
      state.pace = payload
    },
    viewChosen(state, { payload }: PayloadAction<View>) {
      state.view = payload
    },
    colouringChosen(state, { payload }: PayloadAction<Colouring>) {
      state.colouring = payload
    },
    soundToggled(state) {
      state.sound = !state.sound
    },
    volumeChosen(state, { payload }: PayloadAction<number>) {
      state.volume = Math.max(0, Math.min(1, payload))
    },
  },
})
