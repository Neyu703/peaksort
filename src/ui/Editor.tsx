import { useState } from 'react'
import { useAppDispatch, useAppSelector } from '../app/store'
import { settingsSlice } from '../app/settings'
import { OPPONENTS } from '../core/catalogue'
import { EXAMPLE_SORT, SOURCE_LIMIT } from '../core/own'
import type { Algorithm } from '../core/types'

const INDENT = '    '
const { actions } = settingsSlice

/** Where one's own Python sort is written. Nothing runs before it is confirmed. */
export function Editor() {
  const dispatch = useAppDispatch()
  const source = useAppSelector((state) => state.settings.source)
  const opponent = useAppSelector((state) => state.settings.opponent)
  const active = useAppSelector((state) => state.race.active)
  const { status, error } = useAppSelector((state) => state.race.lanes.python)
  const [draft, setDraft] = useState(source)

  function type(field: HTMLTextAreaElement, text: string): void {
    field.setRangeText(text, field.selectionStart, field.selectionEnd, 'end')
    setDraft(field.value)
  }

  function press(event: React.KeyboardEvent<HTMLTextAreaElement>): void {
    const field = event.currentTarget
    if (event.key === 'Escape') field.blur()
    else if (event.key === 'Enter') {
      // The new line starts where this one does, one deeper after a colon.
      const line = field.value.slice(0, field.selectionStart).split('\n').at(-1)!
      event.preventDefault()
      type(field, `\n${/^ */.exec(line)![0]}${line.trimEnd().endsWith(':') ? INDENT : ''}`)
    } else if (event.key === 'Tab' && !event.shiftKey) {
      event.preventDefault()
      type(field, INDENT)
    }
  }

  return (
    <div className="editor">
      <div className="field">
        <label htmlFor="opponent">Rust runs</label>
        <select
          id="opponent"
          value={opponent}
          disabled={active}
          onChange={(event) => dispatch(actions.opponentChosen(event.target.value as Algorithm))}
        >
          {OPPONENTS.map((entry) => (
            <option key={entry.id} value={entry.id}>
              {entry.label}
            </option>
          ))}
        </select>
      </div>

      <div className="field">
        <label htmlFor="source">Your Python sort</label>
        <textarea
          id="source"
          rows={10}
          maxLength={SOURCE_LIMIT}
          spellCheck={false}
          autoCapitalize="off"
          autoCorrect="off"
          autoComplete="off"
          aria-describedby="source-help"
          aria-invalid={status === 'failed'}
          value={draft}
          disabled={active}
          onChange={(event) => setDraft(event.target.value)}
          onKeyDown={press}
        />
      </div>

      <div className="editor__row">
        <button
          type="button"
          className="button"
          disabled={active || draft === source}
          onClick={() => dispatch(actions.sourceChosen(draft))}
        >
          Use this code
        </button>
        <button
          type="button"
          className="button"
          disabled={active || (draft === EXAMPLE_SORT && source === EXAMPLE_SORT)}
          onClick={() => {
            setDraft(EXAMPLE_SORT)
            dispatch(actions.sourceChosen(EXAMPLE_SORT))
          }}
        >
          Back to the example
        </button>
      </div>

      {status === 'failed' && (
        <p className="editor__error" role="alert">
          {error}
        </p>
      )}

      <p id="source-help" className="controls__note">
        <code>len(a)</code>, <code>a[i]</code>, <code>a[i] = x</code>, <code>a.less(i, j)</code> and{' '}
        <code>a.swap(i, j)</code>. Writes and swaps are counted, comparisons only through <code>a.less</code>. Each call
        costs a little more than in the built-in algorithms. Tab indents, Esc leaves the box.
      </p>
    </div>
  )
}
