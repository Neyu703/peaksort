import { SIDES, type Config, type Side } from '../core/types'
import type { FromWorker, ToWorker, Trace } from '../worker/protocol'
import { asColumns, clearFrame, showFrame, trailFrame } from './frames'
import { createReplay, type Replay } from './replay'
import { raceSlice, totalSteps } from './race'
import type { Settings } from './settings'
import type { AppStore } from './store'

/** Measure mode repeats a run until this much sorting time has passed. */
export const MEASURE_MS = 500
export const SHOW_SECONDS = 8

export interface Link {
  send: (message: ToWorker) => void
  close: () => void
}

export type Connect = (side: Side, receive: (message: FromWorker) => void, crash: (reason: string) => void) => Link

interface Channel {
  link: Link
  ready: boolean
  /** The job this worker was last asked to prepare, or 0. */
  asked: number
  /** The job it has prepared, or 0. */
  has: number
  busy: boolean
  replay: Replay | null
}

export interface Controller {
  /** Spawns both workers and follows the settings. */
  open: () => void
  start: () => void
  stop: () => void
  retry: (side: Side) => void
  play: () => void
  pause: () => void
  step: () => void
  restart: () => void
  /** Advances playback by the elapsed time. */
  tick: (milliseconds: number) => void
}

export function createController(store: AppStore, connect: Connect, base: string): Controller {
  const channels = new Map<Side, Channel>()
  const { actions } = raceSlice
  let wanted = 0
  let settings: Settings = store.getState().settings
  let starting = new Set<Side>()
  let due = 0

  function spawn(side: Side): void {
    channels.get(side)?.link.close()
    const link = connect(
      side,
      (message) => receive(side, channel, message),
      (reason) => crash(side, channel, reason),
    )
    const channel: Channel = { link, ready: false, asked: 0, has: 0, busy: false, replay: null }
    channels.set(side, channel)
    store.dispatch(actions.loading(side))
    link.send({ type: 'init', base })
  }

  function config(): Config {
    const { algorithm, length, distribution, seed, descending } = settings
    return { algorithm, length, distribution, seed, descending }
  }

  function prepare(side: Side, channel: Channel): void {
    if (!channel.ready || channel.busy || channel.asked === wanted) return
    channel.asked = wanted
    channel.busy = true
    channel.replay = null
    store.dispatch(actions.preparing(side))
    channel.link.send({ type: 'prepare', id: wanted, config: config(), trace: settings.mode === 'step' })
  }

  /** New data: everything on screen belongs to the old one. */
  function renew(): void {
    wanted += 1
    starting = new Set()
    due = 0
    store.dispatch(actions.stopped())
    store.dispatch(actions.moved({ position: 0, counts: {} }))
    for (const [side, channel] of channels) {
      clearFrame(side)
      channel.replay = null
      prepare(side, channel)
    }
  }

  /** Sends both sides off together, as soon as every loaded side has its data. */
  function release(): void {
    const loaded = [...starting].filter((side) => channels.get(side)!.ready)
    if (!loaded.length || loaded.some((side) => channels.get(side)!.has !== wanted)) return
    for (const side of loaded) {
      const channel = channels.get(side)!
      starting.delete(side)
      channel.busy = true
      store.dispatch(actions.running(side))
      const live = settings.mode === 'race'
      channel.link.send({ type: 'go', id: wanted, live, budget: live ? 0 : MEASURE_MS })
    }
  }

  function settle(): void {
    const { lanes, active } = store.getState().race
    const pending = SIDES.some((side) => starting.has(side) || lanes[side].status === 'running')
    if (active && settings.mode !== 'step' && !pending) store.dispatch(actions.stopped())
  }

  function show(side: Side, replay: Replay): void {
    const { values, marks, sorted, last } = replay
    showFrame(side, asColumns(values), values.length, { marks: { ...marks }, sorted, last })
  }

  function move(position: number): void {
    const target = Math.max(0, Math.min(position, totalSteps(store.getState().race)))
    const counts: Partial<Record<Side, { comparisons: number; writes: number }>> = {}
    for (const [side, channel] of channels) {
      const { replay } = channel
      if (!replay) continue
      replay.seek(target)
      show(side, replay)
      counts[side] = { comparisons: replay.comparisons, writes: replay.writes }
    }
    store.dispatch(actions.moved({ position: Math.floor(target), counts }))
  }

  function prepared(side: Side, channel: Channel, columns: Uint32Array, trace: Trace | null): void {
    if (trace) {
      channel.replay = createReplay(trace)
      channel.replay.seek(store.getState().race.position)
      show(side, channel.replay)
    } else {
      showFrame(side, columns, settings.length)
    }
    store.dispatch(actions.prepared({ side, steps: channel.replay?.steps ?? 0 }))
    if (channel.replay) move(store.getState().race.position)
    release()
  }

  function receive(side: Side, channel: Channel, message: FromWorker): void {
    // A replaced worker may still have messages on the way.
    if (channels.get(side) !== channel) return
    if (message.type === 'ready') {
      channel.ready = true
      store.dispatch(actions.loaded({ side, runtime: message.runtime }))
      prepare(side, channel)
      return
    }
    if (message.type === 'failed') {
      channel.busy = false
      if (message.id === null || message.id === wanted) {
        starting.delete(side)
        store.dispatch(actions.failed({ side, message: message.message }))
        release()
        settle()
      } else prepare(side, channel)
      return
    }
    if (message.type !== 'frame') channel.busy = false
    if (message.id !== wanted) {
      prepare(side, channel)
      return
    }
    if (message.type === 'prepared') {
      channel.has = message.id
      prepared(side, channel, message.columns, message.trace)
    } else if (message.type === 'frame') {
      const { columns, comparisons, writes, elapsed } = message
      trailFrame(side, columns, settings.length)
      store.dispatch(actions.progressed({ side, comparisons, writes, elapsed }))
    } else {
      const { comparisons, writes, elapsed, runs, sorted } = message
      store.dispatch(actions.finished({ side, comparisons, writes, elapsed, runs, sorted }))
      settle()
    }
  }

  function crash(side: Side, channel: Channel, reason: string): void {
    if (channels.get(side) !== channel) return
    channel.ready = false
    channel.busy = false
    starting.delete(side)
    store.dispatch(actions.failed({ side, message: reason }))
    release()
    settle()
  }

  return {
    open() {
      wanted = 1
      for (const side of SIDES) spawn(side)
      store.subscribe(() => {
        const next = store.getState().settings
        if (next === settings) return
        const fresh = (['algorithm', 'length', 'distribution', 'seed', 'descending', 'mode'] as const).some(
          (key) => next[key] !== settings[key],
        )
        settings = next
        if (fresh) {
          // A worker that is still sorting old data cannot hear anything: replace it.
          for (const [side, channel] of channels) {
            if (store.getState().race.lanes[side].status === 'running') spawn(side)
            else channel.asked = 0
          }
          renew()
        }
      })
    },
    start() {
      if (settings.mode === 'step') return
      starting = new Set(SIDES.filter((side) => store.getState().race.lanes[side].status !== 'failed'))
      if (!starting.size) return
      store.dispatch(actions.started())
      release()
    },
    stop() {
      starting = new Set()
      const sorting = SIDES.filter((side) => store.getState().race.lanes[side].status === 'running')
      for (const side of sorting) spawn(side)
      store.dispatch(actions.stopped())
    },
    retry(side) {
      spawn(side)
    },
    play() {
      const { race } = store.getState()
      if (!totalSteps(race)) return
      if (race.position >= totalSteps(race)) move(0)
      due = store.getState().race.position
      store.dispatch(actions.played(true))
    },
    pause() {
      store.dispatch(actions.played(false))
    },
    step() {
      store.dispatch(actions.played(false))
      move(store.getState().race.position + 1)
    },
    restart() {
      store.dispatch(actions.played(false))
      move(0)
    },
    tick(milliseconds) {
      const { race } = store.getState()
      if (!race.playing) return
      // Speed 0 means: fit the whole run into the same few seconds.
      const speed = settings.speed || totalSteps(race) / SHOW_SECONDS
      due += (speed * milliseconds) / 1000
      if (Math.floor(due) > race.position) move(due)
      if (store.getState().race.position >= totalSteps(store.getState().race)) store.dispatch(actions.played(false))
    },
  }
}
