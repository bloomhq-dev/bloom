import { clampUsedPercent } from '#shared/agent-usage/display/usage-percentage-display'
import { forecastLimit, type LimitForecast } from '#shared/agent-usage/forecast/limit-forecast'
import { validResetAt } from '#shared/agent-usage/rate-limits/rate-limit-reset-format'
import type { RateLimitWindow } from '#shared/agent-usage/rate-limits/rate-limit-types'
import { dayOf } from '@/components/bots/work/finished-worker-time'
import type { Translate } from '@/i18n/use-translate'
import type { UsageClock } from './usage-limits'

const WEEK_DAYS = 7
/** Under this a limit has plenty left, however short ago it began. */
const HARDLY_USED_PERCENT = 3
/** And so it has when at this pace half of it is left at its reset. */
const PLENTY_AT_RESET_PERCENT = 50

export type LimitOutlook = {
  kind: 'used' | 'plenty' | LimitForecast['kind']
  words: string
  /** When it runs out, or for one that is used up, when it resets. */
  at: number | null
}

/** As exact as an estimate can be: a time today for a short limit, else a part of a day, else a date. */
function runsOutWords(at: number, clock: UsageClock, windowMinutes: number, t: Translate): string {
  const { now, locale, hourCycle } = clock
  if (windowMinutes < 24 * 60) {
    return t('usagePage.forecast.runsOutAt', 'runs out around {{time}}', {
      time: new Intl.DateTimeFormat(locale, {
        hour: 'numeric',
        minute: '2-digit',
        hourCycle
      }).format(Math.round(at / 600_000) * 600_000)
    })
  }
  const hour = new Date(at).getHours()
  // The small hours are the night of the day before.
  const spoken = hour < 6 ? at - 6 * 60 * 60_000 : at
  const days = dayOf(spoken) - dayOf(now)
  if (days >= WEEK_DAYS) {
    return t('usagePage.forecast.runsOutOn', 'runs out {{date}}', {
      date: new Intl.DateTimeFormat(locale, { day: 'numeric', month: 'short' }).format(at)
    })
  }
  if (days <= 0) {
    return hour >= 6 && hour < 18
      ? t('usagePage.forecast.today', 'runs out today')
      : t('usagePage.forecast.tonight', 'runs out tonight')
  }
  const day = new Intl.DateTimeFormat(locale, { weekday: 'long' }).format(spoken)
  if (hour < 6) {
    return t('usagePage.forecast.night', 'runs out {{day}} night', { day })
  }
  if (hour < 12) {
    return t('usagePage.forecast.morning', 'runs out {{day}} morning', { day })
  }
  return hour < 18
    ? t('usagePage.forecast.afternoon', 'runs out {{day}} afternoon', { day })
    : t('usagePage.forecast.evening', 'runs out {{day}} evening', { day })
}

export function forecastWords(
  forecast: LimitForecast,
  clock: UsageClock,
  windowMinutes: number,
  t: Translate
): string {
  switch (forecast.kind) {
    case 'used-up':
      return runsOutWords(forecast.at, clock, windowMinutes, t)
    case 'just-lasts':
      return t('usagePage.forecast.justLasts', 'just lasts')
    case 'lasts':
      return t('usagePage.forecast.lasts', 'lasts')
  }
}

function usedUntilWords(
  at: number | null,
  clock: UsageClock,
  windowMinutes: number,
  t: Translate
): string {
  if (at === null) {
    return t('usagePage.forecast.used', 'used up')
  }
  const days = dayOf(at) - dayOf(clock.now)
  const options: Intl.DateTimeFormatOptions =
    days <= 0 || (windowMinutes > 0 && windowMinutes < 24 * 60)
      ? { hour: 'numeric', minute: '2-digit', hourCycle: clock.hourCycle }
      : days < WEEK_DAYS
        ? { weekday: 'long' }
        : { day: 'numeric', month: 'short' }
  return t('usagePage.forecast.usedUntil', 'used up until {{time}}', {
    time: new Intl.DateTimeFormat(clock.locale, options).format(at)
  })
}

/** Whether a limit lasts, in words; null while there is too little to go on. */
export function limitOutlook(
  window: RateLimitWindow,
  clock: UsageClock,
  t: Translate
): LimitOutlook | null {
  const resetsAt = validResetAt(window.resetsAt)
  if (resetsAt !== null && resetsAt <= clock.now) {
    return null
  }
  const used = clampUsedPercent(window.usedPercent)
  if (used >= 100) {
    return {
      kind: 'used',
      words: usedUntilWords(resetsAt, clock, window.windowMinutes, t),
      at: resetsAt
    }
  }
  const forecast = forecastLimit(window, clock.now)
  if (
    used < HARDLY_USED_PERCENT ||
    (forecast?.kind === 'lasts' && forecast.percentAtReset <= PLENTY_AT_RESET_PERCENT)
  ) {
    return { kind: 'plenty', words: t('usagePage.forecast.plenty', 'plenty left'), at: null }
  }
  return (
    forecast && {
      kind: forecast.kind,
      words: forecastWords(forecast, clock, window.windowMinutes, t),
      at: forecast.kind === 'used-up' ? forecast.at : null
    }
  )
}
