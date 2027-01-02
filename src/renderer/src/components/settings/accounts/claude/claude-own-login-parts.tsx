import type { ReactNode } from 'react'
import { getObservedAccountUsage } from '#shared/agent-usage/rate-limits/account-usage-observations'
import type { Translate } from '@/i18n/use-translate'
import { Button } from '../../../ui/button'
import type { AccountsPaneSectionModel } from '../accounts-pane-types'
import type { claudeOwnLogin } from '../own-login'
import { OwnLoginFacts } from '../own-login-facts'

/** What the row of the computer's own Claude login says under its name. */
export function claudeOwnLoginFacts({
  email,
  ownLogin,
  identity,
  signedOut,
  noLogin,
  twin,
  t
}: {
  email: string | null | undefined
  ownLogin: string
  identity: string
  signedOut: boolean
  noLogin: boolean
  twin: ReturnType<typeof claudeOwnLogin>['twin']
  t: Translate
}): ReactNode {
  if (!email) {
    return noLogin ? t('accounts.card.notSignedIn', 'Not signed in yet.') : undefined
  }
  return (
    <OwnLoginFacts
      provider="claude"
      ownLogin={ownLogin}
      identity={identity}
      signedIn={!signedOut}
      maybeSaved={twin.kind === 'maybe'}
      canTakePart={!signedOut && twin.kind !== 'same'}
    />
  )
}

/** What choosing the own login leaves alone in WSL. */
export function claudeWslLaneNote(
  shownLaneBlocked: boolean,
  skipsWslLanes: boolean,
  t: Translate
): string | undefined {
  if (shownLaneBlocked) {
    return t(
      'accounts.selection.claudeWslLanesNotReset',
      "WSL Claude accounts can't be reset from here yet."
    )
  }
  return skipsWslLanes
    ? t(
        'accounts.selection.claudeSwitchesHostOnly',
        'Switches the host only. WSL keeps its current Claude account.'
      )
    : undefined
}

/** Without knowing whether the computer has a login of its own, a new account is only saved. */
export function UnreadableClaudeLoginNotice({
  model,
  systemInUse,
  ownLogin,
  t
}: {
  model: AccountsPaneSectionModel
  systemInUse: boolean
  ownLogin: string
  t: Translate
}): React.JSX.Element | null {
  const reading = getObservedAccountUsage(model.claudeAccountUsage, {
    accountId: null,
    runtime: 'host',
    wslDistro: null
  })
  return systemInUse &&
    model.accountRuntime.runtime === 'host' &&
    model.visibleClaudeAccounts.length > 0 &&
    reading?.usageMetadata?.failureKind === 'keychain-unavailable' ? (
    <p className="pt-2 pr-2 pl-[2.375rem] text-xs text-muted-foreground [overflow-wrap:anywhere]">
      {t(
        'accounts.ownLogin.unreadable',
        'Bloom could not read {{ownLogin}}, so it did not put a saved account in use by itself. Choose one to use it.',
        { ownLogin }
      )}
    </p>
  ) : null
}

/** Warns only with copy evidence; saving one’s own login as an account is normal. */
export function CopiedClaudeLoginNotice({
  model,
  email,
  ownLogin,
  t
}: {
  model: AccountsPaneSectionModel
  email: string | null | undefined
  ownLogin: string
  t: Translate
}): React.JSX.Element | null {
  const { claudeAccounts, settings, updateSettings } = model
  const address = email?.toLowerCase()
  if (
    !address ||
    claudeAccounts.systemDefaultMayBeCopied !== true ||
    settings.claudeCopiedSystemDefaultNoticeDismissed ||
    !claudeAccounts.accounts.some((account) => account.email.toLowerCase() === address)
  ) {
    return null
  }
  return (
    <div className="flex items-start justify-between gap-2 pt-2 pl-[2.375rem]">
      <p className="text-xs text-muted-foreground">
        {t(
          'accounts.ownLogin.mayBeCopied',
          '{{ownLogin}} is signed in as {{value0}}, which is also a saved account. An earlier Orca version may have copied that login there. If it is not your own login, run claude /login in a terminal.',
          { value0: email, ownLogin }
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
  )
}
