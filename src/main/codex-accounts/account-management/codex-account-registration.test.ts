import { expect, it, vi } from 'vitest'
import type {
  CodexManagedAccount,
  CodexSystemDefaultIdentity
} from '#shared/agent-accounts/managed-account-types'
import { getDefaultSettings } from '#shared/orca-profiles/constants'
import { CodexAccountRegistration } from './codex-account-registration'

type Dependencies = ConstructorParameters<typeof CodexAccountRegistration>[0]

const saved = (id: string, providerAccountId: string | null): CodexManagedAccount => ({
  id,
  email: 'poppy@example.test',
  providerAccountId,
  managedHomePath: `/made-up/${id}`,
  managedHomeRuntime: 'host',
  createdAt: 1,
  updatedAt: 1,
  lastAuthenticatedAt: 1
})

function setup(
  accounts: CodexManagedAccount[],
  login: { email: string; providerAccountId: string | null },
  ownLogin: CodexSystemDefaultIdentity['authKind'] | 'unreadable',
  selected: string | null = null
) {
  let settings = {
    ...getDefaultSettings('/made-up'),
    codexManagedAccounts: accounts,
    activeCodexManagedAccountId: selected
  }
  const removed = vi.fn(async () => {})
  const save = vi.fn((patch: Partial<typeof settings>) => {
    settings = { ...settings, ...patch }
  })
  // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: the double has every member that adding an account reads.
  const dependencies = {
    store: { getSettings: () => settings },
    rateLimits: {
      refreshForCodexAccountChange: async () => {},
      fetchInactiveCodexAccountsOnOpen: async () => {}
    },
    runtimeHome: { clearLastWrittenAuthJson: () => {}, syncForCurrentSelection: () => {} },
    readIdentityFromHome: async () => ({
      ...login,
      workspaceAccountId: login.providerAccountId,
      workspaceLabel: null
    }),
    selection: { saveSettings: save, snapshot: async () => ({ accounts: [] }) },
    configMirror: {
      readForManagedHome: async () => '',
      assertOAuthAccountAddAllowed: () => {},
      safeSyncIntoManagedHome: async () => {},
      safeSyncToManagedHomes: async () => {}
    },
    managedHomes: {
      create: async (id: string) => ({
        managedHomePath: `/made-up/${id}`,
        managedHomeRuntime: 'host' as const,
        wslDistro: null,
        wslLinuxHomePath: null
      }),
      removeUnlessUnproven: removed
    },
    login: async () => {},
    resolveSystemDefault: async () =>
      ownLogin === 'unreadable'
        ? undefined
        : {
            hasAuth: ownLogin !== 'none',
            authKind: ownLogin,
            email: null,
            providerAccountId: null,
            workspaceLabel: null
          }
  } as unknown as Dependencies
  return {
    add: () => new CodexAccountRegistration(dependencies).add({ runtime: 'host' }),
    settings: () => settings,
    save,
    removed
  }
}

it('saves nothing when the account is already here, and deletes only the new sign-in folder', async () => {
  const page = setup(
    [saved('one', 'acct-1')],
    { email: 'Poppy@example.test', providerAccountId: 'acct-1' },
    'none'
  )
  await expect(page.add()).rejects.toMatchObject({
    data: { hostCopy: { code: 'accountAlreadyAdded', params: { login: 'Poppy@example.test' } } },
    signInOutcome: 'refused'
  })
  expect(page.save).not.toHaveBeenCalled()
  expect(page.removed).toHaveBeenCalledTimes(1)
  expect(page.removed).not.toHaveBeenCalledWith(expect.anything(), '/made-up/one', 'one')
})

it.each([
  ['another subscription on the same address', 'acct-2'],
  ['one that does not say which subscription it is', null]
])('adds %s', async (_, providerAccountId) => {
  const page = setup(
    [saved('one', 'acct-1')],
    { email: 'poppy@example.test', providerAccountId },
    'none',
    'one'
  )
  await page.add()
  expect(page.settings().codexManagedAccounts).toHaveLength(2)
  expect(page.settings().activeCodexManagedAccountId).toBe('one')
})

it('puts a new account in use only when nothing was in use', async () => {
  const login = { email: 'poppy@example.test', providerAccountId: 'acct-1' }
  for (const [ownLogin, inUse] of [
    ['none', true],
    ['oauth', false],
    ['api-key', false],
    ['unreadable', false]
  ] as const) {
    const page = setup([], login, ownLogin)
    await page.add()
    const [added] = page.settings().codexManagedAccounts
    expect([ownLogin, page.settings().activeCodexManagedAccountId === added.id]).toEqual([
      ownLogin,
      inUse
    ])
  }
})
