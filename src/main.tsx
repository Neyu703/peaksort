import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { Provider } from 'react-redux'
import { connectWith } from './app/connect'
import { recall, remember } from './app/memory'
import { createSynth } from './audio/sound'
import { createController } from './app/controller'
import { keepStorage, registerWorker } from './app/offline'
import { createStore, type Services } from './app/store'
import { App } from './ui/App'
import '@fontsource/barlow/latin-400.css'
import '@fontsource/barlow/latin-600.css'
import '@fontsource/barlow-condensed/latin-600.css'
import './styles/main.scss'

const services: Services = { controller: null }
// Reading the property alone throws where storage is blocked.
let storage: Storage | undefined
try {
  storage = window.localStorage
} catch {
  storage = undefined
}
const store = createStore(recall(storage), services)
remember(store, storage)
services.synth = createSynth(
  store,
  () => new AudioContext(),
  () => performance.now(),
  Math.random,
)
const connect = connectWith((side) =>
  side === 'rust'
    ? new Worker(new URL('./worker/rust.worker.ts', import.meta.url), { type: 'module' })
    : new Worker(new URL('./worker/python.worker.ts', import.meta.url), { type: 'module' }),
)
services.controller = createController(
  store,
  connect,
  new URL('pyodide/', document.baseURI).href,
  () =>
    // A page under the service worker gets every file from its cache.
    'serviceWorker' in navigator && navigator.serviceWorker.controller !== null,
  () => document.hidden,
)
services.controller.open()

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <Provider store={store}>
      <App />
    </Provider>
  </StrictMode>,
)

// The first screen should show sorting: race once by itself, unless something was touched first.
if (!matchMedia('(prefers-reduced-motion: reduce)').matches) {
  const chosen = store.getState().settings
  const unsubscribe = store.subscribe(() => {
    const { race, settings } = store.getState()
    const untouched = settings === chosen && !race.active
    if (untouched && Object.values(race.lanes).some((lane) => lane.status !== 'ready')) return
    unsubscribe()
    if (untouched) services.controller!.start()
  })
}

// Only once Python has arrived: the service worker then finds its files in the HTTP cache
// instead of downloading them a second time alongside.
if (import.meta.env.PROD) {
  const unsubscribe = store.subscribe(() => {
    if (['loading', 'starting'].includes(store.getState().race.lanes.python.status)) return
    unsubscribe()
    registerWorker(navigator.serviceWorker)
    keepStorage(navigator.storage, matchMedia('(display-mode: standalone)').matches)
  })
}
