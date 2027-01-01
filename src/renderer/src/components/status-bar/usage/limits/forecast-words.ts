import type { LimitForecast } from '#shared/agent-usage/forecast/limit-forecast'
import { dayOf } from '@/components/bots/work/finished-worker-time'
import type { Translate } from '@/i18n/use-translate'
import type { UsageClock } from './usage-limits'

const WEEK_DAYS = 7

/** As exact as an estimate can be: a time today for a short limit, else a part of a day, else a date. */
function usedUpWords(at: number, clock: UsageClock, windowMinutes: number, t: Translate): string {
  const { now, locale, hourCycle } = clock
  if (windowMinutes < 24 * 60) {
    return t('usagePage.forecast.usedUpAt', 'used up around {{time}}', {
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
    return t('usagePage.forecast.usedUpOn', 'used up {{date}}', {
      date: new Intl.DateTimeFormat(locale, { day: 'numeric', month: 'short' }).format(at)
    })
  }
  if (days <= 0) {
    return hour >= 6 && hour < 18
      ? t('usagePage.forecast.today', 'used up today')
      : t('usagePage.forecast.tonight', 'used up tonight')
  }
  const day = new Intl.DateTimeFormat(locale, { weekday: 'long' }).format(spoken)
  if (hour < 6) {
    return t('usagePage.forecast.night', 'used up {{day}} night', { day })
  }
  if (hour < 12) {
    return t('usagePage.forecast.morning', 'used up {{day}} morning', { day })
  }
  return hour < 18
    ? t('usagePage.forecast.afternoon', 'used up {{day}} afternoon', { day })
    : t('usagePage.forecast.evening', 'used up {{day}} evening', { day })
}

export function forecastWords(
  forecast: LimitForecast,
  clock: UsageClock,
  windowMinutes: number,
  t: Translate
): string {
  switch (forecast.kind) {
    case 'used-up':
      return usedUpWords(forecast.at, clock, windowMinutes, t)
    case 'just-lasts':
      return t('usagePage.forecast.justLasts', 'just lasts')
    case 'lasts':
      return t('usagePage.forecast.lasts', 'lasts')
  }
}
