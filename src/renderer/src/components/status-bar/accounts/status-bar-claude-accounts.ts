import {
  getManagedAccountDisplayName,
  getManagedAccountInlineLabel
} from '../../../../../shared/agent-accounts/managed-account-display-names'
import type { GlobalSettings } from '../../../../../shared/settings/global-settings-types'
import {
  resolveRuntimeSelection as resolveClaudeRuntimeSelection,
  accountDistroKey as claudeAccountDistroKey
} from '#shared/agent-accounts/runtime-selection'
import { claudeAccountIdentityKey } from '../../../../../shared/claude-account-identity'
import type { ClaudeRateLimitAccountsState } from '../../../../../shared/agent-accounts/managed-account-types'
import { claudeOwnLoginTwin } from '#shared/agent-accounts/own-login-twin'
import {
  defaultProviderAccountOrder,
  normalizeProviderAccountOrder
} from '#shared/agent-accounts/provider-account-order'
import { translate } from '@/i18n/i18n'
import {
  getClaudeAccountOrganizationLabel,
  getClaudeStatusSignInCopy
} from '@/lib/provider-accounts/claude-account-label'
import { ownLoginWordsOn } from '../../provider-accounts/own-login-words'
import {
  getCodexStatusRuntimeKey,
  getCodexStatusRuntimeLabel,
  type ClaudeStatusSwitchGroup,
  type CodexStatusRuntimeTarget,
  type StatusSwitchGroupOptions
} from './status-bar-runtime-targets'

type ClaudeStatusAccount = ClaudeRateLimitAccountsState['accounts'][number]

export function getClaudeStatusRuntimeKey(target: CodexStatusRuntimeTarget): string {
  return target.runtime === 'host'
    ? getCodexStatusRuntimeKey(target)
    : `wsl:${claudeAccountDistroKey(target.wslDistro)}`
}

/** One address can hold several subscriptions, so without an organisation every record stands alone. */
function identityKey(account: ClaudeStatusAccount): string {
  return (
    (account.organizationUuid?.trim() ? claudeAccountIdentityKey(account) : null) ??
    `record:${account.id}`
  )
}

/** Claude names a personal organization after the address, which the row already shows. */
function shownOrganization(account: ClaudeStatusAccount): string | null {
  const organization = getClaudeAccountOrganizationLabel(account)
  return organization &&
    /['’]s Organization$/.test(organization) &&
    organization.slice(0, -"'s Organization".length) === account.email
    ? null
    : organization
}

function accountIdentities(accounts: ClaudeStatusAccount[], activeId: string | null | undefined) {
  const identities = new Map<
    string,
    {
      selected?: ClaudeStatusAccount
      representative: ClaudeStatusAccount
      ids: string[]
      usable?: ClaudeStatusAccount
    }
  >()
  const prefer = (left: ClaudeStatusAccount, right: ClaudeStatusAccount) =>
    Number(!!left.runsOnSystemDefault) - Number(!!right.runsOnSystemDefault) ||
    right.updatedAt - left.updatedAt ||
    left.id.localeCompare(right.id)
  for (const account of accounts) {
    const key = identityKey(account)
    let current = identities.get(key)
    if (!current) {
      current = { representative: account, ids: [] }
    }
    current.ids.push(account.id)
    if (account.id === activeId) {
      current.selected = account
    }
    if (!account.needsSignIn && (!current.usable || prefer(account, current.usable) < 0)) {
      current.usable = account
    }
    if (prefer(account, current.representative) < 0) {
      current.representative = account
    }
    identities.set(key, current)
  }
  return [...identities.values()]
}

function getSingleConcreteClaudeWslDistro(state: ClaudeRateLimitAccountsState): string | null {
  const keys = new Set<string>()
  for (const [key, accountId] of Object.entries(state.activeAccountIdsByRuntime?.wsl ?? {})) {
    if (accountId && key !== '__default__') {
      keys.add(claudeAccountDistroKey(key))
    }
  }
  for (const account of state.accounts) {
    const key = claudeAccountDistroKey(account.wslDistro)
    if (account.managedAuthRuntime === 'wsl' && key !== '__default__') {
      keys.add(claudeAccountDistroKey(key))
    }
  }
  return keys.size === 1 ? Array.from(keys)[0] : null
}

export function normalizeClaudeStatusRuntimeTarget(
  state: ClaudeRateLimitAccountsState,
  target: CodexStatusRuntimeTarget
): CodexStatusRuntimeTarget {
  if (target.runtime !== 'wsl' || target.wslDistro) {
    return target
  }
  const concreteDistro = getSingleConcreteClaudeWslDistro(state)
  return concreteDistro ? { runtime: 'wsl', wslDistro: concreteDistro } : target
}

export function getClaudeStatusActiveId(
  state: ClaudeRateLimitAccountsState,
  target: CodexStatusRuntimeTarget
): string | null | undefined {
  const result = resolveClaudeRuntimeSelection(
    {
      host: state.activeAccountIdsByRuntime?.host ?? state.activeAccountId ?? null,
      wsl: state.activeAccountIdsByRuntime?.wsl ?? {}
    },
    target
  )
  return result.kind === 'selected' ? result.accountId : undefined
}

function getClaudeStatusAccountsForTarget(
  state: ClaudeRateLimitAccountsState,
  target: CodexStatusRuntimeTarget
): ClaudeStatusAccount[] {
  if (target.runtime === 'host') {
    return state.accounts.filter((account) => account.managedAuthRuntime !== 'wsl')
  }
  return state.accounts.filter(
    (account) =>
      account.managedAuthRuntime === 'wsl' &&
      claudeAccountDistroKey(account.wslDistro) === claudeAccountDistroKey(target.wslDistro)
  )
}

export function buildClaudeStatusSwitchGroups(
  state: ClaudeRateLimitAccountsState,
  currentTarget: CodexStatusRuntimeTarget,
  options: StatusSwitchGroupOptions = {}
): ClaudeStatusSwitchGroup[] {
  const groups: ClaudeStatusSwitchGroup[] = []
  const normalizedCurrentTarget = normalizeClaudeStatusRuntimeTarget(state, currentTarget)
  const makeGroup = (target: CodexStatusRuntimeTarget): ClaudeStatusSwitchGroup => {
    const activeId = getClaudeStatusActiveId(state, target)
    const accountsForTarget = getClaudeStatusAccountsForTarget(state, target)
    const identities = accountIdentities(accountsForTarget, activeId)
    const onHost = target.runtime === 'host'
    const twin = onHost
      ? claudeOwnLoginTwin({ ...state, activeAccountId: activeId ?? null })
      : ({ kind: 'none' } as const)
    const joinedId = twin.kind === 'same' ? twin.accountId : null
    const ownInUse = activeId === null
    const ownLogin = ownLoginWordsOn(
      onHost ? (options.hostLabel ?? null) : getCodexStatusRuntimeLabel(target),
      translate
    )
    const ownAddress = onHost ? state.systemDefaultEmail : undefined
    // Without a login there is nothing to switch to.
    const ownRow =
      !joinedId && (ownInUse || state.systemDefaultNeedsSignIn !== 'missing' || !onHost)
    return {
      key: getClaudeStatusRuntimeKey(target),
      label: getCodexStatusRuntimeLabel(target, options.hostLabel),
      runtimeTarget: target,
      targets: [
        ...identities.map(({ selected, representative, usable, ids }) => {
          const account = selected ?? usable ?? representative
          const signedOut = Boolean(account.needsSignIn || account.mismatchedLogin)
          const signInCopy = getClaudeStatusSignInCopy(account)
          const joined = joinedId !== null && ids.includes(joinedId)
          return {
            id: account.id,
            identityIds: ids,
            usageAccountId: usable?.id ?? account.id,
            usableAccountId: usable?.id ?? null,
            ...(account.runsOnSystemDefault ? { runsOnSystemDefault: true } : {}),
            label: getManagedAccountInlineLabel(account),
            active: selected !== undefined || (joined && ownInUse),
            runtimeTarget: target,
            facts: [
              account.mismatchedLogin ? signInCopy.detail : null,
              shownOrganization(account),
              target.runtime === 'wsl' ? getCodexStatusRuntimeLabel(target) : null
            ].filter((fact) => fact !== null),
            ...(joined ? { alsoOwnLogin: ownLogin.inside, ownLoginInUse: ownInUse } : {}),
            ...(signedOut ? { disabled: true, needsSignIn: true, hint: signInCopy.hint } : {})
          }
        }),
        ...(ownRow
          ? [
              {
                id: null,
                label: ownAddress ?? ownLogin.start,
                facts: ownAddress ? [ownLogin.start] : [],
                active: ownInUse,
                maybeSaved: twin.kind === 'maybe',
                runtimeTarget: target
              }
            ]
          : [])
      ]
    }
  }

  groups.push(makeGroup({ runtime: 'host', wslDistro: null }))

  const wslKeys = new Set<string>(
    Object.keys(state.activeAccountIdsByRuntime?.wsl ?? {}).map(claudeAccountDistroKey)
  )
  if (normalizedCurrentTarget.runtime === 'wsl') {
    wslKeys.add(claudeAccountDistroKey(normalizedCurrentTarget.wslDistro))
  }
  for (const account of state.accounts) {
    if (account.managedAuthRuntime === 'wsl') {
      wslKeys.add(claudeAccountDistroKey(account.wslDistro))
    }
  }
  if (options.includeFallbackWsl) {
    wslKeys.add(claudeAccountDistroKey(options.fallbackWslDistro))
  }
  if (currentTarget.runtime === 'wsl' && currentTarget.wslDistro === null) {
    const concreteDistro = getSingleConcreteClaudeWslDistro(state)
    if (concreteDistro) {
      wslKeys.delete('__default__')
    }
  }

  for (const key of Array.from(wslKeys).sort((a, b) => {
    if (a === '__default__') {
      return -1
    }
    if (b === '__default__') {
      return 1
    }
    return a.localeCompare(b)
  })) {
    const distro =
      currentTarget.wslDistro && claudeAccountDistroKey(currentTarget.wslDistro) === key
        ? currentTarget.wslDistro
        : key === '__default__'
          ? null
          : (state.accounts.find(
              (account) =>
                account.managedAuthRuntime === 'wsl' &&
                claudeAccountDistroKey(account.wslDistro) === key
            )?.wslDistro ?? key)
    groups.push(makeGroup({ runtime: 'wsl', wslDistro: distro }))
  }

  return groups
}

export type ClaudeAccountSettings = Pick<
  GlobalSettings,
  | 'claudeManagedAccounts'
  | 'activeClaudeManagedAccountIdsByRuntime'
  | 'activeClaudeManagedAccountId'
  | 'managedAccountDisplayNames'
  | 'providerAccountOrder'
>

/** The order of the page Accounts. */
export function inSavedOrder<T extends { id: string; updatedAt: number }>(
  accounts: readonly T[],
  savedIds: readonly string[] | undefined
): T[] {
  return [...normalizeProviderAccountOrder(defaultProviderAccountOrder(accounts), savedIds)]
}

function getClaudeStatusAccountsFromSettings(
  settings: ClaudeAccountSettings | null | undefined,
  runtimeState: ClaudeRateLimitAccountsState
): ClaudeRateLimitAccountsState | null {
  if (!settings) {
    return null
  }
  // Why: settings carry the fresh selection; host rows own what only the host reads (login, cover).
  const hostRows = new Map(runtimeState.accounts.map((account) => [account.id, account]))
  return {
    ...runtimeState,
    accounts: inSavedOrder(
      settings.claudeManagedAccounts.map((account): ClaudeStatusAccount => {
        // Settings carry the fresh name too; a retained host row may predate a rename.
        const displayName = getManagedAccountDisplayName(
          settings.managedAccountDisplayNames,
          'claude',
          account.id
        )
        const hostRow = hostRows.get(account.id)
        if (hostRow) {
          const { displayName: _hostName, ...rest } = hostRow
          return displayName ? { ...rest, displayName } : rest
        }
        return {
          id: account.id,
          email: account.email,
          ...(displayName ? { displayName } : {}),
          managedAuthRuntime: account.managedAuthRuntime ?? 'host',
          wslDistro: account.wslDistro ?? null,
          authMethod: account.authMethod ?? 'unknown',
          organizationUuid: account.organizationUuid ?? null,
          organizationName: account.organizationName ?? null,
          createdAt: account.createdAt,
          updatedAt: account.updatedAt,
          lastAuthenticatedAt: account.lastAuthenticatedAt
        }
      }),
      settings.providerAccountOrder?.claude
    ),
    activeAccountId:
      settings.activeClaudeManagedAccountIdsByRuntime?.host ??
      settings.activeClaudeManagedAccountId ??
      null,
    activeAccountIdsByRuntime: {
      host:
        settings.activeClaudeManagedAccountIdsByRuntime?.host ??
        settings.activeClaudeManagedAccountId ??
        null,
      wsl: { ...settings.activeClaudeManagedAccountIdsByRuntime?.wsl }
    }
  }
}

// For remote ownership, desktop settings cannot override the owner’s account snapshot.

/** `ownerEnvironmentId` is the server owning the shown accounts; `null` is this desktop. */
export function resolveClaudeStatusAccountState(
  settings: ClaudeAccountSettings | null | undefined,
  runtimeState: ClaudeRateLimitAccountsState,
  ownerEnvironmentId: string | null
): ClaudeRateLimitAccountsState {
  if (ownerEnvironmentId) {
    return runtimeState
  }
  return getClaudeStatusAccountsFromSettings(settings, runtimeState) ?? runtimeState
}

export function signedInClaudeAccountCount(state: ClaudeRateLimitAccountsState): number {
  const identities = new Set(
    state.accounts
      .filter(
        (account) =>
          account.managedAuthRuntime !== 'wsl' &&
          !account.needsSignIn &&
          !account.runsOnSystemDefault
      )
      .map(identityKey)
  )
  if (state.systemDefaultEmail && claudeOwnLoginTwin(state).kind !== 'same') {
    identities.add('own-login')
  }
  return identities.size
}
