import type { ClaudeRateLimitAccountsState } from '#shared/agent-accounts/managed-account-types'
import type { RuntimeClientTarget } from '#shared/remote-runtime/host-catalog/runtime-client-target'
import { translate } from '@/i18n/i18n'
import { getClaudeAccountLabel } from '@/lib/provider-accounts/claude-account-label'
import { handleRunningClaudeSessionsAfterSwitchLazily } from '@/lib/provider-accounts/claude-account-switch-prompt'
import { selectClaudeProviderAccount } from '@/runtime/provider-accounts/observations/runtime-provider-account-selection'
import { appStoreActions } from '@/store/actions'
import { showSwitchedNotice } from '../../provider-accounts/account-action-notices'
import { switchUndoTarget } from '../../provider-accounts/account-standing'
import { getClaudeStatusActiveId } from './status-bar-claude-accounts'
import type { CodexStatusRuntimeTarget } from './status-bar-runtime-targets'

type ClaudeSwitch = {
  owner: RuntimeClientTarget
  target: CodexStatusRuntimeTarget
  accountId: string | null
  before: ClaudeRateLimitAccountsState
  /** A chat moves itself and says so itself. */
  fromChat: boolean
  onState: (next: ClaudeRateLimitAccountsState) => void
  onUndoFailed: (error: unknown) => void
}

/** Stands apart from the window, which may be closed by the time Undo is pressed. */
export async function switchClaudeAccount(change: ClaudeSwitch): Promise<void> {
  const { owner, target, accountId, before, fromChat, onState } = change
  const previousId = getClaudeStatusActiveId(before, target)
  const { runningSessions, ...next } = await selectClaudeProviderAccount(owner, {
    accountId,
    runtime: target.runtime,
    wslDistro: target.wslDistro
  })
  appStoreActions.recordFeatureInteraction('claude-account-switching')
  onState(next)
  // Why: remote selections live on the server; local GlobalSettings are untouched, so refetching is pure churn.
  if (owner.kind === 'local') {
    await appStoreActions.fetchSettings()
  }
  const nextId = getClaudeStatusActiveId(next, target)
  const switched = !fromChat && previousId !== nextId
  if (!runningSessions && !switched) {
    return
  }
  void handleRunningClaudeSessionsAfterSwitchLazily({
    owner,
    target,
    before: { state: before, accountId: previousId ?? null },
    after: { state: next, accountId: nextId ?? null },
    ...(runningSessions ? { hostMove: runningSessions } : {})
  }).then((outcome) => {
    if (switched) {
      announceSwitch(change, next, previousId, nextId ?? null, outcome === 'show-confirmation')
    }
  })
}

function announceSwitch(
  change: ClaudeSwitch,
  next: ClaudeRateLimitAccountsState,
  previousId: string | null | undefined,
  nextId: string | null,
  runningKeep: boolean
): void {
  const { owner, target, before } = change
  const undo =
    previousId === undefined
      ? null
      : switchUndoTarget(
          { accounts: before.accounts, activeAccountId: previousId },
          { accounts: next.accounts, activeAccountId: nextId }
        )
  // A server has no way back to the own login of its WSL.
  const canUndo =
    undo && !(owner.kind === 'environment' && target.runtime === 'wsl' && undo.accountId === null)
  showSwitchedNotice({
    provider: 'claude',
    account: nextId && getClaudeAccountLabel(next, nextId),
    description: runningKeep
      ? translate(
          'accounts.notice.claudeNext',
          'For the next Claude you start. Running Claude terminals keep their account.'
        )
      : undefined,
    onUndo: canUndo
      ? () =>
          void switchClaudeAccount({ ...change, accountId: undo.accountId, before: next }).catch(
            change.onUndoFailed
          )
      : undefined
  })
}
