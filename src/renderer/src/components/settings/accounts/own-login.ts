import {
  claudeOwnLoginTwin,
  codexOwnLoginTwin,
  type OwnLoginTwin
} from '#shared/agent-accounts/own-login-twin'
import { getRendererAppPlatform } from '@/app-shell/platform/renderer-app-platform'
import type { Translate } from '@/i18n/use-translate'
import { joinedAccountId } from '../../provider-accounts/account-standing'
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

/** The login the agent's own program has on this computer, at the start of a sentence and inside one. */
export function ownLoginWords(
  model: Pick<
    AccountsPaneSectionModel,
    'accountRuntime' | 'accountRuntimeSentenceLabel' | 'isRemoteAccountScope'
  >,
  t: Translate
): { start: string; inside: string } {
  if (model.isRemoteAccountScope || model.accountRuntime.runtime === 'wsl') {
    const host = model.accountRuntimeSentenceLabel
    const words = t('accounts.ownLogin.ofHost', 'the own login of {{host}}', { host })
    return {
      start: t('accounts.ownLogin.ofHostStart', 'The own login of {{host}}', { host }),
      inside: words
    }
  }
  return ownLoginWordsHere(t)
}

export function ownLoginWordsHere(t: Translate): { start: string; inside: string } {
  return getRendererAppPlatform() === 'darwin'
    ? {
        start: t('accounts.ownLogin.macStart', "This Mac's own login"),
        inside: t('accounts.ownLogin.mac', "this Mac's own login")
      }
    : {
        start: t('accounts.ownLogin.computerStart', "This computer's own login"),
        inside: t('accounts.ownLogin.computer', "this computer's own login")
      }
}
