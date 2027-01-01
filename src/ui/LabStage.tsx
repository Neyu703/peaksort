import { useEffect, useRef } from 'react'
import { commands } from '../app/commands'
import { readEnds, readFrame, watchFrame } from '../app/frames'
import { useAppDispatch, useAppSelector } from '../app/store'
import { formatCount } from '../core/format'
import type { Side } from '../core/types'
import { drawTiles, MAX_TILES } from '../views/tally'

/** A lane in Labs: a small picture for every sort, being put in order one after the other. */
export function LabStage({ side }: { side: Side }) {
  const dispatch = useAppDispatch()
  const ref = useRef<HTMLCanvasElement>(null)
  const rounds = useAppSelector((state) => state.settings.rounds)
  const length = useAppSelector((state) => state.settings.length)
  const lab = useAppSelector((state) => state.race.lab)
  const playing = useAppSelector((state) => state.race.show !== null)

  const python = side === 'python'
  const done = (python ? lab?.python : lab?.rust) ?? 0
  // Rust's count is not known before it is measured: until then the field is simply full.
  const total = python ? rounds : (lab?.total ?? MAX_TILES)
  // The pictures only move during the playback; while measuring, every sort still waits.
  const finished = lab?.total == null ? 0 : done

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
      const frame = readFrame(side)
      const ends = lab ? readEnds(side) : null
      const { compare, swap, write } = frame.marks
      drawTiles(context, {
        width: canvas.width,
        height: canvas.height,
        total,
        done: finished,
        before: ends?.before ?? frame.columns,
        after: ends?.after ?? frame.columns,
        current: playing && ends ? frame.columns : null,
        marks: [...(compare ?? []), ...(swap ?? []), write].filter((position) => position !== null),
        length,
        colour: getComputedStyle(canvas).getPropertyValue('--lane').trim(),
      })
    }
    paint()
    const resize = new ResizeObserver(paint)
    resize.observe(canvas)
    const unwatch = watchFrame(side, paint)
    return () => {
      resize.disconnect()
      unwatch()
    }
  }, [side, total, finished, length, lab, playing])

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
