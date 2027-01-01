import { formatCurrencyAmount } from '#shared/agent-usage/display/currency-format'
import { forecastLimit, type LimitForecast } from '#shared/agent-usage/forecast/limit-forecast'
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
import { isScopedUsageWindow, usedSections } from '../usage-headline-sections'
import type { Translate } from '@/i18n/use-translate'
import { forecastWords } from './forecast-words'

/** Used % from which a limit counts as nearly used up. */
const HIGH_PERCENT = 85
/** Readings come every 15 minutes; two missed ones make the last one old. */
const OLD_READING_MS = 30 * 60_000

export type UsageLimit = {
  id: string
  label: string
  /** Null once its reset passed without a new reading: what was used since is not known. */
  usedPercent: number | null
  /** Money left, for a limit that is told in money. */
  left: string | null
  high: boolean
  /** "resets 17:30". */
  reset: string | null
  /** How much of its period has passed, 0 to 100. */
  passedPercent: number | null
  /** At the pace so far; null while there is too little to go on. */
  forecast: { kind: LimitForecast['kind']; words: string } | null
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
  const forecast = blocker ? null : forecastLimit(window, clock.now)
  const label =
    window === p.session
      ? t('statusBar.usage.session', 'Session')
      : window === p.weekly
        ? t('statusBar.usage.week', 'Week')
        : section.label
  return {
    id: `${label}:${window.windowMinutes}`,
    label,
    usedPercent,
    left: over ? null : formatAmountLeft(section.window, clock.locale, t),
    high: usedPercent !== null && usedPercent >= HIGH_PERCENT,
    reset:
      resetsAt === null
        ? null
        : over
          ? t('statusBar.usage.resetPassed', 'reset {{time}}, no reading since', { time })
          : t('statusBar.usage.resets', 'resets {{time}}', { time }),
    passedPercent: over ? null : passedPercent(window, clock.now),
    forecast: forecast && {
      kind: forecast.kind,
      words: forecastWords(forecast, clock, window.windowMinutes, t)
    },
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

/** One reading's limits. Those of a single model only count once they get in the way, unless `every` is asked for. */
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
    .filter(({ section, limit }) => every || limit.high || !isScopedUsageWindow(p, section.window))
    .map(({ limit }) => limit)
  return { limits, note: limits.length > 0 ? readingNote(p, clock, t) : null }
}

/** One of a reading's limits, by its window. */
export function readingLimit(
  p: ProviderRateLimits,
  window: RateLimitWindow,
  clock: UsageClock,
  t: Translate
): UsageLimit | null {
  const section = usedSections(p, t).find((each) => each.window === window)
  return section ? usageLimit(p, section, getBlockedUsageWindows(p).get(window), clock, t) : null
}
