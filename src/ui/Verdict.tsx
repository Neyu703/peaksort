import { useAppSelector } from '../app/store'
import { info, MODES, TOUR } from '../core/catalogue'
import { describeScale } from '../app/schedule'
import { factor, formatCount, formatFactor, formatTime } from '../core/format'

/** The result line between the lanes and the controls, also read out by screen readers. */
export function Verdict() {
  const { rust, python } = useAppSelector((state) => state.race.lanes)
  const mode = useAppSelector((state) => state.settings.mode)
  const position = useAppSelector((state) => state.race.position)
  const show = useAppSelector((state) => state.race.show)

  const joke = useAppSelector((state) => state.settings.algorithm === 'stalin')

  let headline = ''
  let detail = MODES.find((entry) => entry.id === mode)!.note

  const tour = useAppSelector((state) => state.race.tour)
  const algorithm = useAppSelector((state) => state.settings.algorithm)

  if (tour !== null) {
    const steps = Math.max(rust.steps, python.steps)
    headline = `${tour + 1} of ${TOUR.length} · ${info(algorithm).label}`
    detail = steps ? `${formatCount(position)} of ${formatCount(steps)} operations` : 'Recording…'
  } else if (show) {
    headline = describeScale(show.scale)
    detail = 'Both were measured first; this is the playback.'
  } else if (mode === 'step') {
    const steps = Math.max(rust.steps, python.steps)
    if (steps > 0 && position >= steps) {
      headline = 'Both sorted'
      detail = `${formatCount(steps)} identical steps in each language.`
    }
  } else if (joke && rust.status === 'done' && python.status === 'done') {
    headline = 'No winner'
    detail = 'Stalin sort only deletes what is out of line, so there is nothing to compare.'
  } else if (rust.status === 'done' && python.status === 'done' && rust.elapsed !== null && python.elapsed !== null) {
    const times = factor({ elapsed: rust.elapsed, runs: rust.runs }, { elapsed: python.elapsed, runs: python.runs })
    const same = rust.comparisons === python.comparisons && rust.writes === python.writes
    const work =
      rust.comparisons === null
        ? 'The built-in sorts cannot be counted.'
        : same
          ? 'Both did exactly the same work.'
          : 'Warning: the work differs.'
    if (times === null) {
      headline = 'Rust was too quick to time'
      detail = `Python took ${formatTime(python.elapsed)}. ${mode === 'race' && rust.runs === 1 ? 'Use Measure or more values.' : work}`
    } else {
      headline = times >= 1 ? `Rust was ${formatFactor(times)} faster` : `Python was ${formatFactor(1 / times)} faster`
      detail = work
    }
  }

  return (
    <div className="verdict">
      {/* During the show the detail counts along: reading that out would never end. */}
      <div role="status">
        {headline && <p className="verdict__headline">{headline}</p>}
        {tour === null && <p className="verdict__detail">{detail}</p>}
      </div>
      {tour !== null && <p className="verdict__detail">{detail}</p>}
    </div>
  )
}
