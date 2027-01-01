import { defineFixture } from '../../../component-fixtures/component-fixture'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuTrigger
} from '@/components/ui/dropdown-menu'
import type {
  ProviderRateLimits,
  RouterPlusAccount,
  RouterPlusModelUsage,
  UsageRateLimitFailureKind
} from '#shared/agent-usage/rate-limits/rate-limit-types'
import { ProviderUsageHeader } from '../accounts/ProviderUsageHeader'
import { ProviderSegment } from './StatusBarProviderSegment'
import { ProviderPanel } from './provider-usage-panel'
import { UsageRosterPanel } from './UsageRosterPanel'

// Every number and name here is made up.
const NOW = Date.now()
const HOUR = 3_600_000
const noop = (): void => {}

const limit = (usedPercent: number, windowMinutes: number, resetsIn: number) => ({
  usedPercent,
  windowMinutes,
  resetsAt: NOW + resetsIn,
  resetDescription: null
})

const claude: ProviderRateLimits = {
  provider: 'claude',
  planType: 'max',
  session: limit(24, 300, 2 * HOUR),
  weekly: limit(41, 10_080, 80 * HOUR),
  updatedAt: NOW - 30_000,
  error: null,
  status: 'ok'
}
const openCodeGo: ProviderRateLimits = {
  provider: 'opencode-go',
  session: limit(12, 300, 3 * HOUR),
  weekly: limit(35, 10_080, 90 * HOUR),
  monthly: limit(52, 43_200, 300 * HOUR),
  updatedAt: NOW - 30_000,
  error: null,
  status: 'ok'
}

const mainKey: RouterPlusAccount = {
  providerId: 'routerplus',
  maskedName: 'la•••ey',
  planName: 'Pass Plus',
  limits: [
    {
      id: 'pass',
      name: 'Pass Plus',
      ...limit(38, 44_640, 400 * HOUR),
      amountLeft: { currencyCode: 'USD', amount: 161.2 }
    },
    { id: 'org-monthly-cap', name: 'Monthly cap', ...limit(6, 44_640, 500 * HOUR) }
  ],
  balanceUsd: 7.45,
  spentUsd: 2.55,
  keySpentUsd: 1.1,
  rateLimit: { requestsPerMinute: 120, tokensPerMinute: 12_000_000, concurrentRequests: 10 },
  updatedAt: NOW - 60_000,
  failureKind: null
}
const secondKey: RouterPlusAccount = {
  ...mainKey,
  providerId: 'routerplus-work',
  maskedName: 'w•••',
  planName: null,
  limits: [
    {
      id: 'key-limit',
      name: 'Key limit',
      ...limit(88, 10_080, 50 * HOUR),
      amountLeft: { currencyCode: 'USD', amount: 2.4 }
    }
  ],
  balanceUsd: null,
  spentUsd: null,
  keySpentUsd: 17.6,
  rateLimit: null
}
const tokens: RouterPlusModelUsage = {
  state: 'ok',
  days: 30,
  readAt: NOW - 10 * 60_000,
  models: [
    {
      providerId: 'routerplus',
      model: 'deepseek/deepseek-v4.1-flash-1214',
      requests: 1240,
      inputTokens: 3_400_000,
      cachedInputTokens: 21_800_000,
      outputTokens: 610_000,
      reasoningTokens: 240_000,
      totalTokens: 26_050_000
    }
  ]
}

function row(
  accounts: RouterPlusAccount[],
  usage: RouterPlusModelUsage = tokens,
  more: Partial<ProviderRateLimits> = {}
): ProviderRateLimits {
  const [first] = accounts
  return {
    provider: 'routerplus',
    session: null,
    weekly: null,
    buckets: first?.limits ?? [],
    prepaidBalance:
      first && first.balanceUsd !== null
        ? {
            available: true,
            entries: [{ currencyCode: 'USD', total: first.balanceUsd, granted: 0, toppedUp: 0 }]
          }
        : null,
    planType: first?.planName,
    updatedAt: first?.updatedAt ?? NOW,
    error: first?.failureKind ? 'made up' : null,
    status: first?.failureKind ? 'error' : 'ok',
    usageMetadata: first?.failureKind ? { failureKind: first.failureKind } : {},
    routerPlus: { accounts, usage },
    ...more
  }
}
const failed = (failureKind: UsageRateLimitFailureKind, keep = false): ProviderRateLimits =>
  row(
    [
      keep
        ? { ...mainKey, failureKind, updatedAt: NOW - 25 * 60_000 }
        : {
            ...mainKey,
            failureKind,
            maskedName: null,
            planName: null,
            limits: [],
            balanceUsd: null
          }
    ],
    { state: 'not-read' }
  )

const good = row([mainKey])
const tooOld = row([], tokens, {
  error: 'made up',
  status: 'error',
  usageMetadata: { ownerNotSetUp: { kind: 'host-too-old', ownerLabel: 'Made-up server' } }
})
const noData = row([{ ...mainKey, planName: null, limits: [], balanceUsd: null }], {
  state: 'tracking-off'
})

function Roster({ providers }: { providers: ProviderRateLimits[] }): React.JSX.Element {
  return (
    <div className="p-4">
      <DropdownMenu open modal={false}>
        <DropdownMenuTrigger asChild>
          <span className="sr-only">Usage</span>
        </DropdownMenuTrigger>
        <DropdownMenuContent className="w-[420px]" variant="picker">
          <UsageRosterPanel
            providers={providers}
            statusBarUsageMode="verbose"
            isRefreshing={false}
            onRefresh={noop}
            onRefreshProvider={noop}
            onOpenProvider={noop}
            onSignIn={noop}
            canSignIn={() => false}
            onManageAccounts={noop}
            onUsageDetails={noop}
          />
        </DropdownMenuContent>
      </DropdownMenu>
    </div>
  )
}

function Details({ readings }: { readings: ProviderRateLimits[] }): React.JSX.Element {
  return (
    <div className="p-4">
      <DropdownMenu open modal={false}>
        <DropdownMenuTrigger asChild>
          <span className="sr-only">RouterPlus</span>
        </DropdownMenuTrigger>
        <DropdownMenuContent className="w-[392px]">
          {readings.map((p, index) => (
            // oxlint-disable-next-line react/no-array-index-key -- a fixed list of examples
            <div key={index} className={index > 0 ? 'mt-2 border-t border-border/70 pt-2' : ''}>
              <ProviderUsageHeader p={p} onRefresh={noop} isRefreshing={false} />
              <div className="@container px-2.5 py-1">
                <ProviderPanel p={p} compact usagePercentageDisplay="used" />
              </div>
            </div>
          ))}
        </DropdownMenuContent>
      </DropdownMenu>
    </div>
  )
}

export const roster = defineFixture({
  look: 'studio',
  width: 460,
  render: () => <Roster providers={[claude, openCodeGo, good]} />
})

/** One example per state; in the app only one of them is ever there. */
export const states = defineFixture({
  look: 'studio',
  width: 440,
  render: () => (
    <Details
      readings={[
        failed('network', true),
        failed('network'),
        failed('stale-token'),
        failed('missing-credentials'),
        noData
      ]}
    />
  )
})

export const rosterOlderHost = defineFixture({
  look: 'studio',
  width: 460,
  render: () => <Roster providers={[claude, tooOld]} />
})

export const rosterRefused = defineFixture({
  look: 'studio',
  width: 460,
  render: () => <Roster providers={[claude, failed('stale-token')]} />
})

export const details = defineFixture({
  look: 'studio',
  width: 440,
  render: () => <Details readings={[good]} />
})

export const detailsTwoKeys = defineFixture({
  look: 'studio',
  width: 440,
  render: () => <Details readings={[row([mainKey, secondKey])]} />
})

export const detailsOlderHost = defineFixture({
  look: 'studio',
  width: 440,
  render: () => <Details readings={[tooOld]} />
})

export const bar = defineFixture({
  look: 'studio',
  width: 460,
  render: () => (
    <div className="space-y-3 p-4">
      {(['compact', 'verbose'] as const).map((mode) => (
        <div
          key={mode}
          className="flex items-center gap-4 whitespace-nowrap rounded border border-border bg-[var(--bg-titlebar,var(--card))] px-3 py-1.5 text-[11px]"
        >
          <ProviderSegment p={claude} display="used" mode={mode} />
          <ProviderSegment p={openCodeGo} display="used" mode={mode} />
          <ProviderSegment p={good} display="used" mode={mode} />
        </div>
      ))}
    </div>
  )
})
