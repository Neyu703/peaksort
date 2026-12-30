import init, { Job as WasmJob } from '../generated/rust/peaksort.js'
import wasm from '../generated/rust/peaksort_bg.wasm?url'
import type { Engine } from './handler'

export async function loadRust(): Promise<Engine> {
  await init({ module_or_path: wasm })
  return {
    runtime: 'Compiled to WebAssembly',
    prepare: ({ algorithm, length, distribution, seed, descending }) =>
      new WasmJob(algorithm, length, distribution, seed, descending),
  }
}
