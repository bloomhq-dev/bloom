import {
  claudeOwnLoginTwin,
  codexOwnLoginTwin,
  type OwnLoginTwin
} from '#shared/agent-accounts/own-login-twin'
import type { Translate } from '@/i18n/use-translate'
import { joinedAccountId } from '../../provider-accounts/account-standing'
import { ownLoginWordsOn, type OwnLoginWords } from '../../provider-accounts/own-login-words'
import type { AccountsPaneSectionModel } from './accounts-pane-types'
import {
  clearsHiddenWslLanes,
  getSystemDefaultLanes,
  systemDefaultCandidates
} from './scope/system-default-lanes'

export type OwnLogin = {
  twin: OwnLoginTwin
  /** The saved account whose row this login shares. */
  joinedId: string | null
}

const NO_TWIN: OwnLoginTwin = { kind: 'none' }

export function claudeOwnLogin(
  model: Pick<
    AccountsPaneSectionModel,
    | 'accountRuntime'
    | 'accountVisibilityOptions'
    | 'claudeAccounts'
    | 'isRemoteAccountScope'
    | 'visibleClaudeAccounts'
  >
): OwnLogin {
  const { accountRuntime, claudeAccounts, visibleClaudeAccounts } = model
  const onHost = accountRuntime.runtime === 'host'
  const twin = onHost ? claudeOwnLoginTwin(claudeAccounts) : NO_TWIN
  const lanes = getSystemDefaultLanes(
    accountRuntime,
    systemDefaultCandidates(
      claudeAccounts.accounts,
      visibleClaudeAccounts,
      model.accountVisibilityOptions
    ),
    claudeAccounts,
    model.isRemoteAccountScope
  )
  return {
    twin,
    joinedId: joinedAccountId(twin, {
      onHost,
      shownIds: visibleClaudeAccounts.map(({ id }) => id),
      ownRowDoesMore: clearsHiddenWslLanes(lanes)
    })
  }
}

export function codexOwnLogin(
  model: Pick<
    AccountsPaneSectionModel,
    | 'accountRuntime'
    | 'accountVisibilityOptions'
    | 'codexAccounts'
    | 'isRemoteAccountScope'
    | 'visibleCodexAccounts'
  >
): OwnLogin {
  const { accountRuntime, codexAccounts, visibleCodexAccounts } = model
  const onHost = accountRuntime.runtime === 'host'
  const twin = onHost ? codexOwnLoginTwin(codexAccounts) : NO_TWIN
  const lanes = getSystemDefaultLanes(
    accountRuntime,
    systemDefaultCandidates(
      codexAccounts.accounts,
      visibleCodexAccounts,
      model.accountVisibilityOptions
    ),
    codexAccounts,
    model.isRemoteAccountScope
  )
  return {
    twin,
    joinedId: joinedAccountId(twin, {
      onHost,
      shownIds: visibleCodexAccounts.map(({ id }) => id),
      ownRowDoesMore: clearsHiddenWslLanes(lanes)
    })
  }
}

export function ownLoginWords(
  model: Pick<
    AccountsPaneSectionModel,
    'accountRuntime' | 'accountRuntimeSentenceLabel' | 'isRemoteAccountScope'
  >,
  t: Translate
): OwnLoginWords {
  return ownLoginWordsOn(
    model.isRemoteAccountScope || model.accountRuntime.runtime === 'wsl'
      ? model.accountRuntimeSentenceLabel
      : null,
    t
  )
}
