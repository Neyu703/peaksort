import type { View } from '../core/types'
import { drawBars } from './bars'
import { drawDots, drawWheel } from './circle'
import { drawPicture } from './picture'
import type { Draw } from './scene'

/** A new way of looking at the array is one more entry here. */
export const VIEWS: readonly { id: View; label: string; draw: Draw }[] = [
  { id: 'dots', label: 'Circle', draw: drawDots },
  { id: 'bars', label: 'Bars', draw: drawBars },
  { id: 'wheel', label: 'Wheel', draw: drawWheel },
  { id: 'picture', label: 'Picture', draw: drawPicture },
]
