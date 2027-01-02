import type { OwnLoginTwin } from '#shared/agent-accounts/own-login-twin'
import type { AccountOwner } from '@/runtime/provider-accounts/ownership/wsl-host-account-owner'
import { nextInLine } from '../../provider-accounts/account-standing'
import { useNextAccount } from '../../provider-accounts/use-next-account'
import type { PausedAccountLookup } from '@/runtime/provider-accounts/observations/owner-accounts-stream'

/** The saved account automatic switching goes to next, asked while the small window is open. */
export function useSwitcherNext({
  provider,
  owner,
  open,
  onHost,
  activeId,
  twin,
  accounts,
  paused
}: {
  provider: 'claude' | 'codex'
  owner: AccountOwner
  open: boolean
  /** Switching only moves the computer's own lane, never one inside WSL. */
  onHost: boolean
  activeId: string | null
  twin: OwnLoginTwin
  accounts: readonly { id: string; needsSignIn?: boolean }[]
  paused: PausedAccountLookup | undefined
}): string | null {
  const answer = useNextAccount({
    provider,
    owner: owner.target,
    enabled: open && onHost && owner.wslHostDistro === null && accounts.length > 0,
    revision: [
      activeId,
      ...accounts.map(
        ({ id, needsSignIn }) => `${id}:${needsSignIn}:${paused?.[provider]?.has(id)}`
      )
    ].join('|')
  })
  const next = nextInLine(answer, activeId, twin)
  return next?.kind === 'account' ? next.accountId : null
}
