import { vi } from 'vitest'
import { createController, type Connect } from '../src/app/controller'
import { createStore, type Services } from '../src/app/store'
import { defaultSettings, type Settings } from '../src/app/settings'
import type { Side } from '../src/core/types'
import type { FromWorker, ToWorker } from '../src/worker/protocol'

/** Events as `[kind, a, b]`, with line and values left at 0. */
export function events(...list: [number, number, number][]): Int32Array {
  return new Int32Array(list.flatMap(([kind, a, b]) => [kind, 0, a, b, 0, 0]))
}

export interface FakeWorker {
  sent: ToWorker[]
  closed: boolean
  reply: (message: FromWorker) => void
  crash: (reason: string) => void
}

/** The app with workers that only do what a test tells them to. */
export function setUp(settings: Partial<Settings> = {}, offline = false) {
  const services: Services = { controller: null }
  const store = createStore({ ...defaultSettings, ...settings }, services)
  const workers: Record<Side, FakeWorker[]> = { rust: [], python: [] }
  const connect: Connect = (side, reply, crash) => {
    const worker: FakeWorker = { sent: [], closed: false, reply, crash }
    workers[side].push(worker)
    return { send: (message) => worker.sent.push(message), close: () => void (worker.closed = true) }
  }
  const controller = createController(
    store,
    connect,
    'base/',
    () => offline,
    () => false,
  )
  services.controller = controller

  const worker = (side: Side): FakeWorker => workers[side].at(-1)!
  const last = (side: Side): ToWorker => worker(side).sent.at(-1)!
  function job(side: Side): number {
    const message = last(side)
    return 'id' in message ? message.id : 0
  }
  const ready = (side: Side): void => worker(side).reply({ type: 'ready', runtime: `${side} runtime` })
  function prepared(side: Side, id = job(side), trace = false): void {
    worker(side).reply({
      type: 'prepared',
      id,
      columns: new Uint32Array([1, 1, 2, 2]),
      // A comparison, two writes and a scratch write.
      trace: trace
        ? { values: new Uint32Array([2, 1]), events: events([0, 0, 1], [1, 0, 1], [1, 1, 2], [2, 1, 0]) }
        : null,
    })
  }
  function done(side: Side, elapsed = 10, id = job(side)): void {
    worker(side).reply({ type: 'done', id, comparisons: 5, writes: 6, elapsed, runs: 1, sorted: true })
  }
  const lanes = () => store.getState().race.lanes

  return { services, store, controller, workers, worker, last, job, ready, prepared, done, lanes }
}

/** A canvas context that only keeps the pixels of the picture view, whose own canvas jsdom cannot draw on. */
export function fakeMosaic() {
  const shown = { pixels: [] as number[] }
  const context = {
    createImageData: (width: number, height: number) => ({ data: new Uint8ClampedArray(width * height * 4) }),
    putImageData: (image: ImageData) => void (shown.pixels = Array.from(new Uint32Array(image.data.buffer))),
  }
  const spy = vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(context as never)
  return { shown, spy }
}
