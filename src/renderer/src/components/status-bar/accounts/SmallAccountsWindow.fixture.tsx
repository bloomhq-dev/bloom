// The small window beside Usage, with the made-up accounts of the page Accounts.
import { Toaster } from '@/components/ui/sonner'
import { useAppStoreKey } from '@/store/use-app-store-keys'
import { useAppStore } from '@/store/index'
import { getDefaultSettings } from '#shared/orca-profiles/constants'
import { HOST_SYSTEM_DEFAULT_USAGE_IDS } from '#shared/agent-accounts/host-system-default-usage'
import { createEmptyRateLimitState } from '#shared/agent-usage/rate-limits/rate-limit-state-factory'
import type {
  InactiveAccountUsage,
  ProviderRateLimits
} from '#shared/agent-usage/rate-limits/rate-limit-types'
import { defineFixture } from '../../../component-fixtures/component-fixture'
import * as madeUp from '../../settings/accounts/accounts-made-up.test-fixture'
import { useAccountOwnerUsage } from '../usage/use-owner-usage-rate-limits'
import { UsageProviderRefreshContext } from '../usage/ProviderDetailsMenu'
import { UsageReadingSurface } from '../usage/UsageReadingTooltip'
import { ClaudeSwitcherForOwner } from './ClaudeSwitcherForOwner'
import { CodexSwitcherMenu } from './CodexSwitcherMenu'

const OWNER = { target: { kind: 'local' as const }, wslHostDistro: null }
const pause = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms))

function usageOf(
  provider: 'claude' | 'codex',
  activeId: string | null,
  readings: Record<string, madeUp.Reading> = {}
): { live: ProviderRateLimits; others: InactiveAccountUsage[] } {
  const idOf = (key: string): string | null => (key === 'own' ? null : key)
  const live = readings[activeId ?? 'own'] ?? { failed: true }
  return {
    live: madeUp.reading(provider, activeId, live),
    others: Object.entries(readings)
      .filter(([key]) => idOf(key) !== activeId)
      .map(([key, value]) => ({
        accountId: idOf(key) ?? HOST_SYSTEM_DEFAULT_USAGE_IDS[provider],
        rateLimits: madeUp.reading(provider, idOf(key), value),
        updatedAt: madeUp.NOW,
        isFetching: false
      }))
  }
}

const settingsOf = ({ claude, codex, paused, order }: SmallWorld) => ({
  ...getDefaultSettings('/fixture'),
  claudeManagedAccounts: claude.accounts.map((account) => ({
    ...account,
    managedAuthPath: `/fixture/${account.id}`
  })),
  activeClaudeManagedAccountId: claude.activeAccountId,
  activeClaudeManagedAccountIdsByRuntime: { host: claude.activeAccountId, wsl: {} },
  codexManagedAccounts: codex.accounts.map((account) => ({
    ...account,
    managedHomePath: `/fixture/${account.id}`
  })),
  activeCodexManagedAccountId: codex.activeAccountId,
  activeCodexManagedAccountIdsByRuntime: { host: codex.activeAccountId, wsl: {} },
  automaticAccountSwitching: true,
  ...(paused ? { pausedAccounts: { claude: [...paused] } } : {}),
  ...(order ? { providerAccountOrder: { claude: order } } : {})
})

const limitsOf = ({ claude, codex, claudeReadings, codexReadings }: SmallWorld) => {
  const ofClaude = usageOf('claude', claude.activeAccountId, claudeReadings)
  const ofCodex = usageOf('codex', codex.activeAccountId, codexReadings)
  return createEmptyRateLimitState({
    claude: ofClaude.live,
    inactiveClaudeAccounts: ofClaude.others,
    codex: {
      ...ofCodex.live,
      rateLimitResetCredits: { availableCount: 1, nextExpiresAt: madeUp.NOW + 29 * 86_400_000 }
    },
    inactiveCodexAccounts: ofCodex.others
  })
}

type SmallWorld = madeUp.World & { order?: string[] }

function SmallWindow({ provider }: { provider: 'claude' | 'codex' }): React.JSX.Element | null {
  const rateLimits = useAppStoreKey('rateLimits')
  const usage = useAccountOwnerUsage(OWNER, rateLimits)
  const { claude, codex } = usage.rateLimits
  return (
    <UsageReadingSurface>
      <UsageProviderRefreshContext
        value={{ onRefreshProvider: () => undefined, isProviderRefreshing: () => false }}
      >
        {provider === 'claude' ? (
          <ClaudeSwitcherForOwner claude={claude} owner={OWNER} ownerUsage={usage} />
        ) : codex ? (
          <CodexSwitcherMenu codex={codex} ownerUsage={usage} />
        ) : null}
      </UsageProviderRefreshContext>
    </UsageReadingSurface>
  )
}

const small = (
  world: SmallWorld,
  {
    provider = 'claude',
    width = 480,
    height = 300,
    after
  }: {
    provider?: 'claude' | 'codex'
    width?: number
    height?: number
    after?: () => Promise<void>
  } = {}
) =>
  defineFixture({
    width,
    look: 'studio',
    store: {
      settings: settingsOf(world),
      rateLimits: limitsOf(world),
      fetchInactiveClaudeAccountUsage: async () => {},
      fetchInactiveCodexAccountUsage: async () => {},
      // A switch reaches the settings and the readings, as from the main process.
      fetchSettings: async () => {
        const now = { ...world, claude: madeUp.claudeOnHost() }
        useAppStore.setState({ settings: settingsOf(now), rateLimits: limitsOf(now) })
      }
    },
    setup: () => madeUp.stubHost(world),
    render: () => (
      <div className="relative flex items-end bg-background p-3" style={{ height }}>
        <SmallWindow provider={provider} />
        {/* A box of its own keeps the notice inside the picture. */}
        <div className="pointer-events-none absolute inset-x-0 top-0 h-28 translate-z-0 [&_[data-sonner-toaster]]:pointer-events-auto">
          <Toaster />
        </div>
      </div>
    ),
    interact: async (frame) => {
      frame
        .querySelector<HTMLButtonElement>('button[aria-label]')
        ?.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, button: 0 }))
      await pause(700)
      await after?.()
    }
  })

const rows = (): HTMLElement[] => [
  ...document.querySelectorAll<HTMLElement>('[role="menu"] [data-variant="account-row"]')
]

const press = async (row: number): Promise<void> => {
  rows()[row]?.click()
  await pause(900)
}

const CODEX_TWO: SmallWorld = {
  ...madeUp.TWO,
  codex: {
    ...madeUp.TWO.codex,
    accounts: [
      {
        id: 'work',
        email: 'poppy@example.com',
        providerAccountId: 'acct-1',
        workspaceLabel: null,
        createdAt: madeUp.NOW,
        updatedAt: madeUp.NOW,
        lastAuthenticatedAt: madeUp.NOW
      },
      {
        id: 'team',
        email: 'daisy@example.com',
        providerAccountId: 'acct-2',
        workspaceLabel: 'Petal Works',
        createdAt: madeUp.NOW,
        updatedAt: madeUp.NOW - 1,
        lastAuthenticatedAt: madeUp.NOW
      }
    ],
    activeAccountId: 'work'
  },
  codexReadings: {
    work: { week: 20, five: 91, plan: 'plus' },
    team: { week: 44, five: 5, plan: 'team' }
  }
}

export const two = small(madeUp.TWO)
/** The saved order of the page, not the newest first. */
export const ordered = small({ ...madeUp.TWO, order: ['daisy', 'poppy'] })
export const joined = small(madeUp.JOINED)
export const joinedOwnInUse = small(madeUp.JOINED_OWN_IN_USE)
export const notJoined = small(madeUp.NOT_JOINED)
export const unknownOrganisation = small(madeUp.UNKNOWN_ORGANISATION, { height: 360 })
export const twoSubscriptions = small(madeUp.TWO_SUBSCRIPTIONS)
export const usedUp = small(madeUp.USED_UP)
export const notRead = small(madeUp.NOT_READ)
export const notSignedIn = small(madeUp.NOT_SIGNED_IN)
export const paused = small({
  ...madeUp.TWO,
  paused: ['daisy'],
  next: { kind: 'none', skipped: [{ id: 'daisy', reason: 'paused' }] }
})
export const codex = small(CODEX_TWO, { provider: 'codex', height: 360 })
export const switched = small(madeUp.TWO, { height: 460, after: () => press(1) })
export const undone = small(madeUp.TWO, {
  height: 460,
  after: async () => {
    await press(1)
    document.querySelector<HTMLElement>('[data-sonner-toast] [data-action]')?.click()
    await pause(900)
  }
})
