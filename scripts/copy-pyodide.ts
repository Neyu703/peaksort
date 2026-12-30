// Ships the Pyodide core and standard library with the site, taken from the pinned npm package.
import { cpSync, mkdirSync, rmSync } from 'node:fs'
import { createRequire } from 'node:module'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const source = dirname(createRequire(import.meta.url).resolve('pyodide/package.json'))
const target = join(dirname(fileURLToPath(import.meta.url)), '..', 'public', 'pyodide')

rmSync(target, { recursive: true, force: true })
mkdirSync(target, { recursive: true })
for (const file of ['pyodide.asm.mjs', 'pyodide.asm.wasm', 'python_stdlib.zip', 'pyodide-lock.json']) {
  cpSync(join(source, file), join(target, file))
}
