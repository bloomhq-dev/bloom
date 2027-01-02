import { useIntlLocale, type Translate } from '@/i18n/use-translate'
import { useSystemHourCycle } from '@/i18n/use-system-hour-cycle'
import { cn } from '@/lib/class-names'
import { modelLimitsOf } from '#shared/agent-usage/rate-limits/model-limits'
import type { ProviderRateLimits } from '#shared/agent-usage/rate-limits/rate-limit-types'
import { usageResetTimes } from '#shared/agent-usage/rate-limits/without-reset-windows'
import { useResetCountdownClock } from '../useResetCountdownClock'
import { readingLimits, type ReadingLimits, type UsageClock, type UsageLimit } from './usage-limits'

const NO_RESETS: readonly number[] = []

export function useUsageClock(reading: ProviderRateLimits | null): UsageClock {
  const locale = useIntlLocale()
  const hourCycle = useSystemHourCycle()
  const now = useResetCountdownClock(reading ? usageResetTimes(reading) : NO_RESETS, true, true)
  return { now, locale, hourCycle }
}

/** The week first, then the weeks of single models, then the short limit: the longest wait comes first. */
function inReadingOrder(reading: ProviderRateLimits, limits: readonly UsageLimit[]): UsageLimit[] {
  const models = modelLimitsOf(reading)
  const rank = ({ window }: UsageLimit): number =>
    window === reading.weekly ? 0 : models.includes(window) ? 1 : window === reading.session ? 2 : 3
  return [...limits].sort((a, b) => rank(a) - rank(b))
}

/** One source for the lines of an account here and in the small window. */
export function accountLimits(
  reading: ProviderRateLimits,
  clock: UsageClock,
  t: Translate,
  // Antigravity has a pool per model; its details name them all.
  every = reading.provider !== 'antigravity'
): ReadingLimits {
  const { note, limits } = readingLimits(reading, clock, t, every)
  return { note, limits: inReadingOrder(reading, limits) }
}

export const isUsedUp = (limit: UsageLimit): boolean =>
  limit.usedPercent !== null && limit.usedPercent >= 100

export function LimitBar({
  limit,
  className
}: {
  limit: UsageLimit
  className?: string
}): React.JSX.Element {
  return (
    <span
      aria-hidden="true"
      className={cn('block h-1.5 min-w-0 overflow-hidden rounded-full bg-foreground/12', className)}
    >
      <span
        className={cn(
          'block h-full rounded-full',
          isUsedUp(limit) ? 'bg-destructive' : 'bg-muted-foreground'
        )}
        style={{ width: `${limit.usedPercent ?? 0}%` }}
      />
    </span>
  )
}

/** What a small row has room for: the short limit only once it gets in the way, or stands alone. */
export function smallRowLimits(
  reading: ProviderRateLimits,
  limits: readonly UsageLimit[]
): readonly UsageLimit[] {
  const long = limits.filter(({ window, high }) => window !== reading.session || high)
  return long.length > 0 ? long : limits
}
