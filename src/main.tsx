import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { Provider } from 'react-redux'
import { connectWith } from './app/connect'
import { createController } from './app/controller'
import { registerWorker } from './app/offline'
import { createStore, type Services } from './app/store'
import { App } from './ui/App'
import '@fontsource/barlow/latin-400.css'
import '@fontsource/barlow/latin-600.css'
import '@fontsource/barlow-condensed/latin-600.css'
import './styles/main.scss'

const services: Services = { controller: null }
const store = createStore(undefined, services)
const connect = connectWith((side) =>
  side === 'rust'
    ? new Worker(new URL('./worker/rust.worker.ts', import.meta.url), { type: 'module' })
    : new Worker(new URL('./worker/python.worker.ts', import.meta.url), { type: 'module' }),
)
services.controller = createController(store, connect, new URL('pyodide/', document.baseURI).href)
services.controller.open()

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <Provider store={store}>
      <App />
    </Provider>
  </StrictMode>,
)

// Only once Python has arrived: the service worker then finds its 12 MB in the HTTP cache
// instead of downloading them a second time alongside.
if (import.meta.env.PROD) {
  const unsubscribe = store.subscribe(() => {
    if (store.getState().race.lanes.python.status === 'loading') return
    unsubscribe()
    registerWorker(navigator.serviceWorker)
  })
}
