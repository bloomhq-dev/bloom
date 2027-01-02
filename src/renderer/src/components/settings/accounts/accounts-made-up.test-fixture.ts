// Made-up accounts for the page Accounts and the small window beside Usage.
import { toast } from 'sonner'
import type {
  ClaudeRateLimitAccountsState,
  CodexRateLimitAccountsState
} from '#shared/agent-accounts/managed-account-types'
import type { NextAccount } from '#shared/agent-accounts/next-account'
import type {
  ProviderRateLimits,
  RateLimitWindow
} from '#shared/agent-usage/rate-limits/rate-limit-types'

type ClaudeAccount = ClaudeRateLimitAccountsState['accounts'][number]
export type Reading = { week?: number; fable?: number; five?: number; plan?: string; failed?: true }
export type World = {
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

export const NOW = Date.now()
const HOUR = 3_600_000
export const own = { runtime: 'host', wslDistro: null } as const

export const window_ = (usedPercent: number, minutes: number, hours: number): RateLimitWindow => ({
  usedPercent,
  windowMinutes: minutes,
  resetsAt: NOW + hours * HOUR,
  resetDescription: null
})

export function reading(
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

export const TWO: World = {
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

export const JOINED: World = {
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

export const JOINED_OWN_IN_USE: World = {
  ...JOINED,
  claude: { ...JOINED.claude, activeAccountId: null },
  claudeReadings: { own: { week: 63, fable: 20, five: 8, plan: 'max' } },
  next: { kind: 'off' }
}

export const NOT_JOINED: World = {
  ...JOINED,
  claude: { ...JOINED.claude, accounts: [poppy], activeAccountId: null },
  claudeReadings: { own: { week: 63, fable: 20, five: 8, plan: 'max' } },
  next: { kind: 'off' }
}

export const UNKNOWN_ORGANISATION: World = {
  ...JOINED,
  claude: {
    accounts: [poppy, daisy],
    activeAccountId: 'daisy',
    systemDefaultEmail: 'daisy@example.com'
  }
}

export const TWO_SUBSCRIPTIONS: World = {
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

export const USED_UP: World = {
  ...TWO,
  claudeReadings: {
    poppy: { week: 100, fable: 100, five: 31, plan: 'max' },
    daisy: { week: 100, fable: 40, five: 0, plan: 'pro' }
  },
  next: { kind: 'none', skipped: [{ id: 'daisy', reason: 'coolingDown' }] }
}

export const NOT_READ: World = {
  ...TWO,
  claudeReadings: { poppy: { failed: true } },
  codexReadings: { own: { failed: true } },
  next: { kind: 'unsure' }
}

export const NOT_SIGNED_IN: World = {
  ...TWO,
  claude: {
    accounts: [{ ...poppy, needsSignIn: true }, daisy],
    activeAccountId: 'poppy',
    systemDefaultNeedsSignIn: 'missing'
  },
  codex: noCodex,
  claudeReadings: { daisy: { week: 8, fable: 0, five: 0, plan: 'pro' } }
}

export const MANY: World = { ...TWO, setup: true }

/** What the main process would answer, for the row that is in use now. */
let answer: NextAccount['next'] = { kind: 'off' }
let claudeNow: ClaudeRateLimitAccountsState = TWO.claude
/** A sign-in outlives its page, so each example ends the one before it. */
let endSignIn = (): void => {}

export function stubHost(world: World): void {
  endSignIn()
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
  Object.assign(window.api.codexAccounts, {
    list: async () => world.codex,
    add: () => new Promise(() => {})
  })
  Object.assign(window.api.claudeAccounts, {
    list: async () => claudeNow,
    select: async ({ accountId }: { accountId: string | null }) => {
      const before = claudeNow.activeAccountId
      claudeNow = { ...claudeNow, activeAccountId: accountId }
      answer = before ? { kind: 'account', accountId: before } : { kind: 'off' }
      return claudeNow
    },
    add: () =>
      new Promise((_resolve, reject) => {
        endSignIn = () => reject(new Error('Claude sign-in was cancelled.'))
      })
  })
}

/** The accounts as the made-up host has them now, after a switch too. */
export const claudeOnHost = (): ClaudeRateLimitAccountsState => claudeNow
