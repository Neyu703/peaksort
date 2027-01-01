import { commands } from '../app/commands'
import { TIMELINE } from '../app/controller'
import { totalSteps } from '../app/race'
import { useAppDispatch, useAppSelector } from '../app/store'
import { formatCount } from '../core/format'

/** Winds the run on screen back and forth: step by step, or along the playback of a measured run. */
export function Timeline() {
  const dispatch = useAppDispatch()
  const total = useAppSelector((state) => totalSteps(state.race))
  const position = useAppSelector((state) => state.race.position)
  const scrub = useAppSelector((state) => state.race.scrub)

  const max = total || TIMELINE
  const value = total ? position : Math.round((scrub ?? 0) * TIMELINE)
  const ready = total > 0 || scrub !== null
  let text = 'No run to wind through yet'
  if (total) text = `Step ${formatCount(position)} of ${formatCount(total)}`
  else if (scrub !== null) text = `${Math.round(scrub * 100)} % of the replay`

  return (
    <div className="timeline">
      <label htmlFor="timeline">Timeline</label>
      <output htmlFor="timeline">{text}</output>
      <input
        id="timeline"
        type="range"
        min={0}
        max={max}
        step={1}
        value={value}
        disabled={!ready}
        aria-valuetext={text}
        onChange={(event) => dispatch(commands.seek(Number(event.target.value)))}
      />
    </div>
  )
}
