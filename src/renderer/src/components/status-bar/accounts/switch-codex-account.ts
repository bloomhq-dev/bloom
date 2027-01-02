import type { CodexRateLimitAccountsState } from '#shared/agent-accounts/managed-account-types'
import type { RuntimeClientTarget } from '#shared/remote-runtime/host-catalog/runtime-client-target'
import {
  markLiveCodexSessionsForRestart,
  resolveCodexRestartPromptAccountLabel
} from '@/lib/agent-session/accounts/codex/codex-session-restart'
import {
  readCodexAccountsIfSwitched,
  selectCodexProviderAccount
} from '@/runtime/provider-accounts/observations/runtime-provider-account-selection'
import { appStoreActions } from '@/store/actions'
import { showSwitchedNotice } from '../../provider-accounts/account-action-notices'
import { switchUndoTarget } from '../../provider-accounts/account-standing'
import { getCodexStatusSelection } from './status-bar-codex-accounts'
import type { CodexStatusRuntimeTarget } from './status-bar-runtime-targets'

type CodexSwitch = {
  owner: RuntimeClientTarget
  target: CodexStatusRuntimeTarget
  accountId: string | null
  before: CodexRateLimitAccountsState
  onState: (next: CodexRateLimitAccountsState) => void
  onUndoFailed: (error: unknown) => void
}

/** Stands apart from the window, which may be closed by the time Undo is pressed. */
export async function switchCodexAccount(change: CodexSwitch): Promise<void> {
  const { owner, target, accountId, before, onState } = change
  const previousSelection = getCodexStatusSelection(before, target)
  const previousId = previousSelection ?? null
  const next = await selectCodexProviderAccount(owner, {
    accountId,
    runtime: target.runtime,
    wslDistro: target.wslDistro
  }).catch((error: unknown) =>
    readCodexAccountsIfSwitched(
      owner,
      error,
      (accounts) => getCodexStatusSelection(accounts, target) !== previousSelection
    )
  )
  appStoreActions.recordFeatureInteraction('codex-account-switching')
  onState(next)
  // Why: remote selections live on the server; local GlobalSettings are untouched, so refetching is pure churn.
  if (owner.kind === 'local') {
    await appStoreActions.fetchSettings()
  }
  const nextSelection = getCodexStatusSelection(next, target)
  const nextId = nextSelection ?? null
  if (previousSelection === nextSelection) {
    return
  }
  const nextAccountLabel = resolveCodexRestartPromptAccountLabel(next.accounts, nextId)
  const undo =
    previousSelection === undefined
      ? null
      : switchUndoTarget(
          { accounts: before.accounts, activeAccountId: previousId },
          { accounts: next.accounts, activeAccountId: nextId }
        )
  showSwitchedNotice({
    provider: 'codex',
    account: nextId && nextAccountLabel,
    onUndo: undo
      ? () =>
          void switchCodexAccount({ ...change, accountId: undo.accountId, before: next }).catch(
            change.onUndoFailed
          )
      : undefined
  })
  await markLiveCodexSessionsForRestart({
    previousAccountLabel: resolveCodexRestartPromptAccountLabel(before.accounts, previousId),
    nextAccountLabel,
    resolvePreviousAccountLabel: (launchAccountId) =>
      resolveCodexRestartPromptAccountLabel(before.accounts, launchAccountId, next.accounts),
    // Emails can coincide; IDs determine whether switching returns to the launch account.
    ...(previousSelection === undefined ? {} : { previousAccountId: previousId }),
    nextAccountId: nextId,
    // Only this owner/runtime slot changed; other lanes keep their current launch accounts.
    owner,
    target,
    // Why: clearing a distro-less WSL row nulls every distro slot at once.
    clearsEveryWslDistro: accountId === null
  })
}
