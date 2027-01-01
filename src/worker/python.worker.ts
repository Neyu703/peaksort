import { loadPyodide } from 'pyodide'
import { createHandler } from './handler'
import type { ToWorker } from './protocol'
import { mountPython } from './python'
import { imageStore, startPython } from './runtime'

const sources = import.meta.glob<string>('../../python/peaksort/*.py', {
  query: '?raw',
  import: 'default',
  eager: true,
})

async function load(base: string) {
  const store = await imageStore(globalThis.caches, __PYTHON_CACHE__, new URL('image', base).href)
  const python = await startPython(base, loadPyodide, store)
  return mountPython(python, sources)
}

const handle = createHandler(
  load,
  (message, transfer = []) => postMessage(message, { transfer: transfer as ArrayBuffer[] }),
  () => performance.now(),
)

addEventListener('message', (event: MessageEvent<ToWorker>) => void handle(event.data))
