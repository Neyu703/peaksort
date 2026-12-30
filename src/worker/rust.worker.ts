import { createHandler } from './handler'
import type { ToWorker } from './protocol'
import { loadRust } from './rust'

const handle = createHandler(
  loadRust,
  (message, transfer = []) => postMessage(message, { transfer: transfer as ArrayBuffer[] }),
  () => performance.now(),
)

addEventListener('message', (event: MessageEvent<ToWorker>) => void handle(event.data))
