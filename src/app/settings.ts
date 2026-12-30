import { createSlice, type PayloadAction } from '@reduxjs/toolkit'
import { fitLength, supports } from '../core/catalogue'
import type { Algorithm, Config, Distribution, Mode } from '../core/types'

export interface Settings extends Config {
  mode: Mode
  /** Steps per second in step mode. */
  speed: number
}

export const SPEEDS = [2, 10, 30, 100, 300, 1000, 3000]

export const MAX_SEED = 999_999_999

export const defaultSettings: Settings = {
  algorithm: 'quick',
  length: 100_000,
  distribution: 'random',
  seed: 2048,
  mode: 'race',
  speed: 30,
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
  },
})
