// One computer's answer for the Stats & usage page.
import type {
  ProviderRateLimits,
  RateLimitWindow
} from '../agent-usage/rate-limits/rate-limit-types'
import type { UsageReadingPoint } from '../agent-usage/rate-limits/usage-readings-types'
import { getUsageWindowSections } from '../agent-usage/display/usage-provider-windows'
import type { ProviderAccountState } from '../inference-providers/provider-accounts'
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

/** One account of a provider Bloom sets up, over the same time as the rows. */
export type UsagePageAccount = {
  accountId: string
  name: string
  usd: number
  /** How many answers `usd` is about. */
  requests: number
  /** The provider said what each of them cost; else its published prices. */
  reported: boolean
  limits: ProviderAccountState['limits']
  /** The provider in OpenCode's own settings on that computer that uses this very key. */
  sameKeyAs?: string
}

export type UsagePageAnswer = UsageBookView & {
  names: UsageBookNames
  limits: UsagePageLimit[]
  /** Left out by a Bloom from before the accounts. */
  accounts?: UsagePageAccount[]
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
