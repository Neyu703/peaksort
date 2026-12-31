import { useEffect, useRef } from 'react'
import { useAppSelector } from '../app/store'
import { describeOperation } from '../code/describe'
import { SOURCES } from '../code/sources'
import type { Side } from '../core/types'
import { useFrame } from './useFrame'

/** The source of one language with the line that made the last operation. */
export function CodeView({ side }: { side: Side }) {
  const { last } = useFrame(side)
  const descending = useAppSelector((state) => state.settings.descending)
  const box = useRef<HTMLDivElement>(null)
  const { file, lines } = SOURCES[side]
  const active = last?.line ?? 0

  // Keep the active line in the middle, without moving the page itself.
  useEffect(() => {
    const view = box.current!
    const line = view.querySelector<HTMLElement>('[aria-current]')
    if (line) view.scrollTop = line.offsetTop - (view.clientHeight - line.offsetHeight) / 2
  }, [active])

  return (
    <div className="code">
      <p className="code__state">{describeOperation(last, descending)}</p>
      <div className="code__scroll" ref={box} tabIndex={0} role="region" aria-label={`Source code, ${file}`}>
        <ol className="code__lines">
          {lines.map((text, index) => (
            <li key={index} aria-current={index + 1 === active ? 'true' : undefined}>
              <code>{text}</code>
            </li>
          ))}
        </ol>
      </div>
    </div>
  )
}
