import { useEffect, useState } from 'react'
import { translate } from '@/i18n/i18n'
import type { Translate } from '@/i18n/use-translate'
import { selectClaudeProviderAccount } from '@/runtime/provider-accounts/observations/runtime-provider-account-selection'
import {
  getSystemDefaultLanes,
  clearsHiddenWslLanes,
  systemDefaultCandidates
} from '../scope/system-default-lanes'
import { Button } from '../../../ui/button'
import { ClaudeIcon } from '../../../status-bar/accounts/provider-icons'
import type { AccountsPaneSectionModel } from '../accounts-pane-types'
import { AccountProvider, useAccountFilter } from '../account-provider'
import { AccountRadioGroup } from '../account-radio-group'
import { AccountRosterStatus } from '../account-roster-status'
import { managedProviderSummary } from '../managed-provider-summary'
import { renderClaudeAccountRow } from './accounts-pane-claude-account-row'
import { AccountCard } from '../account-card'
import { getProviderAccountRuntime } from '../../../provider-accounts/provider-account-visibility'
import { SignInStepsButton } from '../account-problem'
import { useAppStoreKey } from '@/store/use-app-store-keys'
import { appStoreActions } from '@/store/actions'
import { getRendererAppPlatform } from '@/app-shell/platform/renderer-app-platform'
import { claudeOwnLogin, ownLoginWords } from '../own-login'
import { NoOwnLoginButton, OwnLoginFacts } from '../own-login-facts'
import { useAccountListStanding } from '../use-account-list-standing'
import { AccountSwitchingFoot } from '../account-switching-foot'
import { claudeAccountRowCopy } from './claude-account-row-copy'
import { getObservedAccountUsage } from '#shared/agent-usage/rate-limits/account-usage-observations'
import { formatPlanLabel } from '@/lib/provider-accounts/usage-roster-formatting'
import { claudeAccountNeedsSignIn, claudeSystemDefaultProblem } from './claude-sign-in-again'
import { AccountUsageDetails, AccountUsageSummary } from '../account-card-usage'
import { getClaudeAccountRuntimeLabel, joinAccountDetails } from '../scope/accounts-pane-runtime'
import { getObservedAccountPlan } from '@/lib/provider-accounts/observed-account-plans'
import { getClaudeAccountOrganizationLabel } from '@/lib/provider-accounts/claude-account-label'
import { SavedAccountList } from '../provider-account-list'
import { orderedAccountList } from '../accounts-pane-order'
import {
  claudeCliLoginIsSignedOut,
  getClaudeCliLoginState
} from '../../../../../../shared/agent-accounts/claude/claude-system-default-auth-warning'

const HOST_SLOT = { runtime: 'host', wslDistro: null } as const
const NO_FACTS: readonly string[] = []
/** No saved account has this id. */
const OWN_ROW_ID = 'own-login'

export function renderClaudeAccountsSection(
  model: AccountsPaneSectionModel,
  t: Translate = translate,
  intlLocale?: string
): React.JSX.Element {
  return <ClaudeAccounts key="claude-accounts" model={model} t={t} intlLocale={intlLocale} />
}

/** Reads the logins that aren't in use, as opening the status bar menu does. */
async function readUnusedClaudeLogins(): Promise<void> {
  await appStoreActions.fetchInactiveClaudeAccountUsage()
  // The readings are pushed on their own; take them in before calling the read over.
  await appStoreActions.fetchRateLimits()
}

/** Asks once while `needed`, and is true until that read is over, whether or not it answered. */
export function useRequestedRead(needed: boolean, read: () => Promise<void>): boolean {
  const [over, setOver] = useState(false)
  useEffect(() => {
    if (!needed) {
      return
    }
    let current = true
    const end = (): void => {
      if (current) {
        setOver(true)
      }
    }
    void read().then(end, end)
    return () => {
      current = false
      setOver(false)
    }
  }, [needed, read])
  return needed && !over
}

function useClaudeCliLogin(
  model: AccountsPaneSectionModel,
  summary: ReturnType<typeof managedProviderSummary>
) {
  const {
    accountRuntime,
    claudeAccounts,
    settings,
    accountVisibilityOptions,
    isRemoteAccountScope
  } = model
  // System default belongs to the host home, never a WSL distro.
  const systemDefaultEmail =
    accountRuntime.runtime === 'host' ? claudeAccounts.systemDefaultEmail : undefined
  const systemLogin = {
    runtime: accountRuntime.runtime,
    systemDefaultNeedsSignIn: claudeAccounts.systemDefaultNeedsSignIn,
    reading: summary.systemUsage
  }
  const signedOut = claudeCliLoginIsSignedOut(systemLogin)
  const usageHidden = useAppStoreKey(
    'rateLimits',
    ({ claude }) => claude?.status === 'unavailable' && claude.updatedAt === 0
  )
  const usageOff = usageHidden || settings.claudeOAuthUsageEnabled === false
  // Local macOS and Linux owners report no platform.
  const ownerPlatform =
    accountVisibilityOptions.ownerPlatform ??
    (isRemoteAccountScope ? null : getRendererAppPlatform())
  const loginState = getClaudeCliLoginState({
    ...systemLogin,
    email: systemDefaultEmail,
    hostReading: summary.systemActive ? model.serverClaudeReading : null,
    needsRead: ownerPlatform === 'darwin' && (isRemoteAccountScope || !usageOff)
  })
  const rowUnread = summary.loaded && !summary.systemActive && loginState === 'unread'
  // This page can ask only this computer to read a login that isn't in use.
  const rowWaits = useRequestedRead(rowUnread && !isRemoteAccountScope, readUnusedClaudeLogins)
  const noLogin = loginState === 'missing'
  const systemInUse = summary.systemActive && !noLogin && loginState !== 'unread'
  const systemDefaultAuthWarning =
    summary.systemActive && (loginState === 'missing' || loginState === 'expired')
      ? loginState
      : null
  return {
    systemDefaultEmail,
    signedOut,
    rowWaits,
    noLogin,
    systemInUse,
    systemDefaultAuthWarning
  }
}

function ClaudeAccounts({
  model,
  t,
  intlLocale
}: {
  model: AccountsPaneSectionModel
  t: Translate
  intlLocale?: string
}) {
  const name = 'Claude'
  const { query, match } = useAccountFilter(name)
  const summary = managedProviderSummary(model, 'claude', t)
  const searchText = (account: AccountsPaneSectionModel['visibleClaudeAccounts'][number]) => {
    const runtimeView = getProviderAccountRuntime(account)
    const plan = getObservedAccountPlan(model.claudeAccountUsage, account.id, runtimeView)
    return [
      account.email,
      account.displayName,
      getClaudeAccountOrganizationLabel(account, t),
      plan,
      getClaudeAccountRuntimeLabel(account, accountRuntime.label)
    ]
      .filter(Boolean)
      .join(' ')
  }
  const {
    accountRuntime,
    accountRuntimeSentenceLabel,
    accountRuntimeUnavailable,
    accountVisibilityOptions,
    claudeAccounts,
    claudeAction,
    isRemoteAccountScope,
    runClaudeAccountAction,
    settings,
    accountOwner,
    updateSettings,
    visibleClaudeAccounts,
    wslCapabilitiesLoading
  } = model
  // Remote Claude has no targeted select, so System default resets only the shown lane and says so.
  const skipsWslLanes = clearsHiddenWslLanes(
    getSystemDefaultLanes(
      accountRuntime,
      systemDefaultCandidates(
        claudeAccounts.accounts,
        visibleClaudeAccounts,
        accountVisibilityOptions
      ),
      claudeAccounts,
      isRemoteAccountScope
    )
  )
  // The shown lane itself is a remote WSL lane, which the host cannot reset at all.
  const shownLaneBlocked = isRemoteAccountScope && accountRuntime.runtime === 'wsl'
  const {
    systemDefaultEmail,
    signedOut,
    rowWaits,
    noLogin,
    systemInUse,
    systemDefaultAuthWarning
  } = useClaudeCliLogin(model, summary)
  const systemProblem = claudeSystemDefaultProblem(
    skipsWslLanes || shownLaneBlocked ? null : systemDefaultAuthWarning,
    accountRuntimeSentenceLabel,
    t
  )
  // Warn only with copy evidence; saving one’s own login as an account is normal.
  const systemDefaultIsSaved =
    !!systemDefaultEmail &&
    claudeAccounts.systemDefaultMayBeCopied === true &&
    !settings.claudeCopiedSystemDefaultNoticeDismissed &&
    claudeAccounts.accounts.some(
      (account) => account.email.toLowerCase() === systemDefaultEmail.toLowerCase()
    )
  const ownLogin = ownLoginWords(model, t)
  const systemIdentity = joinAccountDetails([
    'Claude',
    ownLogin.start,
    systemDefaultEmail,
    isRemoteAccountScope ? null : accountRuntime.label
  ])
  const own = claudeOwnLogin(model)
  // A login that needs signing in, or that WSL hangs on, has something of its own to say.
  const joinedId = systemProblem || shownLaneBlocked ? null : own.joinedId
  const readingOf = (accountId: string) =>
    getObservedAccountUsage(model.claudeAccountUsage, { accountId, ...HOST_SLOT })
  const signedInHere = Boolean(systemDefaultEmail) && !signedOut
  const systemSignIn =
    systemProblem &&
    (noLogin ? (
      <NoOwnLoginButton provider="claude" identity={systemIdentity} />
    ) : (
      <SignInStepsButton identity={systemIdentity} problem={systemProblem} />
    ))
  const accountInUse = visibleClaudeAccounts.find(({ id }) => id === summary.accountId)
  // Without a login there is nothing to switch back to.
  const hasSystemRow = !joinedId && (summary.systemActive || !(noLogin || rowWaits))
  const showSystem = hasSystemRow && match(ownLogin.start, systemDefaultEmail)
  const savedRows = visibleClaudeAccounts.map((account) => {
    const { name: rowName, facts } = claudeAccountRowCopy({
      account,
      plan: getObservedAccountPlan(
        model.claudeAccountUsage,
        account.id,
        getProviderAccountRuntime(account)
      ),
      scopeRuntimeLabel: accountRuntime.label,
      isRemoteScope: isRemoteAccountScope,
      t,
      intlLocale
    })
    return { id: account.id, name: rowName, facts }
  })
  const systemPlan = formatPlanLabel(summary.systemUsage?.planType, 'claude')
  const systemFacts = systemPlan ? [systemPlan] : NO_FACTS
  const rows = hasSystemRow
    ? [...savedRows, { id: OWN_ROW_ID, name: systemDefaultEmail ?? '', facts: systemFacts }]
    : savedRows
  const standing = useAccountListStanding({
    model,
    provider: 'claude',
    rows,
    twin: own.twin,
    joinedId,
    systemInUse,
    systemReading: summary.systemUsage,
    readingOf
  })
  return (
    <AccountProvider
      id="accounts-claude"
      name={name}
      count={summary.count}
      current={summary.current}
      limits={systemProblem ? null : summary.limits}
      needsSignIn={
        systemProblem
          ? noLogin
            ? 'never'
            : 'again'
          : accountInUse && claudeAccountNeedsSignIn(accountInUse, model)
            ? 'again'
            : null
      }
      matches={showSystem}
      matchedCount={
        query
          ? visibleClaudeAccounts.filter((account) => match(searchText(account))).length
          : undefined
      }
      title={
        <span className="flex items-center gap-2">
          <ClaudeIcon size={16} />
          {t('auto.components.settings.AccountsPane.26ef4b55be', 'Claude')}
        </span>
      }
    >
      <AccountRadioGroup
        label={t('auto.components.settings.AccountsPane.89b9a151c3', 'Claude accounts')}
      >
        {!summary.loaded ? (
          <AccountRosterStatus model={model} />
        ) : (
          <>
            <SavedAccountList
              {...orderedAccountList(
                model.accountOrder,
                'claude',
                claudeAccounts.accounts,
                visibleClaudeAccounts,
                claudeAction !== 'idle' || accountRuntimeUnavailable || wslCapabilitiesLoading
              )}
              resetKey={`${accountOwner.kind}:${accountOwner.kind === 'environment' ? accountOwner.environmentId : 'local'}:${accountRuntime.runtime}:${accountRuntime.wslDistro ?? ''}`}
              t={t}
              getSearchText={searchText}
              renderAccount={(account, handle) =>
                renderClaudeAccountRow(
                  account,
                  model,
                  t,
                  intlLocale,
                  handle,
                  standing.standingOf(account.id)
                )
              }
            />
            {showSystem && (
              <AccountCard
                label={systemIdentity}
                selecting={claudeAction === 'select:system'}
                info={<AccountUsageDetails limits={summary.systemUsage} />}
                usage={
                  systemProblem ? undefined : (
                    <AccountUsageSummary
                      limits={summary.systemUsage}
                      provider="claude"
                      inUse={systemInUse}
                      onRetry={model.usageActions?.refreshClaude}
                    />
                  )
                }
                title={systemDefaultEmail ?? ownLogin.start}
                active={systemInUse}
                problem={noLogin ? null : systemProblem}
                action={systemSignIn}
                facts={systemFacts}
                factsDiffer={standing.standingOf(OWN_ROW_ID).factsDiffer}
                ownLogin={
                  systemDefaultEmail ? (
                    <OwnLoginFacts
                      provider="claude"
                      ownLogin={ownLogin.start}
                      identity={systemIdentity}
                      signedIn={signedInHere}
                      maybeSaved={own.twin.kind === 'maybe'}
                      canTakePart={signedInHere && own.twin.kind !== 'same'}
                    />
                  ) : noLogin ? (
                    t('accounts.card.notSignedIn', 'Not signed in yet.')
                  ) : undefined
                }
                detail={
                  shownLaneBlocked
                    ? t(
                        'accounts.selection.claudeWslLanesNotReset',
                        "WSL Claude accounts can't be reset from here yet."
                      )
                    : skipsWslLanes
                      ? t(
                          'accounts.selection.claudeSwitchesHostOnly',
                          'Switches the host only. WSL keeps its current Claude account.'
                        )
                      : undefined
                }
                onSelect={
                  // Choosing this login again cannot sign it in.
                  systemProblem || (summary.systemActive && !systemInUse)
                    ? undefined
                    : () =>
                        void runClaudeAccountAction('select:system', () =>
                          selectClaudeProviderAccount(accountOwner, {
                            accountId: null,
                            runtime: accountRuntime.runtime,
                            wslDistro: accountRuntime.wslDistro
                          })
                        )
                }
                selectDisabled={
                  model.claudeAccountsLoaded === false ||
                  claudeAction !== 'idle' ||
                  accountRuntimeUnavailable ||
                  shownLaneBlocked ||
                  wslCapabilitiesLoading
                }
              />
            )}
            <AccountSwitchingFoot
              agent="Claude"
              switchedOff={standing.switchedOff}
              next={standing.next}
              rows={rows}
              inUseId={standing.inUseId ?? (systemInUse ? OWN_ROW_ID : null)}
              readingOf={readingOf}
            />
            {systemDefaultIsSaved ? (
              <div className="flex items-start justify-between gap-2 pt-2 pl-[2.375rem]">
                <p className="text-xs text-muted-foreground">
                  {t(
                    'accounts.ownLogin.mayBeCopied',
                    '{{ownLogin}} is signed in as {{value0}}, which is also a saved account. An earlier Orca version may have copied that login there. If it is not your own login, run claude /login in a terminal.',
                    { value0: systemDefaultEmail, ownLogin: ownLogin.start }
                  )}
                </p>
                <Button
                  variant="ghost"
                  size="xs"
                  onClick={() => updateSettings({ claudeCopiedSystemDefaultNoticeDismissed: true })}
                >
                  {t('accounts.claude.systemDefaultIsSavedDismiss', 'Dismiss')}
                </Button>
              </div>
            ) : null}
          </>
        )}
      </AccountRadioGroup>
    </AccountProvider>
  )
}
