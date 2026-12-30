import { loadPyodide } from 'pyodide'
import { createHandler } from './handler'
import type { ToWorker } from './protocol'
import { mountPython } from './python'

const sources = import.meta.glob<string>('../../python/peaksort/*.py', {
  query: '?raw',
  import: 'default',
  eager: true,
})

async function load(base: string) {
  const python = await loadPyodide({ indexURL: base })
  return mountPython(python, sources)
}

const handle = createHandler(
  load,
  (message, transfer = []) => postMessage(message, { transfer: transfer as ArrayBuffer[] }),
  () => performance.now(),
)

addEventListener('message', (event: MessageEvent<ToWorker>) => void handle(event.data))
