import type { OwnLoginTwin } from '#shared/agent-accounts/own-login-twin'
import type { ProviderRateLimits } from '#shared/agent-usage/rate-limits/rate-limit-types'
import {
  managedAccountFactsDiffer,
  type NamedAccountRow
} from '../../provider-accounts/account-sentence-names'
import { nextInLine, type NextInLine } from '../../provider-accounts/account-standing'
import type { AccountRowStanding } from './account-row-standing'
import type { AccountsPaneSectionModel } from './accounts-pane-types'
import { useNextAccount } from '../../provider-accounts/use-next-account'

/** What stands beside each account of Claude or Codex: joined, next in line, and how to name it. */
export function useAccountListStanding({
  model,
  provider,
  rows,
  twin,
  joinedId,
  systemInUse,
  systemReading,
  readingOf
}: {
  model: AccountsPaneSectionModel
  provider: 'claude' | 'codex'
  /** Every row in view, the computer's own login included when it has one. */
  rows: readonly NamedAccountRow[]
  twin: OwnLoginTwin
  joinedId: string | null
  systemInUse: boolean
  systemReading: ProviderRateLimits | null
  readingOf: (accountId: string) => ProviderRateLimits | null
}): {
  standingOf: (accountId: string) => AccountRowStanding
  next: NextInLine | null
  switchedOff: boolean
  inUseId: string | null
} {
  const { accounts, activeAccountId, activeAccountIdsByRuntime } =
    provider === 'claude' ? model.claudeAccounts : model.codexAccounts
  const onHost = model.accountRuntime.runtime === 'host'
  const selectedId = activeAccountIdsByRuntime?.host ?? activeAccountId
  const switchedOff = onHost && model.switchingProviders?.isOff(provider) === true
  const enabled =
    onHost && model.pausedAccounts !== undefined && !switchedOff && accounts.length > 0
  const order = model.accountOrder
  const answer = useNextAccount({
    provider,
    owner: model.accountOwner,
    enabled,
    revision: [
      selectedId,
      order?.saving,
      order?.value[provider]?.join(),
      ...accounts.map(
        ({ id, ...account }) =>
          `${id}:${model.pausedAccounts?.isPaused(provider, id)}:${'needsSignIn' in account && account.needsSignIn}:${readingOf(id)?.updatedAt}`
      )
    ].join('|')
  })
  const next = nextInLine(answer, selectedId, twin)
  const differing = managedAccountFactsDiffer(rows)
  return {
    next,
    switchedOff: switchedOff && accounts.length > 1,
    inUseId: selectedId ?? joinedId,
    standingOf: (accountId) => ({
      joined: accountId === joinedId ? { inUse: systemInUse, reading: systemReading } : undefined,
      next: next?.kind === 'account' && next.accountId === accountId,
      factsDiffer: differing.has(accountId)
    })
  }
}
