import type { ClaudeRateLimitAccountsState } from '#shared/agent-accounts/managed-account-types'
import { translate } from '@/i18n/i18n'
import type { Translate } from '@/i18n/use-translate'
import { selectClaudeProviderAccount } from '@/runtime/provider-accounts/observations/runtime-provider-account-selection'
import {
  getProviderAccountRuntime,
  providerAccountIsActiveInView
} from '../../../provider-accounts/provider-account-visibility'
import { renameTargetFor, type AccountsPaneSectionModel } from '../accounts-pane-types'
import { canOfferClaudeSignInLink } from './claude-sign-in-link-menu'
import {
  ClaudeSignInAgain,
  claudeAccountNeedsSignIn,
  reauthenticateClaudeAccount
} from './claude-sign-in-again'
import { claudeAccountRowCopy } from './claude-account-row-copy'
import { removeClaudeProviderAccount } from '@/runtime/provider-accounts/observations/runtime-provider-accounts-client'
import { accountRemovalQuestion } from '../account-removal-question'
import type { AccountRowStanding } from '../account-row-standing'
import { ownLoginWords } from '../own-login'
import { JoinedOwnLoginFacts } from '../own-login-facts'
import { AccountNameInlineEdit } from '../account-name-inline-edit'
import { AccountRowMoreMenu } from '../account-row-more-menu'
import { SignInForUsageNote } from '../account-limit-lines'
import { AccountCard, AccountCardTag } from '../account-card'
import { AccountCardUsage, AccountUsageDetails } from '../account-card-usage'
import { getObservedAccountUsage } from '#shared/agent-usage/rate-limits/account-usage-observations'
import { getObservedAccountPlan } from '@/lib/provider-accounts/observed-account-plans'

export function renderClaudeAccountRow(
  account: ClaudeRateLimitAccountsState['accounts'][number],
  model: AccountsPaneSectionModel,
  t: Translate = translate,
  intlLocale?: string,
  orderHandle?: React.ReactNode,
  standing: AccountRowStanding = {}
): React.JSX.Element {
  const { joined, next = false, factsDiffer = false } = standing
  const {
    accountOwner,
    accountRuntime,
    accountRuntimeSentenceLabel,
    accountRuntimeUnavailable,
    accountVisibilityOptions,
    claudeAccountUsage,
    claudeAccounts,
    claudeAction,
    isRemoteAccountScope,
    renameAccount,
    renameTarget,
    renamingAccountKeys,
    runClaudeAccountAction,
    setRenameTarget,
    usageActions
  } = model
  const savedInUse = providerAccountIsActiveInView(
    account,
    claudeAccounts,
    accountRuntime,
    accountVisibilityOptions
  )
  const isActive = savedInUse || joined?.inUse === true
  const isRemoving = claudeAction === `remove:${account.id}`
  const isBusy = claudeAction !== 'idle' || accountRuntimeUnavailable
  const isEditing = renameTarget?.provider === 'claude' && renameTarget.id === account.id
  const isRenaming = renamingAccountKeys.has(`claude:${account.id}`)
  const accountRuntimeView = getProviderAccountRuntime(account)
  const pauseControl = accountRuntimeView.runtime === 'host' ? model.pausedAccounts : undefined
  const isPaused = pauseControl?.isPaused('claude', account.id) === true
  const clearRenameTarget = (): void =>
    setRenameTarget((current) =>
      current?.provider === 'claude' && current.id === account.id ? null : current
    )
  const needsSignIn = claudeAccountNeedsSignIn(account, model)
  const ownReading = needsSignIn
    ? null
    : getObservedAccountUsage(claudeAccountUsage, { accountId: account.id, ...accountRuntimeView })
  // One account has one usage, whichever of its two sign-ins it was read with.
  const reading = (joined?.inUse ? joined.reading : null) ?? ownReading ?? joined?.reading ?? null
  const unreadAccountId =
    !isRemoteAccountScope && !joined?.inUse && accountRuntimeView.runtime === 'host'
      ? account.id
      : undefined
  const plan = getObservedAccountPlan(claudeAccountUsage, account.id, accountRuntimeView)
  const copy = claudeAccountRowCopy({
    account: needsSignIn ? { ...account, needsSignIn } : account,
    plan,
    scopeRuntimeLabel: accountRuntime.label,
    isRemoteScope: isRemoteAccountScope,
    t,
    intlLocale
  })
  const ownLogin = ownLoginWords(model, t)
  // The host refuses a login it can't sign in, so Switch is unavailable.
  const selectAccount = needsSignIn
    ? undefined
    : () => {
        void runClaudeAccountAction(
          `select:${account.id}`,
          () =>
            selectClaudeProviderAccount(accountOwner, {
              accountId: account.id,
              ...accountRuntimeView
            }),
          accountRuntimeView
        )
      }

  return (
    <AccountCard
      accountId={account.id}
      key={account.id}
      title={
        isEditing ? (
          <AccountNameInlineEdit
            displayName={account.displayName ?? null}
            fallbackLabel={account.email}
            t={t}
            onCancel={clearRenameTarget}
            onSave={(displayName) => {
              clearRenameTarget()
              return renameAccount(
                renameTargetFor('claude', account, accountRuntimeView),
                displayName
              )
            }}
          />
        ) : (
          copy.name
        )
      }
      orderHandle={orderHandle}
      label={copy.identity}
      selecting={claudeAction === `select:${account.id}`}
      tags={
        accountRuntimeView.runtime === 'wsl' ? (
          <AccountCardTag>{copy.runtimeLabel}</AccountCardTag>
        ) : undefined
      }
      active={isActive}
      paused={isPaused}
      editing={isEditing}
      renaming={isRenaming}
      next={next}
      facts={copy.facts}
      factsDiffer={factsDiffer}
      email={copy.email}
      ownLogin={
        joined && (
          <JoinedOwnLoginFacts
            ownLogin={ownLogin.inside}
            inUse={joined.inUse}
            identity={copy.identity}
            disabled={isBusy}
            onUseSaved={pauseControl ? selectAccount : undefined}
          />
        )
      }
      problem={copy.problem}
      info={
        <>
          {copy.lastSignedIn && <div className="text-muted-foreground">{copy.lastSignedIn}</div>}
          <AccountUsageDetails limits={reading} unreadAccountId={unreadAccountId} />
        </>
      }
      usage={
        needsSignIn ? (
          <SignInForUsageNote />
        ) : (
          <AccountCardUsage
            provider="claude"
            reading={reading}
            inUse={isActive}
            isRefreshing={usageActions?.refreshingClaude === true}
            onRefresh={usageActions?.refreshClaude}
            refreshDisabled={accountRuntimeUnavailable}
            unreadAccountId={unreadAccountId}
            t={t}
          />
        )
      }
      onSelect={selectAccount}
      selectDisabled={isBusy}
      action={needsSignIn ? <ClaudeSignInAgain account={account} model={model} t={t} /> : undefined}
      menu={
        <AccountRowMoreMenu
          accountLabel={copy.menuLabel}
          rename={{
            disabled: isRemoving,
            pending: isRenaming,
            onRename: () => setRenameTarget(renameTargetFor('claude', account, accountRuntimeView))
          }}
          signInAgain={
            needsSignIn
              ? undefined
              : {
                  label: t('accounts.codex.signInAgain', 'Sign in again'),
                  disabled: isBusy,
                  pending: claudeAction === `reauth:${account.id}`,
                  onSignInAgain: () => reauthenticateClaudeAccount(account, model, false)
                }
          }
          copySignInLink={
            canOfferClaudeSignInLink(accountRuntimeView.runtime)
              ? {
                  disabled: isRemoteAccountScope || isBusy,
                  onCopyLink: () => reauthenticateClaudeAccount(account, model, true)
                }
              : undefined
          }
          pause={
            pauseControl
              ? {
                  paused: isPaused,
                  disabled: isRemoving,
                  onToggle: () => pauseControl.toggle('claude', account.id)
                }
              : undefined
          }
          remove={{
            label: t('accounts.rowMenu.remove', 'Remove…'),
            disabled: isBusy,
            question: accountRemovalQuestion(
              {
                provider: 'claude',
                account: copy.name,
                host: accountRuntimeSentenceLabel,
                ownLogin,
                joined: joined !== undefined,
                inUse: savedInUse
              },
              t
            ),
            onRemove: () =>
              void runClaudeAccountAction(
                `remove:${account.id}`,
                () => removeClaudeProviderAccount(accountOwner, account.id),
                accountRuntimeView
              )
          }}
          t={t}
        />
      }
    />
  )
}
