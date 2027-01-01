import type { UsagePagePeriod } from '#shared/usage-book/usage-page'
import { usedBefore, type UsageChartBar } from './usage-chart-data'
import type { UsageSubject } from './usage-page-model'
import { percentWords, type UsageWording } from './usage-words'

/** Smaller than this is the same, as meters count whole percents. */
const SAME_SHARE = 0.1
const MIN_DAYS_TO_COMPARE = 28

const sum = (values: readonly number[]): number => values.reduce((all, value) => all + value, 0)

/** More or less than before, in one line; null while there is nothing to compare with. */
export function usageTrend(
  subject: UsageSubject,
  bars: readonly UsageChartBar[],
  period: UsagePagePeriod,
  sinceDay: string | null,
  { t, now, locale }: UsageWording
): string | null {
  if (period === 'now') {
    const before = usedBefore(subject, now)
    const used = subject.limit?.window.usedPercent
    if (
      before === null ||
      used === undefined ||
      (subject.limit?.window.windowMinutes ?? 0) < 1440
    ) {
      return null
    }
    const percent = percentWords(before, locale)
    return Math.abs(used - before) < 2
      ? t('usagePage.trend.sameWeek', 'About the same as last week at this moment.')
      : used > before
        ? t('usagePage.trend.moreWeek', 'More than last week: {{percent}} at the same moment.', {
            percent
          })
        : t('usagePage.trend.lessWeek', 'Less than last week: {{percent}} at the same moment.', {
            percent
          })
  }
  const firstDay = sinceDay === null ? now : new Date(`${sinceDay}T00:00:00`).getTime()
  if (period === 'month') {
    if (now - firstDay < (MIN_DAYS_TO_COMPARE - 1) * 24 * 3_600_000) {
      return null
    }
    const early = sum(bars.slice(0, 14).map((bar) => bar.total))
    const late = sum(bars.slice(14).map((bar) => bar.total))
    return early === 0
      ? null
      : Math.abs(late / early - 1) < SAME_SHARE
        ? t('usagePage.trend.sameFortnight', 'The last two weeks were like the two before.')
        : late > early
          ? t('usagePage.trend.busier', 'The last two weeks were busier than the two before.')
          : t('usagePage.trend.quieter', 'The last two weeks were quieter than the two before.')
  }
  // The running week is not over, so it cannot be compared.
  const whole = bars.slice(0, -1)
  const first = sum(whole.slice(0, 4).map((bar) => bar.total)) / 4
  const last = sum(whole.slice(-4).map((bar) => bar.total)) / 4
  if (firstDay > (whole[0]?.from ?? 0) + 7 * 24 * 3_600_000 || first === 0) {
    return null
  }
  return Math.abs(last / first - 1) < SAME_SHARE
    ? t('usagePage.trend.steady', 'A week now takes about as much as it did three months ago.')
    : last > first
      ? t(
          'usagePage.trend.growing',
          'It is getting more: a week now takes more than it did three months ago.'
        )
      : t(
          'usagePage.trend.shrinking',
          'It is getting less: a week now takes less than it did three months ago.'
        )
}
