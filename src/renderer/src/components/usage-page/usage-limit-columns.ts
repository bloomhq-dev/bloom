// Which limit says it for the whole agent, and in which column each one stands.
import type { ProviderRateLimits } from '#shared/agent-usage/rate-limits/rate-limit-types'
import { leadingLimit } from '#shared/usage-book/usage-page'
import { readingLimits, type UsageLimit } from '../status-bar/usage/limits/usage-limits'
import { isScopedUsageWindow } from '../status-bar/usage/usage-headline-sections'
import type { UsageWording } from './usage-words'

export const LIMIT_COLUMNS = ['week', 'hours', 'month', 'other'] as const
export type LimitColumn = (typeof LIMIT_COLUMNS)[number]

const DAY_MINUTES = 24 * 60
const WORST_FIRST = ['used', 'used-up', 'just-lasts', 'lasts', 'plenty'] as const

/** A limit of one model or pool says nothing about the rest of the agent. */
function isOfEverything(p: ProviderRateLimits, { window }: UsageLimit): boolean {
  return (
    !isScopedUsageWindow(p, window) &&
    (window === p.session ||
      window === p.weekly ||
      window === p.monthly ||
      p.provider === 'routerplus' ||
      window === leadingLimit(p)?.window)
  )
}

/** The limit that ends the work first, or keeps it waiting longest. */
export function decidingLimit(reading: ProviderRateLimits, words: UsageWording): UsageLimit | null {
  const limits = readingLimits(reading, words, words.t).limits.filter((limit) =>
    isOfEverything(reading, limit)
  )
  for (const kind of WORST_FIRST) {
    const at = (limit: UsageLimit): number => limit.forecast?.at ?? Number.MAX_SAFE_INTEGER
    const [first] = limits
      .filter(({ forecast }) => forecast?.kind === kind)
      .sort((a, b) => (kind === 'used' ? at(b) - at(a) : at(a) - at(b)))
    if (first) {
      return first
    }
  }
  return null
}

function columnOf(p: ProviderRateLimits, { window }: UsageLimit): LimitColumn {
  const days = window.windowMinutes / DAY_MINUTES
  if (!(days > 0) || days > 31 || isScopedUsageWindow(p, window)) {
    return 'other'
  }
  return days < 1 ? 'hours' : days > 8 ? 'month' : days >= 5 ? 'week' : 'other'
}

/** A second limit of the same length goes to the last column. */
export function limitsByColumn(
  reading: ProviderRateLimits,
  words: UsageWording
): Map<LimitColumn, UsageLimit[]> {
  const columns = new Map<LimitColumn, UsageLimit[]>()
  for (const limit of readingLimits(reading, words, words.t).limits) {
    const own = columnOf(reading, limit)
    const column = columns.has(own) ? 'other' : own
    columns.set(column, [...(columns.get(column) ?? []), limit])
  }
  return columns
}

export const endsEarly = ({ usedPercent, forecast }: UsageLimit): boolean =>
  (usedPercent ?? 0) >= 100 || forecast?.kind === 'used-up'
