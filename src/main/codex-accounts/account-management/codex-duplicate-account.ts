import type { CodexManagedAccount } from '#shared/agent-accounts/managed-account-types'
import { normalizeCodexAccountEmail } from '#shared/agent-accounts/codex-account-display-label'
import { accountDistroKey } from '#shared/agent-accounts/runtime-selection'

type Login = Pick<
  CodexManagedAccount,
  'email' | 'providerAccountId' | 'workspaceAccountId' | 'managedHomeRuntime' | 'wslDistro'
>

const laneOf = ({ managedHomeRuntime, wslDistro }: Login): string =>
  managedHomeRuntime === 'wsl' ? `wsl:${accountDistroKey(wslDistro)}` : 'host'

/** The saved account a login already is. One without an account id proves nothing: an address can hold several. */
export function findDuplicateCodexAccount<T extends Login>(
  accounts: readonly T[],
  login: Login
): T | null {
  const subscription = login.providerAccountId?.trim()
  const email = normalizeCodexAccountEmail(login.email)
  if (!subscription || !email) {
    return null
  }
  const workspace = login.workspaceAccountId?.trim()
  return (
    accounts.find(
      (account) =>
        account.providerAccountId?.trim() === subscription &&
        normalizeCodexAccountEmail(account.email) === email &&
        (!workspace ||
          !account.workspaceAccountId?.trim() ||
          account.workspaceAccountId.trim() === workspace) &&
        laneOf(account) === laneOf(login)
    ) ?? null
  )
}
