import type { Translate } from '@/i18n/use-translate'
import { selectCodexProviderAccount } from '@/runtime/provider-accounts/observations/runtime-provider-account-selection'
import { NoOwnLoginButton, OwnLoginFacts } from '../own-login-facts'
import { ownLoginWords, type OwnLogin } from '../own-login'
import { readingNeedsSignIn } from '#shared/agent-usage/rate-limits/usage-sign-out'
import { AccountCard } from '../account-card'
import { SignInStepsButton } from '../account-problem'
import { codexSystemDefaultProblem } from './codex-sign-in-again'
import { AccountUsageDetails, AccountUsageSummary } from '../account-card-usage'
import { getObservedAccountUsage } from '../../../../../../shared/agent-usage/rate-limits/account-usage-observations'
import { getCodexSystemDefaultSubtitle, joinAccountDetails } from '../scope/accounts-pane-runtime'
import {
  clearsHiddenWslLanes,
  getSystemDefaultLanes,
  runSystemDefaultSelect,
  systemDefaultCandidates
} from '../scope/system-default-lanes'
import type { AccountsPaneSectionModel } from '../accounts-pane-types'

function systemDefaultIdentity(model: AccountsPaneSectionModel, t: Translate): string {
  return joinAccountDetails([
    'Codex',
    ownLoginWords(model, t).start,
    model.systemCodexIdentity?.email,
    model.isRemoteAccountScope ? null : model.accountRuntime.label
  ])
}

/** "Sign in again" for the machine's own login, or "Sign in" without one, on its row and on the
 *  closed provider's. */
export function codexSystemDefaultSignIn(
  model: AccountsPaneSectionModel,
  t: Translate
): React.JSX.Element | null {
  const problem = codexSystemDefaultProblem(model, t)
  if (!problem) {
    return null
  }
  const identity = systemDefaultIdentity(model, t)
  return model.systemCodexMissingSignIn ? (
    <NoOwnLoginButton provider="codex" identity={identity} />
  ) : (
    <SignInStepsButton identity={identity} problem={problem} />
  )
}

function codexSystemDefaultLanes(model: AccountsPaneSectionModel) {
  return getSystemDefaultLanes(
    model.accountRuntime,
    systemDefaultCandidates(
      model.codexAccounts.accounts,
      model.visibleCodexAccounts,
      model.accountVisibilityOptions
    ),
    model.codexAccounts,
    model.isRemoteAccountScope
  )
}

/** Without a login there is nothing to switch back to, except a server's WSL lanes. */
export function codexSystemDefaultIsShown(model: AccountsPaneSectionModel): boolean {
  return (
    model.systemCodexIdentity?.authKind !== 'none' ||
    model.systemCodexActive ||
    clearsHiddenWslLanes(codexSystemDefaultLanes(model))
  )
}

export function codexSystemDefaultReading(model: AccountsPaneSectionModel) {
  const { accountRuntime, systemCodexIdentity, systemCodexNeedsSignIn } = model
  return systemCodexNeedsSignIn || systemCodexIdentity?.authKind === 'api-key'
    ? null
    : getObservedAccountUsage(model.codexAccountUsage, {
        accountId: null,
        runtime: accountRuntime.runtime,
        wslDistro: accountRuntime.wslDistro ?? null
      })
}

function codexSystemDefaultSignedOut(model: AccountsPaneSectionModel): boolean {
  const reading = codexSystemDefaultReading(model)
  return (
    model.systemCodexNeedsSignIn ||
    model.systemCodexIdentity?.authKind === 'none' ||
    Boolean(reading && readingNeedsSignIn(reading))
  )
}

export function renderCodexSystemDefaultButton(
  model: AccountsPaneSectionModel,
  t: Translate,
  {
    own,
    facts,
    factsDiffer
  }: { own: OwnLogin; facts: readonly string[]; factsDiffer: boolean | undefined }
): React.JSX.Element {
  const {
    accountOwner,
    accountRuntimeSentenceLabel,
    accountRuntimeUnavailable,
    codexAction,
    runCodexAccountAction,
    systemCodexActive,
    systemCodexIdentity,
    systemCodexMissingSignIn,
    systemCodexNeedsSignIn
  } = model
  const systemDefaultLanes = codexSystemDefaultLanes(model)
  const name = ownLoginWords(model, t).start
  const email = systemCodexIdentity?.authKind === 'oauth' ? systemCodexIdentity.email : null
  const includesWsl = clearsHiddenWslLanes(systemDefaultLanes)
  const reading = codexSystemDefaultReading(model)
  const signedIn = Boolean(email) && !codexSystemDefaultSignedOut(model)
  const inUse =
    systemCodexActive && model.codexAccountsLoaded !== false && !systemCodexMissingSignIn
  return (
    <AccountCard
      title={email ?? name}
      label={systemDefaultIdentity(model, t)}
      selecting={codexAction === 'select:system'}
      info={
        systemCodexNeedsSignIn || systemCodexIdentity?.authKind === 'api-key' ? null : (
          <AccountUsageDetails limits={reading} />
        )
      }
      usage={
        systemCodexIdentity?.authKind === 'api-key' || systemCodexNeedsSignIn ? undefined : (
          <AccountUsageSummary
            limits={reading}
            provider="codex"
            inUse={inUse}
            onRetry={model.usageActions?.refreshCodex}
          />
        )
      }
      active={inUse}
      problem={systemCodexMissingSignIn ? null : codexSystemDefaultProblem(model, t)}
      action={codexSystemDefaultSignIn(model, t)}
      facts={facts}
      factsDiffer={factsDiffer}
      ownLogin={
        email && !includesWsl ? (
          <OwnLoginFacts
            provider="codex"
            ownLogin={name}
            identity={systemDefaultIdentity(model, t)}
            signedIn={signedIn}
            maybeSaved={own.twin.kind === 'maybe'}
            canTakePart={signedIn && own.twin.kind !== 'same'}
          />
        ) : systemCodexMissingSignIn ? (
          t('accounts.card.notSignedIn', 'Not signed in yet.')
        ) : undefined
      }
      detail={
        email && includesWsl
          ? t('accounts.selection.systemDefaultIncludingWsl', '{{value0}} · including WSL', {
              value0: name
            })
          : !email && (includesWsl || systemCodexIdentity?.authKind === 'api-key')
            ? getCodexSystemDefaultSubtitle(
                systemCodexIdentity,
                accountRuntimeSentenceLabel,
                t,
                includesWsl
              )
            : undefined
      }
      onSelect={
        // Already the one in use; choosing it again cannot sign it in.
        systemCodexActive && systemCodexMissingSignIn
          ? undefined
          : () =>
              void runSystemDefaultSelect(
                systemDefaultLanes,
                accountOwner,
                runCodexAccountAction,
                selectCodexProviderAccount
              )
      }
      selectDisabled={
        model.codexAccountsLoaded === false || codexAction !== 'idle' || accountRuntimeUnavailable
      }
    />
  )
}
