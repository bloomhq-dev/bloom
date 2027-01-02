import { translate } from '@/i18n/i18n'
import { useTranslate, type Translate } from '@/i18n/use-translate'
import { normalizeUsagePercentageDisplay } from '#shared/agent-usage/display/usage-percentage-display'
import { getProviderDisplayName } from '#shared/agent-usage/display/usage-provider-windows'
import type { ProviderRateLimits } from '#shared/agent-usage/rate-limits/rate-limit-types'
import { usageResetTimes } from '#shared/agent-usage/rate-limits/without-reset-windows'
import { useAppStoreKey } from '@/store/use-app-store-keys'
import { isClaudeAccountNotChecked } from '../../status-bar/accounts/AccountUsageGauge'
import { CodexResetActionButton } from '../../status-bar/accounts/CodexResetCredits'
import { canOfferReset } from '../../status-bar/usage/usage-row-actions'
import { formatBalanceOnlyLabel } from '../../status-bar/usage/format-compact-extra-usage'
import { FullSpentBarContext } from '../../status-bar/usage/usage-meter'
import { getUsageRosterRowState } from '../../status-bar/usage/usage-roster-row-state'
import { ProviderPanel } from '../../status-bar/usage/provider-usage-panel'
import { UsageUnitLabel } from '../../status-bar/usage/usage-unit-label'
import { useResetExpiryClock } from '../../status-bar/usage/useResetCountdownClock'
import { AccountLimitLines, AccountUsageNote } from './account-limit-lines'
import { accountLimits, useUsageClock } from '../../status-bar/usage/limits/account-limits'

export type AccountCardResetAction = {
  canRedeem: boolean
  creditCount: number
  isRedeeming: boolean
  failed: boolean
  tooltip?: string
  onReset: () => void
}

/** True when an account card can offer the confirmed Use reset action. */
export function canOfferAccountReset({
  reading,
  isActive,
  isWsl,
  canRedeemReset
}: {
  reading: ProviderRateLimits | null
  isActive: boolean
  isWsl: boolean
  canRedeemReset: boolean
}): boolean {
  return Boolean(
    reading &&
    !isWsl &&
    reading.status !== 'error' &&
    (reading.rateLimitResetCredits?.availableCount ?? 0) > 0 &&
    canOfferReset(reading, { canRedeemReset, isSelectedAccount: isActive })
  )
}

function useUsageDisplay(): ReturnType<typeof normalizeUsagePercentageDisplay> {
  return normalizeUsagePercentageDisplay(useAppStoreKey('usagePercentageDisplay'))
}

/** Whether Orca is reading a local Claude account it has no numbers for yet. */
function useAccountReadInFlight(
  unreadAccountId: string | undefined,
  reading: ProviderRateLimits | null
): boolean {
  return useAppStoreKey('rateLimits', (rateLimits) =>
    unreadAccountId === undefined || (reading && !isClaudeAccountNotChecked(reading))
      ? false
      : rateLimits.inactiveClaudeAccounts.some(
          (account) => account.accountId === unreadAccountId && account.isFetching
        )
  )
}

export function AccountUsageDetails({
  limits,
  unreadAccountId
}: {
  limits: ProviderRateLimits | null
  /** As on the row, so its details name why it shows no numbers. */
  unreadAccountId?: string
}): React.JSX.Element {
  const t = useTranslate()
  const display = useUsageDisplay()
  const readInFlight = useAccountReadInFlight(unreadAccountId, limits)
  if (!limits || readInFlight) {
    return (
      <p role="status">
        {readInFlight
          ? t('accounts.usageRead.reading', 'Reading usage…')
          : unreadAccountId === undefined
            ? t('auto.components.status.bar.UsageRosterPanel.noUsageData', 'No usage data')
            : t('accounts.usageRead.failed', "Orca couldn't read this account's usage")}
      </p>
    )
  }
  const usage = (
    <ProviderPanel
      p={limits}
      usagePercentageDisplay={display}
      headerAction={<UsageUnitLabel display={display} />}
    />
  )
  return <FullSpentBarContext value>{usage}</FullSpentBarContext>
}

/** What an account has used, a line per limit; in words where there is no number. */
export function AccountUsageSummary({
  limits: reading,
  provider: shownProvider,
  inUse = true,
  refreshing = false,
  onRetry
}: {
  limits: ProviderRateLimits | null
  /** Whose limits are missing while there is no reading. */
  provider?: ProviderRateLimits['provider']
  /** Another account is read once it is in use. */
  inUse?: boolean
  refreshing?: boolean
  onRetry?: () => void
}): React.JSX.Element {
  const t = useTranslate()
  const clock = useUsageClock(reading)
  const { limits, note } = reading ? accountLimits(reading, clock, t) : { limits: [], note: null }
  const provider = reading?.provider ?? shownProvider
  // Old numbers of a sign-in that only answers while its agent runs say less than these words.
  const unread = limits.length === 0 || (reading !== null && isClaudeAccountNotChecked(reading))
  if (!unread) {
    return (
      <div className="space-y-1">
        <AccountLimitLines limits={limits} clock={clock} refreshing={refreshing} />
        {note ? (
          <AccountUsageNote onRetry={onRetry} retrying={refreshing}>
            {t('accounts.limits.oldReading', 'This is a {{note}}.', { note })}
          </AccountUsageNote>
        ) : null}
      </div>
    )
  }
  const balance = reading && reading.status !== 'error' && formatBalanceOnlyLabel(reading, t)
  if (balance) {
    return <AccountUsageNote>{balance}</AccountUsageNote>
  }
  const missing = missingUsage(reading, provider, inUse, t)
  return (
    <AccountUsageNote onRetry={missing.failed ? onRetry : undefined} retrying={refreshing}>
      {refreshing ? t('accounts.limits.reading', 'Reading…') : missing.words}
    </AccountUsageNote>
  )
}

/** Why a row shows no percentage. "Not used yet" is never one of them: Bloom only knows it has no reading. */
function missingUsage(
  reading: ProviderRateLimits | null,
  provider: ProviderRateLimits['provider'] | undefined,
  inUse: boolean,
  t: Translate
): { words: string; failed: boolean } {
  const notRead = {
    words:
      inUse && provider
        ? t(
            'accounts.limits.notReadInUse',
            'Not read yet. Bloom reads it the next time {{agent}} runs.',
            { agent: getProviderDisplayName(provider) }
          )
        : t(
            'accounts.limits.notReadUntilUsed',
            'Not read yet. Bloom reads it when this account is in use.'
          ),
    failed: false
  }
  if (!reading || isClaudeAccountNotChecked(reading)) {
    return notRead
  }
  const state = getUsageRosterRowState(reading, false, t)
  if (state.kind === 'loading') {
    return reading.status === 'fetching'
      ? { words: t('accounts.limits.reading', 'Reading…'), failed: false }
      : notRead
  }
  if (state.kind === 'sign-in') {
    return {
      words: t('accounts.limits.signInAgain', 'Sign in again to see what is left.'),
      failed: false
    }
  }
  return state.kind === 'error'
    ? { words: t('accounts.limits.failed', 'Could not be read.'), failed: true }
    : { words: state.statusLabel ?? notRead.words, failed: false }
}

export function AccountCardUsage({
  provider,
  reading,
  isRefreshing,
  onRefresh,
  refreshDisabled = false,
  inUse = true,
  unreadAccountId,
  reset,
  t = translate
}: {
  provider: 'claude' | 'codex' | 'antigravity'
  reading: ProviderRateLimits | null
  isRefreshing: boolean
  onRefresh?: () => void
  refreshDisabled?: boolean
  inUse?: boolean
  /** Local Claude account whose missing reading shows as reading, or can be read now. */
  unreadAccountId?: string
  reset?: AccountCardResetAction | null
  t?: Translate
}): React.JSX.Element | null {
  const accountReadInFlight = useAccountReadInFlight(unreadAccountId, reading)
  const canRedeemReset = reset?.canRedeem === true
  const resetNow = useResetExpiryClock(canRedeemReset && reading ? usageResetTimes(reading) : [])
  const offersReset = reading !== null && canOfferReset(reading, { canRedeemReset, now: resetNow })
  const showReset = Boolean(reset && (offersReset || reset.isRedeeming || reset.failed))
  const readInFlight = isRefreshing || accountReadInFlight
  const canReadNow =
    unreadAccountId !== undefined && !reading && !readInFlight && onRefresh !== undefined
  return (
    <div className="space-y-1.5">
      {canReadNow ? (
        <AccountUsageNote
          onRetry={onRefresh}
          retryLabel={t('accounts.limits.readNow', 'Read it now')}
        >
          {t('accounts.limits.notReadYet', 'Not read yet.')}
        </AccountUsageNote>
      ) : (
        <AccountUsageSummary
          limits={reading}
          provider={provider}
          inUse={inUse}
          refreshing={readInFlight || reading?.status === 'fetching'}
          onRetry={refreshDisabled ? undefined : onRefresh}
        />
      )}
      {showReset && reset ? (
        <div className="flex justify-end">
          <CodexResetActionButton
            resetCreditCount={reset.creditCount}
            isRedeemingReset={reset.isRedeeming}
            resetFailed={reset.failed}
            onReset={reset.onReset}
            stopRowEvents
          />
        </div>
      ) : null}
    </div>
  )
}
