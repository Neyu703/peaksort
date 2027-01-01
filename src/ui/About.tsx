import { useAppSelector } from '../app/store'
import { formatCount } from '../core/format'
import { SIDES } from '../core/types'

const NAMES = { rust: 'Rust', python: 'Python' }

/** What the numbers above the lanes are made of: which runtime, and over how many runs. */
export function About() {
  const lanes = useAppSelector((state) => state.race.lanes)
  return (
    <ul className="about" aria-label="About this run">
      {SIDES.map((side) => {
        const { runtime, elapsed, runs } = lanes[side]
        return (
          <li key={side}>
            <strong>{NAMES[side]}:</strong> {runtime || 'WebAssembly'}
            {elapsed !== null && runs > 1 && `, average of ${formatCount(runs)} runs`}
          </li>
        )
      })}
    </ul>
  )
}
