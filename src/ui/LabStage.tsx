import { useEffect, useRef } from 'react'
import { commands } from '../app/commands'
import { useAppDispatch, useAppSelector } from '../app/store'
import { formatCount } from '../core/format'
import type { Side } from '../core/types'
import { drawTally } from '../views/tally'

/** Rust's field has room for at least this many while its final count is unknown. */
const FIRST_FIELD = 100

/** A lane in Labs: every finished sort is a filled cell. */
export function LabStage({ side }: { side: Side }) {
  const dispatch = useAppDispatch()
  const ref = useRef<HTMLCanvasElement>(null)
  const rounds = useAppSelector((state) => state.settings.rounds)
  const lab = useAppSelector((state) => state.race.lab)
  const playing = useAppSelector((state) => state.race.show !== null)

  const python = side === 'python'
  const done = (python ? lab?.python : lab?.rust) ?? 0
  const filled = python ? done + (lab?.share ?? 0) : done
  const total = python ? rounds : (lab?.total ?? Math.max(FIRST_FIELD, 10 ** Math.ceil(Math.log10(done || 1))))

  useEffect(() => {
    // Nothing to watch for those who want no motion: jump to the result.
    if (playing && matchMedia('(prefers-reduced-motion: reduce)').matches) dispatch(commands.stop())
  }, [playing, dispatch])

  useEffect(() => {
    const canvas = ref.current!
    const context = canvas.getContext('2d')
    if (!context) return
    const paint = (): void => {
      const ratio = Math.min(2, window.devicePixelRatio)
      canvas.width = Math.round(canvas.clientWidth * ratio)
      canvas.height = Math.round(canvas.clientHeight * ratio)
      if (!canvas.width || !canvas.height) return
      const colour = getComputedStyle(canvas).getPropertyValue('--lane').trim()
      drawTally(context, { width: canvas.width, height: canvas.height, total, filled, colour })
    }
    paint()
    const resize = new ResizeObserver(paint)
    resize.observe(canvas)
    return () => resize.disconnect()
  }, [total, filled])

  const count = python ? `${formatCount(done)} of ${formatCount(rounds)} sorts` : `${formatCount(done)} sorts`
  return (
    <>
      <canvas
        ref={ref}
        className="lane__canvas lane__canvas--tally"
        role="img"
        aria-label={`${python ? 'Python' : 'Rust'}: ${count}`}
      />
      <p className="lane__count">{count}</p>
    </>
  )
}
