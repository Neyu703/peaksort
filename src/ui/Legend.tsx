import { useAppSelector } from '../app/store'

/** Names the marks. Each has its own shape, not only its own brightness. */
export function Legend() {
  const view = useAppSelector((state) => state.settings.view)
  const mode = useAppSelector((state) => state.settings.mode)
  const bars = view === 'bars'
  const entries =
    mode !== 'step'
      ? [['trail', 'Glow: changed just now']]
      : bars
        ? [
            ['compare', 'Compared'],
            ['swap', 'Swapped'],
            ['write', 'Written'],
            ['select', 'Pointer'],
            ['pivot', 'Pivot'],
            ['range', 'Dimmed: outside'],
            ['sorted', 'In place'],
          ]
        : [
            ['swap', 'White: touched'],
            ['pivot', 'Ringed: pivot or pointer'],
            ['range', 'Dimmed: outside'],
          ]
  return (
    <ul className="legend" aria-label="Legend">
      {entries.map(([kind, label]) => (
        <li key={kind}>
          <i className={`legend__${kind}`} aria-hidden="true" />
          {label}
        </li>
      ))}
    </ul>
  )
}
