import type {
  ClaudeRateLimitAccountsState,
  CodexRateLimitAccountsState
} from './managed-account-types'

/** Whether the login a computer itself holds is one of the saved accounts. Only ever a way to show them. */
export type OwnLoginTwin =
  | { kind: 'none' }
  | { kind: 'same'; accountId: string }
  /** Same address, but one side does not say which subscription it is. */
  | { kind: 'maybe'; accountIds: string[] }

const NO_TWIN: OwnLoginTwin = { kind: 'none' }

const addressOf = (email: string | null | undefined): string => (email ?? '').trim().toLowerCase()

type Candidate = { id: string; email: string; subscription: string | null | undefined }

/** The address alone proves nothing: one address can hold several subscriptions. */
function twinOf(
  login: { email: string | null | undefined; subscription: string | null | undefined },
  accounts: readonly Candidate[],
  activeId: string | null | undefined
): OwnLoginTwin {
  const address = addressOf(login.email)
  const sameAddress = address
    ? accounts.filter((account) => addressOf(account.email) === address)
    : []
  const own = login.subscription?.trim()
  const same = own ? sameAddress.filter(({ subscription }) => subscription?.trim() === own) : []
  const twin = same.find(({ id }) => id === activeId) ?? same[0]
  if (twin) {
    return { kind: 'same', accountId: twin.id }
  }
  const unsure = sameAddress.filter(({ subscription }) => !own || !subscription?.trim())
  return unsure.length > 0 ? { kind: 'maybe', accountIds: unsure.map(({ id }) => id) } : NO_TWIN
}

/** Only the host's login names itself, so accounts inside WSL never join. */
export function claudeOwnLoginTwin(
  state: Pick<
    ClaudeRateLimitAccountsState,
    'accounts' | 'activeAccountId' | 'systemDefaultEmail' | 'systemDefaultOrganizationUuid'
  >
): OwnLoginTwin {
  return twinOf(
    { email: state.systemDefaultEmail, subscription: state.systemDefaultOrganizationUuid },
    state.accounts
      // A folder that holds somebody else's login is not the account its row names.
      .filter((account) => account.managedAuthRuntime !== 'wsl' && !account.mismatchedLogin)
      .map(({ id, email, organizationUuid }) => ({ id, email, subscription: organizationUuid })),
    state.activeAccountId
  )
}

export function codexOwnLoginTwin(
  state: Pick<CodexRateLimitAccountsState, 'accounts' | 'activeAccountId' | 'systemDefault'>
): OwnLoginTwin {
  const login = state.systemDefault
  return login?.authKind === 'oauth'
    ? twinOf(
        { email: login.email, subscription: login.providerAccountId },
        state.accounts
          .filter(({ managedHomeRuntime }) => managedHomeRuntime !== 'wsl')
          .map(({ id, email, providerAccountId }) => ({
            id,
            email,
            subscription: providerAccountId
          })),
        state.activeAccountId
      )
    : NO_TWIN
}
