import React from 'react'
import {
  CodexResetActionButton,
  CodexResetCredits,
  CodexResetConfirmation
} from './CodexResetCredits'
import { DropdownMenuItem } from '@/components/ui/dropdown-menu'
import type { ProviderRateLimits } from '#shared/agent-usage/rate-limits/rate-limit-types'
import { useTranslate } from '@/i18n/use-translate'
import {
  AccountRuntimeToggle,
  CodexRestartStatusPrompt
} from '../composition/StatusBarAccountControls'
import { AccountUsageMissing, AccountUsageReading } from './AccountUsageGauge'
import { isUnavailableInactiveUsage } from '../usage/InlineProviderUsage'
import { hasUsageData } from '#shared/agent-usage/display/usage-provider-windows'
import { ProviderDetailsMenu } from '../usage/ProviderDetailsMenu'
import { canOfferReset } from '../usage/usage-row-actions'
import { useResetExpiryClock } from '../usage/useResetCountdownClock'
import { usageResetTimes } from '#shared/agent-usage/rate-limits/without-reset-windows'
import { hasAccountLimits, LiveAccountUsage, UnlistedAccountUsage } from './AccountUsageList'
import { AccountNeedsSignIn } from './claude-account-card-sign-in'
import { accountRowDetail, rowsWithSharedName } from './account-row-words'
import { UseSavedSignInAction } from './UseSavedSignInAction'
import { AccountSwitchRowItem } from './AccountSwitchRowItem'
import { AccountSwitchSection } from './AccountSwitchList'
import { useCodexSwitcherController } from './use-codex-switcher-controller'
import type { OwnerUsageRateLimits } from '../usage/use-owner-usage-rate-limits'
import { isCodexUsageSignInRequired } from '#shared/agent-accounts/codex/codex-auth-errors'
import { hostSystemDefaultUsageId } from '#shared/agent-accounts/host-system-default-usage'
import { findLiveUsage, getCodexStatusRuntimeKey, rowSlotId } from './status-bar-runtime-targets'
import { scopeCodexAuthFailure } from './status-bar-codex-accounts'
import type { AccountOwner } from '@/runtime/provider-accounts/ownership/wsl-host-account-owner'
import { getAccountOwnerKey } from './owner-account-rows'

type CodexSwitcherProps = {
  codex: ProviderRateLimits
  ownerUsage: OwnerUsageRateLimits
  asSubmenu?: boolean
  triggerContent?: React.ReactNode
  renderTriggerContent?: (rowAction: React.ReactNode) => React.ReactNode
}

export function CodexSwitcherMenu(props: CodexSwitcherProps): React.JSX.Element {
  const t = useTranslate()
  const owner = props.ownerUsage.owner
  if (!owner) {
    return (
      <ProviderDetailsMenu
        provider={props.codex}
        asSubmenu={props.asSubmenu}
        triggerContent={props.triggerContent}
        ariaLabel={t(
          'auto.components.status.bar.StatusBar.ba55303942',
          'Open Codex details and account switcher'
        )}
      />
    )
  }
  return <CodexSwitcherForOwner {...props} owner={owner} key={getAccountOwnerKey(owner)} />
}

function CodexSwitcherForOwner({
  codex,
  ownerUsage,
  asSubmenu = false,
  triggerContent,
  renderTriggerContent,
  owner
}: CodexSwitcherProps & { owner: AccountOwner }): React.JSX.Element {
  const t = useTranslate()
  const {
    activeTarget,
    canRedeemReset,
    confirmedResetAccountId,
    handleConfirmReset,
    handleOpenChange,
    handleResetMenuSelect,
    handleSelectAccount,
    handleSelectRuntime,
    handleSignInAccount,
    hasActiveRuntimeEnvironment,
    inactiveCodexAccounts,
    isRedeemingReset,
    isSwitching,
    nextAccountId,
    open,
    openSettingsPage,
    openSettingsTarget,
    providerAccountHostLabel,
    reauthenticatingAccountId,
    resetBlocked,
    resetConfirmOpen,
    resetFailed,
    rosterKnown,
    resetCreditCount,
    resetCreditExpiry,
    selectedGroup,
    selectedRuntimeKey,
    setResetConfirmOpen,
    setSkipFutureResetConfirm,
    skipFutureResetConfirm,
    switchGroups
  } = useCodexSwitcherController(codex, ownerUsage, owner)

  const isBusy = isSwitching || reauthenticatingAccountId !== null
  const signInRequired = codex.status === 'error' && isCodexUsageSignInRequired(codex)
  const authFailureAccount = codex.usageMetadata?.authFailureAccount
  const authFailureMatchesActive =
    authFailureAccount !== undefined &&
    activeTarget !== undefined &&
    authFailureAccount.accountId === rowSlotId(activeTarget) &&
    getCodexStatusRuntimeKey(authFailureAccount) ===
      getCodexStatusRuntimeKey(activeTarget.runtimeTarget)
  const displayedCodex = scopeCodexAuthFailure(
    codex,
    authFailureMatchesActive ? authFailureAccount.accountId : null
  )
  const activeSignInRequired = signInRequired && displayedCodex === codex
  const canSignInLocally = !hasActiveRuntimeEnvironment && authFailureMatchesActive
  const live = findLiveUsage(rosterKnown ? selectedGroup?.targets : undefined, displayedCodex)
  const cached = new Map(
    (open ? inactiveCodexAccounts : []).map((entry) => [entry.accountId, entry])
  )
  const rows = (open ? (selectedGroup?.targets ?? []) : []).map((target) => {
    const usageId = target.id ?? hostSystemDefaultUsageId('codex', target.runtimeTarget)
    const ownUsageId =
      target.alsoOwnLogin === undefined
        ? null
        : hostSystemDefaultUsageId('codex', target.runtimeTarget)
    // One account has one usage, whichever of its two sign-ins it was read with.
    const inactiveUsage =
      (usageId ? cached.get(usageId) : null) ?? (ownUsageId ? cached.get(ownUsageId) : null)
    const limits = target === live.target ? live.limits : inactiveUsage?.rateLimits
    // Why: sign-in spawns a local `codex login`, so a remote-owned account can't be re-authed from this desktop.
    const showSignInAction =
      !hasActiveRuntimeEnvironment &&
      rowSlotId(target) !== null &&
      (target.active
        ? activeSignInRequired && canSignInLocally
        : isUnavailableInactiveUsage(limits) ||
          (limits?.status === 'error' && isCodexUsageSignInRequired(limits)))
    return { target, inactiveUsage, limits, showSignInAction, usageId }
  })
  const now = useResetExpiryClock(usageResetTimes(live.limits))
  const showResetButton = isRedeemingReset || canOfferReset(live.limits, { canRedeemReset, now })
  const resetCredits =
    !signInRequired && resetCreditCount !== null && resetCreditCount > 0 ? (
      <CodexResetCredits
        unsupportedRuntime={
          owner.wslHostDistro !== null || selectedGroup?.runtimeTarget.runtime === 'wsl'
            ? 'wsl'
            : undefined
        }
        resetCreditCount={resetCreditCount}
        resetCreditExpiry={resetCreditExpiry}
        canRedeemReset={showResetButton}
        isRedeemingReset={isRedeemingReset}
        resetFailed={resetFailed}
        disabled={resetBlocked}
        onReset={handleResetMenuSelect}
        renderAction={(action) => (
          <DropdownMenuItem
            asChild
            disabled={isRedeemingReset}
            onSelect={(event) => event.preventDefault()}
          >
            {action}
          </DropdownMenuItem>
        )}
      />
    ) : undefined
  const usageSignInHint = activeSignInRequired
    ? canSignInLocally
      ? t('accounts.codex.usageSignInMessage', 'Sign in to see usage.')
      : t('accounts.codex.usageSignInSettingsMessage', 'Open Settings → Accounts to sign in.')
    : undefined
  const sharedNames = rowsWithSharedName(
    rows.map(({ target }) => ({ id: target.id, label: target.name }))
  )
  const isPaused = (accountId: string | null, onHost: boolean): boolean =>
    owner.wslHostDistro === null &&
    onHost &&
    accountId !== null &&
    ownerUsage.pausedAccounts?.codex?.has(accountId) === true
  const renderRow = ({
    target,
    inactiveUsage,
    limits,
    showSignInAction,
    usageId
  }: (typeof rows)[number]): React.JSX.Element => (
    <AccountSwitchRowItem
      label={target.name}
      detail={accountRowDetail(
        target,
        {
          reading: limits,
          next: target.id !== null && target.id === nextAccountId
        },
        t
      )}
      factsDiffer={sharedNames.has(target.id ?? '')}
      active={target.active}
      paused={isPaused(target.id, target.runtimeTarget.runtime === 'host')}
      key={`${selectedGroup?.key}:${target.id ?? 'system'}`}
      onSelect={(event) => {
        // Why: keep the menu open so the follow-up "restart live Codex tabs" prompt stays in this interaction.
        event.preventDefault()
        if (!target.active) {
          void handleSelectAccount(target.id, target.runtimeTarget)
        }
      }}
      disabled={isBusy}
      action={
        showSignInAction ? (
          <AccountNeedsSignIn
            compact
            accountLabel={target.label}
            isSigningIn={reauthenticatingAccountId === target.id}
            disabled={isBusy}
            onSignIn={() => {
              if (target.id !== null) {
                void handleSignInAccount(target.id, target.runtimeTarget)
              }
            }}
          />
        ) : undefined
      }
      footer={
        target.ownLoginInUse || (target === live.target && resetCredits) ? (
          <>
            {target.ownLoginInUse ? (
              <UseSavedSignInAction
                account={target.label}
                disabled={isBusy}
                onUse={() => void handleSelectAccount(target.id, target.runtimeTarget)}
              />
            ) : null}
            {target === live.target ? resetCredits : null}
          </>
        ) : undefined
      }
    >
      {showSignInAction ? null : renderUsage(target, inactiveUsage, usageId)}
    </AccountSwitchRowItem>
  )
  function renderUsage(
    target: (typeof rows)[number]['target'],
    inactiveUsage: (typeof rows)[number]['inactiveUsage'],
    usageId: string | null
  ): React.ReactNode {
    if (target === live.target) {
      return (
        <LiveAccountUsage
          limits={live.limits}
          usageSignInHint={target.active ? usageSignInHint : undefined}
        />
      )
    }
    const limits = inactiveUsage?.rateLimits
    // A login with no usage to read (API key, Bedrock) is a finished read without a reading.
    const hasReading = limits && (limits.status !== 'unavailable' || hasUsageData(limits))
    if (inactiveUsage?.isFetching && !hasReading) {
      return <AccountUsageReading />
    }
    if (hasReading) {
      return <LiveAccountUsage limits={limits} fetching={inactiveUsage.isFetching} />
    }
    // Why: a remote host may predate per-account readings, and an unread id is never read.
    return hasActiveRuntimeEnvironment || !usageId || target.active ? null : (
      <AccountUsageMissing tried={Boolean(inactiveUsage)} />
    )
  }

  const showRowReset = resetCreditCount !== null && showResetButton
  const rowResetAction = showRowReset ? (
    <CodexResetActionButton
      resetCreditCount={resetCreditCount}
      isRedeemingReset={isRedeemingReset}
      resetFailed={resetFailed}
      disabled={resetBlocked}
      onReset={handleResetMenuSelect}
      stopRowEvents
    />
  ) : null
  const confirmAccountLabel = providerAccountHostLabel
    ? selectedGroup?.targets.find((target) => target.id === confirmedResetAccountId)?.label
    : rosterKnown
      ? activeTarget?.label
      : undefined

  return (
    <ProviderDetailsMenu
      provider={displayedCodex}
      variant="limits"
      hasSavedLimits={
        rosterKnown && rows.some((row) => !row.showSignInAction && hasAccountLimits(row.limits))
      }
      asSubmenu={asSubmenu}
      triggerContent={renderTriggerContent ? renderTriggerContent(rowResetAction) : triggerContent}
      dialog={
        <CodexResetConfirmation
          open={resetConfirmOpen}
          onOpenChange={setResetConfirmOpen}
          skipFutureResetConfirm={skipFutureResetConfirm}
          onSkipChange={setSkipFutureResetConfirm}
          isRedeemingReset={isRedeemingReset}
          onConfirm={handleConfirmReset}
          accountLabel={confirmAccountLabel}
          hostLabel={providerAccountHostLabel}
        />
      }
      ariaLabel={t(
        'auto.components.status.bar.StatusBar.ba55303942',
        'Open Codex details and account switcher'
      )}
      topContent={
        !hasActiveRuntimeEnvironment && owner.wslHostDistro === null ? (
          <AccountRuntimeToggle
            groups={switchGroups}
            value={selectedRuntimeKey}
            onChange={(group) => void handleSelectRuntime(group)}
            ariaLabel={t('auto.components.status.bar.StatusBar.38b5647724', 'Codex usage runtime')}
          />
        ) : undefined
      }
      open={open}
      onOpenChange={handleOpenChange}
    >
      {/* Why: restarting sessions onto a login that needs signing in again would break them. */}
      {open && !signInRequired && displayedCodex.status !== 'fetching' ? (
        <CodexRestartStatusPrompt />
      ) : null}
      <AccountSwitchSection
        withLimits
        unlisted={
          live.target ? null : <UnlistedAccountUsage limits={live.limits} footer={resetCredits} />
        }
        rosterKnown={rosterKnown}
        onlyActiveAccount={rows.length === 1 && rows[0].target.active && !rows[0].showSignInAction}
        onOpenSettings={() => {
          openSettingsTarget({
            pane: 'accounts',
            repoId: null,
            sectionId: 'accounts-codex',
            hostScope: owner.target
          })
          openSettingsPage()
        }}
      >
        {rows.map(renderRow)}
      </AccountSwitchSection>
    </ProviderDetailsMenu>
  )
}
