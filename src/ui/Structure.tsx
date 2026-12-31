/** What the code view cannot show: the recursion of merge and quicksort, and the tree of heapsort. */
import { COLUMN, type Frame } from '../app/frames'
import { useAppSelector } from '../app/store'
import type { Side } from '../core/types'
import { useFrame } from './useFrame'

/** Deeper levels and nodes are too small to read. */
const LEVELS = 6
const NODES = 31
const WIDTH = 320
const HEIGHT = 96

function Brackets({ frame, halves }: { frame: Frame; halves: boolean }) {
  const { length, ranges, marks } = frame
  const x = (position: number): number => (position / length) * WIDTH
  const row = HEIGHT / LEVELS
  // Merge sort reports a part after its halves, so its depth follows from the size instead.
  const placed = ranges
    .map((range) => ({
      ...range,
      depth: halves ? Math.round(Math.log2(length / (range.end - range.start))) : range.depth,
    }))
    .filter((range) => range.depth < LEVELS)
  const current = ranges.at(-1)
  return (
    <>
      {placed.map(({ start, end, depth }, index) => {
        const now = marks.range !== null && start === current!.start && end === current!.end
        return (
          <path
            key={index}
            className={now ? 'structure__current' : 'structure__past'}
            d={`M${x(start) + 1} ${depth * row + row - 3}v-${row - 7}H${x(end) - 1}v${row - 7}`}
          />
        )
      })}
      {marks.pivot !== null && <path className="structure__pivot" d={`M${x(marks.pivot + 0.5)} 0V${HEIGHT}`} />}
    </>
  )
}

function Tree({ frame }: { frame: Frame }) {
  const { marks, length } = frame
  const end = marks.range?.[1] ?? 0
  const count = Math.min(NODES, length)
  const touched = [marks.compare, marks.swap].flatMap((pair) => pair ?? [])
  const place = (node: number): { x: number; y: number } => {
    const depth = Math.floor(Math.log2(node + 1))
    const across = 2 ** depth
    return { x: ((node - across + 1.5) / across) * WIDTH, y: 10 + depth * ((HEIGHT - 20) / 4) }
  }
  return (
    <>
      {Array.from({ length: count }, (_, node) => {
        const { x, y } = place(node)
        const up = node ? place((node - 1) >> 1) : null
        const outside = node >= end
        const height = frame.columns[node * COLUMN + 2]! / length
        return (
          <g key={node} className={outside ? 'structure__out' : undefined}>
            {up && <path className="structure__past" d={`M${up.x} ${up.y}L${x} ${y}`} />}
            <circle
              className={touched.includes(node) ? 'structure__current' : 'structure__node'}
              cx={x}
              cy={y}
              r={2 + height * 5}
            />
          </g>
        )
      })}
    </>
  )
}

export function Structure({ side }: { side: Side }) {
  const algorithm = useAppSelector((state) => state.settings.algorithm)
  const frame = useFrame(side)
  if (algorithm !== 'merge' && algorithm !== 'quick' && algorithm !== 'heap') return null
  const heap = algorithm === 'heap'
  return (
    <svg
      className="structure"
      viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
      preserveAspectRatio={heap ? 'xMidYMid meet' : 'none'}
      role="img"
      aria-label={heap ? 'The top of the heap as a tree' : 'Recursion levels, the current part highlighted'}
    >
      {frame.length > 0 && (heap ? <Tree frame={frame} /> : <Brackets frame={frame} halves={algorithm === 'merge'} />)}
    </svg>
  )
}
