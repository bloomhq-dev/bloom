import type { Dispatch, SetStateAction } from 'react'
import type { GlobalSettings } from '#shared/settings/global-settings-types'
import type { RuntimeClientTarget } from '#shared/remote-runtime/host-catalog/runtime-client-target'
import type { FeatureInteractionId } from '#shared/feature-education/interactions/feature-interaction-catalog'
import type {
  ClaudeRateLimitAccountsState,
  CodexRateLimitAccountsState
} from '#shared/agent-accounts/managed-account-types'
import { getProviderAccountsOwnerKey } from '@/runtime/provider-accounts/observations/runtime-provider-accounts-client'
import {
  readCodexAccountsIfSwitched,
  selectClaudeProviderAccount,
  selectCodexProviderAccount
} from '@/runtime/provider-accounts/observations/runtime-provider-account-selection'
import { toast } from 'sonner'
import { translate } from '@/i18n/i18n'
import { uncodedFailureToastText } from '@/runtime/errors/ipc-error'
import * as signInRetry from '@/lib/provider-accounts/sign-in-retry-toast'
import {
  markLiveCodexSessionsForRestart,
  resolveCodexRestartPromptAccountLabel
} from '@/lib/agent-session/accounts/codex/codex-session-restart'
import {
  getProviderAccountActiveIdForView,
  getProviderAccountRuntime,
  getProviderAccountSelectionForView,
  type ProviderAccountRuntimeView
} from '../../provider-accounts/provider-account-visibility'
import type {
  ProviderAccountAction,
  ClaudeAccountActionRunner,
  CodexAccountActionRunner
} from './accounts-pane-types'
import type { LocalAccountRuntime } from '../../../lib/provider-accounts/account-runtime-label'
import * as errors from '@/lib/provider-accounts/provider-account-action-errors'
import {
  getClaudeAccountLabel,
  getClaudeAccountOrganizationLabel
} from '@/lib/provider-accounts/claude-account-label'
import { claudeOwnLoginTwin, codexOwnLoginTwin } from '#shared/agent-accounts/own-login-twin'
import { getManagedAccountPrimaryLabel } from '#shared/agent-accounts/managed-account-display-names'
import { switchUndoTarget } from '../../provider-accounts/account-standing'
import {
  addedNoticeText,
  showAddedNotice,
  showAlreadyHereNotice,
  showSwitchedNotice
} from '../../provider-accounts/account-action-notices'
import { handleRunningClaudeSessionsAfterSwitch } from '@/lib/provider-accounts/claude-account-switch-sessions'
import { createAccountRenameRunner, type AccountRenameContext } from './account-rename-runner'
import { PartialAccountUpdateError, toRuntimeList } from './accounts-pane-partial-update'

type ActionSetter = Dispatch<SetStateAction<ProviderAccountAction>>
type PaneRunners = { codex: CodexAccountActionRunner; claude: ClaudeAccountActionRunner }
type Provider = keyof PaneRunners
type Retry = (runners: PaneRunners) => Promise<void>
type Roster = { codexAccountsLoaded: boolean; claudeAccountsLoaded: boolean; rosterFailed: boolean }
const mounted = new Set<{ key: string; retry: (provider: Provider, run: Retry) => void }>()

export function createRetryTarget(key: string) {
  const waiting = new Map<Provider, Retry>()
  const active = new Set<Provider>()
  return (runners: PaneRunners, roster: Roster) => {
    const retry = (provider: Provider, run: Retry) => {
      if (active.has(provider)) {
        return
      }
      if (roster[`${provider}AccountsLoaded`]) {
        waiting.delete(provider)
        active.add(provider)
        void run(runners).finally(() => active.delete(provider))
      } else if (roster.rosterFailed) {
        waiting.delete(provider)
      } else {
        waiting.set(provider, run)
      }
    }
    const pane = { key, retry }
    mounted.add(pane)
    waiting.forEach((run, provider) => retry(provider, run))
    return () => void mounted.delete(pane)
  }
}

/** Runs on the page as it is now; on the runners it started with once that page is gone. */
function onShownPage(provider: Provider, owner: RuntimeClientTarget, own: PaneRunners, run: Retry) {
  const key = getProviderAccountsOwnerKey(owner)
  const pane = [...mounted].findLast((entry) => entry.key === key)
  if (pane) {
    pane.retry(provider, run)
  } else {
    void run(own)
  }
}

/** The one account a sign-in added; undefined when the roster before it was not known. */
function onlyAdded<T extends { id: string }>(
  before: { accounts: readonly T[] },
  next: { accounts: readonly T[] }
): T | undefined {
  const added = next.accounts.filter(({ id }) => !before.accounts.some((prior) => prior.id === id))
  return added.length === 1 ? added[0] : undefined
}

const latestAction = new WeakMap<ActionSetter, symbol>()

function beginAction(
  provider: Provider,
  owner: RuntimeClientTarget,
  action: ProviderAccountAction,
  set: ActionSetter
) {
  const token = Symbol()
  latestAction.set(set, token)
  set(action)
  const signsIn = action === 'adding' || action.startsWith('reauth:')
  const attempt = signsIn ? signInRetry.beginSignInAttempt(provider) : 0
  return {
    finish: () => void (latestAction.get(set) === token && set('idle')),
    retry: (error: unknown, run: Retry) => {
      const key = getProviderAccountsOwnerKey(owner)
      const title =
        provider === 'codex'
          ? errors.getCodexAccountErrorDescription(error)
          : errors.getClaudeAccountErrorDescription(error)
      // Rechecked when a queued retry finally runs.
      const guarded: Retry = (runners) =>
        signInRetry.isLatestSignInAttempt(provider, attempt) ? run(runners) : Promise.resolve()
      signInRetry.showSignInClosedEarlyToast(provider, attempt, title, () =>
        [...mounted].findLast((pane) => pane.key === key)?.retry(provider, guarded)
      )
    }
  }
}

type SharedActionContext = {
  /** Host whose roster the action writes. */
  accountOwner: RuntimeClientTarget
  accountRuntime: LocalAccountRuntime
  isRemoteAccountScope: boolean
  fetchSettings: () => Promise<void>
  recordFeatureInteraction: (featureId: FeatureInteractionId) => void
  /** False once the pane shows a different account owner than this action targeted. */
  isCurrentAccountOwner: () => boolean
}

type CodexActionContext = SharedActionContext & {
  settings: GlobalSettings
  codexAccounts: CodexRateLimitAccountsState
  setCodexAccounts: Dispatch<SetStateAction<CodexRateLimitAccountsState>>
  setCodexAccountsLoaded: Dispatch<SetStateAction<boolean>>
  setCodexAction: ActionSetter
}

export function createCodexAccountActionRunner(
  context: CodexActionContext
): CodexAccountActionRunner {
  const { accountOwner, accountRuntime, isRemoteAccountScope } = context
  let current = context.codexAccounts
  const syncCodexAccounts = async (next: CodexRateLimitAccountsState): Promise<void> => {
    current = next
    // Scope roster updates to the shown owner; action toasts/follow-ups still belong to the original operation.
    if (context.isCurrentAccountOwner()) {
      context.setCodexAccounts(next)
      context.setCodexAccountsLoaded(true)
    }
    // Remote account mutations do not change local GlobalSettings.
    if (!isRemoteAccountScope) {
      await context.fetchSettings()
    }
  }

  const announceCodex = (
    action: ProviderAccountAction,
    before: CodexRateLimitAccountsState,
    next: CodexRateLimitAccountsState,
    runtimes: readonly ProviderAccountRuntimeView[],
    addedId: string | undefined
  ): void => {
    const runtime = runtimes[0]
    // A login that also reset other lanes can't be put back with one switch.
    if (!runtime || runtimes.length > 1) {
      return
    }
    const activeAccountId = getProviderAccountActiveIdForView(next, runtime)
    if (addedId) {
      const text = addedNoticeText('codex', {
        addedId,
        activeAccountId,
        rows: next.accounts.map((account) => ({
          id: account.id,
          name: getManagedAccountPrimaryLabel(account),
          facts: account.workspaceLabel ? [account.workspaceLabel] : []
        })),
        ownLogin: codexOwnLoginTwin(next)
      })
      if (text) {
        showAddedNotice('codex', text)
      }
      return
    }
    const undo = action.startsWith('select:')
      ? switchUndoTarget(
          {
            accounts: before.accounts,
            activeAccountId: getProviderAccountActiveIdForView(before, runtime)
          },
          { accounts: next.accounts, activeAccountId }
        )
      : null
    if (undo) {
      showSwitchedNotice({
        provider: 'codex',
        account:
          activeAccountId && resolveCodexRestartPromptAccountLabel(next.accounts, activeAccountId),
        onUndo: () =>
          onShownPage(
            'codex',
            accountOwner,
            { codex: run, claude: () => Promise.resolve() },
            (pane) =>
              pane.codex(
                `select:${undo.accountId ?? 'system'}`,
                () =>
                  selectCodexProviderAccount(accountOwner, {
                    accountId: undo.accountId,
                    runtime: runtime.runtime,
                    wslDistro: runtime.wslDistro
                  }),
                runtime
              )
          )
      })
    }
  }

  const applyCodexResult = async (
    action: ProviderAccountAction,
    before: CodexRateLimitAccountsState,
    next: CodexRateLimitAccountsState,
    runtimes: readonly ProviderAccountRuntimeView[]
  ): Promise<void> => {
    await syncCodexAccounts(next)
    context.recordFeatureInteraction('codex-account-switching')
    const changed = runtimes.flatMap((runtime) => {
      const previousSelection = getProviderAccountSelectionForView(before, runtime)
      const nextSelection = getProviderAccountSelectionForView(next, runtime)
      const previousActiveAccountId = previousSelection ?? null
      const nextActiveAccountId = nextSelection ?? null
      const shouldPromptRestart =
        // An added account is only in use where nothing was.
        ((action === 'adding' || action.startsWith('select:')) &&
          previousSelection !== nextSelection) ||
        (action.startsWith('reauth:') &&
          nextActiveAccountId !== null &&
          action === `reauth:${nextActiveAccountId}`) ||
        (action.startsWith('remove:') && previousSelection !== nextSelection)
      return shouldPromptRestart
        ? [{ runtime, previousSelection, previousActiveAccountId, nextActiveAccountId }]
        : []
    })
    const addedAccount = action === 'adding' ? onlyAdded(before, next) : undefined
    announceCodex(action, before, next, runtimes, addedAccount?.id)
    // One prompt per action: several lanes share one owner's panes, so per-lane calls would rescan and overwrite.
    const shown = changed.at(-1)
    if (!shown) {
      return
    }
    const { runtime, previousActiveAccountId, nextActiveAccountId } = shown
    // Lanes leaving different accounts share one prompt, so name each and claim no single launch ID.
    const previousIds = Array.from(new Set(changed.map((lane) => lane.previousActiveAccountId)))
    const mixedPrevious =
      previousIds.length > 1 || changed.some((lane) => lane.previousSelection === undefined)
    void markLiveCodexSessionsForRestart({
      previousAccountLabel: Array.from(
        new Set(previousIds.map((id) => resolveCodexRestartPromptAccountLabel(before.accounts, id)))
      ).join(', '),
      nextAccountLabel: resolveCodexRestartPromptAccountLabel(next.accounts, nextActiveAccountId),
      resolvePreviousAccountLabel: (launchAccountId) =>
        resolveCodexRestartPromptAccountLabel(before.accounts, launchAccountId, next.accounts),
      // Emails can repeat; use IDs to detect returning to the launch account.
      ...(mixedPrevious ? {} : { previousAccountId: previousActiveAccountId ?? null }),
      nextAccountId: nextActiveAccountId ?? null,
      // Only this runtime slot changed; other lanes retain their launch accounts.
      owner: accountOwner,
      // The added account names its distro; the row may only say WSL default.
      target: addedAccount ? getProviderAccountRuntime(addedAccount) : runtime,
      // Clearing distro-less WSL resets every distro slot.
      clearsEveryWslDistro: action === 'select:system'
    })
  }

  const applyFailedCodexSelect = async (
    action: ProviderAccountAction,
    before: CodexRateLimitAccountsState,
    failure: unknown,
    runtimes: readonly ProviderAccountRuntimeView[]
  ): Promise<void> => {
    try {
      const next = await readCodexAccountsIfSwitched(accountOwner, failure, (accounts) =>
        runtimes.some(
          (runtime) =>
            getProviderAccountSelectionForView(before, runtime) !==
            getProviderAccountSelectionForView(accounts, runtime)
        )
      )
      await applyCodexResult(action, before, next, runtimes)
    } catch {
      // Lanes that applied before a later one failed still need their roster and restart prompts.
      if (failure instanceof PartialAccountUpdateError) {
        await applyCodexResult(action, before, failure.applied, failure.appliedLanes)
      }
    }
  }

  // Remote Windows combines host/WSL rows; compare the selected row’s runtime slot, not the forced host view.
  const run: CodexAccountActionRunner = async (
    action,
    operation,
    actionRuntime = accountRuntime
  ): Promise<void> => {
    const started = beginAction('codex', accountOwner, action, context.setCodexAction)
    const before = current
    const runtimes = toRuntimeList(actionRuntime)
    let failedSelect: Promise<void> | undefined
    try {
      await applyCodexResult(action, before, await operation(), runtimes)
    } catch (failure) {
      if (action.startsWith('select:')) {
        // Not awaited here: an unreachable host must not hold back the toast.
        failedSelect = applyFailedCodexSelect(action, before, failure, runtimes).catch(() => {})
      }
      const error = failure instanceof PartialAccountUpdateError ? failure.cause : failure
      // Explicit cancellation and superseding logins are user actions, not failures.
      if (errors.isCodexAccountCancellation(error)) {
        return
      }
      if (errors.isCodexSignInClosedEarly(error)) {
        return started.retry(error, (pane) => pane.codex(action, operation, actionRuntime))
      }
      if (action === 'adding' && errors.isAccountAlreadyAdded(error)) {
        return showAlreadyHereNotice('codex', errors.getCodexAccountErrorDescription(error), () =>
          onShownPage(
            'codex',
            accountOwner,
            { codex: run, claude: () => Promise.resolve() },
            (pane) => pane.codex(action, operation, actionRuntime)
          )
        )
      }
      toast.error(
        ...uncodedFailureToastText(
          isRemoteAccountScope && action === 'adding'
            ? translate(
                'accounts.remoteCodexAddFailed',
                'Could not add a Codex account on {{value0}}.',
                { value0: accountRuntime.label }
              )
            : translate(
                'auto.components.settings.AccountsPane.5bf8764953',
                'Codex account update failed.'
              ),
          errors.getCodexAccountErrorDescription(error)
        )
      )
    } finally {
      await failedSelect
      started.finish()
    }
  }
  return run
}

type ClaudeActionContext = SharedActionContext & {
  claudeAccounts: ClaudeRateLimitAccountsState
  setClaudeAccounts: Dispatch<SetStateAction<ClaudeRateLimitAccountsState>>
  setClaudeAction: ActionSetter
}

export function createClaudeAccountActionRunner(
  context: ClaudeActionContext
): ClaudeAccountActionRunner {
  const { accountOwner, accountRuntime, isRemoteAccountScope } = context
  let current = context.claudeAccounts
  const syncClaudeAccounts = async (next: ClaudeRateLimitAccountsState): Promise<void> => {
    current = next
    if (context.isCurrentAccountOwner()) {
      context.setClaudeAccounts(next)
    }
    if (!isRemoteAccountScope) {
      await context.fetchSettings()
    }
  }

  const run: ClaudeAccountActionRunner = async (
    action,
    operation,
    actionRuntime = accountRuntime
  ): Promise<void> => {
    const started = beginAction('claude', accountOwner, action, context.setClaudeAction)
    const before = current
    const previousActiveAccountId = getProviderAccountActiveIdForView(before, actionRuntime)
    try {
      const { runningSessions, ...next } = await operation()
      await syncClaudeAccounts(next)
      context.recordFeatureInteraction('claude-account-switching')
      const nextActiveAccountId = getProviderAccountActiveIdForView(next, actionRuntime)
      const switched = previousActiveAccountId !== nextActiveAccountId
      const undo = action.startsWith('select:')
        ? switchUndoTarget(
            { accounts: before.accounts, activeAccountId: previousActiveAccountId },
            { accounts: next.accounts, activeAccountId: nextActiveAccountId }
          )
        : null
      const canUndo =
        undo &&
        // A server has no way back to the own login of its WSL.
        !(isRemoteAccountScope && actionRuntime.runtime === 'wsl' && undo.accountId === null)
      const announceSwitch = (runningKeep: boolean): void =>
        showSwitchedNotice({
          provider: 'claude',
          account: nextActiveAccountId && getClaudeAccountLabel(next, nextActiveAccountId),
          description: runningKeep
            ? translate(
                'accounts.notice.claudeNext',
                'For the next Claude you start. Running Claude terminals keep their account.'
              )
            : undefined,
          onUndo: canUndo
            ? () =>
                onShownPage(
                  'claude',
                  accountOwner,
                  { claude: run, codex: () => Promise.resolve() },
                  (pane) =>
                    pane.claude(
                      `select:${undo.accountId ?? 'system'}`,
                      () =>
                        selectClaudeProviderAccount(accountOwner, {
                          accountId: undo.accountId,
                          runtime: actionRuntime.runtime,
                          wslDistro: actionRuntime.wslDistro
                        }),
                      actionRuntime
                    )
                )
            : undefined
        })
      const added = action === 'adding' ? onlyAdded(before, next) : undefined
      const addedText =
        added &&
        addedNoticeText('claude', {
          addedId: added.id,
          activeAccountId: nextActiveAccountId,
          rows: next.accounts.map((account) => {
            const organization = getClaudeAccountOrganizationLabel(account)
            return {
              id: account.id,
              name: getManagedAccountPrimaryLabel(account),
              facts: organization ? [organization] : []
            }
          }),
          ownLogin: claudeOwnLoginTwin(next)
        })
      if (addedText) {
        showAddedNotice('claude', addedText)
      }
      // A server's report counts even when this view already showed the account it switched to.
      if (switched || runningSessions) {
        void handleRunningClaudeSessionsAfterSwitch({
          owner: accountOwner,
          target: actionRuntime,
          before: { state: before, accountId: previousActiveAccountId },
          after: { state: next, accountId: nextActiveAccountId },
          ...(runningSessions ? { hostMove: runningSessions } : {})
        }).then((outcome) => {
          if (switched && !addedText) {
            announceSwitch(outcome === 'show-confirmation')
          }
        })
      }
    } catch (error) {
      if (errors.isClaudeAccountCancellation(error)) {
        return
      }
      if (errors.isClaudeSignInClosedEarly(error)) {
        return started.retry(error, (pane) => pane.claude(action, operation, actionRuntime))
      }
      if (action === 'adding' && errors.isAccountAlreadyAdded(error)) {
        return showAlreadyHereNotice('claude', errors.getClaudeAccountErrorDescription(error), () =>
          onShownPage(
            'claude',
            accountOwner,
            { claude: run, codex: () => Promise.resolve() },
            (pane) => pane.claude(action, operation, actionRuntime)
          )
        )
      }
      toast.error(
        ...uncodedFailureToastText(
          translate(
            'auto.components.settings.AccountsPane.2743cdc0af',
            'Claude account update failed.'
          ),
          errors.getClaudeAccountErrorDescription(error)
        )
      )
    } finally {
      started.finish()
    }
  }
  return run
}

export function createAccountsPaneRunners(
  context: CodexActionContext & ClaudeActionContext & AccountRenameContext
): {
  runCodexAccountAction: CodexAccountActionRunner
  runClaudeAccountAction: ClaudeAccountActionRunner
  renameAccount: ReturnType<typeof createAccountRenameRunner>
} {
  return {
    runCodexAccountAction: createCodexAccountActionRunner(context),
    runClaudeAccountAction: createClaudeAccountActionRunner(context),
    renameAccount: createAccountRenameRunner(context)
  }
}
