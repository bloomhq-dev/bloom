import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createReaderPresence, READER_IDLE_MS } from './reader-presence'

// The chat's place is written down when presence ends, so a missed or false absence loses it.
function setUp(away: boolean | undefined = true) {
  let active = true
  let changed = (): void => {}
  let input = (): void => {}
  const answer: { away: boolean | undefined } = { away }
  const presence = createReaderPresence({
    readActive: () => active,
    onActive: (listener) => {
      changed = listener
      return () => {}
    },
    onInput: (listener) => {
      input = listener
      return () => {}
    },
    readAway: async () => answer.away
  })
  const seen: boolean[] = []
  presence.subscribe(() => seen.push(presence.read().present))
  return {
    presence,
    seen,
    answer,
    input: () => input(),
    setActive: (value: boolean) => {
      active = value
      changed()
    }
  }
}

describe('reader presence', () => {
  beforeEach(() => vi.useFakeTimers())
  afterEach(() => vi.useRealTimers())

  it('ends two minutes after the last input, and comes back with the next one', async () => {
    const { presence, input } = setUp()
    await vi.advanceTimersByTimeAsync(READER_IDLE_MS - 1000)
    input()
    await vi.advanceTimersByTimeAsync(READER_IDLE_MS - 1000)
    expect(presence.read()).toEqual({ present: true, absences: 0 })
    await vi.advanceTimersByTimeAsync(1000)
    expect(presence.read()).toEqual({ present: false, absences: 1 })
    input()
    expect(presence.read()).toEqual({ present: true, absences: 1 })
  })

  it('goes on while the computer is used inside a web page of the window', async () => {
    const { presence, answer } = setUp(false)
    await vi.advanceTimersByTimeAsync(READER_IDLE_MS * 3)
    expect(presence.read().present).toBe(true)
    answer.away = undefined
    await vi.advanceTimersByTimeAsync(15_000)
    expect(presence.read().present).toBe(false)
  })

  it('ends at once behind another app, whose pointer does not bring it back', async () => {
    const { presence, input, setActive } = setUp()
    setActive(false)
    input()
    expect(presence.read()).toEqual({ present: false, absences: 1 })
    setActive(true)
    expect(presence.read()).toEqual({ present: true, absences: 1 })
  })

  it('counts an absence in which no timer ran, as while the computer slept', () => {
    const { presence, seen, input } = setUp()
    vi.setSystemTime(Date.now() + READER_IDLE_MS * 10)
    input()
    expect(presence.read()).toEqual({ present: true, absences: 1 })
    expect(seen).toEqual([true])
  })
})
