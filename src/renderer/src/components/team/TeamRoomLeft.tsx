// What is left of the limits Bloom knows, one line for each agent; all about them stands on Stats & Usage.
import { ProviderIcon } from '@/components/status-bar/usage/provider-usage-labels'
import { getUsageRowProviderName } from '@/components/status-bar/usage/usage-chip-title'
import {
  getTightestUsageSection,
  sortUsageRosterProviders,
  withoutTooOldHosts
} from '@/components/status-bar/usage/usage-headline-sections'
import { readingLimits } from '@/components/status-bar/usage/limits/usage-limits'
import { UsageBar } from '@/components/status-bar/usage/usage-meter'
import { formatUsagePercentageLabel } from '@/components/status-bar/usage/usage-percentage-label'
import { useStatusBarUsageView } from '@/components/status-bar/usage/status-bar-usage-view'
import { useResetCountdownClock } from '@/components/status-bar/usage/useResetCountdownClock'
import { useSystemHourCycle } from '@/i18n/use-system-hour-cycle'
import { useIntlLocale, useTranslate } from '@/i18n/use-translate'
import { LOCAL_SETTINGS_HOST_SCOPE } from '@/runtime/hosts/selection/settings-host-scope'
import { appStoreActions } from '@/store/actions'
import { clampUsedPercent } from '#shared/agent-usage/display/usage-percentage-display'
import { usageResetTimes } from '#shared/agent-usage/rate-limits/without-reset-windows'
import type { ProviderRateLimits } from '#shared/agent-usage/rate-limits/rate-limit-types'
import { TeamCard, TeamSection } from './TeamParts'

function openUsage(): void {
  appStoreActions.openSettingsTarget({
    pane: 'stats',
    repoId: null,
    hostScope: LOCAL_SETTINGS_HOST_SCOPE.target
  })
  appStoreActions.openSettingsPage()
}

export function TeamRoomLeft(): React.JSX.Element | null {
  const view = useStatusBarUsageView()
  return view ? <RoomLeftRows providers={view.answeredUsageProviders} /> : null
}

export function RoomLeftRows({
  providers
}: {
  providers: readonly ProviderRateLimits[]
}): React.JSX.Element | null {
  const t = useTranslate()
  const locale = useIntlLocale()
  const hourCycle = useSystemHourCycle()
  const now = useResetCountdownClock(providers.flatMap(usageResetTimes))
  const rows = sortUsageRosterProviders(withoutTooOldHosts(providers)).flatMap((provider) => {
    const section = getTightestUsageSection(provider, t, 'primary', now)
    if (!section) {
      return []
    }
    const limit = readingLimits(provider, { now, locale, hourCycle }, t, false).limits.find(
      ({ usedPercent }) => usedPercent === clampUsedPercent(section.window.usedPercent)
    )
    return limit ? [{ provider, limit }] : []
  })
  return rows.length === 0 ? null : (
    <TeamSection title={t('team.roomLeft', 'Room left')}>
      <TeamCard>
        {rows.map(({ provider, limit }) => (
          <button
            key={provider.provider}
            type="button"
            className="flex min-h-10 w-full items-center gap-3 px-3.5 py-2 text-left text-[13px] outline-none hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset"
            onClick={openUsage}
          >
            <span aria-hidden className="flex w-6 shrink-0 justify-center">
              <ProviderIcon provider={provider.provider} size={16} />
            </span>
            <span className="w-28 shrink-0 truncate font-medium">
              {getUsageRowProviderName(provider)}
            </span>
            <UsageBar
              usedPercent={limit.usedPercent ?? 0}
              display="remaining"
              className="h-1 min-w-8 flex-1"
            />
            <span className="w-16 shrink-0 text-right tabular-nums">
              {formatUsagePercentageLabel(limit.usedPercent ?? 0, 'remaining', t)}
            </span>
            <span className="w-44 shrink-0 truncate text-right text-xs text-muted-foreground @max-[40rem]/rail-page:hidden">
              {[limit.label, limit.reset].filter(Boolean).join(' · ')}
            </span>
          </button>
        ))}
      </TeamCard>
    </TeamSection>
  )
}
