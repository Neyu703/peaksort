import { describe, expect, it } from 'vitest'
import { fitLength, info, lengthsFor, supports } from '../src/core/catalogue'
import { factor, formatCount, formatFactor, formatLength, formatTime } from '../src/core/format'
import type { Algorithm } from '../src/core/types'

describe('catalogue', () => {
  it('limits sizes by algorithm and mode', () => {
    expect(lengthsFor('quick', 'race').at(-1)).toBe(1_000_000)
    expect(lengthsFor('bubble', 'race').at(-1)).toBe(10_000)
    expect(lengthsFor('quick', 'step').at(-1)).toBe(1024)
    expect(lengthsFor('bogo', 'race')).toEqual([8])
    expect(lengthsFor('quick', 'race')[0]).toBe(16)
    expect(fitLength(1_000_000, 'bubble', 'race')).toBe(10_000)
    expect(fitLength(300, 'quick', 'race')).toBe(256)
  })

  it('knows what cannot be stepped through', () => {
    expect(supports('builtin', 'step')).toBe(false)
    expect(supports('builtin', 'race')).toBe(true)
    expect(supports('merge', 'step')).toBe(true)
    expect(info('merge').label).toBe('Merge sort')
    expect(() => info('nope' as Algorithm)).toThrow('unknown algorithm')
  })
})

describe('format', () => {
  it('writes numbers for people', () => {
    expect(formatCount(null)).toBe('–')
    expect(formatCount(1234567)).toBe('1,234,567')
    expect(formatLength(1_000_000)).toBe('1 million')
    expect(formatLength(5000)).toBe('5,000')
    expect([null, 12_345, 1500, 42.4, 3.25, 0.01].map(formatTime)).toEqual([
      '–',
      '12.3 s',
      '1.50 s',
      '42 ms',
      '3.3 ms',
      '< 0.1 ms',
    ])
    expect([formatFactor(3.25), formatFactor(41.7)]).toEqual(['3.3×', '42×'])
  })

  it('only compares times that are long enough', () => {
    expect(factor({ elapsed: 10, runs: 1 }, { elapsed: 300, runs: 1 })).toBe(30)
    expect(factor({ elapsed: 0.5, runs: 1000 }, { elapsed: 5, runs: 1 })).toBe(10)
    expect(factor({ elapsed: 1, runs: 1 }, { elapsed: 30, runs: 1 })).toBeNull()
    expect(factor({ elapsed: 0, runs: 1000 }, { elapsed: 30, runs: 1 })).toBeNull()
  })
})
