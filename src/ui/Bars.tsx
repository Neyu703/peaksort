import { useEffect, useRef } from 'react'
import { readFrame, watchFrame } from '../app/frames'
import type { Side } from '../core/types'
import { drawFrame } from './draw'

export function Bars({ side, label }: { side: Side; label: string }) {
  const ref = useRef<HTMLCanvasElement>(null)

  useEffect(() => {
    const canvas = ref.current!
    const found = canvas.getContext('2d')
    if (!found) return
    const context = found
    const style = getComputedStyle(canvas)
    let pending = 0

    function paint(): void {
      pending = 0
      drawFrame(context, readFrame(side), canvas.width, canvas.height, {
        bar: style.getPropertyValue('--lane').trim(),
        compare: style.getPropertyValue('--compare').trim(),
        write: style.getPropertyValue('--write').trim(),
      })
    }
    function schedule(): void {
      pending ||= requestAnimationFrame(paint)
    }
    const resize = new ResizeObserver(() => {
      const ratio = window.devicePixelRatio
      canvas.width = Math.round(canvas.clientWidth * ratio)
      canvas.height = Math.round(canvas.clientHeight * ratio)
      // Resizing wipes the canvas: repaint at once, or it flickers.
      paint()
    })
    resize.observe(canvas)
    const unwatch = watchFrame(side, schedule)
    schedule()
    return () => {
      unwatch()
      resize.disconnect()
      cancelAnimationFrame(pending)
    }
  }, [side])

  return <canvas ref={ref} className="lane__bars" role="img" aria-label={label} />
}
