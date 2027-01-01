import { sharedCount, totalSteps, type Counts } from '../app/race'
import { useAppSelector } from '../app/store'
import { formatCount } from '../core/format'

function Count({ value }: { value: number | null | Counts }) {
  if (value === null || typeof value === 'number') return formatCount(value)
  return (
    <>
      <span className="work__rust">Rust {formatCount(value.rust)}</span>{' '}
      <span className="work__python">Python {formatCount(value.python)}</span>
    </>
  )
}

/** The work of a run, once for both sides: what differs between them is only the time. */
export function Work() {
  const race = useAppSelector((state) => state.race)
  const stepping = useAppSelector((state) => state.settings.mode === 'step')
  const steps = totalSteps(race)
  return (
    <dl className="work" aria-label="Work on each side">
      {stepping && (
        <div>
          <dt>Steps</dt>
          <dd>{steps ? `${formatCount(race.position)} of ${formatCount(steps)}` : '–'}</dd>
        </div>
      )}
      <div>
        <dt>Comparisons</dt>
        <dd>
          <Count value={sharedCount(race, 'comparisons', stepping)} />
        </dd>
      </div>
      <div>
        <dt>Writes</dt>
        <dd>
          <Count value={sharedCount(race, 'writes', stepping)} />
        </dd>
      </div>
    </dl>
  )
}
