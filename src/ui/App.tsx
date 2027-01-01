import { useEffect } from 'react'
import { commands } from '../app/commands'
import { useAppDispatch, useAppSelector } from '../app/store'
import { Controls, Transport } from './Controls'
import { Lane } from './Lane'
import { Legend } from './Legend'
import { Toolbar } from './Toolbar'
import { Verdict } from './Verdict'
import { Work } from './Work'

/** Elements that use Space, Enter or letters themselves. */
const OWN_KEYS = 'input, select, textarea, button, a'

function useShortcuts(): void {
  const dispatch = useAppDispatch()
  const mode = useAppSelector((state) => state.settings.mode)
  const active = useAppSelector((state) => state.race.active)
  const playing = useAppSelector((state) => state.race.playing)

  useEffect(() => {
    function press(event: KeyboardEvent): void {
      if (event.repeat || event.ctrlKey || event.metaKey || event.altKey) return
      if (event.target instanceof Element && event.target.matches(OWN_KEYS)) return
      const key = event.key.toLowerCase()
      if (key === ' ') {
        event.preventDefault()
        if (mode === 'step') dispatch(playing ? commands.pause() : commands.play())
        else dispatch(active ? commands.stop() : commands.start())
      } else if (mode === 'step' && key === '.') dispatch(commands.step())
      else if (mode === 'step' && key === 'r') dispatch(commands.restart())
    }
    addEventListener('keydown', press)
    return () => removeEventListener('keydown', press)
  }, [dispatch, mode, active, playing])
}

function usePlayback(): void {
  const dispatch = useAppDispatch()
  const playing = useAppSelector((state) => state.race.playing)

  useEffect(() => {
    if (!playing) return
    let before = performance.now()
    let request = requestAnimationFrame(function frame(now) {
      // A hidden tab pauses the frames: do not make up for that all at once.
      dispatch(commands.tick(Math.min(100, Math.max(0, now - before))))
      before = now
      request = requestAnimationFrame(frame)
    })
    return () => cancelAnimationFrame(request)
  }, [dispatch, playing])
}

export function App() {
  useShortcuts()
  usePlayback()
  const code = useAppSelector((state) => state.settings.code)
  return (
    <main className={code ? 'app app--code' : 'app'}>
      <header className="app__head">
        <h1>Peaksort</h1>
        <p>The same data, the same algorithm, two languages.</p>
      </header>
      <Toolbar />
      <div className="app__lanes">
        <Lane side="rust" />
        <Lane side="python" />
      </div>
      <div className="app__panel">
        <Work />
        <Verdict />
        <Transport />
        <Legend />
        <Controls />
      </div>
    </main>
  )
}
