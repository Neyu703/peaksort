import { useCallback, useSyncExternalStore } from 'react'
import { readFrame, watchFrame, type Frame } from '../app/frames'
import type { Side } from '../core/types'

export function useFrame(side: Side): Frame {
  const watch = useCallback((changed: () => void) => watchFrame(side, changed), [side])
  return useSyncExternalStore(watch, () => readFrame(side))
}
