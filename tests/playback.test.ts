import { describe, expect, it } from 'vitest'
import { asColumns, readFrame } from '../src/app/frames'
import { snapshotTick } from '../src/app/controller'
import { raceSlice } from '../src/app/race'
import { keep, MAX_SNAPSHOTS, snapshotRecording, traceRecording } from '../src/app/recording'
import { createSchedule, describeScale, HOLD_MS, REST_MS } from '../src/app/schedule'
import type { Done, Progress } from '../src/worker/protocol'
import { events } from './fakes'

const result: Done = { comparisons: 10, writes: 20, elapsed: 100, runs: 1, sorted: true }
const picture = (value: number, elapsed: number): Progress => ({
  columns: asColumns(new Uint32Array([value])),
  comparisons: value,
  writes: value * 2,
  elapsed,
})

describe('schedule', () => {
  it('uses one scale, then hurries the slow side along', () => {
    const schedule = createSchedule({ rust: 10, python: 1000 }, 'normal')
    expect(schedule.scale).toBe(400)
    expect(schedule.at('rust', 2000)).toEqual({ share: 0.5, hurried: false })
    expect(schedule.at('python', 4000)).toEqual({ share: 0.01, hurried: false })
    const boundary = 4000 + HOLD_MS
    expect(schedule.at('python', boundary + REST_MS / 2)).toMatchObject({ hurried: true })
    expect(schedule.at('python', boundary + REST_MS)).toEqual({ share: 1, hurried: false })
  })

  it('leaves a slightly slower side and real speed alone', () => {
    expect(createSchedule({ rust: 10, python: 15 }, 'slow').at('python', 6000)).toEqual({ share: 0.5, hurried: false })
    const real = createSchedule({ rust: 0, python: 20_000 }, 'real')
    expect(real.at('python', 10_000)).toEqual({ share: 0.5, hurried: false })
    expect(real.at('rust', 1).share).toBe(1)
  })

  it('names the speed', () => {
    expect([describeScale(127_600), describeScale(1), describeScale(0.25)]).toEqual([
      'Slow motion 130,000×',
      'Real speed',
      'Sped up 4×',
    ])
  })
})

describe('recording', () => {
  it('shows snapshots by their time, forwards and back', () => {
    const recording = snapshotRecording(
      'rust',
      asColumns(new Uint32Array([1])),
      [picture(2, 50), picture(3, 100)],
      1,
      result,
    )
    const value = () => readFrame('rust').columns[0]
    expect(recording.show(0)).toEqual({ comparisons: 0, writes: 0 })
    expect(value()).toBe(1)
    expect(recording.show(0.6)).toEqual({ comparisons: 2, writes: 4 })
    recording.show(0.6)
    expect(value()).toBe(2)
    expect(recording.show(1)).toBe(result)
    expect(value()).toBe(3)
    // Back again: the picture of that moment, not the start.
    recording.show(0.6)
    expect(value()).toBe(2)
    recording.show(0.4)
    expect(value()).toBe(1)
  })

  it('counts nothing for a built-in sort', () => {
    const recording = snapshotRecording('rust', new Uint32Array(3), [], 1, { ...result, comparisons: null })
    expect(recording.show(0.5)).toEqual({ comparisons: null, writes: null })
  })

  it('shows the real steps of a trace', () => {
    const trace = { values: new Uint32Array([2, 1]), events: events([0, 0, 1], [3, 0, 1]) }
    const recording = traceRecording('python', trace, result)
    recording.show(0)
    expect(recording.show(0.5)).toEqual({ comparisons: 1, writes: 0 })
    expect(recording.show(1)).toBe(result)
    expect(readFrame('python').columns[0]).toBe(1)
    recording.show(0.5)
    expect(readFrame('python').columns[0]).toBe(2)
  })

  it('thins out when there are too many snapshots', () => {
    let kept: Progress[] = []
    for (let i = 1; i <= MAX_SNAPSHOTS; i += 1) kept = keep(kept, picture(i, i))
    expect(kept).toHaveLength(MAX_SNAPSHOTS / 2)
    expect(kept.at(-1)!.elapsed).toBe(MAX_SNAPSHOTS)
  })
})

describe('playback state', () => {
  it('keeps the unknown counts of a built-in sort unknown', () => {
    const state = raceSlice.reducer(undefined, raceSlice.actions.showing({ scale: 1, sides: ['rust'] }))
    expect(state.lanes.rust).toMatchObject({ comparisons: null, writes: null, status: 'running' })
    expect(createSchedule({}, 'real').at('rust', 1).share).toBe(1)
    const counted = raceSlice.reducer(
      raceSlice.reducer(
        undefined,
        raceSlice.actions.progressed({ side: 'rust', comparisons: 3, writes: 4, elapsed: 1 }),
      ),
      raceSlice.actions.showing({ scale: 1, sides: ['rust'] }),
    )
    expect(counted.lanes.rust).toMatchObject({ comparisons: 0, writes: 0 })
    const late = raceSlice.reducer(
      undefined,
      raceSlice.actions.shown({ side: 'rust', hurried: true, elapsed: 1, comparisons: null, writes: null }),
    )
    expect(late.show).toBeNull()
  })
})

describe('snapshot spacing', () => {
  it('is wider for the largest inputs', () => {
    expect([snapshotTick(1000), snapshotTick(100_000), snapshotTick(1_000_000)]).toEqual([100, 5000, 500_000])
  })
})
