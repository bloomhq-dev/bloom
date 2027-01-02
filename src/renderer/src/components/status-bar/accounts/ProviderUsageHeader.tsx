import React from 'react'
import { useIntlLocale, useTranslate } from '@/i18n/use-translate'
import { cn } from '@/lib/class-names'
import { isCodexUsageSignInRequired } from '#shared/agent-accounts/codex/codex-auth-errors'
import { useNowSnapshot } from '@/lib/window-activity/use-now'
import { getEarlierReadingLabel } from '#shared/agent-usage/status-copy/earlier-reading-copy'
import type { ProviderRateLimits } from '#shared/agent-usage/rate-limits/rate-limit-types'
import {
  getProviderDisplayName,
  getUsageWindowSections,
  hasUsageData
} from '#shared/agent-usage/display/usage-provider-windows'
import { formatTimeAgo, ProviderIcon } from '../usage/provider-usage-labels'
import { UsageRefreshButton } from '../usage/UsageRefreshButton'
import { UsageDisplayToggle } from '../usage/usage-meter'

/** Readings without plan windows have nothing to count or date. */
function hidesUsageMeterControls(p: ProviderRateLimits): boolean {
  return (
    Boolean(p.usageMetadata?.chatBilledMethod || p.usageMetadata?.apiKeyBilling) ||
    p.status === 'unavailable' ||
    !hasUsageData(p) ||
    (p.status === 'error' && isCodexUsageSignInRequired(p))
  )
}

/** One line: agent icon, age and refresh, then the names of the columns under it. */
export function ProviderUsageHeader({
  p,
  onRefresh,
  isRefreshing,
  hasSavedLimits = false,
  overAccounts = false
}: {
  p: ProviderRateLimits
  onRefresh?: () => void
  isRefreshing: boolean
  hasSavedLimits?: boolean
  /** Over a list of accounts, whose lines give the time itself after the percent. */
  overAccounts?: boolean
}): React.JSX.Element {
  const t = useTranslate()
  const intlLocale = useIntlLocale()
  const providerName = getProviderDisplayName(p.provider)
  const hideControls = hidesUsageMeterControls(p)
  const earlier = getEarlierReadingLabel(p, t, intlLocale)
  const time = useNowSnapshot(
    60_000,
    () => (p.updatedAt ? formatTimeAgo(p.updatedAt, t) : null),
    !hideControls && !earlier && Boolean(p.updatedAt)
  )
  const age =
    earlier ??
    (time
      ? t('auto.components.status.bar.tooltip.updatedAgo', 'Updated {{time}}', { time })
      : t('auto.components.status.bar.tooltip.notYetUpdated', 'Not yet updated'))
  const hasTimes = hasSavedLimits || getUsageWindowSections(p).some(({ window }) => Boolean(window))
  return (
    <div className="@container shrink-0">
      <div
        className={cn(
          'flex h-9 items-center gap-1 pl-2.5 text-xs text-muted-foreground',
          overAccounts ? 'pr-2.5' : 'pr-1'
        )}
      >
        {overAccounts ? (
          <>
            <span aria-hidden className="mr-1 flex w-4 shrink-0 justify-center">
              <ProviderIcon provider={p.provider} size={14} />
            </span>
            <span className="mr-1.5 shrink-0 text-[13px] font-semibold text-foreground">
              {providerName}
            </span>
          </>
        ) : (
          <span role="img" aria-label={providerName} title={providerName} className="mr-1 shrink-0">
            <ProviderIcon provider={p.provider} size={14} />
          </span>
        )}
        {hideControls ? null : (
          <span
            // The refresh tooltip repeats the age; without one, this is its only place.
            title={onRefresh ? undefined : age}
            className={cn(
              'grid min-w-0 *:col-start-1 *:row-start-1 *:truncate',
              onRefresh && '@max-[240px]:hidden'
            )}
          >
            {/* Why kept while refreshing: its width holds the refresh button in place. */}
            <span className={isRefreshing ? 'invisible' : undefined}>{age}</span>
            {isRefreshing ? (
              <span>
                {t('auto.components.status.bar.UsageRosterPanel.refreshing', 'Refreshing…')}
              </span>
            ) : null}
          </span>
        )}
        {onRefresh ? (
          <UsageRefreshButton
            providerName={providerName}
            isRefreshing={isRefreshing}
            onRefresh={onRefresh}
            detail={hideControls ? undefined : age}
          />
        ) : null}
        {/* The names of the two columns under it. */}
        <span className="ml-auto flex shrink-0 items-center">
          {hideControls && !hasSavedLimits ? null : (
            <>
              {hasTimes && !overAccounts ? (
                <span className="mr-1.5 @max-[240px]:hidden">
                  {t('statusBar.usage.resetsInColumn', 'Resets in')}
                </span>
              ) : null}
              <UsageDisplayToggle asMenuItem />
              {hasTimes && overAccounts ? (
                <span className="w-[5rem] text-right whitespace-nowrap @max-[240px]:hidden">
                  {t('statusBar.usage.startsAgainColumn', 'Starts again')}
                </span>
              ) : null}
            </>
          )}
        </span>
      </div>
    </div>
  )
}
