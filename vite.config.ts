import { createHash } from 'node:crypto'
import { readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join, relative, sep } from 'node:path'
import react from '@vitejs/plugin-react'
import type { Plugin } from 'vite'
import pyodide from 'pyodide/package.json' with { type: 'json' }
import { defineConfig } from 'vitest/config'

const PYTHON_CACHE = `peaksort-python-${pyodide.version}`

function files(folder: string): string[] {
  return readdirSync(folder, { withFileTypes: true }).flatMap((entry) =>
    entry.isDirectory() ? files(join(folder, entry.name)) : [join(folder, entry.name)],
  )
}

/** Writes `sw.js` with the list of everything the build produced. */
function serviceWorker(): Plugin {
  return {
    name: 'service-worker',
    apply: 'build',
    closeBundle() {
      const dist = 'dist'
      const template = readFileSync('src/sw.js', 'utf8')
      const built = files(dist)
        .map((file) => relative(dist, file).split(sep).join('/'))
        // The start-up picture is only for iOS, which stores it itself, and the link preview only for crawlers.
        .filter((file) => file !== 'sw.js' && file !== 'preview.png' && !file.startsWith('splash-'))
        .sort()
      const hash = createHash('sha256').update(template)
      for (const file of built) hash.update(file).update(readFileSync(join(dist, file)))
      const isPython = (file: string) => file.startsWith('pyodide/')
      const listed = built.filter((file) => !isPython(file)).map((file) => (file === 'index.html' ? './' : file))
      writeFileSync(
        join(dist, 'sw.js'),
        template
          .replace('__BUILD__', hash.digest('hex').slice(0, 16))
          .replace('__FILES__', JSON.stringify(listed))
          .replace('__PYTHON__', JSON.stringify(PYTHON_CACHE))
          .replace('__PYTHON_FILES__', JSON.stringify(built.filter(isPython))),
      )
    },
  }
}

export default defineConfig({
  // GitHub Pages serves the site from a subfolder.
  base: './',
  plugins: [react(), serviceWorker()],
  worker: { format: 'es' },
  build: { target: 'es2023' },
  test: {
    environment: 'jsdom',
    include: ['tests/**/*.test.{ts,tsx}'],
    coverage: {
      include: ['src/**/*.{ts,tsx}'],
      // Entry points only wire real workers and the DOM together; the browser test runs them.
      exclude: ['src/generated/**', 'src/main.tsx', 'src/worker/*.worker.ts', 'src/worker/rust.ts', 'src/**/*.d.ts'],
      thresholds: { 100: true },
    },
  },
})
