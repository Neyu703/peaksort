# Peaksort

Rust and Python sort the same data with the same algorithm, side by side in your browser.
Rust on top, Python below, each on its own copy.

**<https://neyu703.github.io/peaksort/>**

## What you can do

- **Race**: both are timed at full speed, then played back side by side on one time scale, in
  slow motion where the real run is over in a blink. The faster side shows for about four seconds
  (or eight, or its real time), after that the slower one fast-forwards.
- **Labs**: Python sorts 1, 10 or 100 times back to back, Rust as often as it can in the same
  sorting time. Every sort is a real one, and every tile shows its values being put in order.
- **Measure**: no animation. Each side repeats the sort for half a second and shows the average.
- **Your own (Python)**: pick it as the algorithm, write `def sort(a)` and run it against any
  Rust algorithm. Errors are shown with their line, and a sort that hangs is stopped after ten
  seconds.
- **Timeline**: drag it to wind a replay or the steps back and forth, even after the run is over.
- **Play all**: every algorithm, one after the other, with its name and operation count.
- **Step**: up to 1,024 values, the same number of steps per second on both sides. The time is measured beside it,
  and what both sides share (steps, comparisons, writes) is shown once.
- **Code**: the source that is running, with the active line and the values it compares; merge,
  quick and heapsort also show their recursion levels or heap tree.
- Four views (circle, bars, wheel, picture), rainbow colours by value, sound, ascending or descending.
- Pick one of 27 algorithms, up to a million values, four kinds of data and a seed.

Keyboard: <kbd>Space</kbd> starts and stops, and in step mode <kbd>.</kbd> steps and <kbd>R</kbd> restarts.

It can be added to the home screen and works offline after the first visit.

## How fair is it?

- Both sides generate the data from the same seed and count every comparison and every element
  written, including writes into helper buffers. `golden/golden.tsv` pins data, counts and complete
  step traces, and the Rust and Python tests both check against it.
- The algorithms are written out by hand and mirror each other line by line. Neither uses its
  language's sort, except in the entry that says so.
- One clock serves both (`src/worker/host.ts`). Time spent making and sending pictures is not
  counted, and both sides are interrupted after the same number of operations.
- Counting is part of the work. In Rust it is inlined away almost completely, in Python every
  counted operation is a method call. The factor is for code written like this, not a general one.
- Python here is CPython compiled to WebAssembly (Pyodide), which is slower than CPython installed
  on the same machine.
- The playback never changes the measured times. Inputs up to 1,024 values are replayed step by
  step and timed like a measurement; larger ones are replayed from pictures taken during the run,
  with the clock stopped for each.
- Every time is an average over many repeats, about half a second of them. A single short sort can
  take twice as long as the next one, depending on what the device is doing with its processor
  cores, and no warm-up changes that. In **Labs**, trust 10 or 100 sorts more than one.
- A first run also pays for the browser compiling the WebAssembly, so **Race** shows Rust somewhat
  slower than **Measure** does. Use Measure for numbers.

## Build

Needs Rust (the toolchain file picks the version), Node 22 and pnpm.

```sh
pnpm install
pnpm dev      # or: pnpm build && pnpm preview
```

## Check

```sh
(cd rust && cargo test --workspace && cargo clippy --workspace --all-targets -- -D warnings)
(cd python && uv sync && uv run mypy && uv run pyright && uv run pytest --cov)
pnpm wasm     # once on a fresh clone, the checks need the generated files
pnpm check && pnpm test
pnpm build && pnpm e2e
```

After changing an algorithm in both languages, `UPDATE_GOLDEN=1 cargo test` in `rust/` rewrites
the golden table.

## Layout

| Folder                | Contents                                         |
| --------------------- | ------------------------------------------------ |
| `rust/`               | the Rust algorithms and their Wasm bindings      |
| `python/`             | the same in Python                               |
| `src/worker/`         | one Web Worker per language and the shared clock |
| `src/app/`, `src/ui/` | React and Redux                                  |

Publishing: every push to `develop` builds, tests and deploys to GitHub Pages. In the repository
settings, Pages must use **GitHub Actions** as its source.
