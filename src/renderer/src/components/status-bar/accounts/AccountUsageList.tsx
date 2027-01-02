import React, { createContext, useContext, useEffect, useRef } from 'react'
import { useTranslate } from '@/i18n/use-translate'
import { cn } from '@/lib/class-names'
import type { ProviderRateLimits } from '#shared/agent-usage/rate-limits/rate-limit-types'
import { modelLimitsOf } from '#shared/agent-usage/rate-limits/model-limits'
import { validResetAt } from '#shared/agent-usage/rate-limits/rate-limit-reset-format'
import { usageAfterReset } from '#shared/agent-usage/display/usage-after-reset'
import type { UsagePercentageDisplay } from '#shared/agent-usage/display/usage-percentage-display'
import {
  createPoolGroupLabelIndex,
  isGroupedUsagePool
} from '#shared/agent-usage/display/grouped-usage-pool'
import { hasUsageData } from '#shared/agent-usage/display/usage-provider-windows'
import { InlineUsageSkeleton } from '../usage/InlineProviderUsage'
import {
  accountLimits,
  isUsedUp,
  LimitBar,
  smallRowLimits,
  useUsageClock
} from '../usage/limits/account-limits'
import { formatUsageTime } from '../usage/limits/usage-limits'
import { ProviderPanel } from '../usage/provider-usage-panel'
import { UsageReadingTooltip } from '../usage/UsageReadingTooltip'
import {
  formatBareUsagePercentage,
  formatUsagePercentageLabel,
  formatUsageReading
} from '../usage/usage-percentage-label'
import { STRONG_USAGE_TRACK_CLASS } from '../usage/usage-health-tone'
import { formatPoolRosterLabel } from '../usage/usage-pool-label'
import { ProviderUsageErrorMessage } from '../usage/provider-usage-error-message'
import { getProviderUsageErrorMessage } from '#shared/agent-usage/status-copy/usage-error-copy'
import { ProviderExtraUsageSection } from '../usage/provider-extra-usage-section'
import { PrepaidBalanceDetails } from '../usage/PrepaidBalanceDetails'
import { isConfirmedSignedOut } from '../usage/usage-roster-row-state'
import { AccountUsageUnavailable } from './AccountUsageGauge'
import { AccountSwitchRowItem } from './AccountSwitchRowItem'

export function hasAccountLimits(p?: ProviderRateLimits | null): boolean {
  return Boolean(
    p?.session ||
    p?.weekly ||
    p?.monthly ||
    (p && modelLimitsOf(p).length > 0) ||
    p?.buckets?.length
  )
}

const AccountDisplay = createContext<UsagePercentageDisplay>('used')

/** Until the person scrolls, readings that arrive leave the keyboard's row in view, or else the account in use. */
function keepRowInView(list: HTMLDivElement | null): (() => void) | undefined {
  const rows = list?.firstElementChild
  if (!list || !rows) {
    return undefined
  }
  let placedAt = list.scrollTop
  const keep = (): void => {
    const row =
      list.querySelector<HTMLElement>('[role=menuitem]:focus-visible') ??
      list.querySelector<HTMLElement>('[data-current=true]')
    if (row) {
      const below = row.offsetTop + row.offsetHeight - list.clientHeight
      list.scrollTop = Math.min(row.offsetTop, Math.max(list.scrollTop, below))
    }
    placedAt = list.scrollTop
  }
  const resized = new ResizeObserver(keep)
  const onFocus = ({ target }: FocusEvent): void => {
    // A key scrolls to the row it focuses, but only after this event. The pointer focuses rows too.
    if (target instanceof Element && target.matches(':focus-visible')) {
      queueMicrotask(keep)
    }
  }
  const stop = (): void => {
    resized.disconnect()
    list.style.overflowAnchor = ''
    list.removeEventListener('focusin', onFocus)
    list.removeEventListener('scroll', onScroll)
  }
  // Any other scroll came from the person.
  const onScroll = (): void => {
    if (Math.abs(list.scrollTop - placedAt) > 1) {
      stop()
    }
  }
  // The browser's own correction for growing rows would look like the person's scroll.
  list.style.overflowAnchor = 'none'
  resized.observe(list)
  resized.observe(rows)
  list.addEventListener('focusin', onFocus)
  list.addEventListener('scroll', onScroll, { passive: true })
  return stop
}

export function AccountUsageList({
  listed,
  display,
  children
}: {
  listed: boolean
  display: UsagePercentageDisplay
  children: React.ReactNode
}): React.JSX.Element {
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => (listed ? keepRowInView(ref.current) : undefined), [listed])
  return (
    <AccountDisplay value={display}>
      <div
        ref={ref}
        className="@container/accounts relative flex max-h-[min(400px,50vh)] min-h-0 flex-col gap-0.5 overflow-y-auto pb-1 scrollbar-sleek"
      >
        <div className="flex flex-col gap-0.5">{children}</div>
      </div>
    </AccountDisplay>
  )
}

type LiveAccountUsageProps = {
  limits: ProviderRateLimits
  usageSignInHint?: string
  fetching?: boolean
}

/** An account's limits, each with the percent used and when it starts again. */
export function LiveAccountUsage({
  limits: reading,
  usageSignInHint,
  fetching: fetchingOverride
}: LiveAccountUsageProps): React.JSX.Element {
  const t = useTranslate()
  const display = useContext(AccountDisplay)
  const fetching = fetchingOverride ?? reading.status === 'fetching'
  const clock = useUsageClock(reading)
  const limits = usageAfterReset(reading, clock.now)
  const { buckets } = reading
  const pools = React.useMemo(() => createPoolGroupLabelIndex(buckets ?? []), [buckets])
  if (fetching && !hasUsageData(limits)) {
    return <InlineUsageSkeleton />
  }
  const lines = smallRowLimits(reading, accountLimits(reading, clock, t, true).limits)
  if (
    limits.status === 'error' &&
    !usageSignInHint &&
    !hasUsageData(limits) &&
    !isConfirmedSignedOut(limits)
  ) {
    return <AccountUsageUnavailable reason={getProviderUsageErrorMessage(limits, t)} />
  }
  if (lines.length === 0 || usageSignInHint || limits.status === 'unavailable') {
    return (
      <ProviderPanel
        p={limits}
        embedded
        showResetCredits={false}
        usageSignInHint={usageSignInHint}
        usagePercentageDisplay={display}
      />
    )
  }
  return (
    <div className={fetching ? 'animate-pulse motion-reduce:animate-none' : undefined}>
      {lines.map((line) => {
        const { window, label, usedPercent } = line
        const resetsAt = usedPercent === null ? null : validResetAt(window.resetsAt)
        const usedUp = isUsedUp(line)
        return (
          <UsageReadingTooltip
            key={line.id}
            read={() => formatUsageReading(reading, { label, window }, display, t, line.blocked)}
          >
            <div className="grid min-h-5 grid-cols-[minmax(2.75rem,max-content)_minmax(28px,1fr)_2.125rem_5rem] items-center gap-x-1.5 tabular-nums">
              <span className="leading-tight text-muted-foreground">
                {isGroupedUsagePool(window) ? formatPoolRosterLabel(window, pools, t) : label}
              </span>
              <LimitBar limit={line} className={line.blocked ? 'opacity-50' : undefined} />
              {usedPercent === null ? (
                <span className="col-span-2 text-right text-muted-foreground">
                  {t('accounts.limits.notRead', 'not read')}
                </span>
              ) : (
                <>
                  <span
                    aria-hidden
                    className={cn('text-right', usedUp && 'font-medium text-destructive')}
                  >
                    {formatBareUsagePercentage(usedPercent, display, t)}
                  </span>
                  <span className="sr-only">
                    {formatUsagePercentageLabel(usedPercent, display, t)}
                  </span>
                  <span
                    className={cn(
                      'text-right whitespace-nowrap',
                      usedUp ? 'font-medium text-destructive' : 'text-muted-foreground'
                    )}
                  >
                    {resetsAt === null ? null : (
                      <>
                        <span className="sr-only">
                          {t('statusBar.usage.startsAgainColumn', 'Starts again')}{' '}
                        </span>
                        {formatUsageTime(resetsAt, clock)}
                      </>
                    )}
                  </span>
                </>
              )}
              {line.blocked ? <span className="sr-only">{line.blocked}</span> : null}
            </div>
          </UsageReadingTooltip>
        )
      })}
      {limits.extraUsage ? (
        <ProviderExtraUsageSection
          balance={limits.extraUsage}
          provider={limits.provider}
          textClass="text-foreground"
          mutedClass="text-muted-foreground"
          faintClass="text-muted-foreground/80"
          emptyBarClass={STRONG_USAGE_TRACK_CLASS}
          usagePercentageDisplay={display}
        />
      ) : null}
      {limits.error ? (
        <ProviderUsageErrorMessage
          label={undefined}
          message={getProviderUsageErrorMessage(limits, t)}
          stale
          inverted={false}
        />
      ) : null}
      {limits.prepaidBalance ? (
        <PrepaidBalanceDetails
          balance={limits.prepaidBalance}
          textClass="text-foreground"
          mutedClass="text-muted-foreground"
          faintClass="text-muted-foreground/80"
        />
      ) : null}
    </div>
  )
}

export function UnlistedAccountUsage({
  label,
  active = false,
  footer,
  ...usage
}: React.ComponentProps<typeof LiveAccountUsage> & {
  label?: string
  active?: boolean
  footer?: React.ReactNode
}): React.JSX.Element {
  const t = useTranslate()
  return (
    <AccountSwitchRowItem
      label={label || t('accounts.usage.otherAccount', 'Other account')}
      active={active}
      footer={footer}
      onSelect={(event) => event.preventDefault()}
    >
      <LiveAccountUsage {...usage} />
    </AccountSwitchRowItem>
  )
}
