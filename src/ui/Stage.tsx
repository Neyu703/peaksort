import { useEffect, useRef } from 'react'
import { readFrame, watchFrame } from '../app/frames'
import { useAppSelector } from '../app/store'
import type { Side } from '../core/types'
import { VIEWS } from '../views'
import { rainbow, single } from '../views/colours'

/** Bars glide after a swap, up to this many: beyond it they are too thin to follow. */
const GLIDE_LIMIT = 128
const GLIDE_MS = 160
const SWEEP_MS = 1100
/** How long a trace of activity stays visible. */
const TRAIL_MS = 350

/** The canvas of one lane. It redraws on new frames and as long as something is still moving. */
export function Stage({ side, label, finished }: { side: Side; label: string; finished: boolean }) {
  const ref = useRef<HTMLCanvasElement>(null)
  const view = useAppSelector((state) => state.settings.view)
  const colouring = useAppSelector((state) => state.settings.colouring)
  const descending = useAppSelector((state) => state.settings.descending)
  const photo = useAppSelector((state) => state.settings.photo)
  const seed = useAppSelector((state) => state.settings.seed)
  const sweepStart = useRef<number | null>(null)
  const sweeping = useRef<() => void>(() => undefined)

  useEffect(() => {
    sweepStart.current = finished ? performance.now() : null
    sweeping.current()
  }, [finished])

  useEffect(() => {
    const canvas = ref.current!
    const found = canvas.getContext('2d')
    if (!found) return
    const context = found
    const style = getComputedStyle(canvas)
    const still = matchMedia('(prefers-reduced-motion: reduce)')
    const draw = VIEWS.find((entry) => entry.id === view)!.draw
    let pending = 0
    let glideStart = 0
    let painted = 0
    let seen = readFrame(side)

    function paint(now: number): void {
      pending = 0
      const frame = readFrame(side)
      if (frame !== seen) {
        seen = frame
        const small = frame.length <= GLIDE_LIMIT && !still.matches
        glideStart = frame.marks.swap && small ? now : 0
      }
      const glide = glideStart ? Math.min(1, (now - glideStart) / GLIDE_MS) : 1
      const since = sweepStart.current
      const sweep = since === null || still.matches ? -1 : (now - since) / SWEEP_MS
      // Cooling in place: the trail belongs to the frame and fades between two of them.
      const cooling = painted ? (now - painted) / TRAIL_MS : 0
      let warm = false
      for (let i = 0; i < frame.heat.length; i += 1) {
        if (!frame.heat[i]) continue
        frame.heat[i] = Math.max(0, frame.heat[i]! - cooling)
        warm ||= frame.heat[i]! > 0
      }
      painted = now

      context.clearRect(0, 0, canvas.width, canvas.height)
      if (frame.length) {
        draw(context, {
          frame,
          width: canvas.width,
          height: canvas.height,
          paint: colouring === 'rainbow' ? rainbow(frame.length) : single(style.getPropertyValue('--lane').trim()),
          descending,
          seed,
          glide: 1 - (1 - glide) ** 3,
          sweep: sweep > 1 ? -1 : sweep,
        })
      }
      if (glide < 1 || warm || (sweep >= 0 && sweep <= 1)) schedule()
      else painted = 0
    }
    function schedule(): void {
      pending ||= requestAnimationFrame(paint)
    }
    const resize = new ResizeObserver(() => {
      // Twice the CSS size is sharp enough, and a 3x phone would have more than twice as many pixels to fill.
      const ratio = Math.min(2, window.devicePixelRatio)
      canvas.width = Math.round(canvas.clientWidth * ratio)
      canvas.height = Math.round(canvas.clientHeight * ratio)
      // Resizing wipes the canvas: repaint at once, or it flickers.
      paint(performance.now())
    })
    resize.observe(canvas)
    const unwatch = watchFrame(side, schedule)
    sweeping.current = schedule
    schedule()
    return () => {
      unwatch()
      resize.disconnect()
      cancelAnimationFrame(pending)
    }
  }, [side, view, colouring, descending, photo, seed])

  return <canvas ref={ref} className="lane__canvas" role="img" aria-label={label} />
}
