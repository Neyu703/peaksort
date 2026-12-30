import { combineReducers, configureStore } from '@reduxjs/toolkit'
import { useDispatch, useSelector } from 'react-redux'
import type { Synth } from '../audio/sound'
import type { Controller } from './controller'
import { raceSlice } from './race'
import { settingsSlice, type Settings } from './settings'

const reducer = combineReducers({ settings: settingsSlice.reducer, race: raceSlice.reducer })

/** Filled once the controller exists: it needs the store, and the store needs to reach it. */
export interface Services {
  controller: Controller | null
  synth?: Synth
}

export function createStore(settings?: Settings, services: Services = { controller: null }) {
  return configureStore({
    reducer,
    preloadedState: settings && { settings },
    middleware: (defaults) => defaults({ thunk: { extraArgument: services } }),
  })
}

export type AppStore = ReturnType<typeof createStore>
export type RootState = ReturnType<typeof reducer>
export const useAppSelector = useSelector.withTypes<RootState>()
export const useAppDispatch = useDispatch.withTypes<AppStore['dispatch']>()
