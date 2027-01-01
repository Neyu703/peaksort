import type { Algorithm, Distribution, Mode } from './types'

export interface AlgorithmInfo {
  id: Algorithm
  label: string
  group: 'Simple' | 'Fast' | 'No comparisons' | 'Extra'
  /** One line on how it works. */
  note: string
  maxLength: number
}

const QUADRATIC = 10_000
const ANY = 1_000_000

export const ALGORITHMS: readonly AlgorithmInfo[] = [
  {
    id: 'bubble',
    label: 'Bubble sort',
    group: 'Simple',
    maxLength: QUADRATIC,
    note: 'Swaps neighbours until the largest values have floated to the end. O(n²).',
  },
  {
    id: 'cocktail',
    label: 'Cocktail shaker sort',
    group: 'Simple',
    maxLength: QUADRATIC,
    note: 'Bubble sort that runs in both directions. O(n²).',
  },
  {
    id: 'insertion',
    label: 'Insertion sort',
    group: 'Simple',
    maxLength: QUADRATIC,
    note: 'Slides each value back into the sorted part. Quick on nearly sorted data, else O(n²).',
  },
  {
    id: 'selection',
    label: 'Selection sort',
    group: 'Simple',
    maxLength: QUADRATIC,
    note: 'Picks the smallest remaining value. Many comparisons, few writes. O(n²).',
  },
  {
    id: 'gnome',
    label: 'Gnome sort',
    group: 'Simple',
    maxLength: QUADRATIC,
    note: 'Walks forwards and steps back after every swap. O(n²).',
  },
  {
    id: 'binary',
    label: 'Binary insertion sort',
    group: 'Simple',
    maxLength: QUADRATIC,
    note: 'Insertion sort that finds the place by halving. Few comparisons, still many writes. O(n²).',
  },
  {
    id: 'odd-even',
    label: 'Odd-even sort',
    group: 'Simple',
    maxLength: QUADRATIC,
    note: 'Compares every other pair, then the pairs in between. O(n²).',
  },
  {
    id: 'cycle',
    label: 'Cycle sort',
    group: 'Simple',
    maxLength: QUADRATIC,
    note: 'Writes each value straight to its place, as few writes as possible. O(n²).',
  },
  {
    id: 'pancake',
    label: 'Pancake sort',
    group: 'Simple',
    maxLength: QUADRATIC,
    note: 'Only flips the front of the array, like a stack of pancakes. O(n²).',
  },
  {
    id: 'quick',
    label: 'Quicksort',
    group: 'Fast',
    maxLength: ANY,
    note: 'Splits around a pivot: smaller, equal, larger. O(n log n) on average.',
  },
  {
    id: 'merge',
    label: 'Merge sort',
    group: 'Fast',
    maxLength: ANY,
    note: 'Sorts both halves, then merges them through a buffer. O(n log n).',
  },
  {
    id: 'heap',
    label: 'Heapsort',
    group: 'Fast',
    maxLength: ANY,
    note: 'Builds a heap and takes the largest value off it. O(n log n).',
  },
  { id: 'shell', label: 'Shellsort', group: 'Fast', maxLength: ANY, note: 'Insertion sort with shrinking gaps.' },
  { id: 'comb', label: 'Comb sort', group: 'Fast', maxLength: ANY, note: 'Bubble sort with shrinking gaps.' },
  {
    id: 'merge-up',
    label: 'Merge sort (bottom-up)',
    group: 'Fast',
    maxLength: ANY,
    note: 'Merges pairs, then fours, then eights, without recursion. O(n log n).',
  },
  {
    id: 'dual-pivot',
    label: 'Dual-pivot quicksort',
    group: 'Fast',
    maxLength: ANY,
    note: 'Splits into three parts around two pivots. O(n log n) on average.',
  },
  {
    id: 'intro',
    label: 'Introsort',
    group: 'Fast',
    maxLength: ANY,
    note: 'Quicksort that turns to heapsort when it goes too deep, and to insertion for small parts.',
  },
  {
    id: 'tim',
    label: 'Timsort (no galloping)',
    group: 'Fast',
    maxLength: ANY,
    note: 'Finds runs that are already in order and merges them. The idea behind Python’s sort.',
  },
  {
    id: 'bitonic',
    label: 'Bitonic sort',
    group: 'Fast',
    maxLength: 200_000,
    note: 'A fixed network of comparisons, made for parallel machines. O(n log² n).',
  },
  {
    id: 'counting',
    label: 'Counting sort',
    group: 'No comparisons',
    maxLength: ANY,
    note: 'Counts every value and writes them back in order. O(n + k).',
  },
  {
    id: 'radix',
    label: 'Radix sort (LSD)',
    group: 'No comparisons',
    maxLength: ANY,
    note: 'Sorts byte by byte, lowest first.',
  },
  {
    id: 'radix-msd',
    label: 'Radix sort (MSD)',
    group: 'No comparisons',
    maxLength: ANY,
    note: 'Sorts by the highest byte first, then within each group.',
  },
  {
    id: 'bucket',
    label: 'Bucket sort',
    group: 'No comparisons',
    maxLength: ANY,
    note: 'Drops values into ranges and sorts each one by insertion.',
  },
  {
    id: 'bogo',
    label: 'Bogosort',
    group: 'Extra',
    maxLength: 8,
    note: 'Shuffles until it happens to be sorted. A joke.',
  },
  {
    id: 'stooge',
    label: 'Stooge sort',
    group: 'Extra',
    maxLength: 256,
    note: 'Sorts two thirds, the other two thirds, and the first again. O(n^2.7).',
  },
  {
    id: 'stalin',
    label: 'Stalin sort (joke)',
    group: 'Extra',
    maxLength: ANY,
    note: 'Removes whatever is out of line instead of sorting it. A joke, not a sort.',
  },
  {
    id: 'own',
    label: 'Your own (Python)',
    group: 'Extra',
    maxLength: QUADRATIC,
    note: 'Write the Python sort yourself. Rust runs the opponent you choose on the same data.',
  },
  {
    id: 'builtin',
    label: 'Built-in sort',
    group: 'Extra',
    maxLength: ANY,
    note: 'sort_unstable in Rust against list.sort in Python, which is C. Nothing can be counted.',
  },
]

export const DISTRIBUTIONS: readonly { id: Distribution; label: string }[] = [
  { id: 'random', label: 'Random' },
  { id: 'nearly', label: 'Nearly sorted' },
  { id: 'reversed', label: 'Reversed' },
  { id: 'few', label: 'Few distinct values' },
]

export const MODES: readonly { id: Mode; label: string; note: string }[] = [
  { id: 'race', label: 'Race', note: 'Both are timed at full speed, then played back side by side.' },
  { id: 'measure', label: 'Measure', note: 'No animation: repeats for half a second and averages.' },
  { id: 'step', label: 'Step', note: 'Same number of steps per second on both sides.' },
  { id: 'labs', label: 'Labs', note: 'Python sorts 1, 10 or 100 times, Rust as often as it can in that time.' },
]

const LENGTHS = [
  8, 16, 32, 64, 128, 256, 500, 1024, 2000, 5000, 10_000, 20_000, 50_000, 100_000, 200_000, 500_000, 1_000_000,
]

export const TRACE_LIMIT = 1024

export function info(algorithm: Algorithm): AlgorithmInfo {
  const found = ALGORITHMS.find((entry) => entry.id === algorithm)
  if (!found) throw new Error(`unknown algorithm: ${algorithm}`)
  return found
}

/** Step mode records every operation, and the built-in sorts cannot be watched. */
export function supports(algorithm: Algorithm, mode: Mode): boolean {
  return mode !== 'step' || algorithm !== 'builtin'
}

/** A hundred sorts in Python have to stay bearable on a phone. */
function labsLimit(algorithm: Algorithm): number {
  return info(algorithm).maxLength <= QUADRATIC ? TRACE_LIMIT : 10_000
}

export function lengthsFor(algorithm: Algorithm, mode: Mode): number[] {
  const wanted = mode === 'step' ? TRACE_LIMIT : mode === 'labs' ? labsLimit(algorithm) : ANY
  const limit = Math.min(info(algorithm).maxLength, wanted)
  return LENGTHS.filter((length) => length <= limit && (algorithm === 'bogo' || length >= 16))
}

/** The offered length closest to the wanted one. */
export function fitLength(length: number, algorithm: Algorithm, mode: Mode): number {
  return lengthsFor(algorithm, mode).reduce((best, candidate) =>
    Math.abs(candidate - length) < Math.abs(best - length) ? candidate : best,
  )
}

/** The algorithms of the show, in the order they are listed: the built-in sort cannot be watched. */
export const TOUR: readonly Algorithm[] = ALGORITHMS.filter(
  (entry) => entry.id !== 'builtin' && entry.id !== 'own',
).map((entry) => entry.id)

/** What Rust can run against a sort of one's own: anything that finishes on 10,000 values. */
export const OPPONENTS: readonly AlgorithmInfo[] = ALGORITHMS.filter(
  (entry) => !['own', 'builtin', 'bogo', 'stooge', 'stalin'].includes(entry.id),
)

/** Quadratic algorithms show half as many values, or their recording alone would take seconds. */
export function tourLength(algorithm: Algorithm): number {
  const limit = info(algorithm).maxLength
  return fitLength(limit <= QUADRATIC ? 512 : TRACE_LIMIT, algorithm, 'step')
}
