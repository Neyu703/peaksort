import { createSlice, type PayloadAction } from '@reduxjs/toolkit'
import { fitLength, supports } from '../core/catalogue'
import { EXAMPLE_SORT, SOURCE_LIMIT } from '../core/own'
import type { Rounds } from './labs'
import type { Pace } from './schedule'
import type { Algorithm, Colouring, Config, Distribution, Mode, Side, View } from '../core/types'

export interface Settings extends Config {
  mode: Mode
  /** The visitor's Python sort, and what Rust runs against it. */
  source: string
  opponent: Algorithm
  /** Steps per second in step mode, 0 for "the whole run in a few seconds". */
  speed: number
  view: View
  /** How fast a race is played back. */
  pace: Pace
  /** How often Python sorts in Labs. */
  rounds: Rounds
  colouring: Colouring
  sound: boolean
  /** Whether the source code runs along, which needs step mode. */
  code: boolean
  /** 0 for the sunset, else counts the photos loaded so far, so that views redraw. */
  photo: number
  /** The language whose code a narrow screen shows. */
  codeSide: Side
  /** 0 to 1. */
  volume: number
}

export const SPEEDS = [0, 2, 10, 30, 100, 300, 1000, 3000, 10_000, 30_000]

/** What is remembered between visits: how things look and sound, not what is being sorted. */
export const REMEMBERED = ['view', 'pace', 'colouring', 'sound', 'volume', 'source'] as const

export const MAX_SEED = 999_999_999

export const defaultSettings: Settings = {
  algorithm: 'quick',
  length: 1024,
  distribution: 'random',
  seed: 2048,
  descending: false,
  source: EXAMPLE_SORT,
  opponent: 'quick',
  mode: 'race',
  speed: 0,
  view: 'dots',
  pace: 'normal',
  rounds: 10,
  colouring: 'rainbow',
  sound: true,
  code: false,
  photo: 0,
  codeSide: 'rust',
  volume: 0.4,
}

export const settingsSlice = createSlice({
  name: 'settings',
  initialState: defaultSettings,
  reducers: {
    algorithmChosen(state, { payload }: PayloadAction<Algorithm>) {
      state.algorithm = payload
      if (!supports(payload, state.mode)) {
        state.mode = 'race'
        state.code = false
      }
      state.length = fitLength(state.length, payload, state.mode)
      // There is no code of the other side to show beside one's own.
      if (payload === 'own') state.code = false
    },
    sourceChosen(state, { payload }: PayloadAction<string>) {
      state.source = payload.slice(0, SOURCE_LIMIT)
    },
    opponentChosen(state, { payload }: PayloadAction<Algorithm>) {
      state.opponent = payload
    },
    modeChosen(state, { payload }: PayloadAction<Mode>) {
      if (!supports(state.algorithm, payload)) return
      state.mode = payload
      if (payload !== 'step') state.code = false
      state.length = fitLength(state.length, state.algorithm, payload)
    },
    lengthChosen(state, { payload }: PayloadAction<number>) {
      state.length = fitLength(payload, state.algorithm, state.mode)
    },
    distributionChosen(state, { payload }: PayloadAction<Distribution>) {
      state.distribution = payload
      // Few distinct values would leave the picture in eight big blots.
      if (payload === 'few' && state.view === 'picture') state.view = 'dots'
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
    roundsChosen(state, { payload }: PayloadAction<Rounds>) {
      state.rounds = payload
    },
    viewChosen(state, { payload }: PayloadAction<View>) {
      if (payload === 'picture' && state.distribution === 'few') return
      state.view = payload
    },
    colouringChosen(state, { payload }: PayloadAction<Colouring>) {
      state.colouring = payload
    },
    /** Code is followed one operation after the other: turning it on also slows things down. */
    codeToggled(state) {
      if (!state.code && (!supports(state.algorithm, 'step') || state.algorithm === 'own')) return
      state.code = !state.code
      if (!state.code) return
      state.mode = 'step'
      state.speed = 2
      state.length = fitLength(state.length, state.algorithm, 'step')
    },
    codeSideChosen(state, { payload }: PayloadAction<Side>) {
      state.codeSide = payload
    },
    /** Puts back what was chosen before the show. */
    restored(_state, { payload }: PayloadAction<Settings>) {
      return payload
    },
    photoChanged(state, { payload }: PayloadAction<boolean>) {
      state.photo = payload ? state.photo + 1 : 0
    },
    soundToggled(state) {
      state.sound = !state.sound
    },
    volumeChosen(state, { payload }: PayloadAction<number>) {
      state.volume = Math.max(0, Math.min(1, payload))
    },
  },
})
