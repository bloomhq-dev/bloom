// One computer's answer for the Stats & usage page.
import type {
  ProviderRateLimits,
  RateLimitWindow
} from '../agent-usage/rate-limits/rate-limit-types'
import type { UsageReadingPoint } from '../agent-usage/rate-limits/usage-readings-types'
import { getUsageWindowSections } from '../agent-usage/display/usage-provider-windows'
import type { UsageBookNames, UsageBookView } from './usage-book'

/** `now` is the running week or month of each limit. */
export type UsagePagePeriod = 'now' | 'month' | 'quarter'

export const USAGE_PAGE_DAYS = { month: 28, quarter: 84 } as const

export type UsagePageLimit = {
  reading: ProviderRateLimits
  /** The limit the page follows, as its readings are named; null for an account told only in money. */
  name: string | null
  /** What the meter stood at over the last two weeks. */
  points: UsageReadingPoint[]
}

export type UsagePageAnswer = UsageBookView & {
  names: UsageBookNames
  limits: UsagePageLimit[]
}

const DAY_MINUTES = 24 * 60

/** The limit that decides the plan: a week or a month of everything, before five hours or one model. */
export function leadingLimit(
  reading: ProviderRateLimits
): { name: string; window: RateLimitWindow } | null {
  const { weekly, monthly, session } = reading
  const plain = weekly
    ? { name: 'weekly', window: weekly }
    : monthly
      ? { name: 'monthly', window: monthly }
      : null
  if (plain) {
    return plain
  }
  const buckets = getUsageWindowSections(reading).flatMap((section) =>
    section.kind === 'bucket'
      ? [{ name: section.window.id ?? section.name, window: section.window }]
      : []
  )
  return (
    buckets.find(({ window }) => window.windowMinutes > DAY_MINUTES) ??
    (session ? { name: 'session', window: session } : (buckets[0] ?? null))
  )
}

/** Null without a reset that is still to come. */
export function limitStart(
  { resetsAt, windowMinutes }: RateLimitWindow,
  now: number
): number | null {
  return resetsAt !== null && resetsAt > now && windowMinutes > 0
    ? resetsAt - windowMinutes * 60_000
    : null
}
