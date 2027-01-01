import { describe, expect, it } from 'vitest'
import { groupSameComputers, isSameComputer, type LoadMoment } from './same-computer'

const DAY_MS = 86_400_000
const GIB = 1024 ** 3

/** One 8-core computer that is 10% busy; `upMs` is how long it runs at time 0. */
const readAt =
  (upMs: number, totalMemory = 16 * GIB) =>
  (at: number, ageMs = 0): LoadMoment => ({
    sentAt: at,
    at: at + 20,
    cpuTotalMs: (upMs + at - ageMs) * 8,
    cpuBusyMs: (upMs + at - ageMs) * 0.8,
    usedMemory: 4 * GIB,
    totalMemory
  })

// A wrong "same" hides a computer, and its warnings with it.
describe('isSameComputer', () => {
  const one = readAt(9 * DAY_MS)

  it('joins two servers that read the same counters, also when one reuses an answer', () => {
    expect(isSameComputer([one(0), one(1500), one(3000)], [one(5), one(1505)])).toBe(true)
    expect(isSameComputer([one(0), one(1500), one(3000)], [one(5), one(1505, 900)])).toBe(true)
  })

  it('keeps two alike computers apart, also when they started a few seconds after each other', () => {
    const a = [one(0), one(1500), one(3000)]
    const later = readAt(9 * DAY_MS - 5_000)
    expect(isSameComputer(a, [later(5), later(1505)])).toBe(false)
    const bigger = readAt(9 * DAY_MS, 32 * GIB)
    expect(isSameComputer(a, [bigger(5), bigger(1505)])).toBe(false)
  })

  it('is not certain shortly after a start, over a restart, or with too few readings', () => {
    const fresh = readAt(60_000)
    expect(isSameComputer([fresh(0), fresh(1500), fresh(3000)], [fresh(5), fresh(1505)])).toBeNull()
    const restarted = readAt(0)
    expect(isSameComputer([one(0), one(1500), restarted(9000)], [one(5), one(1505)])).toBeNull()
    expect(isSameComputer([one(0), one(1500)], [one(5), one(1505)])).toBeNull()
  })
})

it('groups proven pairs, also over a third server', () => {
  expect(groupSameComputers(['a', 'b', 'c', 'd'], [])).toEqual([['a'], ['b'], ['c'], ['d']])
  expect(
    groupSameComputers(
      ['a', 'b', 'c', 'd'],
      [
        ['a', 'd'],
        ['d', 'c']
      ]
    )
  ).toEqual([['a', 'c', 'd'], ['b']])
})
