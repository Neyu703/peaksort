import { useAppSelector } from '../app/store'
import type { Lane } from '../app/race'
import { info, MODES, TOUR } from '../core/catalogue'
import { describeScale } from '../app/schedule'
import { factor, formatCount, formatFactor, formatTime } from '../core/format'
import type { Algorithm, Mode } from '../core/types'

interface Words {
  headline: string
  detail: string
}

/** Who was faster, once both times are known. */
function compare(rust: Lane, python: Lane, algorithm: Algorithm, mode: Mode, opponent: Algorithm): Words | null {
  if (rust.elapsed === null || python.elapsed === null) return null
  if (algorithm === 'stalin') {
    return {
      headline: 'No winner',
      detail: 'Stalin sort only deletes what is out of line, so there is nothing to compare.',
    }
  }
  const times = factor({ elapsed: rust.elapsed, runs: rust.runs }, { elapsed: python.elapsed, runs: python.runs })
  const same = rust.comparisons === python.comparisons && rust.writes === python.writes
  const work =
    algorithm === 'own'
      ? `Your Python sort against Rust’s ${info(opponent).label}: not the same work.`
      : rust.comparisons === null
        ? 'The built-in sorts cannot be counted.'
        : same
          ? 'Both did exactly the same work.'
          : 'Warning: the work differs.'
  if (times === null) {
    const advice = mode === 'race' && rust.runs === 1 ? 'Use Measure or more values.' : work
    return { headline: 'Rust was too quick to time', detail: `Python took ${formatTime(python.elapsed)}. ${advice}` }
  }
  return {
    headline: times >= 1 ? `Rust was ${formatFactor(times)} faster` : `Python was ${formatFactor(1 / times)} faster`,
    detail: work,
  }
}

/** How often each side sorted in the same time. */
function tally(rust: Lane, python: Lane): Words {
  const time = python.elapsed! * python.runs
  const headline = `Rust ${formatCount(rust.runs)} sorts, Python ${formatCount(python.runs)}`
  const times = factor({ elapsed: rust.elapsed!, runs: rust.runs }, { elapsed: python.elapsed!, runs: python.runs })
  let detail = 'Too quick to compare: use more values or more sorts.'
  if (times !== null) {
    detail = `${formatFactor(rust.runs / python.runs)} as often in the same ${formatTime(time)} of sorting.`
    // One short sort is at the mercy of whatever else the device is doing.
    if (python.runs === 1) detail += ' One sort can be off by twice: 10 or 100 are steadier.'
  }
  return { headline, detail }
}

/** The result line between the lanes and the controls, also read out by screen readers. */
export function Verdict() {
  const { rust, python } = useAppSelector((state) => state.race.lanes)
  const mode = useAppSelector((state) => state.settings.mode)
  const position = useAppSelector((state) => state.race.position)
  const show = useAppSelector((state) => state.race.show)
  const tour = useAppSelector((state) => state.race.tour)
  const algorithm = useAppSelector((state) => state.settings.algorithm)
  const opponent = useAppSelector((state) => state.settings.opponent)

  const steps = Math.max(rust.steps, python.steps)
  let words: Words | null = null

  if (tour !== null) {
    words = {
      headline: `${tour + 1} of ${TOUR.length} · ${info(algorithm).label}`,
      detail: steps ? (compare(rust, python, algorithm, mode, opponent)?.headline ?? 'Measuring…') : 'Recording…',
    }
  } else if (show) {
    words = { headline: describeScale(show.scale), detail: 'Both were measured first; this is the playback.' }
  } else if (mode === 'step') {
    if (steps > 0 && position >= steps) {
      words = compare(rust, python, algorithm, mode, opponent) ?? {
        headline: 'Both sorted',
        detail: 'Measuring the time…',
      }
    }
  } else if (rust.status === 'done' && python.status === 'done') {
    words = mode === 'labs' ? tally(rust, python) : compare(rust, python, algorithm, mode, opponent)
  }

  return (
    <div className="verdict" role="status">
      {words && <p className="verdict__headline">{words.headline}</p>}
      <p className="verdict__detail">{words?.detail ?? MODES.find((entry) => entry.id === mode)!.note}</p>
    </div>
  )
}
