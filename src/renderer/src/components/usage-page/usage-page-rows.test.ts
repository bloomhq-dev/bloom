import { expect, it, vi } from 'vitest'
import { madeUpEveryCase } from './usage-page-every-case.test-fixture'
import { usageSubjects, type UsageComputer } from './usage-page-model'
import { orderUsageRows, usageRow } from './usage-page-rows'
import { costOfWords, subjectName, type UsageWording } from './usage-words'

// A Saturday morning; the made-up data counts from the moment it is loaded.
const NOW = vi.hoisted(() => {
  const morning = new Date(2027, 0, 2, 10).getTime()
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(morning)
  return morning
})

const words: UsageWording = {
  t: (_key, fallback, values) =>
    fallback.replace(/{{(\w+)}}/g, (_, name: string) => String(values?.[name])),
  locale: 'en-US',
  hourCycle: undefined,
  now: NOW
}

const list = (computers: UsageComputer[]) =>
  orderUsageRows(usageSubjects(computers, true).map((subject) => usageRow(subject, words))).map(
    ({ subject, rank, lines, facts }) => [
      subjectName(subject, words.t),
      rank,
      ...lines.map(({ label, state, limit, money }) =>
        [label, state, limit.usedPercent, money].filter((part) => part !== null).join(' ')
      ),
      ...facts.map(({ label, value, note }) => [label, value, note].filter(Boolean).join(' '))
    ]
  )

it('says every case on its own line, the used up and running out first', () => {
  expect(list(madeUpEveryCase())).toEqual([
    ['OpenCode Go', 'used', 'Week used 100', '5 hours ok 0', 'Month ok 37'],
    ['Claude', 'ending', 'Week ending 71', 'Fable ok 8'],
    ['RouterPlus', 'ending', 'Pass ending 32 $176.80 left', 'Credit $0.00 for after the Pass'],
    ['Vercel Token Pass', 'ending', '5 hours ok 0', 'Month ending 29 $3.54 left'],
    ['Codex', 'open', 'Week ok 0', '5 hours ok 0'],
    ['Claude', 'open', 'Week ok 24', '5 hours ok 12'],
    ['DeepSeek', 'money', 'Balance $4.20'],
    ['Relace', 'money', 'Left $18.40', 'Used 36.6k tokens, under 1 cent'],
    ['RouterPlus · Work', 'tokens', 'Used 47.9k tokens'],
    ['Fireworks Nexus', 'tokens', 'Used 47.2k tokens, under 1 cent'],
    ['Grok', 'unread', 'not signed in']
  ])
})

// A spending limit stops paid credit only: with credit it is a line, and never makes the Pass used up.
it('shows the RouterPlus spending limit only while there is credit, and never as used up', () => {
  const computers = madeUpEveryCase()
  const reading = computers[0].answer!.limits.find(
    (limit) => limit.reading.provider === 'routerplus'
  )!.reading
  reading.routerPlus!.accounts[0].balanceUsd = 5
  Object.assign(reading.buckets![1], {
    usedPercent: 100,
    amountLeft: { currencyCode: 'USD', amount: 0 }
  })
  const row = list(computers).find(([name]) => name === 'RouterPlus')
  expect(row).toEqual([
    'RouterPlus',
    'ending',
    'Pass ending 32 $176.80 left',
    'Monthly cap used 100 $0.00 left',
    'Credit $5.00 for after the Pass'
  ])
})

it('says under 1 cent for a little, never about $0.00, and nothing of the sort for none', () => {
  expect([0, 0.004, 0.01].map((usd) => costOfWords(usd, words))).toEqual([
    '$0.00',
    'under 1 cent',
    '$0.01'
  ])
})

// Two rows become one only on proof of one key: the same name or another computer's is none.
it('joins a kept RouterPlus account to the row only where its key is the same', () => {
  const creditHints: (string | null | undefined)[] = []
  const joined = (sameKeyAs: string | undefined, onComputer: number): string[] => {
    const computers = madeUpEveryCase()
    const { accounts, rows } = computers[0].answer!
    const work = { ...accounts![1], ...(sameKeyAs ? { sameKeyAs } : {}) }
    computers[onComputer].answer!.accounts = [work]
    computers[onComputer].answer!.rows.push(
      ...(onComputer === 0 ? [] : rows.filter(({ model }) => model?.includes('--work01')))
    )
    const subject = usageSubjects(computers, true).find(
      ({ provider }) => provider === 'routerplus'
    )!
    creditHints.push(usageRow(subject, words).facts.find(({ id }) => id === 'credit')?.hint)
    return list(computers)
      .map(([name]) => name)
      .filter((name) => name.startsWith('RouterPlus'))
  }
  expect(joined('routerplus', 0)).toEqual(['RouterPlus'])
  expect(joined(undefined, 0)).toEqual(['RouterPlus', 'RouterPlus · Work'])
  expect(joined('another-setup', 0)).toEqual(['RouterPlus', 'RouterPlus · Work'])
  // The note at the money counts both of the joined rows, and only then.
  expect(creditHints).toEqual(['Used 28.7M tokens', null, null])
})
