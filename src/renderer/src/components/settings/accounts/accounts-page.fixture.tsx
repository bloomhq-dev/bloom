import { useState, type ComponentProps, type ReactNode } from 'react'
import { toast } from 'sonner'
import { AgentIcon } from '@/components/agent/icons/AgentIcon'
import { Toaster } from '@/components/ui/sonner'
import { translate } from '@/i18n/i18n'
import { getDefaultSettings } from '#shared/orca-profiles/constants'
import type {
  ClaudeRateLimitAccountsState,
  CodexRateLimitAccountsState
} from '#shared/agent-accounts/managed-account-types'
import type { NextAccount } from '#shared/agent-accounts/next-account'
import type { ProviderAccountOrder } from '#shared/agent-accounts/provider-account-order'
import { indexAccountUsageObservations } from '#shared/agent-usage/rate-limits/account-usage-observations'
import type {
  ProviderRateLimits,
  RateLimitWindow
} from '#shared/agent-usage/rate-limits/rate-limit-types'
import { defineFixture } from '../../../component-fixtures/component-fixture'
import { createAccountsPaneRunners } from './accounts-pane-account-actions'
import type { AccountsPaneSectionModel, ProviderAccountAction } from './accounts-pane-types'
import { AccountDirectory } from './account-directory'
import { AccountProvider } from './account-provider'
import { renderClaudeAccountsSection } from './claude/accounts-pane-claude-section'
import { renderCodexAccountsSection } from './codex/accounts-pane-codex-section'

type ClaudeAccount = ClaudeRateLimitAccountsState['accounts'][number]
type Reading = { week?: number; fable?: number; five?: number; plan?: string; failed?: true }
type World = {
  claude: ClaudeRateLimitAccountsState
  codex: CodexRateLimitAccountsState
  claudeReadings?: Record<string, Reading>
  codexReadings?: Record<string, Reading>
  /** What the main process would go on with after Claude's account in use. */
  next?: NextAccount['next']
  paused?: readonly string[]
  automatic?: boolean
  setup?: boolean
  remote?: string
}

const NOW = Date.now()
const HOUR = 3_600_000
const own = { runtime: 'host', wslDistro: null } as const

const window_ = (usedPercent: number, minutes: number, hours: number): RateLimitWindow => ({
  usedPercent,
  windowMinutes: minutes,
  resetsAt: NOW + hours * HOUR,
  resetDescription: null
})

function reading(
  provider: 'claude' | 'codex',
  accountId: string | null,
  { week, fable, five, plan, failed }: Reading
): ProviderRateLimits {
  return {
    provider,
    session: five === undefined ? null : window_(five, 300, 3),
    weekly: week === undefined ? null : window_(week, 10_080, 86),
    ...(fable === undefined ? {} : { fableWeekly: window_(fable, 10_080, 86) }),
    planType: plan ?? null,
    updatedAt: NOW,
    status: failed ? 'error' : 'ok',
    error: failed ? 'offline' : null,
    usageMetadata: { readingAccount: { accountId, ...own } }
  }
}

const claudeAccount = (id: string, email: string, organization?: string): ClaudeAccount => ({
  id,
  email,
  ...(organization
    ? { organizationName: organization, organizationUuid: `org-${organization}` }
    : {}),
  authMethod: 'subscription-oauth',
  managedAuthRuntime: 'host',
  createdAt: NOW,
  updatedAt: NOW,
  lastAuthenticatedAt: NOW
})

const noCodex: CodexRateLimitAccountsState = {
  accounts: [],
  activeAccountId: null,
  systemDefault: {
    hasAuth: false,
    authKind: 'none',
    email: null,
    providerAccountId: null,
    workspaceLabel: null
  }
}
const codexOne: CodexRateLimitAccountsState = {
  accounts: [],
  activeAccountId: null,
  systemDefault: {
    hasAuth: true,
    authKind: 'oauth',
    email: 'poppy@example.com',
    providerAccountId: 'acct-1',
    workspaceLabel: null
  }
}

const poppy = claudeAccount('poppy', 'poppy@example.com')
const daisy = claudeAccount('daisy', 'daisy@example.com')

const TWO: World = {
  claude: {
    accounts: [poppy, daisy],
    activeAccountId: 'poppy',
    systemDefaultNeedsSignIn: 'missing'
  },
  codex: codexOne,
  claudeReadings: {
    poppy: { week: 63, fable: 20, five: 12, plan: 'max' },
    daisy: { week: 8, fable: 0, five: 0, plan: 'pro' }
  },
  codexReadings: { own: { week: 20, five: 5, plan: 'plus' } },
  next: { kind: 'account', accountId: 'daisy' }
}

const JOINED: World = {
  ...TWO,
  claude: {
    accounts: [poppy, claudeAccount('daisy', 'daisy@example.com', 'Petal Works')],
    activeAccountId: 'daisy',
    systemDefaultEmail: 'daisy@example.com',
    systemDefaultOrganizationUuid: 'org-Petal Works'
  },
  claudeReadings: { daisy: { week: 63, fable: 20, five: 8, plan: 'max' } },
  next: { kind: 'account', accountId: 'poppy' }
}

const JOINED_OWN_IN_USE: World = {
  ...JOINED,
  claude: { ...JOINED.claude, activeAccountId: null },
  claudeReadings: { own: { week: 63, fable: 20, five: 8, plan: 'max' } },
  next: { kind: 'off' }
}

const NOT_JOINED: World = {
  ...JOINED,
  claude: { ...JOINED.claude, accounts: [poppy], activeAccountId: null },
  claudeReadings: { own: { week: 63, fable: 20, five: 8, plan: 'max' } },
  next: { kind: 'off' }
}

const UNKNOWN_ORGANISATION: World = {
  ...JOINED,
  claude: {
    accounts: [poppy, daisy],
    activeAccountId: 'daisy',
    systemDefaultEmail: 'daisy@example.com'
  }
}

const TWO_SUBSCRIPTIONS: World = {
  ...TWO,
  claude: {
    accounts: [
      claudeAccount('personal', 'poppy@example.com', 'Personal'),
      claudeAccount('petal', 'poppy@example.com', 'Petal Works')
    ],
    activeAccountId: 'personal',
    systemDefaultNeedsSignIn: 'missing'
  },
  claudeReadings: {
    personal: { week: 63, fable: 20, five: 12, plan: 'max' },
    petal: { week: 8, fable: 0, five: 0, plan: 'team' }
  },
  next: { kind: 'account', accountId: 'petal' }
}

const USED_UP: World = {
  ...TWO,
  claudeReadings: {
    poppy: { week: 100, fable: 100, five: 31, plan: 'max' },
    daisy: { week: 100, fable: 40, five: 0, plan: 'pro' }
  },
  next: { kind: 'none', skipped: [{ id: 'daisy', reason: 'coolingDown' }] }
}

const NOT_READ: World = {
  ...TWO,
  claudeReadings: { poppy: { failed: true } },
  codexReadings: { own: { failed: true } },
  next: { kind: 'unsure' }
}

const NOT_SIGNED_IN: World = {
  ...TWO,
  claude: {
    accounts: [{ ...poppy, needsSignIn: true }, daisy],
    activeAccountId: 'poppy',
    systemDefaultNeedsSignIn: 'missing'
  },
  codex: noCodex,
  claudeReadings: { daisy: { week: 8, fable: 0, five: 0, plan: 'pro' } }
}

const MANY: World = { ...TWO, setup: true }

const SETUP = [
  ['gemini', 'Gemini'],
  ['grok', 'Grok (xAI)'],
  ['opencode', 'OpenCode'],
  ['cursor', 'Cursor'],
  ['copilot', 'GitHub Copilot'],
  ['devin', 'Devin'],
  ['muse', 'Muse']
] as const

const titled = (agent: ComponentProps<typeof AgentIcon>['agent'], name: string): ReactNode => (
  <span className="flex items-center gap-2">
    <AgentIcon agent={agent} size={16} />
    {name}
  </span>
)

/** What the main process would answer, for the row that is in use now. */
let answer: NextAccount['next'] = { kind: 'off' }
let claudeNow: ClaudeRateLimitAccountsState = TWO.claude

function stubHost(world: World): void {
  toast.dismiss()
  answer = world.next ?? { kind: 'off' }
  claudeNow = world.claude
  // The Studio window is a Mac's, and so are its words.
  Object.assign(window.api, { platform: { get: () => ({ platform: 'darwin' }) } })
  Object.assign(window.api.runtime, {
    call: async ({ method, params }: { method: string; params?: { provider?: string } }) =>
      method === 'accounts.next' && params?.provider === 'claude'
        ? {
            id: method,
            ok: true,
            result: { activeAccountId: claudeNow.activeAccountId, next: answer },
            _meta: { runtimeId: 'fixture' }
          }
        : { id: method, ok: false, error: { code: 'unavailable', message: 'Not in a fixture' } }
  })
  Object.assign(window.api.codexAccounts, { add: () => new Promise(() => {}) })
  Object.assign(window.api.claudeAccounts, {
    select: async ({ accountId }: { accountId: string | null }) => {
      const before = claudeNow.activeAccountId
      claudeNow = { ...claudeNow, activeAccountId: accountId }
      answer = before ? { kind: 'account', accountId: before } : { kind: 'off' }
      return claudeNow
    },
    add: () => new Promise(() => {})
  })
}

function AccountsPageFixture({ world }: { world: World }): React.JSX.Element {
  const [claude, setClaude] = useState(world.claude)
  const [codex, setCodex] = useState(world.codex)
  const [claudeAction, setClaudeAction] = useState<ProviderAccountAction>('idle')
  const [codexAction, setCodexAction] = useState<ProviderAccountAction>('idle')
  const [order, setOrder] = useState<ProviderAccountOrder>({})
  const [paused, setPaused] = useState<readonly string[]>(world.paused ?? [])
  const [automatic, setAutomatic] = useState(world.automatic ?? true)
  const settings = getDefaultSettings('/fixture')
  const host = world.remote ?? 'This device'
  const accountRuntime = { runtime: 'host' as const, label: host }
  const runners = createAccountsPaneRunners({
    settings,
    accountOwner: { kind: 'local' },
    hostLabel: null,
    isCurrentAccountOwner: () => true,
    accountRuntime,
    isRemoteAccountScope: false,
    codexAccounts: codex,
    setCodexAccounts: setCodex,
    setCodexAccountsLoaded: () => {},
    setCodexAction,
    claudeAccounts: claude,
    setClaudeAccounts: setClaude,
    setClaudeAction,
    setRenamingAccountKeys: () => {},
    fetchSettings: async () => {},
    recordFeatureInteraction: () => {}
  })
  const usageOf = (provider: 'claude' | 'codex', readings: Record<string, Reading> = {}) =>
    indexAccountUsageObservations<ProviderRateLimits>(
      readings.own ? reading(provider, null, readings.own) : null,
      Object.entries(readings)
        .filter(([id]) => id !== 'own')
        .map(([accountId, value]) => ({
          accountId,
          rateLimits: reading(provider, accountId, value)
        }))
    )
  const needsSignIn = codex.systemDefault?.authKind === 'none'
  const model: AccountsPaneSectionModel = {
    ...runners,
    settings,
    accountOrder: {
      value: order,
      save: automatic
        ? (provider, ids) => setOrder((previous) => ({ ...previous, [provider]: ids }))
        : undefined
    },
    pausedAccounts: automatic
      ? {
          isPaused: (_provider, id) => paused.includes(id),
          toggle: (_provider, id) =>
            setPaused((previous) =>
              previous.includes(id) ? previous.filter((entry) => entry !== id) : [...previous, id]
            )
        }
      : undefined,
    switchingProviders: automatic ? { isOff: () => false, save: () => {} } : undefined,
    accountOwner: { kind: 'local' },
    updateSettings: () => {},
    updateSettingsOrThrow: () => {},
    searchQuery: '',
    recordFeatureInteraction: () => {},
    wslSupportedPlatform: false,
    wslAvailable: false,
    wslDistros: [],
    wslCapabilitiesLoading: false,
    localAccountRuntime: accountRuntime,
    localAccountRuntimeSentenceLabel: 'this device',
    isRemoteAccountScope: world.remote !== undefined,
    remoteServerName: world.remote ?? null,
    accountRuntime,
    accountRuntimeSentenceLabel: world.remote ?? 'this device',
    accountRuntimeUnavailable: false,
    accountVisibilityOptions: { remoteOwner: false, ownerPlatform: 'darwin' },
    claudeAccounts: claude,
    claudeAction,
    visibleClaudeAccounts: claude.accounts,
    systemClaudeActive: claude.activeAccountId === null,
    renameTarget: null,
    setRenameTarget: () => {},
    renamingAccountKeys: new Set(),
    codexAccounts: codex,
    codexAction,
    visibleCodexAccounts: codex.accounts,
    systemCodexActive: codex.activeAccountId === null,
    systemCodexNeedsSignIn: needsSignIn,
    systemCodexMissingSignIn: needsSignIn,
    systemCodexIdentity: codex.systemDefault,
    activeCodexAuthWarning: null,
    activeCodexAccountId: codex.activeAccountId,
    codexConfigSync: null,
    codexConfigSyncWarning: null,
    codexRateLimits: null,
    codexRateLimitTarget: own,
    claudeAccountUsage: usageOf('claude', world.claudeReadings),
    codexAccountUsage: usageOf('codex', world.codexReadings),
    recordOpenCodeSettingEdit: () => {},
    usageActions: {
      refreshingClaude: false,
      refreshingCodex: false,
      refreshClaude: () => {},
      refreshCodex: () => {},
      codexReset: null
    }
  }
  const go: ProviderRateLimits = {
    provider: 'opencode-go',
    session: window_(0, 300, 3),
    weekly: window_(51, 10_080, 150),
    monthly: window_(51, 43_200, 720),
    updatedAt: NOW,
    status: 'ok',
    error: null
  }
  return (
    <div className="settings-view-shell bg-background p-8 text-foreground @container">
      <AccountDirectory
        model={model}
        automaticSwitching={{
          enabled: automatic,
          providers: model.switchingProviders,
          pausedAccounts: model.pausedAccounts,
          save: async () => setAutomatic(!automatic)
        }}
        rotates={(provider) => provider === 'claude' && claude.accounts.length > 1}
      >
        {renderCodexAccountsSection(model, translate)}
        {renderClaudeAccountsSection(model, translate)}
        <AccountProvider
          id="accounts-opencode-go"
          name="OpenCode Go"
          title={titled('opencode', 'OpenCode Go')}
          usageOnly
          limits={go}
          description="Bloom reads these from the OpenCode Console with the key of this computer."
        >
          {null}
        </AccountProvider>
        {world.setup
          ? SETUP.map(([agent, name]) => (
              <AccountProvider
                key={agent}
                id={`accounts-${agent}-setup`}
                name={name}
                title={titled(agent, name)}
                usageOnly
                configured={false}
                description={`In a terminal, sign in to ${name}, then read again here.`}
              >
                {null}
              </AccountProvider>
            ))
          : null}
      </AccountDirectory>
      {/* A box of its own keeps the notice inside the picture. */}
      <div className="pointer-events-none relative h-28 translate-z-0 empty:hidden [&_[data-sonner-toaster]]:pointer-events-auto">
        <Toaster />
      </div>
    </div>
  )
}

const pause = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms))

const press = (selector: string): void => document.querySelector<HTMLElement>(selector)?.click()

const page = (world: World, interact?: () => Promise<void>, width = 860) =>
  defineFixture({
    width,
    look: 'studio',
    setup: () => stubHost(world),
    render: () => <AccountsPageFixture world={world} />,
    interact: async () => {
      press('[data-provider-item="accounts-claude"]')
      await pause(400)
      await interact?.()
    }
  })

const openMenu = async (row: string): Promise<void> => {
  document
    .querySelector(`[data-saved-account="${row}"] [aria-haspopup="menu"]`)
    ?.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, button: 0 }))
  await pause(250)
}

export const two = page(TWO)
export const joined = page(JOINED)
export const joinedOwnInUse = page(JOINED_OWN_IN_USE)
export const notJoined = page(NOT_JOINED)
export const unknownOrganisation = page(UNKNOWN_ORGANISATION)
export const twoSubscriptions = page(TWO_SUBSCRIPTIONS)
export const usedUp = page(USED_UP)
export const notRead = page(NOT_READ)
export const notSignedIn = page(NOT_SIGNED_IN)
export const paused = page({
  ...TWO,
  paused: ['daisy'],
  next: { kind: 'none', skipped: [{ id: 'daisy', reason: 'paused' }] }
})
export const codexNotSignedIn = page(NOT_SIGNED_IN, async () => {
  press('[data-provider-item="accounts-codex"]')
  await pause(100)
})
export const manyProviders = page(MANY, async () => {
  press('nav > button:last-child')
  await pause(100)
})
export const usageOnly = page(TWO, async () => {
  press('[data-provider-item="accounts-opencode-go"]')
  await pause(100)
})
export const narrow = page(MANY, undefined, 420)
export const menu = page(JOINED, () => openMenu('daisy'))
export const removeJoined = page(JOINED, async () => {
  await openMenu('daisy')
  ;[...document.querySelectorAll<HTMLElement>('[role="menuitem"]')].at(-1)?.click()
  await pause(300)
})
export const switched = page(TWO, async () => {
  press('[data-saved-account="daisy"] [role="radio"]')
  await pause(700)
})
export const undone = page(TWO, async () => {
  press('[data-saved-account="daisy"] [role="radio"]')
  await pause(500)
  press('[data-sonner-toast] [data-action]')
  await pause(700)
})
export const signingIn = page(NOT_JOINED, async () => {
  ;[...document.querySelectorAll<HTMLElement>('#accounts-claude button')]
    .find((button) => button.textContent === 'Let it take part')
    ?.click()
  await pause(400)
})
