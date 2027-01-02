// Every case the list of providers and limits has, made up.
import type { ProviderRateLimits } from '#shared/agent-usage/rate-limits/rate-limit-types'
import type { UsagePageAccount, UsagePageAnswer } from '#shared/usage-book/usage-page'
import { rememberAccountNames } from '#shared/inference-providers/inference-providers'
import type { UsageComputer } from './usage-page-model'
import {
  claudeWeek,
  climb,
  DAY,
  HOUR,
  madeUpComputers,
  NEW_SESSION,
  now,
  reading,
  rowsOf,
  WEEK_MINUTES,
  window,
  type Work
} from './usage-page-made-up.test-fixture'

/** Every case of the list: one to three limits, a model's own, used up, prepaid money, a pass with
 *  money, no limit known, two accounts of one agent, nothing used yet and one that needs a sign-in. */
export function madeUpEveryCase(): UsageComputer[] {
  const passReset = now + 27 * DAY
  const bucket = (id: string, name: string, used: number, left: number, usd: number) => ({
    id,
    name,
    ...window(used, 31 * 24 * 60, left),
    amountLeft: { currencyCode: 'USD', amount: usd }
  })
  const here = [
    claudeWeek(71, 8),
    reading('codex', {
      planType: 'team',
      session: window(0, 300, NEW_SESSION),
      weekly: window(0, WEEK_MINUTES, 6.99 * DAY)
    }),
    reading('opencode-go', {
      session: window(0, 300, NEW_SESSION),
      weekly: window(100, WEEK_MINUTES, 1.65 * DAY),
      monthly: window(37, 30 * 24 * 60, 17 * DAY)
    }),
    reading('token-pass', {
      session: window(0, 300, 0.1 * HOUR),
      monthly: window(29, 30 * 24 * 60, 24 * DAY),
      planCredit: { currencyCode: 'USD', remaining: 3.54, total: 5, resetsAt: now + 24 * DAY }
    }),
    reading('routerplus', {
      planType: 'Pass Plus',
      buckets: [
        bucket('pass', 'Pass Plus', 32, passReset - now, 176.8),
        bucket('org-monthly-cap', 'Monthly cap', 0, 29 * DAY, 1)
      ],
      routerPlus: {
        accounts: [
          {
            providerId: 'routerplus',
            maskedName: 'la•••ey',
            planName: 'Pass Plus',
            limits: [],
            balanceUsd: 0,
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
    reading('deepseek', {
      prepaidBalance: {
        available: true,
        entries: [{ currencyCode: 'USD', total: 4.2, granted: 0, toppedUp: 4.2 }]
      }
    }),
    reading('grok', {
      status: 'error',
      error: 'Sign in required',
      usageMetadata: { failureKind: 'missing-credentials' }
    })
  ]
  const server = reading('claude', {
    planType: 'pro',
    session: window(12, 300, 2.7 * HOUR),
    weekly: window(24, WEEK_MINUTES, 4.7 * DAY)
  })
  const opencode = (model: string, size: number): Work => ({
    agent: 'opencode',
    model,
    project: 'Storefront',
    botId: 'fern',
    itemUid: null,
    size
  })
  const accounts: UsagePageAccount[] = [
    {
      accountId: 'relace',
      name: 'Main',
      usd: 0,
      requests: 1e6,
      reported: false,
      limits: {
        at: now - 2 * 60_000,
        limits: [{ left: 18.4, of: null, unit: 'usd', resetsAt: null }]
      }
    },
    {
      accountId: 'routerplus--work01',
      name: 'Work',
      usd: 0,
      requests: 1e6,
      reported: true,
      limits: null
    }
  ]
  rememberAccountNames(accounts)
  const limitsOf = (readings: readonly ProviderRateLimits[]): UsagePageAnswer['limits'] =>
    readings.map((each) => ({
      reading: each,
      name: each.weekly ? 'weekly' : each.monthly ? 'monthly' : null,
      points: each.weekly?.resetsAt
        ? climb(each.weekly.usedPercent, each.weekly.resetsAt - now, 45)
        : []
    }))
  const computers = madeUpComputers('now')
  return computers.map((computer, index) => ({
    ...computer,
    answer: computer.answer && {
      ...computer.answer,
      pastLimits: [],
      accounts: index === 0 ? accounts : [],
      limits: limitsOf(index === 0 ? here : [server]),
      rows:
        index === 0
          ? [
              ...computer.answer.rows.filter(
                ({ agent }) => agent === 'claude' || agent === 'codex'
              ),
              ...rowsOf(
                [
                  opencode('opencode-go/deepseek-v4.1-flash', 1.2),
                  opencode('vercel-token-pass/deepseek/deepseek-v4.1-flash-1214', 0.4),
                  opencode('routerplus/deepseek/deepseek-v4.1-flash-1214', 0.8),
                  opencode('relace/deepseek-ai/DeepSeek-V4.1-Flash-1214', 0.001),
                  opencode('routerplus--work01/deepseek/deepseek-v4.1-flash-1214', 0.0012),
                  opencode('fireworks-nexus/deepseek-v4p1-flash-1214', 0.0011)
                ],
                5
              )
            ]
          : computer.answer.rows.filter(({ agent }) => agent === 'claude')
    }
  }))
}
