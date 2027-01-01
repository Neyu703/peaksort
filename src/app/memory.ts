import { SOURCE_LIMIT } from '../core/own'
import { defaultSettings, REMEMBERED, type Settings } from './settings'
import type { AppStore } from './store'

const KEY = 'peaksort-settings'

/** The stored choices over the defaults. Anything unexpected is ignored. */
export function recall(storage: Storage | undefined): Settings {
  const settings = { ...defaultSettings }
  try {
    const stored: unknown = JSON.parse(storage?.getItem(KEY) ?? '{}')
    if (typeof stored !== 'object' || stored === null) return settings
    const kept = stored as Partial<Record<(typeof REMEMBERED)[number], unknown>>
    if (['dots', 'bars', 'wheel', 'picture'].includes(kept.view as string))
      settings.view = kept.view as Settings['view']
    if (kept.pace === 'slow' || kept.pace === 'normal' || kept.pace === 'real') settings.pace = kept.pace
    if (kept.colouring === 'calm' || kept.colouring === 'rainbow') settings.colouring = kept.colouring
    if (typeof kept.sound === 'boolean') settings.sound = kept.sound
    if (typeof kept.source === 'string' && kept.source.length <= SOURCE_LIMIT) settings.source = kept.source
    if (typeof kept.volume === 'number' && kept.volume >= 0 && kept.volume <= 1) settings.volume = kept.volume
  } catch {
    // Storage is blocked or holds nonsense: the defaults do.
  }
  return settings
}

export function remember(store: AppStore, storage: Storage | undefined): void {
  let saved = ''
  store.subscribe(() => {
    const { settings } = store.getState()
    const next = JSON.stringify(Object.fromEntries(REMEMBERED.map((key) => [key, settings[key]])))
    if (next === saved) return
    saved = next
    try {
      storage?.setItem(KEY, next)
    } catch {
      // Full or blocked: the choice lasts until the page is closed.
    }
  })
}
