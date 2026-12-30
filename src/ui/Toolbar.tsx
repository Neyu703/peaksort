import { commands } from '../app/commands'
import { settingsSlice } from '../app/settings'
import { useAppDispatch, useAppSelector } from '../app/store'
import { VIEWS } from '../views'

const { actions } = settingsSlice

/** What changes the looks and the sound only: usable at any time, also in the middle of a run. */
export function Toolbar() {
  const dispatch = useAppDispatch()
  const view = useAppSelector((state) => state.settings.view)
  const sound = useAppSelector((state) => state.settings.sound)

  return (
    <div className="toolbar">
      <fieldset className="segmented">
        <legend className="visually-hidden">View</legend>
        {VIEWS.map((entry) => (
          <label key={entry.id} className="segmented__option">
            <input
              type="radio"
              name="view"
              value={entry.id}
              checked={view === entry.id}
              onChange={() => dispatch(actions.viewChosen(entry.id))}
            />
            <span>{entry.label}</span>
          </label>
        ))}
      </fieldset>
      <button
        type="button"
        className="button toolbar__sound"
        aria-pressed={sound}
        aria-label="Sound"
        title="Sound"
        onClick={() => {
          dispatch(actions.soundToggled())
          dispatch(commands.unlock())
        }}
      >
        <svg width="22" height="22" viewBox="0 0 24 24" aria-hidden="true">
          <path d="M3 9h4l5-4v14l-5-4H3z" fill="currentColor" />
          <path
            d={sound ? 'M15.5 8.5a5 5 0 0 1 0 7M18 6a8.5 8.5 0 0 1 0 12' : 'M16 9l6 6M22 9l-6 6'}
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
          />
        </svg>
      </button>
    </div>
  )
}
