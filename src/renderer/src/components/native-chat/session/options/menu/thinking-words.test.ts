import { describe, expect, it } from 'vitest'
import { thinkingWords } from './thinking-words'

const words = (...levels: string[]) => {
  const stops = levels.map((value) => ({ value, label: value }))
  return stops.map((stop) =>
    thinkingWords(stop, stops, ((_key: string, english: string) => english) as never)
  )
}

describe('thinkingWords', () => {
  it('names the ends only where the level stands at the end', () => {
    expect(words('low', 'medium', 'high', 'xhigh', 'max')).toEqual([
      'Answers soonest, thinks the least',
      'Thinks where it helps',
      'Thinks longer before it acts',
      'Thinks much longer, and costs more',
      'Thinks the longest, and costs the most'
    ])
    expect(words('minimal', 'low', 'max', 'ultra')).toEqual([
      'Answers soonest, thinks the least',
      null,
      'Thinks much longer, and costs more',
      'Thinks the longest, and costs the most'
    ])
  })
})
