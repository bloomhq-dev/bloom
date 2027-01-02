import { expect, it } from 'vitest'
import { getDefaultSettings } from '#shared/orca-profiles/constants'
import type {
  ClaudeRateLimitAccountsState,
  CodexRateLimitAccountsState
} from '#shared/agent-accounts/managed-account-types'
import type { ProviderRateLimits } from '#shared/agent-usage/rate-limits/rate-limit-types'
import {
  buildClaudeStatusSwitchGroups,
  resolveClaudeStatusAccountState,
  signedInClaudeAccountCount
} from './status-bar-claude-accounts'
import {
  buildCodexStatusSwitchGroups,
  resolveCodexStatusAccountState
} from './status-bar-codex-accounts'
import { findLiveUsage, rowSlotId } from './status-bar-runtime-targets'

const HOST = { runtime: 'host', wslDistro: null } as const

const claude = (id: string, email: string, organizationUuid?: string, updatedAt = 1) => ({
  id,
  email,
  organizationUuid: organizationUuid ?? null,
  organizationName: organizationUuid ? `Org ${organizationUuid}` : null,
  authMethod: 'subscription-oauth' as const,
  managedAuthRuntime: 'host' as const,
  createdAt: 1,
  updatedAt,
  lastAuthenticatedAt: 1
})

const claudeRows = (state: ClaudeRateLimitAccountsState) =>
  buildClaudeStatusSwitchGroups(state, HOST)[0].targets

const liveOf = (accountId: string | null): ProviderRateLimits => ({
  provider: 'claude',
  session: null,
  weekly: { usedPercent: 63, windowMinutes: 10_080, resetsAt: null, resetDescription: null },
  updatedAt: 1,
  status: 'ok',
  error: null,
  usageMetadata: { readingAccount: { accountId, ...HOST } }
})

it('shows the own login and its saved account as one row, whichever of the two is in use', () => {
  const state: ClaudeRateLimitAccountsState = {
    accounts: [
      claude('poppy', 'poppy@example.com', 'p'),
      claude('daisy', 'daisy@example.com', 'd')
    ],
    activeAccountId: 'daisy',
    systemDefaultEmail: 'Daisy@example.com',
    systemDefaultOrganizationUuid: 'd'
  }
  const saved = claudeRows(state)
  expect(saved.map(({ id, active }) => [id, active])).toEqual([
    ['poppy', false],
    ['daisy', true]
  ])
  expect(rowSlotId(saved[1])).toBe('daisy')

  const own = claudeRows({ ...state, activeAccountId: null })
  expect(own.map(({ id, active }) => [id, active])).toEqual([
    ['poppy', false],
    ['daisy', true]
  ])
  // Its slot is the own login's, so a sign-in or a reading is not taken for the saved one's.
  expect(rowSlotId(own[1])).toBeNull()
  expect(findLiveUsage(own, liveOf(null)).target?.id).toBe('daisy')
  expect(signedInClaudeAccountCount(state)).toBe(2)
})

it('never joins on the address alone: unknown organisations keep their own rows', () => {
  const rows = claudeRows({
    accounts: [claude('a', 'daisy@example.com'), claude('b', 'daisy@example.com')],
    activeAccountId: 'a',
    systemDefaultEmail: 'daisy@example.com'
  })
  expect(rows.map(({ id, maybeSaved = false }) => [id, maybeSaved])).toEqual([
    ['a', false],
    ['b', false],
    [null, true]
  ])
})

it('keeps two subscriptions on one address apart, and joins the own login to the right one', () => {
  const rows = claudeRows({
    accounts: [
      claude('personal', 'poppy@example.com', 'one'),
      claude('team', 'poppy@example.com', 'two')
    ],
    activeAccountId: 'personal',
    systemDefaultEmail: 'poppy@example.com',
    systemDefaultOrganizationUuid: 'two'
  })
  expect(rows.map(({ id, alsoOwnLogin }) => [id, alsoOwnLogin !== undefined])).toEqual([
    ['personal', false],
    ['team', true]
  ])
})

it('lists the accounts in the saved order of the page, else the newest first', () => {
  const accounts = [
    claude('old', 'old@example.com', 'o', 1),
    claude('new', 'new@example.com', 'n', 3),
    claude('mid', 'mid@example.com', 'm', 2)
  ]
  const host: ClaudeRateLimitAccountsState = { accounts, activeAccountId: 'old' }
  const ids = (order?: string[]) =>
    resolveClaudeStatusAccountState(
      {
        ...getDefaultSettings('/fixture'),
        claudeManagedAccounts: accounts.map((account) => ({ ...account, managedAuthPath: '/x' })),
        providerAccountOrder: order ? { claude: order } : {}
      },
      host,
      null
    ).accounts.map(({ id }) => id)
  expect(ids()).toEqual(['new', 'mid', 'old'])
  expect(ids(['mid', 'old'])).toEqual(['mid', 'old', 'new'])
})

it("joins Codex's own login, which only the host's answer names", () => {
  const account = {
    id: 'work',
    email: 'poppy@example.com',
    providerAccountId: 'acct-1',
    createdAt: 1,
    updatedAt: 1,
    lastAuthenticatedAt: 1
  }
  const host: CodexRateLimitAccountsState = {
    accounts: [account],
    activeAccountId: null,
    systemDefault: {
      hasAuth: true,
      authKind: 'oauth',
      email: 'poppy@example.com',
      providerAccountId: 'acct-1',
      workspaceLabel: null
    }
  }
  const settings = {
    ...getDefaultSettings('/fixture'),
    codexManagedAccounts: [{ ...account, managedHomePath: '/x' }]
  }
  const [group] = buildCodexStatusSwitchGroups(
    resolveCodexStatusAccountState(settings, host, null),
    HOST
  )
  expect(group.targets.map(({ id, active, ownLoginInUse }) => [id, active, ownLoginInUse])).toEqual(
    [['work', true, true]]
  )
})
