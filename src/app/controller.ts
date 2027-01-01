import { TOUR, TRACE_LIMIT, tourLength } from '../core/catalogue'
import { OWN_TIMEOUT_MS } from '../core/own'
import { SIDES, type Config, type Side } from '../core/types'
import type { Done, FromWorker, Progress, ToWorker, Trace } from '../worker/protocol'
import { asColumns, clearFrame, keepEnds, readFrame, showFrame } from './frames'
import { BETWEEN_SORTS, createLabRun, playbackLength, type LabRun, type Total } from './labs'
import { createReplay, type Replay } from './replay'
import { raceSlice, totalSteps, UNSORTED } from './race'
import { keep, snapshotRecording, traceRecording, type Recording } from './recording'
import { createSchedule } from './schedule'
import { settingsSlice, type Settings } from './settings'
import type { AppStore } from './store'

/** Measure mode repeats a run until this much sorting time has passed. */
export const MEASURE_MS = 500
/** Step mode shows the time as well, measured while the steps are being looked at. */
export const TIMING_MS = 200
export const SHOW_SECONDS = 8
/** The pause between two algorithms of the show. */
export const TOUR_HOLD_MS = 1200

/** How often a run too large to trace is interrupted for a snapshot, in operations. */
export function snapshotTick(length: number): number {
  return length >= 500_000 ? Math.floor(length / 2) : Math.max(100, Math.floor(length / 20))
}

/** Labs needs fewer pictures than a race: they are played over and over, small. */
export function pictureTick(length: number): number {
  return Math.max(100, length >> 2)
}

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
  /** The step-mode replay. */
  replay: Replay | null
  /** It is sorting right now and cannot hear anything. */
  sorting: boolean
  /** It is measuring for step mode, which nobody has to wait for. */
  timing: boolean
  /** The prepared data, its trace if it is small enough, and what a run of it gave. */
  columns: Uint32Array
  trace: Trace | null
  snapshots: Progress[]
  result: Done | null
  recording: Recording | null
  /** The run under way only records: its times do not replace the measured ones. */
  again: boolean
  /** It replaced a worker that hung, and has nothing to do until something changes. */
  benched: boolean
  /** Watches over a run of the visitor's own code. */
  watchdog: ReturnType<typeof setTimeout> | null
}

/** The far end of the timeline of a playback. */
export const TIMELINE = 1000
export const STUCK = `Your sort did not finish within ${OWN_TIMEOUT_MS / 1000} seconds.`

/** Finished runs on their way over the screen. */
interface Playback {
  /** Milliseconds on screen so far, and in all. */
  clock: number
  length: number
  scale: number
  sides: Side[]
  /** Shows the state at `clock`; `Infinity` for the end. */
  draw: (clock: number) => void
}

export interface Controller {
  /** Spawns both workers and follows the settings. */
  open: () => void
  start: () => void
  /** Stops a run that is being measured, or skips to the end of the playback. */
  stop: () => void
  /** Plays the measured runs back, once more or for the first time after measuring. */
  watch: () => void
  /** Shows every algorithm, one after the other. */
  tour: () => void
  skip: () => void
  /** Ends the show and brings back the earlier settings. */
  endTour: () => void
  retry: (side: Side) => void
  play: () => void
  pause: () => void
  step: () => void
  restart: () => void
  /** Jumps along the timeline and stays there: a step in step mode, else 0 to `TIMELINE`. */
  seek: (position: number) => void
  /** Advances playback by the elapsed time. */
  tick: (milliseconds: number) => void
  /** The page is in view again: Labs goes on where it paused. */
  resume: () => void
}

export function createController(
  store: AppStore,
  connect: Connect,
  base: string,
  offline: () => boolean,
  hidden: () => boolean,
): Controller {
  const channels = new Map<Side, Channel>()
  const { actions } = raceSlice
  let wanted = 0
  let settings: Settings = store.getState().settings
  let starting = new Set<Side>()
  let due = 0
  let tour: { index: number; hold: number; before: Settings } | null = null
  /** The runs on screen, kept after their end so that they can be wound back. */
  let playback: Playback | null = null
  /** The Labs run, kept after it is over to be watched again. */
  let lab: { run: LabRun } | null = null

  /** Forgets the playback: what it would draw is no longer there. */
  function drop(): void {
    if (!playback) return
    playback = null
    store.dispatch(actions.scrubbed(null))
  }

  function spawn(side: Side): void {
    drop()
    const before = channels.get(side)
    if (before) calm(before)
    before?.link.close()
    const link = connect(
      side,
      (message) => receive(side, channel, message),
      (reason) => crash(side, channel, reason),
    )
    const channel: Channel = {
      link,
      ready: false,
      asked: 0,
      has: 0,
      busy: false,
      replay: null,
      sorting: false,
      timing: false,
      columns: new Uint32Array(),
      trace: null,
      snapshots: [],
      result: null,
      recording: null,
      again: false,
      benched: false,
      watchdog: null,
    }
    channels.set(side, channel)
    store.dispatch(actions.loading({ side, local: offline() || !!before?.ready }))
    link.send({ type: 'init', base })
  }

  function config(side: Side): Config {
    const { algorithm, length, distribution, seed, descending, source, opponent } = settings
    const shared = { algorithm, length, distribution, seed, descending }
    if (algorithm !== 'own') return shared
    return side === 'python' ? { ...shared, source } : { ...shared, algorithm: opponent }
  }

  function calm(channel: Channel): void {
    if (channel.watchdog !== null) clearTimeout(channel.watchdog)
    channel.watchdog = null
  }

  /** Sends work to a worker. The visitor's own code gets only so long for it. */
  function order(side: Side, channel: Channel, message: ToWorker): void {
    channel.link.send(message)
    if (side !== 'python' || settings.algorithm !== 'own') return
    calm(channel)
    channel.watchdog = setTimeout(() => giveUp(), OWN_TIMEOUT_MS)
  }

  /** The visitor's sort hangs: only a new worker gets out of that. */
  function giveUp(): void {
    spawn('python')
    // The same code would hang again: the new worker waits for other data or other code.
    const next = channels.get('python')!
    next.asked = wanted
    next.benched = true
    starting.delete('python')
    abortLab()
    store.dispatch(actions.failed({ side: 'python', message: STUCK }))
    release()
    settle()
  }

  /** Small inputs are played back from their real steps. */
  function traceable(): boolean {
    return settings.mode === 'step' || (settings.length <= TRACE_LIMIT && settings.algorithm !== 'builtin')
  }

  function forget(channel: Channel): void {
    Object.assign(channel, {
      replay: null,
      trace: null,
      snapshots: [],
      result: null,
      recording: null,
      again: false,
      timing: false,
    })
  }

  function prepare(side: Side, channel: Channel): void {
    if (!channel.ready || channel.busy || channel.asked === wanted) return
    channel.asked = wanted
    channel.busy = true
    forget(channel)
    store.dispatch(actions.preparing(side))
    order(side, channel, { type: 'prepare', id: wanted, config: config(side), trace: traceable() })
  }

  /** New data: everything on screen belongs to the old one. */
  function renew(): void {
    wanted += 1
    starting = new Set()
    due = 0
    drop()
    lab = null
    store.dispatch(actions.labbed(null))
    store.dispatch(actions.stopped())
    store.dispatch(actions.recorded(false))
    store.dispatch(actions.moved({ position: 0, counts: {} }))
    for (const [side, channel] of channels) {
      clearFrame(side)
      forget(channel)
      // A new worker may still be on its way: the old error no longer stands.
      if (channel.benched && !channel.ready) store.dispatch(actions.loading({ side, local: true }))
      channel.benched = false
      prepare(side, channel)
    }
  }

  /** Sends both sides off together, as soon as every loaded side has its data. */
  function release(): void {
    const loaded = [...starting].filter((side) => channels.get(side)!.ready)
    if (!loaded.length || loaded.some((side) => channels.get(side)!.has !== wanted)) return
    if (settings.mode === 'labs') {
      startLab()
      return
    }
    for (const side of loaded) {
      const channel = channels.get(side)!
      starting.delete(side)
      channel.busy = channel.sorting = true
      channel.snapshots = []
      channel.result = channel.recording = null
      channel.again = false
      store.dispatch(actions.running(side))
      // A traced run has its pictures already, so it can be timed like a measurement.
      // The built-in sort offers no pictures at all, so it is measured properly instead.
      const timed = settings.mode === 'measure' || settings.algorithm === 'builtin' || channel.trace !== null
      order(side, channel, {
        type: 'go',
        id: wanted,
        tick: timed ? 0 : snapshotTick(settings.length),
        budget: timed ? MEASURE_MS : 0,
      })
    }
  }

  function startLab(): void {
    starting = new Set()
    lab = { run: createLabRun(settings.rounds) }
    store.dispatch(actions.labbed({ python: 0, share: 0, rust: 0, total: null }))
    for (const side of SIDES) store.dispatch(actions.running(side))
    // A small input has every step recorded already. A large one needs pictures of one sort first,
    // taken apart from the measured runs.
    for (const [side, channel] of channels) {
      if (channel.trace || channel.snapshots.length) continue
      channel.again = channel.busy = channel.sorting = true
      order(side, channel, { type: 'go', id: wanted, tick: pictureTick(settings.length), budget: 0 })
    }
    pump()
  }

  /** The answers of the run that only takes the pictures. */
  function pictured(side: Side, channel: Channel, message: Extract<FromWorker, { type: 'frame' | 'done' }>): void {
    if (message.type === 'frame') {
      const { columns, comparisons, writes, elapsed } = message
      channel.snapshots = keep(channel.snapshots, { columns, comparisons, writes, elapsed })
      return
    }
    channel.again = false
    if (message.sorted) {
      pump()
      return
    }
    abortLab()
    store.dispatch(actions.failed({ side, message: UNSORTED }))
  }

  /** Gives every idle side its next run. A hidden page gets none, so nothing is sorted unseen. */
  function pump(): void {
    if (!lab || lab.run.over() || !store.getState().race.active || hidden()) return
    if ([...channels.values()].some((channel) => channel.again)) return
    for (const [side, channel] of channels) {
      if (channel.sorting) continue
      const budget = lab.run.next(side)
      if (budget === null) continue
      channel.busy = channel.sorting = true
      if (side === 'rust') order(side, channel, { type: 'go', id: wanted, tick: 0, budget })
      else order(side, channel, { type: 'go', id: wanted, tick: BETWEEN_SORTS, budget, rounds: lab.run.rounds })
    }
  }

  /** Python has finished one more of its sorts. */
  function lapped(total: Omit<Total, 'runs'>): void {
    const runs = lab!.run.at(Infinity).python + 1
    lab!.run.reach('python', { ...total, runs })
    advanced('python')
  }

  function counted(side: Side, done: Done): void {
    const { run } = lab!
    if (!done.sorted) {
      abortLab()
      store.dispatch(actions.failed({ side, message: UNSORTED }))
      return
    }
    // Python's sorts have been counted one by one: its answer has the last word on them.
    if (side === 'rust') run.add(side, done)
    else {
      const { elapsed, runs, comparisons, writes } = done
      run.reach(side, { time: elapsed * runs, runs, comparisons, writes })
    }
    advanced(side)
  }

  function advanced(side: Side): void {
    const { run } = lab!
    const { elapsed, runs, comparisons, writes } = run.result(side)
    store.dispatch(actions.progressed({ side, comparisons, writes, elapsed: elapsed * runs }))
    const { python, rust } = run.at(Infinity)
    store.dispatch(actions.labbed({ python, share: 0, rust, total: null }))
    if (!run.over()) {
      pump()
      return
    }
    store.dispatch(actions.recorded(true))
    playLab()
  }

  /** Puts a playback on screen, from its start. */
  function enter(next: Playback): void {
    playback = next
    next.clock = 0
    store.dispatch(actions.showing({ scale: next.scale, sides: next.sides }))
  }

  /** Moves the playback to a point in time on screen, forwards or back. */
  function jump(clock: number): void {
    const current = playback!
    current.clock = Math.max(0, Math.min(current.length, clock))
    const done = current.clock >= current.length
    store.dispatch(actions.scrubbed(done ? 1 : current.clock / current.length))
    current.draw(done ? Infinity : current.clock)
    if (done) store.dispatch(actions.stopped())
  }

  function playLab(): void {
    const { run } = lab!
    const total = run.at(Infinity).time
    const length = playbackLength(total)
    const recordings = SIDES.map((side) => {
      const channel = channels.get(side)!
      const { trace, snapshots, columns } = channel
      const result = run.result(side)
      const recording = trace
        ? traceRecording(side, trace, result)
        : snapshotRecording(side, columns, snapshots, settings.length, result)
      recording.show(1)
      keepEnds(side, { before: trace ? asColumns(trace.values) : columns, after: readFrame(side).columns })
      recording.show(0)
      return { side, recording }
    })
    enter({
      clock: 0,
      length,
      // A run too quick for the clock has no scale of its own.
      scale: length / Math.max(total, 0.001),
      sides: [...SIDES],
      draw(clock) {
        const done = clock === Infinity
        const moment = run.at(done ? Infinity : (total * clock) / length)
        const final = run.at(Infinity).rust
        for (const { side, recording } of recordings) {
          recording.show(done ? 1 : side === 'python' ? moment.share : moment.rustShare)
        }
        store.dispatch(actions.labbed({ python: moment.python, share: moment.share, rust: moment.rust, total: final }))
        for (const side of SIDES) {
          const { comparisons, writes } = run.result(side)
          store.dispatch(actions.shown({ side, hurried: false, elapsed: moment.time, comparisons, writes }))
          if (done) store.dispatch(actions.finished({ side, ...run.result(side) }))
        }
      },
    })
    jump(0)
  }

  /** Throws away a Labs run that is still being measured. */
  function abortLab(): void {
    if (!lab || lab.run.over()) return
    lab = null
    store.dispatch(actions.labbed(null))
    store.dispatch(actions.stopped())
  }

  /** After each answer: once nothing is left to wait for, play the race back or stop. */
  function settle(): void {
    const { active, show: playing } = store.getState().race
    if (!active || playing || settings.mode === 'step') return
    if (starting.size || [...channels.values()].some((channel) => channel.sorting)) return
    const results = [...channels.values()].filter((channel) => channel.result)
    store.dispatch(actions.recorded(results.length > 0))
    const fresh = results.some((channel) => !channel.again)
    if (results.length && (settings.mode === 'race' || !fresh)) play()
    else store.dispatch(actions.stopped())
  }

  function record(side: Side, channel: Channel): Recording | null {
    const { result, trace, snapshots, columns } = channel
    if (!result) return null
    if (trace) return traceRecording(side, trace, result)
    return snapshotRecording(side, columns, snapshots, settings.length, result)
  }

  function play(): void {
    const sides: Side[] = []
    const times: Partial<Record<Side, number>> = {}
    for (const [side, channel] of channels) {
      channel.recording ??= record(side, channel)
      if (!channel.recording) continue
      sides.push(side)
      times[side] = channel.result!.elapsed
    }
    const schedule = createSchedule(times, settings.pace)
    /** The sides that have been reported as finished at the current point. */
    const over = new Set<Side>()
    enter({
      clock: 0,
      length: schedule.length,
      scale: schedule.scale,
      sides,
      draw(clock) {
        for (const side of sides) {
          const channel = channels.get(side)!
          const { share, hurried } = schedule.at(side, clock)
          if (share >= 1 && over.has(side)) continue
          const result = channel.result!
          const { comparisons, writes } = channel.recording!.show(share)
          store.dispatch(actions.shown({ side, hurried, elapsed: share * result.elapsed, comparisons, writes }))
          if (share < 1) {
            over.delete(side)
            continue
          }
          over.add(side)
          const { elapsed, runs, sorted } = result
          store.dispatch(
            actions.finished({
              side,
              comparisons: result.comparisons,
              writes: result.writes,
              elapsed,
              runs,
              sorted,
            }),
          )
        }
      },
    })
    for (const side of sides) channels.get(side)!.recording!.show(0)
  }

  function draw(side: Side, replay: Replay): void {
    const { values, marks, sorted, last, ranges } = replay
    showFrame(side, asColumns(values), values.length, { marks: { ...marks }, sorted, last, ranges })
  }

  function move(position: number): void {
    const target = Math.max(0, Math.min(position, totalSteps(store.getState().race)))
    const counts: Partial<Record<Side, { comparisons: number; writes: number }>> = {}
    for (const [side, channel] of channels) {
      const { replay } = channel
      if (!replay) continue
      replay.seek(target)
      draw(side, replay)
      counts[side] = { comparisons: replay.comparisons, writes: replay.writes }
    }
    store.dispatch(actions.moved({ position: Math.floor(target), counts }))
  }

  /** One algorithm of the show: fresh data, which starts playing once both sides have it. */
  function present(index: number): void {
    const algorithm = TOUR[index]!
    tour!.index = index
    tour!.hold = 0
    store.dispatch(actions.toured(index))
    store.dispatch(
      settingsSlice.actions.restored({
        ...settings,
        algorithm,
        mode: 'step',
        speed: 0,
        length: tourLength(algorithm),
      }),
    )
    roll()
  }

  function roll(): void {
    const { lanes, playing } = store.getState().race
    if (!tour || playing) return
    const waiting = [...channels].some(([side, channel]) => channel.has !== wanted && lanes[side].status !== 'failed')
    if (!waiting) api.play()
  }

  function prepared(side: Side, channel: Channel, columns: Uint32Array, trace: Trace | null): void {
    channel.columns = columns
    channel.trace = trace
    if (trace && settings.mode === 'step') {
      channel.replay = createReplay(trace)
      channel.replay.seek(store.getState().race.position)
      draw(side, channel.replay)
    } else {
      showFrame(side, columns, settings.length)
    }
    store.dispatch(actions.prepared({ side, steps: channel.replay?.steps ?? 0 }))
    if (channel.replay) {
      move(store.getState().race.position)
      channel.busy = channel.timing = true
      order(side, channel, { type: 'go', id: wanted, tick: 0, budget: TIMING_MS })
    }
    release()
    roll()
  }

  function receive(side: Side, channel: Channel, message: FromWorker): void {
    // A replaced worker may still have messages on the way.
    if (channels.get(side) !== channel) return
    // An answer ends the watch. In Labs every finished sort is a sign of life too.
    if (message.type !== 'frame') calm(channel)
    else if (settings.mode === 'labs' && channel.watchdog !== null) {
      calm(channel)
      channel.watchdog = setTimeout(() => giveUp(), OWN_TIMEOUT_MS)
    }
    if (message.type === 'ready') {
      channel.ready = true
      store.dispatch(actions.loaded({ side, runtime: message.runtime }))
      prepare(side, channel)
      return
    }
    if (message.type === 'failed') {
      channel.busy = channel.sorting = false
      if (message.id === null || message.id === wanted) {
        abortLab()
        starting.delete(side)
        store.dispatch(actions.failed({ side, message: message.message }))
        release()
        settle()
      } else prepare(side, channel)
      return
    }
    if (message.type !== 'frame') channel.busy = channel.sorting = false
    if (message.id !== wanted) {
      prepare(side, channel)
      return
    }
    if (message.type === 'prepared') {
      channel.has = message.id
      prepared(side, channel, message.columns, message.trace)
    } else if (settings.mode === 'labs') {
      // Pictures are of no use here, and neither is a run nobody waits for any more.
      if (!lab || lab.run.over()) return
      if (channel.again) pictured(side, channel, message)
      else if (message.type === 'done') counted(side, message)
      else if (side === 'python') {
        const { elapsed: time, comparisons, writes } = message
        lapped({ time, comparisons, writes })
      }
    } else if (channel.timing) {
      if (message.type === 'frame') return
      channel.timing = false
      const { elapsed, runs, sorted } = message
      if (sorted) store.dispatch(actions.timed({ side, elapsed, runs }))
      else store.dispatch(actions.failed({ side, message: UNSORTED }))
    } else if (message.type === 'frame') {
      const { columns, comparisons, writes, elapsed } = message
      if (settings.mode === 'measure' && !channel.again) {
        showFrame(side, columns, settings.length)
      } else {
        channel.snapshots = keep(channel.snapshots, { columns, comparisons, writes, elapsed })
      }
      // While measuring, only the numbers move: the pictures are shown afterwards.
      if (!channel.again) store.dispatch(actions.progressed({ side, comparisons, writes, elapsed }))
    } else {
      finish(side, channel, message)
    }
  }

  function finish(side: Side, channel: Channel, done: Done): void {
    const { comparisons, writes, elapsed, runs, sorted } = done
    if (channel.again && channel.result) {
      channel.recording = record(side, channel)
    } else if (sorted) {
      channel.result = { comparisons, writes, elapsed, runs, sorted }
      // In a race the lane stays unfinished until it has been played back.
      if (settings.mode === 'race') store.dispatch(actions.progressed({ side, comparisons, writes, elapsed }))
      else store.dispatch(actions.finished({ side, ...channel.result }))
    } else {
      store.dispatch(actions.finished({ side, comparisons, writes, elapsed, runs, sorted }))
    }
    settle()
  }

  function crash(side: Side, channel: Channel, reason: string): void {
    if (channels.get(side) !== channel) return
    calm(channel)
    channel.ready = false
    channel.busy = channel.sorting = false
    starting.delete(side)
    abortLab()
    drop()
    store.dispatch(actions.failed({ side, message: reason }))
    release()
    settle()
  }

  const api: Controller = {
    open() {
      wanted = 1
      for (const side of SIDES) spawn(side)
      store.subscribe(() => {
        const next = store.getState().settings
        if (next === settings) return
        const data = ['algorithm', 'length', 'distribution', 'seed', 'descending', 'mode', 'rounds'] as const
        const own = next.algorithm === 'own' ? (['source', 'opponent'] as const) : []
        const fresh = [...data, ...own].some((key) => next[key] !== settings[key])
        const repaced = next.pace !== settings.pace
        settings = next
        if (repaced && playback && !lab) {
          // At another pace the timeline is another one: start over, or end up where it was.
          const playing = !!store.getState().race.show
          play()
          if (!playing) jump(Infinity)
        }
        if (fresh) {
          // A worker that is still sorting old data cannot hear anything: replace it.
          for (const [side, channel] of channels) {
            // The same goes for one that may be stuck in the visitor's code.
            if (channel.sorting || channel.watchdog !== null) spawn(side)
            else channel.asked = 0
          }
          renew()
        }
      })
    },
    start() {
      if (settings.mode === 'step') return
      starting = new Set(SIDES.filter((side) => store.getState().race.lanes[side].status !== 'failed'))
      if (!starting.size || (settings.mode === 'labs' && starting.size < SIDES.length)) return
      drop()
      lab = null
      store.dispatch(actions.labbed(null))
      store.dispatch(actions.started())
      release()
    },
    stop() {
      if (store.getState().race.show) {
        jump(Infinity)
        return
      }
      if (lab && !lab.run.over()) {
        for (const [side, channel] of channels) {
          if (channel.sorting) spawn(side)
          else store.dispatch(actions.prepared({ side, steps: 0 }))
        }
        abortLab()
        return
      }
      starting = new Set()
      for (const [side, channel] of channels) {
        if (channel.sorting) spawn(side)
        // A side that was done measuring keeps its result.
        else if (channel.result && store.getState().race.lanes[side].status === 'running') {
          store.dispatch(actions.finished({ side, ...channel.result }))
        }
      }
      store.dispatch(actions.stopped())
    },
    watch() {
      if (!store.getState().race.watchable || store.getState().race.active) return
      if (lab) {
        playLab()
        return
      }
      const missing = [...channels].filter(
        ([, channel]) => channel.result && !channel.trace && !channel.snapshots.length,
      )
      if (!missing.length) {
        play()
        return
      }
      // Measuring takes no pictures: sort once more to get them, and keep the measured times.
      drop()
      store.dispatch(actions.started())
      for (const [side, channel] of missing) {
        channel.again = true
        channel.busy = channel.sorting = true
        channel.snapshots = []
        store.dispatch(actions.running(side))
        store.dispatch(actions.progressed({ side, ...channel.result!, comparisons: 0, writes: 0 }))
        order(side, channel, { type: 'go', id: wanted, tick: snapshotTick(settings.length), budget: 0 })
      }
    },
    retry(side) {
      spawn(side)
    },
    play() {
      const { race } = store.getState()
      if (race.show) {
        store.dispatch(actions.played(true))
        return
      }
      if (!totalSteps(race)) return
      if (race.position >= totalSteps(race)) move(0)
      due = store.getState().race.position
      store.dispatch(actions.played(true))
    },
    tour() {
      if (store.getState().race.active) return
      tour = { index: 0, hold: 0, before: settings }
      present(0)
    },
    skip() {
      if (!tour) return
      if (tour.index + 1 < TOUR.length) present(tour.index + 1)
      else api.endTour()
    },
    endTour() {
      if (!tour) return
      // The sound switch and the look may have changed during the show: keep those.
      const { view, colouring, sound, volume, pace } = settings
      const before = { ...tour.before, view, colouring, sound, volume, pace }
      tour = null
      store.dispatch(actions.played(false))
      store.dispatch(actions.toured(null))
      store.dispatch(settingsSlice.actions.restored(before))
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
    seek(position) {
      store.dispatch(actions.played(false))
      if (totalSteps(store.getState().race)) {
        move(position)
        return
      }
      if (!playback) return
      // Wound back after the end: the same playback, on screen again.
      if (!store.getState().race.show) {
        if (position >= TIMELINE) return
        enter(playback)
        store.dispatch(actions.played(false))
      }
      jump((playback.length * position) / TIMELINE)
    },
    resume: pump,
    tick(milliseconds) {
      const { race } = store.getState()
      if (race.show) {
        if (race.playing) jump(playback!.clock + milliseconds)
        return
      }
      if (!race.playing) return
      // Speed 0 means: fit the whole run into the same few seconds.
      const speed = settings.speed || totalSteps(race) / SHOW_SECONDS
      due += (speed * milliseconds) / 1000
      if (Math.floor(due) > race.position) move(due)
      if (store.getState().race.position < totalSteps(store.getState().race)) return
      if (!tour) {
        store.dispatch(actions.played(false))
        return
      }
      // The pause only starts with the tick after the one that reached the end.
      if (race.position < totalSteps(race)) return
      tour.hold += milliseconds
      if (tour.hold >= TOUR_HOLD_MS) api.skip()
    },
  }
  return api
}
