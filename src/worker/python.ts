import type { Config } from '../core/types'
import type { Engine, Job } from './handler'
import { toUint32, type Buffer, type Host } from './host'

export interface Proxy {
  toJs: () => unknown
  destroy: () => void
}

interface PyJob {
  values: () => Proxy
  columns: () => Proxy
  run: (host: Host, budget: number, tick: number, rounds: number) => Proxy
  trace: () => Proxy
  destroy: () => void
}

/** The part of Pyodide that is used here. */
export interface Interpreter {
  FS: {
    mkdirTree: (path: string) => void
    writeFile: (path: string, data: string) => void
  }
  runPython: (code: string) => unknown
}

type Prepare = (
  algorithm: string,
  length: number,
  distribution: string,
  seed: number,
  descending: boolean,
  source: string,
) => PyJob

function take<T>(proxy: Proxy, read: (value: unknown) => T): T {
  try {
    return read(proxy.toJs())
  } finally {
    proxy.destroy()
  }
}

function ints(value: unknown): Int32Array {
  if (!(value instanceof Int32Array)) throw new TypeError('expected signed 32-bit values')
  return value
}

function numbers(value: unknown): number[] {
  if (!Array.isArray(value) || !value.every((item) => typeof item === 'number')) throw new TypeError('expected numbers')
  return value
}

function uints(value: unknown): Uint32Array {
  return toUint32({ toJs: () => value } satisfies Buffer)
}

function wrap(job: PyJob): Job {
  return {
    values: () => take(job.values(), uints),
    columns: () => take(job.columns(), uints),
    run: (host, budget, tick, rounds) => take(job.run(host, budget, tick, rounds), numbers),
    trace: () => take(job.trace(), ints),
    free: () => job.destroy(),
  }
}

/** Copies the package into the interpreter's file system and imports it. */
export function mountPython(python: Interpreter, sources: Record<string, string>): Engine {
  const root = '/home/pyodide/peaksort'
  python.FS.mkdirTree(root)
  for (const [path, source] of Object.entries(sources)) {
    python.FS.writeFile(`${root}/${path.slice(path.lastIndexOf('/') + 1)}`, source)
  }
  const version = String(python.runPython('import platform; platform.python_version()'))
  const prepare = python.runPython('from peaksort.engine import prepare; prepare') as Prepare
  return {
    runtime: `CPython ${version} in WebAssembly, slower than native`,
    prepare: ({ algorithm, length, distribution, seed, descending, source }: Config) =>
      wrap(prepare(algorithm, length, distribution, seed, descending, source ?? '')),
  }
}
