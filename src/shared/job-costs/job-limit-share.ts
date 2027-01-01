// A job's share of its account's limit. The meter counts whole percents for the whole sign-in, so a
// job's dollars at list prices are divided by what one percent has been worth on that sign-in.
import type { JobCostLimit } from '#shared/job-costs/job-cost'
import {
  hasUsageReadingResetChanged,
  type UsageReadingPoint
} from '#shared/agent-usage/rate-limits/usage-readings-types'

/** Shortest first; a job is a share of the first one its account has. */
export const LIMITS: readonly JobCostLimit[] = ['session', 'weekly', 'monthly']

/** Dollars at list prices one percent of a limit is worth; 0 when its meter did not move. */
export type PercentWorth = { limit: JobCostLimit; usdPerPercent: number; rough: boolean }

/** Dollars at list prices that this Bloom's turns used, at the time each turn ended. */
export type SpentAt = { at: number; usd: number }

/** Below this many percents, a stretch's own rounding outweighs what it says. */
const MIN_LEARNED_PERCENT = 5

type MeterSpan = { from: number; to: number; percent: number }

/** Each window's climb. A week is cut into pieces, so one with use outside Bloom does not count for all. */
function climbsOf(points: readonly UsageReadingPoint[], limit: JobCostLimit): MeterSpan[] {
  const spans: { first: UsageReadingPoint; last: UsageReadingPoint }[] = []
  for (const point of points) {
    const current = spans.at(-1)
    const sameWindow =
      current &&
      point[1] >= current.last[1] &&
      !hasUsageReadingResetChanged(current.last[2], point[2])
    const long =
      current && limit !== 'session' && current.last[1] - current.first[1] >= MIN_LEARNED_PERCENT
    if (sameWindow && !long) {
      current.last = point
    } else {
      spans.push({ first: sameWindow ? current.last : point, last: point })
    }
  }
  return spans.map(({ first, last }) => ({
    from: first[0] * 1000,
    to: last[0] * 1000,
    percent: last[1] - first[1]
  }))
}

const spentIn = (spent: readonly SpentAt[], from: number, to: number) =>
  spent.reduce((sum, { at, usd }) => (at >= from && at <= to ? sum + usd : sum), 0)

/** The meter from a moment on, starting at what it stood at then: it is only noted when it moves. */
export function meterSince(
  points: readonly UsageReadingPoint[],
  since: number
): UsageReadingPoint[] {
  const sec = Math.floor(since / 1000)
  const before = points.findLast((point) => point[0] < sec)
  const after = points.filter((point) => point[0] >= sec)
  return before ? [[sec, before[1], before[2]], ...after] : after
}

/** Use outside Bloom only lowers the dollars per percent, so the highest stretch is nearest. */
export function learnedUsdPerPercent(
  points: readonly UsageReadingPoint[],
  spent: readonly SpentAt[],
  limit: JobCostLimit
): number | null {
  const rates = climbsOf(points, limit).flatMap(({ from, to, percent }) => {
    const usd = percent >= MIN_LEARNED_PERCENT ? spentIn(spent, from, to) : 0
    return usd > 0 ? [usd / percent] : []
  })
  return rates.length > 0 ? Math.max(...rates) : null
}

/** What the meter alone proves over a job's span, 0 when it stood still; null when not read around it. */
export function measuredUsdPerPercent(
  points: readonly UsageReadingPoint[],
  spent: readonly SpentAt[],
  span: { from: number; to: number },
  current: UsageReadingPoint | null
): number | null {
  const all = current ? [...points, current] : points
  const before = all.findLast(([sec]) => sec * 1000 <= span.from)
  const after = all.find(([sec]) => sec * 1000 >= span.to)
  if (!before || !after || hasUsageReadingResetChanged(before[2], after[2])) {
    return null
  }
  const percent = after[1] - before[1]
  if (percent <= 0) {
    return percent === 0 ? 0 : null
  }
  const usd = spentIn(spent, span.from, span.to)
  return usd > 0 ? usd / percent : null
}
