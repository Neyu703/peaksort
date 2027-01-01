import { commands } from '../app/commands'
import type { Status } from '../app/race'
import { useAppDispatch, useAppSelector } from '../app/store'
import { formatCount, formatTime } from '../core/format'
import type { Side } from '../core/types'
import { CodeView } from './CodeView'
import { Stage } from './Stage'
import { Structure } from './Structure'

const NAMES: Record<Side, string> = { rust: 'Rust', python: 'Python' }

function describe(status: Status, measuring: boolean): string {
  switch (status) {
    case 'loading':
      return 'Loading'
    case 'starting':
      return 'Starting'
    case 'preparing':
      return 'Making data'
    case 'ready':
      return 'Ready'
    case 'running':
      return measuring ? 'Measuring' : 'Sorting'
    case 'done':
      return 'Sorted'
    case 'failed':
      return 'Failed'
  }
}

export function Lane({ side }: { side: Side }) {
  const dispatch = useAppDispatch()
  const lane = useAppSelector((state) => state.race.lanes[side])
  const mode = useAppSelector((state) => state.settings.mode)
  const position = useAppSelector((state) => state.race.position)
  const name = NAMES[side]
  const show = useAppSelector((state) => state.race.show)
  const code = useAppSelector((state) => state.settings.code)
  const current = useAppSelector((state) => state.settings.codeSide === side)
  const playing = useAppSelector((state) => state.race.playing)
  const stepping = mode === 'step'
  let status = describe(lane.status, !show)
  if (stepping && lane.steps > 0 && (playing || position > 0)) {
    status = position >= lane.steps ? 'Sorted' : playing ? 'Playing' : 'Paused'
  }
  const busy = lane.status === 'loading' || lane.status === 'starting' || lane.status === 'preparing'
  const unmeasured = stepping || lane.elapsed === null

  return (
    <section
      className={`lane lane--${side}${current ? ' lane--chosen' : ''}`}
      aria-labelledby={`lane-${side}`}
      aria-busy={busy}
    >
      <header className="lane__head">
        <div className="lane__title">
          <h2 id={`lane-${side}`}>{name}</h2>
          <p className="lane__runtime">
            {lane.runtime || (side === 'python' ? 'CPython in WebAssembly' : 'WebAssembly')}
          </p>
        </div>
        <p className="lane__time">
          {stepping ? (
            <>
              <span className="lane__value">{formatCount(Math.min(position, lane.steps))}</span>
              <span className="lane__unit">of {formatCount(lane.steps)} steps</span>
            </>
          ) : (
            <>
              <span className="lane__value">{unmeasured ? '–' : formatTime(lane.elapsed)}</span>
              <span className="lane__unit">
                {show?.hurried[side]
                  ? 'fast-forwarding'
                  : lane.runs > 1
                    ? `average of ${formatCount(lane.runs)} runs`
                    : 'sorting time'}
              </span>
            </>
          )}
        </p>
      </header>

      <div className="lane__body">
        <div className="lane__stage">
          <Stage side={side} label={`${name} array. ${status}.`} finished={status === 'Sorted'} />
          {busy && (
            <div className="lane__overlay">
              <p>
                {lane.status === 'preparing'
                  ? 'Making data…'
                  : lane.status === 'starting'
                    ? `Starting ${name}…`
                    : side === 'python'
                      ? 'Loading Python… about 6 MB, once'
                      : 'Loading Rust…'}
              </p>
              <span className="lane__loader" aria-hidden="true" />
            </div>
          )}
          {lane.status === 'failed' && (
            <div className="lane__overlay" role="alert">
              <p>
                {name} stopped: {lane.error}
              </p>
              <button type="button" className="button" onClick={() => dispatch(commands.retry(side))}>
                Restart {name}
              </button>
            </div>
          )}
        </div>

        {code && (
          <>
            <Structure side={side} />
            <CodeView side={side} />
          </>
        )}
      </div>

      <dl className="lane__stats">
        <div>
          <dt>Comparisons</dt>
          <dd>{formatCount(lane.comparisons)}</dd>
        </div>
        <div>
          <dt>Writes</dt>
          <dd>{formatCount(lane.writes)}</dd>
        </div>
        <div className={`lane__status lane__status--${status === 'Sorted' ? 'done' : lane.status}`}>
          <dt>Status</dt>
          <dd>{status}</dd>
        </div>
      </dl>
    </section>
  )
}
