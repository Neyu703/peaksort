import { useAppSelector } from '../app/store'
import type { View } from '../core/types'

/** What each view draws for each mark: shapes differ, so that nothing depends on colour alone. */
const LEGENDS: Record<View, [string, string][]> = {
  bars: [
    ['compare', 'Square above: compared'],
    ['swap', 'White bar: swapped'],
    ['write', 'Cap: written'],
    ['select', 'Triangle below: pointer'],
    ['pivot', 'Dashed line: pivot'],
    ['range', 'Dimmed: outside'],
    ['sorted', 'Underlined: in place'],
  ],
  dots: [
    ['compare', 'Ring: compared'],
    ['swap', 'Disc: swapped'],
    ['write', 'Square: written'],
    ['pivot', 'Bullseye: pivot or pointer'],
    ['range', 'Dimmed: outside'],
  ],
  wheel: [
    ['compare', 'Tick outside: compared'],
    ['swap', 'White slice: swapped'],
    ['write', 'Tick in the middle: written'],
    ['pivot', 'Band: pivot or pointer'],
    ['range', 'Dimmed: outside'],
  ],
  picture: [
    ['compare', 'White dot: compared'],
    ['swap', 'White patch: swapped or pivot'],
    ['write', 'Black patch: written'],
  ],
}

/** Names the marks. Each has its own shape, not only its own brightness. */
export function Legend() {
  const view = useAppSelector((state) => state.settings.view)
  const mode = useAppSelector((state) => state.settings.mode)
  const entries = mode !== 'step' ? [['trail', 'Glow: changed just now']] : LEGENDS[view]
  return (
    <ul className={`legend legend--${view}`} aria-label="Legend">
      {entries.map(([kind, label]) => (
        <li key={kind}>
          <i className={`legend__${kind}`} aria-hidden="true" />
          {label}
        </li>
      ))}
    </ul>
  )
}
