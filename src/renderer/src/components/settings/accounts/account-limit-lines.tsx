import type { ReactNode } from 'react'
import { useTranslate, type Translate } from '@/i18n/use-translate'
import { cn } from '@/lib/class-names'
import { validResetAt } from '#shared/agent-usage/rate-limits/rate-limit-reset-format'
import {
  formatUsageTime,
  type UsageClock,
  type UsageLimit
} from '../../status-bar/usage/limits/usage-limits'
import { isUsedUp, LimitBar } from '../../status-bar/usage/limits/account-limits'
import { usePercentText } from '../../status-bar/usage/limits/use-percent-text'
import { normalizeUsagePercentageDisplay } from '#shared/agent-usage/display/usage-percentage-display'
import { useAppStoreKey } from '@/store/use-app-store-keys'
import { AccountLink } from './account-link'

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
                'col-span-full text-right empty:hidden @min-[440px]/panel:col-span-1 @min-[440px]/panel:min-w-[9.25rem]',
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
  retryLabel,
  retrying = false
}: {
  children: ReactNode
  onRetry?: () => void
  retryLabel?: string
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
            {retryLabel ?? t('accounts.limits.tryAgain', 'Try again')}
          </AccountLink>
        </>
      ) : null}
    </p>
  )
}
