// Made-up people, bots and numbers for the fixtures.
import type { ProviderRateLimits } from '#shared/agent-usage/rate-limits/rate-limit-types'
import type { UsageReadingPoint } from '#shared/agent-usage/rate-limits/usage-readings-types'
import {
  bookTotal,
  type UsageBookAgent,
  type UsageBookRow,
  type UsageBookTokens
} from '#shared/usage-book/usage-book'
import type {
  UsagePageAccount,
  UsagePageAnswer,
  UsagePagePeriod
} from '#shared/usage-book/usage-page'
import { rememberAccountNames } from '#shared/inference-providers/inference-providers'
import type { UsageComputer } from './usage-page-model'

export const HOUR = 3_600_000
export const DAY = 24 * HOUR
export const WEEK_MINUTES = 7 * 24 * 60

export const now = Date.now()
const today = new Date(now).setHours(0, 0, 0, 0)
const startOf = (daysAgo: number): Date => {
  const date = new Date(today)
  date.setDate(date.getDate() - daysAgo)
  return date
}
const dayName = (daysAgo: number): string => {
  const date = startOf(daysAgo)
  return [date.getFullYear(), date.getMonth() + 1, date.getDate()]
    .map((part) => String(part).padStart(2, '0'))
    .join('-')
}

export const reading = (
  provider: ProviderRateLimits['provider'],
  more: Partial<ProviderRateLimits>
): ProviderRateLimits => ({
  provider,
  session: null,
  weekly: null,
  updatedAt: now - 4 * 60_000,
  error: null,
  status: 'ok',
  ...more
})
export const window = (usedPercent: number, windowMinutes: number, leftMs: number) => ({
  usedPercent,
  windowMinutes,
  resetsAt: now + leftMs,
  resetDescription: null
})

/** A meter that climbs by day and rests at night, for two weeks back from now. */
export function climb(usedPercent: number, leftMs: number, before: number): UsageReadingPoint[] {
  const points: UsageReadingPoint[] = []
  for (const [reset, top] of [
    [now + leftMs - 7 * DAY, before],
    [now + leftMs, usedPercent]
  ] as const) {
    const start = reset - 7 * DAY
    const end = Math.min(now, reset)
    const awake = (at: number): number => {
      const hours = Math.floor((at - start) / HOUR)
      let sum = 0
      for (let hour = 0; hour < hours; hour += 1) {
        const clock = new Date(start + hour * HOUR).getHours()
        sum += clock >= 9 && clock < 23 ? 1 : 0
      }
      return sum
    }
    for (let at = start + HOUR; at < end; at += 3 * HOUR) {
      points.push([
        Math.round(at / 1000),
        Math.floor((awake(at) / Math.max(1, awake(end))) * top),
        Math.round(reset / 1000)
      ])
    }
  }
  return points
}

export type Work = {
  agent: UsageBookAgent
  model: string
  project: string | null
  botId: string | null
  itemUid: string | null
  size: number
}
const HERE: Work[] = [
  {
    agent: 'claude',
    model: 'claude-opus-5-5',
    project: 'Atlas',
    botId: 'poppy',
    itemUid: 'maps',
    size: 9
  },
  {
    agent: 'claude',
    model: 'claude-opus-5-5',
    project: 'Storefront',
    botId: 'poppy',
    itemUid: 'sign-in',
    size: 4
  },
  {
    agent: 'claude',
    model: 'claude-sonnet-5-5',
    project: 'Atlas',
    botId: 'coder',
    itemUid: 'maps',
    size: 5
  },
  {
    agent: 'claude',
    model: 'claude-haiku-4-5',
    project: 'Atlas',
    botId: 'reviewer',
    itemUid: 'maps',
    size: 1
  },
  {
    agent: 'claude',
    model: 'claude-opus-5-5',
    project: 'Notes',
    botId: null,
    itemUid: null,
    size: 2
  },
  {
    agent: 'claude',
    model: 'claude-sonnet-5-5',
    project: null,
    botId: null,
    itemUid: null,
    size: 0.4
  },
  {
    agent: 'codex',
    model: 'gpt-5.5-codex',
    project: 'Atlas',
    botId: 'coder',
    itemUid: 'maps',
    size: 4
  },
  {
    agent: 'codex',
    model: 'gpt-5.5-codex',
    project: 'Storefront',
    botId: null,
    itemUid: 'sign-in',
    size: 2
  },
  {
    agent: 'opencode',
    model: 'routerplus/glm-5',
    project: 'Storefront',
    botId: 'fern',
    itemUid: null,
    size: 1.5
  },
  { agent: 'muse', model: 'muse-spark', project: 'Notes', botId: null, itemUid: null, size: 0.6 }
]
const SERVER: Work[] = [
  {
    agent: 'claude',
    model: 'claude-opus-5-5',
    project: 'Atlas',
    botId: 'wren',
    itemUid: 'sync',
    size: 4
  },
  {
    agent: 'claude',
    model: 'claude-sonnet-5-5',
    project: 'Billing',
    botId: 'wren',
    itemUid: null,
    size: 2.5
  },
  {
    agent: 'codex',
    model: 'gpt-5.5-codex',
    project: 'Billing',
    botId: 'wren',
    itemUid: null,
    size: 1.2
  }
]
const PRICE: Record<string, number> = {
  'claude-opus-5-5': 5,
  'claude-sonnet-5-5': 3,
  'claude-haiku-4-5': 1,
  'gpt-5.5-codex': 2
}

/** Busier on weekdays, and slowly more over the months. */
const pace = (daysAgo: number): number => {
  const day = startOf(daysAgo).getDay()
  return (
    (day === 0 || day === 6 ? 0.35 : 1) *
    (1.25 - daysAgo / 150) *
    (1 + 0.25 * Math.sin(daysAgo * 2.1))
  )
}

export function rowsOf(works: readonly Work[], days: number): UsageBookRow[] {
  return works.flatMap((work, index) =>
    Array.from({ length: days }, (_, daysAgo): UsageBookRow => {
      const size = work.size * pace(daysAgo) * (1 + 0.3 * Math.sin(daysAgo + index))
      const tokens: UsageBookTokens = {
        input: Math.round(size * 42_000),
        output: Math.round(size * 61_000),
        cacheRead: Math.round(size * 6_900_000),
        cacheWrite: work.agent === 'claude' ? Math.round(size * 410_000) : 0,
        reasoning: work.agent === 'claude' ? 0 : Math.round(size * 24_000)
      }
      const price = PRICE[work.model]
      return {
        agent: work.agent,
        day: dayName(daysAgo),
        model: work.model,
        projectKey: work.project,
        project: work.project,
        botId: work.botId,
        itemUid: work.itemUid,
        ...tokens,
        requests: Math.round(bookTotal(tokens) / 90_000),
        weight: price
          ? (price *
              (tokens.input +
                1.25 * tokens.cacheWrite +
                0.1 * tokens.cacheRead +
                5 * tokens.output)) /
            1e6
          : null
      }
    })
  )
}

const CLAUDE_LEFT = 2.4 * DAY
const CODEX_LEFT = 4.2 * DAY
const claude = reading('claude', {
  planType: 'max',
  session: window(34, 300, 2.2 * HOUR),
  weekly: window(78, WEEK_MINUTES, CLAUDE_LEFT)
})
const codex = reading('codex', {
  planType: 'plus',
  weekly: window(24, WEEK_MINUTES, CODEX_LEFT)
})

function answer(works: readonly Work[], period: UsagePagePeriod, here: boolean): UsagePageAnswer {
  const days = { now: 5, month: 28, quarter: 84 }[period]
  return {
    agentsOn: ['claude', 'codex', 'opencode', 'muse'],
    rows: rowsOf(works, days),
    hours: [],
    pastLimits: [1, 2, 3, 4, 5].map((back) => ({
      provider: 'claude',
      account: 'default',
      limit: 'weekly',
      resetsAt: now + CLAUDE_LEFT - back * 7 * DAY,
      usedPercent: [0, 71, 84, 66, 58, 62][back] ?? 0
    })),
    fill: null,
    readAt: now - 60_000,
    sinceDay: dayName(190),
    failed: null,
    botNames: {},
    names: {
      bots: { poppy: 'Poppy', coder: 'Coder', reviewer: 'Reviewer', fern: 'Fern', wren: 'Wren' },
      items: {
        maps: 'Maps work without a connection',
        'sign-in': 'New sign-in page',
        sync: 'Sync keeps both versions'
      }
    },
    limits: [
      { reading: claude, name: 'weekly', points: climb(78, CLAUDE_LEFT, 64) },
      { reading: codex, name: 'weekly', points: climb(24, CODEX_LEFT, 31) },
      ...(here
        ? [
            {
              reading: reading('grok', {
                planType: 'SuperGrok',
                monthly: window(41, 30 * 24 * 60, 16 * DAY)
              }),
              name: 'monthly',
              points: []
            },
            {
              reading: reading('token-pass', {
                prepaidBalance: {
                  available: true,
                  entries: [{ currencyCode: 'USD', total: 18.4, granted: 0, toppedUp: 18.4 }]
                }
              }),
              name: null,
              points: []
            }
          ]
        : [])
    ]
  }
}

export function madeUpComputers(period: UsagePagePeriod): UsageComputer[] {
  return [
    { id: 'local', name: 'MacBook Pro', state: 'ready', answer: answer(HERE, period, true) },
    { id: 'studio', name: 'Studio server', state: 'ready', answer: answer(SERVER, period, false) }
  ]
}

/** Limits are known; what used them is not read, or is being read for the first time. */
export function madeUpFirstTime(filling: boolean): UsageComputer[] {
  const full = answer(HERE, 'now', true)
  return [
    {
      id: 'local',
      name: 'MacBook Pro',
      state: 'ready',
      answer: {
        ...full,
        agentsOn: filling ? full.agentsOn : [],
        rows: filling ? full.rows.filter((row) => row.day >= dayName(2)) : [],
        pastLimits: [],
        readAt: null,
        sinceDay: filling ? dayName(2) : null,
        fill: filling
          ? { doneBytes: 214_000_000, totalBytes: 657_000_000, sinceDay: dayName(2) }
          : null
      }
    }
  ]
}

export function madeUpEmpty(): UsageComputer[] {
  return madeUpFirstTime(false).map((computer) => ({
    ...computer,
    answer: computer.answer && { ...computer.answer, limits: [] }
  }))
}

function withLimits(readings: readonly ProviderRateLimits[]): UsageComputer[] {
  return madeUpComputers('now')
    .slice(0, 1)
    .map((computer) => ({
      ...computer,
      answer: computer.answer && {
        ...computer.answer,
        rows: computer.answer.rows.filter(({ agent }) =>
          readings.some(({ provider }) => provider === agent)
        ),
        limits: readings.map((each) => ({
          reading: each,
          name: each.weekly ? 'weekly' : each.monthly ? 'monthly' : null,
          points: each.weekly?.resetsAt
            ? climb(each.weekly.usedPercent, each.weekly.resetsAt - now, 45)
            : []
        }))
      }
    }))
}

export const NEW_SESSION = 4.98 * HOUR
const openCodeGo = reading('opencode-go', {
  session: window(0, 300, NEW_SESSION),
  weekly: window(100, WEEK_MINUTES, 2.87 * DAY),
  monthly: window(51, 30 * 24 * 60, 17.4 * DAY)
})

/** A week alone, all three, and a week that has just begun. */
export const madeUpThreeAgents = (): UsageComputer[] =>
  withLimits([
    reading('claude', { planType: 'max_20x', weekly: window(49, WEEK_MINUTES, 3.5 * DAY) }),
    openCodeGo,
    reading('codex', {
      planType: 'team',
      session: window(0, 300, NEW_SESSION),
      weekly: window(0, WEEK_MINUTES, 6.99 * DAY)
    })
  ])

export const madeUpSevenAgents = (): UsageComputer[] =>
  withLimits([
    reading('claude', {
      planType: 'max_20x',
      session: window(34, 300, 2.2 * HOUR),
      weekly: window(78, WEEK_MINUTES, 2.4 * DAY)
    }),
    reading('codex', {
      planType: 'team',
      session: window(18, 300, 3.1 * HOUR),
      weekly: window(44, WEEK_MINUTES, 3.1 * DAY)
    }),
    openCodeGo,
    reading('grok', { planType: 'SuperGrok', monthly: window(21, 30 * 24 * 60, 14 * DAY) }),
    reading('muse', {
      session: window(9, 300, 4.7 * HOUR),
      weekly: window(12, WEEK_MINUTES, 5 * DAY)
    }),
    reading('routerplus', {
      buckets: [
        {
          id: 'pass',
          name: 'Pass Plus',
          ...window(38, 31 * 24 * 60, 16.6 * DAY),
          amountLeft: { currencyCode: 'USD', amount: 161.2 }
        },
        { id: 'org-monthly-cap', name: 'Monthly cap', ...window(6, 31 * 24 * 60, 20 * DAY) }
      ],
      routerPlus: {
        accounts: [
          {
            providerId: 'routerplus',
            maskedName: 'la•••ey',
            planName: 'Pass Plus',
            limits: [],
            balanceUsd: 7.45,
            spentUsd: null,
            keySpentUsd: null,
            rateLimit: null,
            updatedAt: now,
            failureKind: null
          }
        ],
        usage: { state: 'not-read' }
      }
    }),
    reading('token-pass', {
      prepaidBalance: {
        available: true,
        entries: [{ currencyCode: 'USD', total: 18.4, granted: 0, toppedUp: 18.4 }]
      }
    })
  ])

/** One model through several providers, and older work that names none. */
export function madeUpProviders(): UsageComputer[] {
  const models = [
    'relace/deepseek-ai/DeepSeek-V4.1-Flash-1214',
    'routerplus/deepseek-v4.1-flash-1214',
    'vercel-token-pass/deepseek/deepseek-v4.1-flash-1214',
    'opencode-go/deepseek-v4.1-flash',
    'deepseek-v4.1-flash',
    'routerplus--work01/deepseek/deepseek-v4.1-flash-1214',
    'routerplus--home01/deepseek/deepseek-v4.1-flash-1214'
  ]
  const account = (
    accountId: string,
    name: string,
    usd: number,
    left: number
  ): UsagePageAccount => ({
    accountId,
    name,
    usd,
    requests: 1e6,
    reported: true,
    limits: { at: now - 3 * 60_000, limits: [{ left, of: 50, unit: 'usd', resetsAt: null }] }
  })
  const accounts = [
    account('routerplus--work01', 'Work', 3.12, 37.2),
    account('routerplus--home01', 'Private', 0.84, 49.1)
  ]
  rememberAccountNames(accounts)
  const works = models.map((model, index): Work => ({
    agent: 'opencode',
    model,
    project: index % 2 === 0 ? 'Atlas' : 'Storefront',
    botId: ['fern', 'coder', 'poppy', 'fern', null][index] ?? null,
    itemUid: null,
    size: Math.max(0.5, 3 - index * 0.5)
  }))
  return madeUpComputers('now')
    .slice(0, 1)
    .map((computer) => ({
      ...computer,
      answer: computer.answer && {
        ...computer.answer,
        rows: rowsOf(works, 5),
        accounts,
        limits: computer.answer.limits.filter(({ reading: { provider } }) =>
          ['token-pass'].includes(provider)
        )
      }
    }))
}

/** Claude with its week, and with a model that has a limit of its own. */
export const claudeWeek = (week: number, model: number | null, more = {}): ProviderRateLimits =>
  reading('claude', {
    planType: 'max_20x',
    weekly: window(week, WEEK_MINUTES, 2.9 * DAY),
    fableWeekly:
      model === null ? null : { ...window(model, WEEK_MINUTES, 2.9 * DAY), modelName: 'Fable' },
    ...more
  })
export const MODEL_LIMITS = {
  weekOnly: claudeWeek(54, null),
  weekAndModel: claudeWeek(64, 31),
  modelNearlyUsed: claudeWeek(54, 91),
  modelUsedUp: claudeWeek(64, 100),
  weekUsedUp: claudeWeek(100, 72),
  twoModels: claudeWeek(54, 31, {
    modelWeeklies: [{ ...window(12, WEEK_MINUTES, 2.9 * DAY), modelName: 'Another model' }]
  })
}
export const madeUpModelLimits = (claudeNow: ProviderRateLimits): UsageComputer[] =>
  withLimits([
    claudeNow,
    reading('opencode-go', {
      session: window(8, 300, 2.6 * HOUR),
      weekly: window(35, WEEK_MINUTES, 2.87 * DAY),
      monthly: window(41, 30 * 24 * 60, 15 * DAY)
    })
  ])
