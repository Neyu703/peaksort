import type { Side } from '../core/types'
import type { FromWorker, ToWorker } from '../worker/protocol'
import type { Connect } from './controller'

export interface WorkerLike {
  postMessage: (message: ToWorker) => void
  terminate: () => void
  onmessage: ((event: MessageEvent<FromWorker>) => void) | null
  onerror: ((event: ErrorEvent) => void) | null
}

export function connectWith(start: (side: Side) => WorkerLike): Connect {
  return (side, receive, crash) => {
    const worker = start(side)
    worker.onmessage = (event) => receive(event.data)
    worker.onerror = (event) => crash(event.message || 'The worker stopped unexpectedly.')
    return {
      send: (message) => worker.postMessage(message),
      close: () => worker.terminate(),
    }
  }
}
