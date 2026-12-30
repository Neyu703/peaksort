import type { Config } from '../core/types'
import { createHost, type Host } from './host'
import type { FromWorker, ToWorker } from './protocol'

/** One prepared input. Both languages offer exactly this. */
export interface Job {
  values: () => Uint32Array
  columns: () => Uint32Array
  /** `[comparisons, writes, elapsed, runs, sorted]` */
  run: (host: Host, budget: number) => ArrayLike<number>
  trace: () => Int32Array
  free: () => void
}

export interface Engine {
  runtime: string
  prepare: (config: Config) => Job
}

export type Post = (message: FromWorker, transfer?: ArrayBufferLike[]) => void

function describe(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}

/** Loads an engine on `init` and then serves it. Messages are handled strictly in order. */
export function createHandler(
  load: (base: string) => Promise<Engine>,
  post: Post,
  now: () => number,
): (message: ToWorker) => Promise<void> {
  let loading: Promise<Engine | null> = Promise.resolve(null)
  let job: { id: number; job: Job } | null = null
  let queue: Promise<void> = Promise.resolve()

  function prepare(engine: Engine, message: Extract<ToWorker, { type: 'prepare' }>): void {
    job?.job.free()
    job = null
    const next = engine.prepare(message.config)
    job = { id: message.id, job: next }
    const trace = message.trace ? { values: next.values(), events: next.trace() } : null
    const columns = next.columns()
    const transfer = [columns.buffer, ...(trace ? [trace.values.buffer, trace.events.buffer] : [])]
    post({ type: 'prepared', id: message.id, columns, trace }, transfer)
  }

  function go(message: Extract<ToWorker, { type: 'go' }>): void {
    if (job?.id !== message.id) throw new Error('nothing is prepared for this run')
    const host = createHost(message.live, now, (progress) => {
      post({ type: 'frame', id: message.id, ...progress }, [progress.columns.buffer])
    })
    const [comparisons = -1, writes = -1, elapsed = 0, runs = 1, sorted = 0] = Array.from(
      job.job.run(host, message.budget),
    )
    post({
      type: 'done',
      id: message.id,
      comparisons: comparisons < 0 ? null : comparisons,
      writes: writes < 0 ? null : writes,
      elapsed,
      runs,
      sorted: sorted === 1,
    })
  }

  async function handle(message: ToWorker): Promise<void> {
    if (message.type === 'init') {
      loading = load(message.base)
      try {
        const engine = await loading
        if (engine) post({ type: 'ready', runtime: engine.runtime })
      } catch (error) {
        loading = Promise.resolve(null)
        post({ type: 'failed', id: null, message: describe(error) })
      }
      return
    }
    try {
      const engine = await loading
      if (!engine) throw new Error('the engine is not loaded')
      if (message.type === 'prepare') prepare(engine, message)
      else go(message)
    } catch (error) {
      post({ type: 'failed', id: message.id, message: describe(error) })
    }
  }

  return (message) => {
    queue = queue.then(() => handle(message))
    return queue
  }
}
