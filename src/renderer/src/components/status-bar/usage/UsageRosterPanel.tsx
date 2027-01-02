import React from 'react'
import { ChevronRight } from 'lucide-react'
import { DropdownMenuItem } from '@/components/ui/dropdown-menu'
import { DropdownMenuLateItemsFocus } from '@/components/ui/dropdown-menu-late-items-focus'
import { cn } from '@/lib/class-names'
import { useResetCountdownClock } from '@/components/status-bar/usage/useResetCountdownClock'
import { useIntlLocale, useTranslate } from '@/i18n/use-translate'
import { useSystemHourCycle } from '@/i18n/use-system-hour-cycle'
import type { ProviderRateLimits } from '../../../../../shared/agent-usage/rate-limits/rate-limit-types'
import { formatCompactExtraUsage } from './format-compact-extra-usage'
import { ProviderIcon } from './provider-usage-labels'
import { UsageRefreshButton } from './UsageRefreshButton'
import { UsageProviderRefreshContext } from './ProviderDetailsMenu'
import { needsUsageRefresh } from './usage-row-actions'
import {
  getUsageWindowSections,
  isSpendWithoutLimit,
  hasUsageData
} from '../../../../../shared/agent-usage/display/usage-provider-windows'
import { usageAfterReset } from '../../../../../shared/agent-usage/display/usage-after-reset'
import { formatPlanLabel } from '@/lib/provider-accounts/usage-roster-formatting'
import { getUsageRowProviderName } from './usage-chip-title'
import {
  getUsageRosterRowState,
  usageRowWords,
  needsKeychainPermission,
  type UsageRosterRowState
} from './usage-roster-row-state'
import type { StatusBarUsageMode } from '../../../../../shared/status-bar/status-bar-usage-mode'
import { sortUsageRosterProviders } from './usage-headline-sections'
import { UsageHeaderRefreshButton, UsageOptionsMenu } from './UsageOptionsMenu'
import type { UsageMachineView } from './use-usage-host-options'
import { UsageMachineSwitcher } from './UsageMachineSwitcher'
import { PlanCreditRosterSummary } from './PlanCreditDetails'
import { PrepaidBalanceRosterSummary } from './PrepaidBalanceDetails'
import { RouterPlusRosterSummary } from './RouterPlusDetails'
import { UsageNoteInfo } from './UsageNoteInfo'
import { UsageRosterRest } from './UsageRosterSkeleton'
import { useUsageRosterSwitch, type UsageRosterLoading } from './use-usage-roster-switch'
import { UsageLimitRows } from './limits/UsageLimitRows'
import { readingLimits } from './limits/usage-limits'

type ProviderId = ProviderRateLimits['provider']
const NOT_LOADING: UsageRosterLoading = { isLoading: false, waiting: [] }

export function UsageRow({
  p,
  state,
  showSignInAction,
  now,
  mode = 'verbose',
  noteId,
  onRefresh,
  isRefreshing = false,
  action
}: {
  p: ProviderRateLimits
  noteId?: string
  state: UsageRosterRowState
  showSignInAction: boolean
  now: number
  /** Detailed also lists the limits of a single model or tool. */
  mode?: StatusBarUsageMode
  onRefresh?: () => void
  isRefreshing?: boolean
  action?: React.ReactNode
}): React.JSX.Element {
  const t = useTranslate()
  const locale = useIntlLocale()
  const hourCycle = useSystemHourCycle()
  const { limits, note } = readingLimits(p, { now, locale, hourCycle }, t, mode !== 'compact')
  const name = getUsageRowProviderName(p)
  const plan = formatPlanLabel(p.planType, p.provider)
  const pulseClass = isRefreshing ? 'animate-pulse motion-reduce:animate-none' : undefined
  const words = hasUsageData(p) ? note : usageRowWords(p, state, t)
  return (
    <div data-usage-mode={mode} className="min-w-0 flex-1 text-[13px]">
      <div className="flex min-h-5 min-w-0 items-center gap-1.5">
        <span className="flex shrink-0" aria-hidden>
          <ProviderIcon provider={p.provider} size={14} />
        </span>
        <span className="min-w-0 truncate font-semibold text-foreground">
          {name}
          {plan ? <span className="font-normal text-muted-foreground"> · {plan}</span> : null}
        </span>
        {onRefresh ? (
          <UsageRefreshButton
            providerName={name}
            isRefreshing={isRefreshing}
            onRefresh={onRefresh}
            stopRowEvents
          />
        ) : null}
        <span className="ml-auto flex min-w-0 items-center justify-end gap-2">
          {words ? (
            <span
              title={words}
              className={cn('truncate text-xs text-muted-foreground', pulseClass)}
            >
              {words}
            </span>
          ) : null}
          {state.note ? (
            <>
              <UsageNoteInfo note={state.note} />
              <span id={noteId} hidden>
                {state.note}
              </span>
            </>
          ) : null}
          {isSpendWithoutLimit(p.extraUsage) ? (
            <span className="shrink-0 font-medium tabular-nums">
              {formatCompactExtraUsage(p.extraUsage, t)}
            </span>
          ) : null}
          {showSignInAction ? (
            <span className="shrink-0 rounded-md border border-border bg-secondary px-2.5 py-0.5 text-xs text-foreground">
              {t('auto.components.status.bar.StatusBar.c35af53b73', 'Sign in')}
            </span>
          ) : null}
          {action}
        </span>
      </div>
      {state.detail ? (
        <div className="text-xs break-words text-muted-foreground">{state.detail}</div>
      ) : null}
      <div className={cn('empty:hidden', limits.length > 0 && 'mt-1', pulseClass)}>
        <UsageLimitRows limits={limits} />
        {p.routerPlus ? <RouterPlusRosterSummary reading={p.routerPlus} /> : null}
        {p.prepaidBalance && !p.routerPlus ? (
          <PrepaidBalanceRosterSummary balance={p.prepaidBalance} />
        ) : null}
        {p.planCredit ? <PlanCreditRosterSummary credit={p.planCredit} now={now} /> : null}
      </div>
    </div>
  )
}

/** Render one usage row per provider; hosts can wrap rows with account controls or detail menus. */
export function UsageRosterPanel({
  providers,
  statusBarUsageMode,
  isRefreshing,
  onRefresh,
  isProviderRefreshing,
  onRefreshProvider,
  onOpenProvider,
  onSignIn,
  canSignIn,
  onManageAccounts,
  onUsageDetails,
  actionsAvailable = true,
  machine,
  loading = NOT_LOADING,
  renderRow
}: {
  providers: ProviderRateLimits[]
  machine?: UsageMachineView
  loading?: UsageRosterLoading
  statusBarUsageMode: StatusBarUsageMode
  isRefreshing: boolean
  onRefresh: () => void
  isProviderRefreshing?: (provider: ProviderId) => boolean
  onRefreshProvider?: (provider: ProviderId) => void
  onOpenProvider: (provider: ProviderId) => void
  onSignIn: (provider: ProviderId) => void
  canSignIn: (provider: ProviderId) => boolean
  onManageAccounts: () => void
  actionsAvailable?: boolean
  onUsageDetails: () => void
  // Return null to use the default row instead of a host-supplied detail/account wrapper.
  renderRow?: (
    p: ProviderRateLimits,
    row: React.ReactNode,
    renderRowWithAction: (action: React.ReactNode) => React.ReactNode
  ) => React.ReactNode
}): React.JSX.Element {
  const t = useTranslate()
  const panelId = React.useId()
  // Why: one boundary-scheduled clock keeps every open row current without per-provider timers.
  const now = useResetCountdownClock(
    providers.flatMap((provider) => {
      const resets = getUsageWindowSections(provider).flatMap((section) =>
        section.window ? [section.window.resetsAt] : []
      )
      const retryAtMs = provider.status === 'error' ? provider.usageMetadata?.retryAtMs : undefined
      return typeof retryAtMs === 'number' && Number.isFinite(retryAtMs)
        ? [...resets, retryAtMs]
        : resets
    }),
    true,
    true // Submenus also show ages, such as "Last read 5m ago".
  )
  // Why primary-only: a spent Fable/MCP window must not push a healthy provider to the top.
  const sorted = sortUsageRosterProviders(
    providers.map((provider) => usageAfterReset(provider, now))
  )

  const refreshContext = React.useMemo(
    () =>
      actionsAvailable && onRefreshProvider
        ? {
            onRefreshProvider,
            isProviderRefreshing: isProviderRefreshing ?? (() => false)
          }
        : null,
    [actionsAvailable, onRefreshProvider, isProviderRefreshing]
  )

  const { bodyRef, beforeChange, waitingRows } = useUsageRosterSwitch({
    loading,
    order: sorted.map((p) => p.provider),
    mode: statusBarUsageMode,
    machineKey: `${machine?.pickedHostId}|${machine?.shownHostId}`
  })

  const showMachineSwitcher =
    machine !== undefined && (machine.hasOtherMachines || machine.pickedHostId !== null)

  return (
    <div className="@container w-full text-xs">
      <div className="flex items-center justify-between gap-2 px-4 pb-2 pt-3">
        <div className="flex min-w-0 flex-1 items-center gap-1.5 text-muted-foreground">
          <span className="shrink-0 text-[13px] font-semibold text-foreground">
            {t('auto.components.status.bar.UsageRosterPanel.title', 'Usage')}
          </span>
          {showMachineSwitcher && machine ? (
            <UsageMachineSwitcher machine={machine} onBeforeChange={beforeChange} />
          ) : (
            <span className="truncate text-[11px]">
              · {t('auto.components.status.bar.UsageRosterPanel.allAgents', 'all agents')}
            </span>
          )}
        </div>
        <div className="flex shrink-0 items-center gap-0.5">
          <UsageHeaderRefreshButton
            disabled={!actionsAvailable}
            isRefreshing={isRefreshing}
            onRefresh={onRefresh}
          />
          <UsageOptionsMenu />
        </div>
      </div>
      <div className="border-t border-border/70" />
      {/* Outside the busy body, which may hold back what it contains. */}
      <span role="status" className="sr-only">
        {loading.isLoading
          ? t('auto.components.status.bar.UsageRosterPanel.loadingUsage', 'Loading usage…')
          : null}
      </span>
      <div
        ref={bodyRef}
        data-usage-roster-body=""
        aria-busy={loading.isLoading}
        className="overflow-hidden [interpolate-size:allow-keywords]"
      >
        {sorted.map((p) => {
          // Why: actions follow the raw reading; a passed reset changes only the numbers drawn.
          const reading = providers.find(({ provider }) => provider === p.provider) ?? p
          const hasAnyWindow = hasUsageData(p)
          const state = getUsageRosterRowState(p, hasAnyWindow, t, statusBarUsageMode)
          const showSignInAction =
            actionsAvailable && state.kind === 'sign-in' && canSignIn(p.provider)
          const noteId = state.note ? `${panelId}-note-${p.provider}` : undefined
          const providerRefreshing = isProviderRefreshing?.(p.provider) ?? false
          const showRowRefresh =
            actionsAvailable &&
            !showSignInAction &&
            Boolean(onRefreshProvider) &&
            needsUsageRefresh(reading, now)
          const buildRow = (action?: React.ReactNode): React.ReactNode => (
            <UsageRow
              noteId={noteId}
              p={p}
              state={state}
              showSignInAction={showSignInAction}
              now={now}
              mode={statusBarUsageMode}
              onRefresh={showRowRefresh ? () => onRefreshProvider?.(p.provider) : undefined}
              isRefreshing={providerRefreshing}
              action={action}
            />
          )
          const rowNode = buildRow()
          if (showSignInAction) {
            return (
              <DropdownMenuItem
                key={p.provider}
                onSelect={() => onSignIn(p.provider)}
                className="w-full cursor-pointer rounded-none px-4 py-2.5"
              >
                {rowNode}
              </DropdownMenuItem>
            )
          }
          if (
            actionsAvailable &&
            onRefreshProvider &&
            !hasAnyWindow &&
            needsKeychainPermission(reading)
          ) {
            return (
              <DropdownMenuItem
                key={p.provider}
                aria-describedby={noteId}
                onSelect={(event) => {
                  event.preventDefault()
                  onRefreshProvider(p.provider)
                }}
                className="w-full cursor-pointer rounded-none px-3.5 py-2.5"
              >
                {rowNode}
              </DropdownMenuItem>
            )
          }
          const custom = actionsAvailable ? renderRow?.(reading, rowNode, buildRow) : null
          if (custom) {
            return (
              <UsageProviderRefreshContext.Provider key={p.provider} value={refreshContext}>
                {custom}
              </UsageProviderRefreshContext.Provider>
            )
          }
          return (
            <DropdownMenuItem
              key={p.provider}
              aria-describedby={noteId}
              disabled={!actionsAvailable}
              onSelect={() => onOpenProvider(p.provider)}
              className="w-full cursor-pointer rounded-none px-4 py-2.5"
            >
              {rowNode}
            </DropdownMenuItem>
          )
        })}
        <UsageRosterRest
          isLoading={loading.isLoading}
          isEmpty={sorted.length === 0}
          rows={waitingRows}
          mode={statusBarUsageMode}
        />
      </div>
      <div className="border-t border-border/70" />
      <DropdownMenuItem
        disabled={!actionsAvailable}
        onSelect={onUsageDetails}
        className="w-full cursor-pointer justify-between rounded-none px-4 py-2.5 text-[13px] text-foreground"
      >
        {t('auto.components.status.bar.UsageRosterPanel.usageDetails', 'Usage details & history')}
        <ChevronRight size={14} className="text-muted-foreground" />
      </DropdownMenuItem>
      <DropdownMenuItem
        disabled={!actionsAvailable}
        onSelect={onManageAccounts}
        className="w-full cursor-pointer justify-between rounded-none px-4 py-2.5 text-[13px] text-foreground"
      >
        {t('auto.components.status.bar.StatusBar.75ded02687', 'Manage Accounts…')}
        <ChevronRight size={14} className="text-muted-foreground" />
      </DropdownMenuItem>
      <DropdownMenuLateItemsFocus />
    </div>
  )
}
