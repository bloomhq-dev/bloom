// Which limits of an agent the page shows, and which one says it for the whole agent.
import type {
  ProviderRateLimits,
  RateLimitWindow
} from '#shared/agent-usage/rate-limits/rate-limit-types'
import { leadingLimit } from '#shared/usage-book/usage-page'
import { readingLimits, type UsageLimit } from '../status-bar/usage/limits/usage-limits'
import {
  isModelUsageWindow,
  isScopedUsageWindow
} from '../status-bar/usage/usage-headline-sections'
import type { UsageWording } from './usage-words'

const DAY_MINUTES = 24 * 60
const WORST_FIRST = ['used', 'used-up', 'just-lasts', 'lasts', 'plenty'] as const
/** RouterPlus's own spending limits: they stop paid credit only, never its Pass. */
const CREDIT_CAPS: ReadonlySet<string> = new Set([
  'key-limit',
  'key-monthly-cap',
  'org-monthly-cap'
])

const isCreditCap = (p: ProviderRateLimits, window: RateLimitWindow): boolean =>
  p.provider === 'routerplus' &&
  (p.buckets ?? []).some((bucket) => bucket === window && CREDIT_CAPS.has(bucket.id ?? ''))

const passHasRoom = (p: ProviderRateLimits): boolean =>
  (p.buckets ?? []).some((bucket) => bucket.id === 'pass' && bucket.usedPercent < 100)

/** A limit of one model or pool says nothing about the rest of the agent. */
function isOfEverything(p: ProviderRateLimits, { window }: UsageLimit): boolean {
  return (
    !isScopedUsageWindow(p, window) &&
    !(isCreditCap(p, window) && passHasRoom(p)) &&
    (window === p.session ||
      window === p.weekly ||
      window === p.monthly ||
      p.provider === 'routerplus' ||
      window === leadingLimit(p)?.window)
  )
}

/** The week first, each model beside it, then the short limit, the month and the rest. */
function place(p: ProviderRateLimits, { window }: UsageLimit): number {
  if (isModelUsageWindow(p, window)) {
    return 1
  }
  const days = window.windowMinutes / DAY_MINUTES
  if (!(days > 0) || days > 31 || isScopedUsageWindow(p, window)) {
    return 4
  }
  return days < 1 ? 2 : days > 8 ? 3 : days >= 5 ? 0 : 4
}

/** In the order they stand. A spending limit is left out while there is no credit to spend. */
export function pageLimits(reading: ProviderRateLimits, words: UsageWording): UsageLimit[] {
  const noCredit = reading.routerPlus?.accounts[0]?.balanceUsd === 0
  return readingLimits(reading, words, words.t)
    .limits.filter(({ window }) => !(noCredit && isCreditCap(reading, window)))
    .toSorted((a, b) => place(reading, a) - place(reading, b))
}

/** The limit that ends the work first, or keeps it waiting longest. */
export function decidingLimit(reading: ProviderRateLimits, words: UsageWording): UsageLimit | null {
  const limits = pageLimits(reading, words).filter((limit) => isOfEverything(reading, limit))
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

export type LimitState = 'used' | 'ending' | 'ok'

/** Used up, runs out before its reset at this pace, or neither. */
export const limitState = ({ usedPercent, forecast }: UsageLimit): LimitState =>
  (usedPercent ?? 0) >= 100 ? 'used' : forecast?.kind === 'used-up' ? 'ending' : 'ok'

/** For the order: what is used up comes first, what lasts last. */
export const endsAt = ({ forecast }: UsageLimit): number =>
  forecast?.kind === 'used'
    ? 0
    : forecast?.kind === 'used-up'
      ? (forecast.at ?? 0)
      : Number.MAX_SAFE_INTEGER
