import { formatCurrencyAmount } from '#shared/agent-usage/display/currency-format'
import { clampUsedPercent } from '#shared/agent-usage/display/usage-percentage-display'
import { getBlockedUsageWindows } from '#shared/agent-usage/rate-limits/rate-limit-spent-windows'
import { validResetAt } from '#shared/agent-usage/rate-limits/rate-limit-reset-format'
import type {
  ProviderRateLimits,
  RateLimitBucket,
  RateLimitWindow
} from '#shared/agent-usage/rate-limits/rate-limit-types'
import type { HourCycle } from '#shared/i18n/system-hour-cycle'
import { dayOf } from '@/components/bots/work/finished-worker-time'
import { formatBlockedUsageReason } from '../usage-blocked-reason'
import {
  HIGH_USAGE_PERCENT,
  isModelUsageWindow,
  isScopedUsageWindow,
  usedSections
} from '../usage-headline-sections'
import type { Translate } from '@/i18n/use-translate'
import { limitOutlook, type LimitOutlook } from './forecast-words'

/** Readings come every 15 minutes; two missed ones make the last one old. */
const OLD_READING_MS = 30 * 60_000

export type UsageLimit = {
  id: string
  label: string
  window: RateLimitWindow
  /** Null once its reset passed without a new reading: what was used since is not known. */
  usedPercent: number | null
  /** Money left, for a limit that is told in money. */
  left: string | null
  high: boolean
  /** "resets 17:30". */
  reset: string | null
  /** How much of its period has passed, 0 to 100. */
  passedPercent: number | null
  /** Whether it lasts; null while there is too little to go on. */
  forecast: LimitOutlook | null
  /** Set while another limit that is used up stands in its way. */
  blocked: string | null
}

export type ReadingLimits = {
  /** Why the numbers may be out of date, or are not there. */
  note: string | null
  limits: UsageLimit[]
}

export type UsageClock = {
  now: number
  locale: string
  hourCycle: HourCycle | undefined
}

/** Today the time, in the days around it the weekday too, else the day and month. */
export function formatUsageTime(at: number, { now, locale, hourCycle }: UsageClock): string {
  const days = Math.abs(dayOf(at) - dayOf(now))
  const time = { hour: 'numeric', minute: '2-digit', hourCycle } as const
  return new Intl.DateTimeFormat(
    locale,
    days === 0
      ? time
      : days < 7
        ? { weekday: 'short', ...time }
        : { day: 'numeric', month: 'short' }
  ).format(at)
}

function passedPercent(window: RateLimitWindow, now: number): number | null {
  const resetsAt = validResetAt(window.resetsAt)
  const length = window.windowMinutes * 60_000
  if (resetsAt === null || !(length > 0) || resetsAt - now > length) {
    return null
  }
  return (1 - (resetsAt - now) / length) * 100
}

function limitLabel(
  p: ProviderRateLimits,
  { label, window }: { label: string; window: RateLimitWindow },
  t: Translate
): string {
  if (window === p.session) {
    return window.windowMinutes === 5 * 60
      ? t('statusBar.usage.fiveHours', '5 hours')
      : t('statusBar.usage.session', 'Session')
  }
  if (window === p.weekly) {
    return t('statusBar.usage.week', 'Week')
  }
  // ZCode's is for its tools only, and Cursor's is its plan.
  return window === p.monthly && p.provider !== 'zcode' && p.provider !== 'cursor'
    ? t('statusBar.usage.month', 'Month')
    : label
}

function usageLimit(
  p: ProviderRateLimits,
  section: { label: string; window: RateLimitWindow & Pick<RateLimitBucket, 'amountLeft'> },
  blocker: RateLimitWindow | undefined,
  clock: UsageClock,
  t: Translate
): UsageLimit {
  const { window } = section
  const resetsAt = validResetAt(window.resetsAt)
  const over = resetsAt !== null && resetsAt <= clock.now
  const time = resetsAt === null ? '' : formatUsageTime(resetsAt, clock)
  const usedPercent = over ? null : clampUsedPercent(window.usedPercent)
  const label = limitLabel(p, section, t)
  return {
    id: `${label}:${window.windowMinutes}`,
    label,
    window,
    usedPercent,
    left: over ? null : formatAmountLeft(section.window, clock.locale, t),
    high: usedPercent !== null && usedPercent >= HIGH_USAGE_PERCENT,
    reset:
      resetsAt === null
        ? null
        : over
          ? t('statusBar.usage.resetPassed', 'reset {{time}}, no reading since', { time })
          : t('statusBar.usage.resets', 'resets {{time}}', { time }),
    passedPercent: over ? null : passedPercent(window, clock.now),
    forecast: blocker ? null : limitOutlook(window, clock, t),
    blocked: formatBlockedUsageReason(p, blocker, clock.now, t)
  }
}

function formatAmountLeft(
  { amountLeft }: Pick<RateLimitBucket, 'amountLeft'>,
  locale: string,
  t: Translate
): string | null {
  return amountLeft
    ? t('statusBar.usage.amountLeft', '{{amount}} left', {
        amount: formatCurrencyAmount(amountLeft.amount, amountLeft.currencyCode, locale)
      })
    : null
}

function readingNote(p: ProviderRateLimits, clock: UsageClock, t: Translate): string | null {
  const old = p.status === 'error' || p.error !== null || clock.now - p.updatedAt >= OLD_READING_MS
  return old
    ? t('statusBar.usage.oldReading', 'reading from {{time}}', {
        time: formatUsageTime(p.updatedAt, clock)
      })
    : null
}

/** One reading's limits. One for tools only counts once it gets in the way, unless `every` is asked for. */
export function readingLimits(
  p: ProviderRateLimits,
  clock: UsageClock,
  t: Translate,
  every = false
): ReadingLimits {
  const blocked = getBlockedUsageWindows(p)
  const limits = usedSections(p, t)
    .map((section) => ({
      section,
      limit: usageLimit(p, section, blocked.get(section.window), clock, t)
    }))
    .filter(
      ({ section: { window }, limit }) =>
        every || limit.high || isModelUsageWindow(p, window) || !isScopedUsageWindow(p, window)
    )
    .map(({ limit }) => limit)
  return { limits, note: limits.length > 0 ? readingNote(p, clock, t) : null }
}
