import { useState } from 'react'
import { commands } from '../app/commands'
import { totalSteps } from '../app/race'
import { ROUNDS, type Rounds } from '../app/labs'
import type { Pace } from '../app/schedule'
import { MAX_SEED, settingsSlice, SPEEDS } from '../app/settings'
import { useAppDispatch, useAppSelector } from '../app/store'
import { ALGORITHMS, DISTRIBUTIONS, info, lengthsFor, MODES, supports } from '../core/catalogue'
import { formatCount, formatLength } from '../core/format'
import type { Algorithm, Colouring, Distribution } from '../core/types'
import { About } from './About'
import { Editor } from './Editor'
import { Legend } from './Legend'
import { Timeline } from './Timeline'
import { Toolbar } from './Toolbar'
import { Work } from './Work'

const GROUPS = ['Fast', 'Simple', 'No comparisons', 'Extra'] as const
const { actions } = settingsSlice

function SeedField() {
  const dispatch = useAppDispatch()
  const seed = useAppSelector((state) => state.settings.seed)
  const active = useAppSelector((state) => state.race.active)
  // What is being typed; new data is only made once it is confirmed.
  const [draft, setDraft] = useState<string | null>(null)

  function commit(): void {
    if (draft) dispatch(actions.seedChosen(Number(draft)))
    setDraft(null)
  }

  return (
    <div className="field field--seed">
      <label htmlFor="seed">Seed</label>
      <div className="field__row">
        <input
          id="seed"
          type="text"
          inputMode="numeric"
          enterKeyHint="done"
          autoComplete="off"
          maxLength={String(MAX_SEED).length}
          value={draft ?? seed}
          disabled={active}
          onChange={(event) => setDraft(event.target.value.replace(/\D/g, ''))}
          onBlur={commit}
          onKeyDown={(event) => {
            if (event.key === 'Enter') commit()
            if (event.key === 'Escape') setDraft(null)
          }}
        />
        <button
          type="button"
          className="button"
          disabled={active}
          onClick={() => dispatch(actions.seedChosen(Math.random() * MAX_SEED))}
        >
          New
        </button>
      </div>
    </div>
  )
}

export function Transport() {
  const dispatch = useAppDispatch()
  const mode = useAppSelector((state) => state.settings.mode)
  const speed = useAppSelector((state) => state.settings.speed)
  const active = useAppSelector((state) => state.race.active)
  const playing = useAppSelector((state) => state.race.playing)
  const position = useAppSelector((state) => state.race.position)
  const total = useAppSelector((state) => totalSteps(state.race))
  const { rust, python } = useAppSelector((state) => state.race.lanes)
  const rounds = useAppSelector((state) => state.settings.rounds)
  const show = useAppSelector((state) => state.race.show)
  const watchable = useAppSelector((state) => state.race.watchable)
  const tour = useAppSelector((state) => state.race.tour)

  if (tour !== null) {
    return (
      <div className="transport">
        <button
          type="button"
          className="button button--primary"
          onClick={() => dispatch(playing ? commands.pause() : commands.play())}
        >
          {playing ? 'Pause' : 'Resume'}
        </button>
        <button type="button" className="button" onClick={() => dispatch(commands.skip())}>
          Next
        </button>
        <button type="button" className="button" onClick={() => dispatch(commands.endTour())}>
          End show
        </button>
      </div>
    )
  }

  if (mode === 'step') {
    const over = total > 0 && position >= total
    return (
      <div className="transport">
        <button
          type="button"
          className="button button--primary"
          disabled={!total}
          onClick={() => dispatch(playing ? commands.pause() : commands.play())}
        >
          {playing ? 'Pause' : over ? 'Play again' : 'Play'}
        </button>
        <button type="button" className="button" disabled={over || !total} onClick={() => dispatch(commands.step())}>
          Step
        </button>
        <button type="button" className="button" disabled={!position} onClick={() => dispatch(commands.restart())}>
          Restart
        </button>
        <label className="transport__speed">
          <span>Steps per second</span>
          <select value={speed} onChange={(event) => dispatch(actions.speedChosen(Number(event.target.value)))}>
            {SPEEDS.map((value) => (
              <option key={value} value={value}>
                {value ? formatCount(value) : 'All in 8 s'}
              </option>
            ))}
          </select>
        </label>
      </div>
    )
  }

  const statuses = [rust.status, python.status]
  const startable = statuses.some((status) => status === 'ready' || status === 'done')
  const ran = statuses.every((status) => status === 'done')
  return (
    <div className="transport">
      {active ? (
        <>
          {show && (
            <button
              type="button"
              className="button button--primary"
              onClick={() => dispatch(playing ? commands.pause() : commands.play())}
            >
              {playing ? 'Pause' : 'Resume'}
            </button>
          )}
          <button
            type="button"
            className={show ? 'button' : 'button button--primary'}
            onClick={() => dispatch(commands.stop())}
          >
            {show ? 'Skip' : 'Stop'}
          </button>
        </>
      ) : (
        <button
          type="button"
          className="button button--primary"
          disabled={!startable}
          onClick={() => dispatch(commands.start())}
        >
          {ran ? 'Run again' : mode === 'race' ? 'Start race' : 'Start'}
        </button>
      )}
      {watchable && !active && (
        <button type="button" className="button" onClick={() => dispatch(commands.watch())}>
          Watch again
        </button>
      )}
      {mode === 'labs' && (
        <label className="transport__speed">
          <span>Python sorts</span>
          <select
            value={rounds}
            disabled={active}
            onChange={(event) => dispatch(actions.roundsChosen(Number(event.target.value) as Rounds))}
          >
            {ROUNDS.map((value) => (
              <option key={value} value={value}>
                {value === 1 ? 'once' : `${value} times`}
              </option>
            ))}
          </select>
        </label>
      )}
    </div>
  )
}

export function Controls() {
  const dispatch = useAppDispatch()
  const { algorithm, length, distribution, mode, descending, colouring, volume, pace } = useAppSelector(
    (state) => state.settings,
  )
  const active = useAppSelector((state) => state.race.active)
  const tour = useAppSelector((state) => state.race.tour)
  const [open, setOpen] = useState(false)
  const lengths = lengthsFor(algorithm, mode)

  return (
    <div className="controls">
      <div className="field">
        <label htmlFor="algorithm">Algorithm</label>
        <select
          id="algorithm"
          value={algorithm}
          disabled={active}
          aria-describedby={open ? 'algorithm-note' : undefined}
          onChange={(event) => dispatch(actions.algorithmChosen(event.target.value as Algorithm))}
        >
          {GROUPS.map((group) => (
            <optgroup key={group} label={group}>
              {ALGORITHMS.filter((entry) => entry.group === group).map((entry) => (
                <option key={entry.id} value={entry.id}>
                  {entry.label}
                </option>
              ))}
            </optgroup>
          ))}
        </select>
      </div>

      <Timeline />

      <fieldset className="modes">
        <legend className="visually-hidden">Mode</legend>
        {MODES.map((entry) => (
          <label key={entry.id} className="modes__option">
            <input
              type="radio"
              name="mode"
              value={entry.id}
              checked={mode === entry.id}
              disabled={active || !supports(algorithm, entry.id)}
              onChange={() => dispatch(actions.modeChosen(entry.id))}
            />
            <span>{entry.label}</span>
          </label>
        ))}
      </fieldset>

      {algorithm === 'own' && <Editor />}

      <button
        type="button"
        className="button"
        aria-expanded={open}
        aria-controls="settings"
        onClick={() => setOpen(!open)}
      >
        Settings
      </button>
      {open && (
        <div id="settings" className="controls__settings">
          {mode !== 'labs' && <Toolbar />}
          <div className="fields">
            <div className="field">
              <label htmlFor="distribution">Data</label>
              <select
                id="distribution"
                value={distribution}
                disabled={active}
                onChange={(event) => dispatch(actions.distributionChosen(event.target.value as Distribution))}
              >
                {DISTRIBUTIONS.map((entry) => (
                  <option key={entry.id} value={entry.id}>
                    {entry.label}
                  </option>
                ))}
              </select>
            </div>
            <div className="field">
              <label htmlFor="length">
                Values <output htmlFor="length">{formatLength(length)}</output>
              </label>
              <input
                id="length"
                type="range"
                min={0}
                max={lengths.length - 1}
                step={1}
                value={lengths.indexOf(length)}
                disabled={active}
                aria-valuetext={`${formatLength(length)} values`}
                onChange={(event) => dispatch(actions.lengthChosen(lengths[Number(event.target.value)]!))}
              />
            </div>
            <SeedField />
            <div className="field">
              <label htmlFor="order">Order</label>
              <select
                id="order"
                value={descending ? 'down' : 'up'}
                disabled={active}
                onChange={(event) => dispatch(actions.orderChosen(event.target.value === 'down'))}
              >
                <option value="up">Ascending</option>
                <option value="down">Descending</option>
              </select>
            </div>
            {mode !== 'labs' && (
              <>
                <div className="field">
                  <label htmlFor="colouring">Colours</label>
                  <select
                    id="colouring"
                    value={colouring}
                    onChange={(event) => dispatch(actions.colouringChosen(event.target.value as Colouring))}
                  >
                    <option value="rainbow">Rainbow</option>
                    <option value="calm">One per side</option>
                  </select>
                </div>
                <div className="field field--wide">
                  <label htmlFor="volume">Volume</label>
                  <input
                    id="volume"
                    type="range"
                    min={0}
                    max={1}
                    step={0.05}
                    value={volume}
                    onChange={(event) => dispatch(actions.volumeChosen(Number(event.target.value)))}
                  />
                </div>
              </>
            )}
            {mode === 'race' && (
              <div className="field">
                <label htmlFor="pace">Replay speed</label>
                <select
                  id="pace"
                  value={pace}
                  onChange={(event) => dispatch(actions.paceChosen(event.target.value as Pace))}
                >
                  <option value="slow">Slow</option>
                  <option value="normal">Normal</option>
                  <option value="real">Real</option>
                </select>
              </div>
            )}
          </div>
          {tour === null && (
            <button type="button" className="button" disabled={active} onClick={() => dispatch(commands.tour())}>
              Play all
            </button>
          )}
          {mode !== 'step' && (
            <>
              <Work />
              {mode !== 'labs' && <Legend />}
            </>
          )}
          <p id="algorithm-note" className="controls__note">
            {info(algorithm).note}
          </p>
          <About />
        </div>
      )}
      {active && tour === null && <p className="controls__note">Stop the run to change the settings.</p>}
    </div>
  )
}
