import { describe, expect, it } from 'vitest'
import { claudeOwnLoginTwin, codexOwnLoginTwin } from './own-login-twin'
import type {
  ClaudeManagedAccountSummary,
  CodexManagedAccountSummary
} from './managed-account-types'

const times = { createdAt: 1, updatedAt: 1, lastAuthenticatedAt: 1 }
const claude = (
  id: string,
  organizationUuid: string | null,
  more: Partial<ClaudeManagedAccountSummary> = {}
): ClaudeManagedAccountSummary => ({
  id,
  email: 'poppy@example.test',
  authMethod: 'subscription-oauth',
  organizationUuid,
  ...times,
  ...more
})
const codex = (
  id: string,
  providerAccountId: string | null,
  more: Partial<CodexManagedAccountSummary> = {}
): CodexManagedAccountSummary => ({
  id,
  email: 'poppy@example.test',
  providerAccountId,
  ...times,
  ...more
})
const claudeTwin = (
  accounts: ClaudeManagedAccountSummary[],
  organization?: string,
  activeAccountId: string | null = null
) =>
  claudeOwnLoginTwin({
    accounts,
    activeAccountId,
    systemDefaultEmail: ' Poppy@Example.test ',
    systemDefaultOrganizationUuid: organization
  })

describe('the computer login as one of the saved Claude accounts', () => {
  it('is the same only with the same address and the same organisation', () => {
    const two = [claude('pro', 'org-pro'), claude('team', 'org-team')]
    expect(claudeTwin(two, 'org-team')).toEqual({ kind: 'same', accountId: 'team' })
    expect(claudeTwin(two, 'org-other')).toEqual({ kind: 'none' })
    expect(claudeTwin([claude('a', 'org', { email: 'daisy@example.test' })], 'org')).toEqual({
      kind: 'none'
    })
  })

  it('never joins on the address alone', () => {
    expect(claudeTwin([claude('pro', 'org-pro'), claude('team', 'org-team')])).toEqual({
      kind: 'maybe',
      accountIds: ['pro', 'team']
    })
    expect(claudeTwin([claude('old', null), claude('team', 'org-team')], 'org-pro')).toEqual({
      kind: 'maybe',
      accountIds: ['old']
    })
    // Both unknown is no proof either, also when it runs on that login.
    expect(claudeTwin([claude('old', null, { runsOnSystemDefault: true })])).toEqual({
      kind: 'maybe',
      accountIds: ['old']
    })
  })

  it('leaves out accounts in WSL and folders that hold another login', () => {
    const mismatchedLogin = {
      email: 'daisy@example.test',
      organizationUuid: 'org-d',
      organizationName: null
    }
    expect(
      claudeTwin(
        [
          claude('wsl', 'org', { managedAuthRuntime: 'wsl', wslDistro: 'Ubuntu' }),
          claude('other', 'org', { mismatchedLogin })
        ],
        'org'
      )
    ).toEqual({ kind: 'none' })
  })

  it('joins the one in use when the same account was saved twice', () => {
    expect(claudeTwin([claude('a', 'org'), claude('b', 'org')], 'org', 'b')).toEqual({
      kind: 'same',
      accountId: 'b'
    })
  })
})

it('joins a Codex login by address and account id, never one that uses a key', () => {
  const twin = (authKind: 'oauth' | 'api-key' | 'none', providerAccountId: string | null) =>
    codexOwnLoginTwin({
      accounts: [codex('personal', 'acct-1'), codex('work', 'acct-2')],
      activeAccountId: null,
      systemDefault: {
        hasAuth: true,
        authKind,
        email: 'poppy@example.test',
        providerAccountId,
        workspaceLabel: null
      }
    })
  expect(twin('oauth', 'acct-2')).toEqual({ kind: 'same', accountId: 'work' })
  expect(twin('oauth', 'acct-3')).toEqual({ kind: 'none' })
  expect(twin('oauth', null)).toEqual({ kind: 'maybe', accountIds: ['personal', 'work'] })
  expect(twin('api-key', 'acct-2')).toEqual({ kind: 'none' })
})
