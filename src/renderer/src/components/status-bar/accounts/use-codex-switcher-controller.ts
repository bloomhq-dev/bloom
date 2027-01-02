import { useCallback, useEffect, useRef, useState } from 'react'
import { toast } from 'sonner'
import type { CodexRateLimitAccountsState } from '#shared/agent-accounts/managed-account-types'
import type { ProviderRateLimits } from '#shared/agent-usage/rate-limits/rate-limit-types'
import { useAppStoreKey } from '@/store/use-app-store-keys'
import type { AccountOwner } from '@/runtime/provider-accounts/ownership/wsl-host-account-owner'
import { runtimeTargetEnvironmentId } from '@/runtime/rpc/targets/runtime-client-target'
import { emptyCodexAccountsState } from '@/runtime/provider-accounts/observations/runtime-provider-accounts-client'
import { useProviderAccountList } from './use-provider-account-list'
import { useTranslate } from '@/i18n/use-translate'
import { translate } from '@/i18n/i18n'
import { codexOwnLoginTwin } from '#shared/agent-accounts/own-login-twin'
import { getCodexAccountErrorDescription } from '@/lib/provider-accounts/provider-account-action-errors'
import {
  getWindowsTerminalCapabilityOwnerKey,
  useWindowsTerminalCapabilities
} from '@/runtime/hosts/capabilities/windows-terminal-capabilities'
import { getOwnerAccountRows } from './owner-account-rows'
import { getCodexAccountSyncKey, getCodexSwitcherSettings } from './provider-account-sync-key'
import {
  getCodexStatusRuntimeKey,
  getStatusBarPreferredWslDistro,
  isOfferOfSlot,
  shouldIncludeSettingsWslRuntime,
  toCodexStatusRuntimeTarget,
  type CodexStatusRuntimeTarget,
  type CodexStatusSwitchGroup
} from './status-bar-runtime-targets'
import {
  buildCodexStatusSwitchGroups,
  getCodexStatusSelection,
  normalizeCodexStatusRuntimeTarget,
  resolveCodexStatusAccountState
} from './status-bar-codex-accounts'
import { signInCodexAccount } from './codex-sign-in-action'
import { useCodexResetAction } from './use-codex-reset-action'
import { switchCodexAccount } from './switch-codex-account'
import { useSwitcherNext } from './use-switcher-next'
import type { OwnerUsageRateLimits } from '../usage/use-owner-usage-rate-limits'
import { appStoreActions } from '@/store/actions'

const EMPTY_CODEX_ACCOUNTS: CodexRateLimitAccountsState = emptyCodexAccountsState()

function toastSwitchFailure(error: unknown): void {
  console.error('Failed to switch Codex account from status bar:', error)
  toast.error(
    translate('auto.components.settings.AccountsPane.5bf8764953', 'Codex account update failed.'),
    { description: getCodexAccountErrorDescription(error) }
  )
}

export function useCodexSwitcherController(
  codex: ProviderRateLimits,
  ownerUsage: OwnerUsageRateLimits,
  owner: AccountOwner
) {
  const t = useTranslate()
  const [open, setOpen] = useState(false)
  const [isSwitching, setIsSwitching] = useState(false)
  const [reauthenticatingAccountId, setReauthenticatingAccountId] = useState<string | null>(null)
  // Why: pending-action flags outlive an owner change; the list hook's guard is per owner.
  const mountedRef = useRef(true)
  const menuOpenRef = useRef(open)
  const openSettingsPage = appStoreActions.openSettingsPage
  const openSettingsTarget = appStoreActions.openSettingsTarget
  const fetchSettings = appStoreActions.fetchSettings
  const recordFeatureInteraction = appStoreActions.recordFeatureInteraction
  const refreshCodexRateLimitsForTarget = appStoreActions.refreshCodexRateLimitsForTarget
  const fetchInactiveCodexAccountUsage = appStoreActions.fetchInactiveCodexAccountUsage
  const settings = useAppStoreKey('settings', (settings) => getCodexSwitcherSettings(settings))
  const { target: runtimeTarget, wslHostDistro } = owner
  const activeRuntimeEnvironmentId = runtimeTargetEnvironmentId(runtimeTarget)
  const hasActiveRuntimeEnvironment = activeRuntimeEnvironmentId !== null
  const runtimeEnvironments = useAppStoreKey('runtimeEnvironments', (runtimeEnvironments) =>
    hasActiveRuntimeEnvironment ? runtimeEnvironments : null
  )
  const providerAccountHostLabel = hasActiveRuntimeEnvironment
    ? (runtimeEnvironments?.find((environment) => environment.id === activeRuntimeEnvironmentId)
        ?.name ?? t('auto.components.status.bar.StatusBar.remoteServerLabel', 'Remote server'))
    : undefined
  const windowsTerminalCapabilities = useWindowsTerminalCapabilities(
    navigator.userAgent.includes('Windows') || hasActiveRuntimeEnvironment,
    false,
    getWindowsTerminalCapabilityOwnerKey(activeRuntimeEnvironmentId),
    runtimeTarget
  )
  const codexAccountSyncKey = useAppStoreKey('settings', (settings) =>
    getCodexAccountSyncKey(settings)
  )
  const {
    accounts,
    setAccounts,
    loadAccounts,
    mountedRef: ownerMountedRef
  } = useProviderAccountList(
    'codex',
    runtimeTarget,
    codexAccountSyncKey,
    EMPTY_CODEX_ACCOUNTS,
    !hasActiveRuntimeEnvironment
  )
  const {
    roster,
    rosterKnown,
    inactiveAccounts: inactiveCodexAccounts,
    usageTarget
  } = getOwnerAccountRows('codex', ownerUsage, accounts, EMPTY_CODEX_ACCOUNTS)
  const codexTarget = wslHostDistro
    ? { runtime: 'wsl' as const, wslDistro: wslHostDistro }
    : usageTarget
  const accountState = resolveCodexStatusAccountState(settings, roster, activeRuntimeEnvironmentId)
  const requestedTarget = toCodexStatusRuntimeTarget(codexTarget)
  const selectedRuntimeKey = getCodexStatusRuntimeKey(
    normalizeCodexStatusRuntimeTarget(accountState, requestedTarget)
  )

  useEffect(() => {
    mountedRef.current = true
    return () => {
      mountedRef.current = false
    }
  }, [])

  useEffect(() => {
    menuOpenRef.current = open
  }, [open])

  const handleSelectAccount = async (
    accountId: string | null,
    target: CodexStatusRuntimeTarget
  ): Promise<void> => {
    if (isSwitching || reauthenticatingAccountId !== null) {
      return
    }
    setIsSwitching(true)
    try {
      await switchCodexAccount({
        owner: runtimeTarget,
        target,
        accountId,
        before: accountState,
        onState: setAccounts,
        onUndoFailed: toastSwitchFailure
      })
    } catch (error) {
      toastSwitchFailure(error)
    }
    if (mountedRef.current) {
      setIsSwitching(false)
    }
  }

  const handleSignInAccount = (
    accountId: string,
    target: CodexStatusRuntimeTarget
  ): Promise<void> =>
    signInCodexAccount(accountId, target, {
      accountState,
      menuOpenRef,
      fetchInactiveCodexAccountUsage,
      fetchSettings,
      isSwitching,
      mountedRef,
      ownerMountedRef,
      reauthenticatingAccountId,
      recordFeatureInteraction,
      setAccounts,
      setReauthenticatingAccountId
    })

  const handleSelectRuntime = async (group: CodexStatusSwitchGroup): Promise<void> => {
    if (hasActiveRuntimeEnvironment || wslHostDistro !== null || group.key === selectedRuntimeKey) {
      return
    }
    try {
      await refreshCodexRateLimitsForTarget(group.runtimeTarget)
    } catch (error) {
      console.error('Failed to switch Codex usage runtime:', error)
    }
  }

  const handleOpenChange = useCallback(
    (nextOpen: boolean): void => {
      setOpen(nextOpen)
      if (nextOpen) {
        // A remote host's renames and removals change no local settings; reread on open.
        void loadAccounts().catch((error: unknown) =>
          console.error('Failed to load Codex accounts for status bar:', error)
        )
      }
      if (nextOpen && !hasActiveRuntimeEnvironment) {
        void fetchInactiveCodexAccountUsage()
      }
    },
    [fetchInactiveCodexAccountUsage, hasActiveRuntimeEnvironment, loadAccounts]
  )

  // A focused WSL host's accounts are this desktop's for its distro, so that group always shows.
  const fallbackWslDistro =
    wslHostDistro ??
    getStatusBarPreferredWslDistro(settings, windowsTerminalCapabilities.wslDistros)
  const switchGroups = buildCodexStatusSwitchGroups(accountState, requestedTarget, {
    fallbackWslDistro,
    includeFallbackWsl:
      wslHostDistro !== null ||
      (!hasActiveRuntimeEnvironment && shouldIncludeSettingsWslRuntime(settings)),
    hostLabel: providerAccountHostLabel
  })
  const authFailureAccount = codex.usageMetadata?.authFailureAccount
  // A default WSL reading can identify a concrete recovery account without pinning the runtime.
  const accountRuntimeKey =
    requestedTarget.runtime === 'wsl' &&
    !requestedTarget.wslDistro &&
    authFailureAccount?.runtime === 'wsl' &&
    authFailureAccount.wslDistro
      ? getCodexStatusRuntimeKey(authFailureAccount)
      : selectedRuntimeKey
  const selectedGroup =
    switchGroups.find((group) => group.key === accountRuntimeKey) ?? switchGroups[0]
  const activeTarget = selectedGroup?.targets.find((target) => target.active)
  const hostSelection = getCodexStatusSelection(accountState, { runtime: 'host', wslDistro: null })
  const nextAccountId = useSwitcherNext({
    provider: 'codex',
    owner,
    open,
    onHost: selectedGroup?.runtimeTarget.runtime === 'host',
    activeId: hostSelection ?? null,
    twin: codexOwnLoginTwin({ ...accountState, activeAccountId: hostSelection ?? null }),
    accounts: accountState.accounts,
    paused: ownerUsage.pausedAccounts
  })
  const isHostResetEligible =
    wslHostDistro === null &&
    codexTarget.runtime !== 'wsl' &&
    isOfferOfSlot(codex, getCodexStatusSelection(accountState, requestedTarget))
  const resetReading = isHostResetEligible ? codex : { ...codex, rateLimitResetCredits: null }
  const reset = useCodexResetAction(
    resetReading,
    activeRuntimeEnvironmentId,
    hasActiveRuntimeEnvironment ? ownerUsage.accounts : null,
    isHostResetEligible
  )

  return {
    activeTarget,
    handleOpenChange,
    handleSelectAccount,
    handleSelectRuntime,
    handleSignInAccount,
    hasActiveRuntimeEnvironment,
    inactiveCodexAccounts,
    isSwitching,
    nextAccountId,
    open,
    openSettingsPage,
    openSettingsTarget,
    providerAccountHostLabel,
    reauthenticatingAccountId,
    rosterKnown,
    ...reset,
    selectedGroup,
    selectedRuntimeKey,
    switchGroups
  }
}
