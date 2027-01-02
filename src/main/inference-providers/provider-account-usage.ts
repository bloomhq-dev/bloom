// What each account cost in a period, from the answers Bloom itself passed on, each counted once.
import type { UsageBookPeriod } from '#shared/usage-book/usage-book'
import type { UsagePageAccount } from '#shared/usage-book/usage-page'
import { formatLocalDay, shiftDay } from '../usage/reporting/range-query/usage-calendar-range'
import { lastLimits } from './checks/provider-check'
import { usedCost } from './provider-cost'
import { keptAccounts } from './provider-key-store'
import { readAnswers } from './relay/provider-answer-book'
import { answerLimits } from './relay/provider-answer-limits'

export async function accountsUsage(
  period: UsageBookPeriod,
  now = Date.now()
): Promise<UsagePageAccount[]> {
  const firstDay =
    period.kind === 'days' ? shiftDay(formatLocalDay(new Date(now)), 1 - period.days) : null
  const since = period.kind === 'since' ? (period.since.opencode ?? period.otherwise) : 0
  const [accounts, answers] = await Promise.all([keptAccounts(), readAnswers()])
  const inPeriod = answers.filter(({ at }) =>
    firstDay === null ? at >= since : formatLocalDay(new Date(at)) >= firstDay
  )
  return Promise.all(
    accounts.map(async ({ accountId, name, key }) => {
      // A refusal costs nothing; one that was broken off may, though nobody says how much.
      const asked = inPeriod.filter(
        (answer) =>
          answer.accountId === accountId && (answer.status === 200 || answer.status === null)
      )
      const costs = asked.map(usedCost)
      const check = key === 'saved' ? await lastLimits(accountId) : null
      const minute = answerLimits(accountId, now)
      const limits = [...(check?.limits ?? []), ...minute]
      return {
        accountId,
        name,
        usd: costs.reduce((sum, cost) => sum + (cost?.usd ?? 0), 0),
        requests: asked.reduce((sum, { requests }) => sum + (requests ?? 1), 0),
        reported: costs.length > 0 && costs.every((cost) => cost?.reported === true),
        limits: limits.length > 0 ? { at: check?.at ?? now, limits } : null
      }
    })
  )
}
