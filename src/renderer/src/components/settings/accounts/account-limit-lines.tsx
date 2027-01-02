import type { ReactNode } from 'react'
import { useIntlLocale, useTranslate, type Translate } from '@/i18n/use-translate'
import { cn } from '@/lib/class-names'
import { validResetAt } from '#shared/agent-usage/rate-limits/rate-limit-reset-format'
import { modelLimitsOf } from '#shared/agent-usage/rate-limits/model-limits'
import type { ProviderRateLimits } from '#shared/agent-usage/rate-limits/rate-limit-types'
import { useSystemHourCycle } from '@/i18n/use-system-hour-cycle'
import {
  formatUsageTime,
  readingLimits,
  type ReadingLimits,
  type UsageClock,
  type UsageLimit
} from '../../status-bar/usage/limits/usage-limits'
import { usePercentText } from '../../status-bar/usage/limits/use-percent-text'
import { normalizeUsagePercentageDisplay } from '#shared/agent-usage/display/usage-percentage-display'
import { useAppStoreKey } from '@/store/use-app-store-keys'
import { AccountLink } from './account-link'
import { useResetCountdownClock } from '../../status-bar/usage/useResetCountdownClock'
import { usageResetTimes } from '#shared/agent-usage/rate-limits/without-reset-windows'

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
  t: Translate
): ReadingLimits {
  const { note, limits } = readingLimits(
    reading,
    clock,
    t,
    // Antigravity has a pool per model; its details name them all.
    reading.provider !== 'antigravity'
  )
  return { note, limits: inReadingOrder(reading, limits) }
}

export const isUsedUp = (limit: UsageLimit): boolean =>
  limit.usedPercent !== null && limit.usedPercent >= 100

/** When a limit is free or counts from zero again; null while that is not known. */
export function limitResetWords(limit: UsageLimit, clock: UsageClock, t: Translate): string | null {
  if (limit.usedPercent === null) {
    return limit.reset
  }
  const resetsAt = validResetAt(limit.window.resetsAt)
  if (resetsAt === null) {
    return null
  }
  const time = formatUsageTime(resetsAt, clock)
  return isUsedUp(limit)
    ? t('accounts.limits.freeAgain', 'free again {{time}}', { time })
    : t('accounts.limits.startsAgain', 'starts again {{time}}', { time })
}

/** "63% used", or "37% left" for who chose to see what remains. */
export function useUsedText(): (usedPercent: number) => string {
  const t = useTranslate()
  const percentText = usePercentText()
  const display = normalizeUsagePercentageDisplay(useAppStoreKey('usagePercentageDisplay'))
  return (usedPercent) =>
    display === 'used'
      ? t('accounts.limits.used', '{{percent}} used', { percent: percentText(usedPercent) })
      : percentText(usedPercent)
}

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

/** Each limit on a line of its own: what it is, how much is used, and when it starts again. */
export function AccountLimitLines({
  limits,
  clock,
  refreshing = false
}: {
  limits: readonly UsageLimit[]
  clock: UsageClock
  refreshing?: boolean
}): React.JSX.Element {
  const t = useTranslate()
  const usedText = useUsedText()
  return (
    <ul
      aria-busy={refreshing || undefined}
      className={cn(
        'grid grid-cols-[auto_minmax(2.5rem,1fr)_auto] items-center gap-x-2.5 gap-y-1 text-xs tabular-nums @min-[440px]/panel:grid-cols-[auto_minmax(2.5rem,1fr)_auto_auto]',
        refreshing && 'motion-safe:animate-pulse'
      )}
    >
      {limits.map((limit) => {
        const usedUp = isUsedUp(limit)
        return (
          <li key={limit.id} className={cn('col-span-full grid grid-cols-subgrid items-center')}>
            <span className="max-w-36 text-muted-foreground wrap-break-word">{limit.label}</span>
            <LimitBar limit={limit} className={limit.blocked ? 'opacity-50' : undefined} />
            <span
              className={cn('min-w-[3.9rem] text-right', usedUp && 'font-medium text-destructive')}
            >
              {limit.usedPercent === null
                ? t('accounts.limits.notRead', 'not read')
                : usedUp
                  ? t('accounts.limits.usedUp', 'used up')
                  : usedText(limit.usedPercent)}
            </span>
            <span
              className={cn(
                'col-span-full text-right empty:hidden @min-[440px]/panel:col-span-1 @min-[440px]/panel:min-w-[8.25rem]',
                usedUp ? 'font-medium text-destructive' : 'text-muted-foreground'
              )}
            >
              {[limit.left, limitResetWords(limit, clock, t)].filter(Boolean).join(' · ')}
            </span>
            {limit.blocked ? <span className="sr-only">{limit.blocked}</span> : null}
          </li>
        )
      })}
    </ul>
  )
}

/** For an account that only answers after a new sign-in. */
export function SignInForUsageNote(): React.JSX.Element {
  const t = useTranslate()
  return (
    <AccountUsageNote>
      {t('accounts.limits.signInAgain', 'Sign in again to see what is left.')}
    </AccountUsageNote>
  )
}

/** Words where there is no number, and the one thing that can be done about it. */
export function AccountUsageNote({
  children,
  onRetry,
  retrying = false
}: {
  children: ReactNode
  onRetry?: () => void
  retrying?: boolean
}): React.JSX.Element {
  const t = useTranslate()
  return (
    <p className="text-xs text-muted-foreground [overflow-wrap:anywhere]">
      {children}
      {onRetry ? (
        <>
          {' '}
          <AccountLink aria-disabled={retrying || undefined} onClick={() => !retrying && onRetry()}>
            {t('accounts.limits.tryAgain', 'Try again')}
          </AccountLink>
        </>
      ) : null}
    </p>
  )
}
