import init, { Job as WasmJob } from '../generated/rust/sort_race.js'
import wasm from '../generated/rust/sort_race_bg.wasm?url'
import type { Engine } from './handler'

export async function loadRust(): Promise<Engine> {
  await init({ module_or_path: wasm })
  return {
    runtime: 'Compiled to WebAssembly',
    prepare: ({ algorithm, length, distribution, seed }) => new WasmJob(algorithm, length, distribution, seed),
  }
}
