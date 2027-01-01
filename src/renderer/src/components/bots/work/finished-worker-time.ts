import { useIntlLocale } from '@/i18n/use-translate'
import { useSystemHourCycle } from '@/i18n/use-system-hour-cycle'
import { useNowSnapshot } from '@/lib/window-activity/use-now'
import type { HourCycle } from '#shared/i18n/system-hour-cycle'

export const dayOf = (at: number): number => {
  const date = new Date(at)
  // Counted in UTC, so a day the clocks change is one day too.
  return Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) / 86_400_000
}

/** Today the time, the seven days before it the weekday, else the day and month, with its year once that month nears again. */
export function finishedWorkerTime(
  at: number,
  now: number,
  locale: string,
  hourCycle: HourCycle | undefined
): string {
  const days = dayOf(now) - dayOf(at)
  const format: Intl.DateTimeFormatOptions =
    days <= 0
      ? { hour: 'numeric', minute: '2-digit', hourCycle }
      : days <= 7
        ? { weekday: 'short' }
        : days < 330
          ? { day: 'numeric', month: 'short' }
          : { day: 'numeric', month: 'short', year: 'numeric' }
  return new Intl.DateTimeFormat(locale, format).format(at)
}

export function useFinishedWorkerTime(at: number | undefined): string {
  const locale = useIntlLocale()
  const hourCycle = useSystemHourCycle()
  return useNowSnapshot(
    60_000,
    (now) => (at === undefined ? '' : finishedWorkerTime(at, now, locale, hourCycle)),
    at !== undefined
  )
}
