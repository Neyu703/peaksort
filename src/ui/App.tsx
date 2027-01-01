import { useEffect } from 'react'
import { commands } from '../app/commands'
import { useAppDispatch, useAppSelector } from '../app/store'
import { Controls, Transport } from './Controls'
import { Lane } from './Lane'
import { Legend } from './Legend'
import { Timeline } from './Timeline'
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
  const replaying = useAppSelector((state) => state.race.show !== null)

  useEffect(() => {
    function press(event: KeyboardEvent): void {
      if (event.repeat || event.ctrlKey || event.metaKey || event.altKey) return
      if (event.target instanceof Element && event.target.matches(OWN_KEYS)) return
      const key = event.key.toLowerCase()
      if (key === ' ') {
        event.preventDefault()
        if (mode === 'step' || replaying) dispatch(playing ? commands.pause() : commands.play())
        else dispatch(active ? commands.stop() : commands.start())
      } else if (mode === 'step' && key === '.') dispatch(commands.step())
      else if (mode === 'step' && key === 'r') dispatch(commands.restart())
    }
    addEventListener('keydown', press)
    return () => removeEventListener('keydown', press)
  }, [dispatch, mode, active, playing, replaying])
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

function useVisibility(): void {
  const dispatch = useAppDispatch()

  useEffect(() => {
    function changed(): void {
      if (!document.hidden) dispatch(commands.resume())
    }
    document.addEventListener('visibilitychange', changed)
    return () => document.removeEventListener('visibilitychange', changed)
  }, [dispatch])
}

export function App() {
  useShortcuts()
  useVisibility()
  usePlayback()
  const code = useAppSelector((state) => state.settings.code)
  // Labs has no arrays to look at or listen to: what concerns them is put away.
  const labs = useAppSelector((state) => state.settings.mode === 'labs')
  return (
    <main className={code ? 'app app--code' : 'app'}>
      <header className="app__head">
        <h1>Peaksort</h1>
        <p>The same data, the same algorithm, two languages.</p>
      </header>
      {!labs && <Toolbar />}
      <div className="app__lanes">
        <Lane side="rust" />
        <Lane side="python" />
      </div>
      <div className="app__panel">
        <Work />
        <Verdict />
        <Timeline />
        <Transport />
        {!labs && <Legend />}
        <Controls />
      </div>
    </main>
  )
}
