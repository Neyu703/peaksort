/** The very files the two sides are built from: what is shown is what runs. */
import python from '../../python/peaksort/sorts.py?raw'
import rust from '../../rust/src/sorts.rs?raw'
import type { Side } from '../core/types'

export const SOURCES: Record<Side, { file: string; lines: readonly string[] }> = {
  rust: { file: 'rust/src/sorts.rs', lines: rust.trimEnd().split('\n') },
  python: { file: 'python/peaksort/sorts.py', lines: python.trimEnd().split('\n') },
}
