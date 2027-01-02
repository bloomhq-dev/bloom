// The runtime's side of the day-book: it knows the limits, and when there is new work to read.
import type { ProviderRateLimits } from '#shared/agent-usage/rate-limits/rate-limit-types'
import { hasWindowsOrPrepaidBalance } from '#shared/agent-usage/display/usage-provider-windows'
import {
  buildUsageReadingSeriesKey,
  hasUsageReadingResetChanged,
  LOCAL_USAGE_READINGS_HOST_ID,
  parseUsageReadingSeriesKey,
  resolveUsageReadingAccountKey,
  type UsageReadingsSnapshot
} from '#shared/agent-usage/rate-limits/usage-readings-types'
import {
  SEVERAL_ITEMS,
  type UsageBookAgent,
  type UsageBookLimitPeriod,
  type UsageBookPeriod,
  type UsageBookView
} from '#shared/usage-book/usage-book'
import {
  leadingLimit,
  limitStart,
  USAGE_PAGE_DAYS,
  type UsagePageAnswer,
  type UsagePageLimit,
  type UsagePagePeriod
} from '#shared/usage-book/usage-page'
import { folderWorkspaceKey } from '#shared/workspace/identity/workspace-scope'
import { jobCostsOf } from '../job-costs/job-costs-runtime'
import { readAgentSessionRecordStore } from '../runtime/orchestration/addressing/session-lineage/structured-session-lineage'
import type { BookOwner } from './usage-book-file'
import { bookOwners, type OwnedChat } from './usage-book-owners'
import type { OrcaRuntimeService } from '../runtime/orca-runtime'
import { checkDueAccounts } from '../inference-providers/checks/provider-check'
import { accountsUsage } from '../inference-providers/provider-account-usage'
import { readRouterPlusKeySources } from '../rate-limits/providers/routerplus/routerplus-opencode-accounts'
import { invokeHostUsageAnalytics } from '../usage/host-usage-analytics'

/** A turn's items and end are counted some seconds after it, and a job's can come later. */
const OWNERS_AGAIN_MS = 60 * 60_000
const WEEK_MS = 7 * 24 * 3_600_000

type UsageBookRuntime = {
  read: (period: UsagePagePeriod) => Promise<UsagePageAnswer>
  setReading: (on: boolean) => Promise<void>
  /** Reads what is new in the background. */
  sync: () => Promise<void>
}

const runtimes = new WeakMap<object, UsageBookRuntime>()

/** The highest reading before each reset: what a past week or month came to. */
function limitPeriods(snapshot: UsageReadingsSnapshot): UsageBookLimitPeriod[] {
  return Object.entries(snapshot.series).flatMap(([key, { points }]) => {
    const named = parseUsageReadingSeriesKey(key)
    if (!named || named.hostId !== LOCAL_USAGE_READINGS_HOST_ID) {
      return []
    }
    const periods: UsageBookLimitPeriod[] = []
    for (const [, usedPercent, resetsAtSec] of points) {
      const last = periods.at(-1)
      if (resetsAtSec === null) {
        continue
      }
      if (last && !hasUsageReadingResetChanged(last.resetsAt / 1000, resetsAtSec)) {
        last.usedPercent = Math.max(last.usedPercent, usedPercent)
      } else {
        periods.push({
          provider: named.provider,
          account: named.accountKey,
          limit: named.windowKey,
          resetsAt: resetsAtSec * 1000,
          usedPercent
        })
      }
    }
    return periods
  })
}

/** RouterPlus is used through OpenCode, which is where its tokens are. */
const PROVIDER_OF: Record<UsageBookAgent, ProviderRateLimits['provider']> = {
  claude: 'claude',
  codex: 'codex',
  muse: 'muse',
  opencode: 'routerplus'
}

function bookPeriod(
  period: UsagePagePeriod,
  limits: readonly UsagePageLimit[],
  now: number
): UsageBookPeriod {
  if (period !== 'now') {
    return { kind: 'days', days: USAGE_PAGE_DAYS[period] }
  }
  const since: Partial<Record<UsageBookAgent, number>> = {}
  for (const agent of ['claude', 'codex', 'opencode', 'muse'] as const) {
    const reading = limits.find((limit) => limit.reading.provider === PROVIDER_OF[agent])?.reading
    const leading = reading && leadingLimit(reading)
    const start = leading && limitStart(leading.window, now)
    if (start) {
      since[agent] = start
    }
  }
  return { kind: 'since', since, otherwise: now - WEEK_MS }
}

/** The login behind a reading stays on its computer. */
function withoutLogin({ usageMetadata, ...reading }: ProviderRateLimits): ProviderRateLimits {
  const { loginIdentity: _login, ...metadata } = usageMetadata ?? {}
  return { ...reading, usageMetadata: metadata }
}

function createUsageBook(runtime: OrcaRuntimeService): UsageBookRuntime {
  const service = () => runtime.parts.host.accounts.usageRateLimits()

  const readLimits = async (): Promise<UsagePageLimit[]> => {
    const limits = service()
    if (!limits) {
      return []
    }
    const [state, snapshot] = await Promise.all([
      limits.getState(),
      limits.getUsageReadings(LOCAL_USAGE_READINGS_HOST_ID)
    ])
    return Object.values(state).flatMap((value): UsagePageLimit[] => {
      const reading = isReading(value) ? value : null
      const leading = reading && leadingLimit(reading)
      if (!reading || !(leading || hasWindowsOrPrepaidBalance(reading))) {
        return []
      }
      if (!leading) {
        return [{ reading: withoutLogin(reading), name: null, points: [] }]
      }
      const key = buildUsageReadingSeriesKey(
        LOCAL_USAGE_READINGS_HOST_ID,
        reading.provider,
        resolveUsageReadingAccountKey(reading),
        leading.name
      )
      return [
        {
          reading: withoutLogin(reading),
          name: leading.name,
          points: snapshot.series[key]?.points ?? []
        }
      ]
    })
  }

  const botNames = (): Record<string, string> =>
    Object.fromEntries(runtime.parts.bots.records.list().map(({ id, name }) => [id, name]))

  let ownersSince = 0
  let knownChats: unknown = null
  const readOwners = async (): Promise<{ owners: BookOwner[]; readAt: number }> => {
    const readAt = Date.now()
    const records = readAgentSessionRecordStore()
    if (!records) {
      return { owners: [], readAt: ownersSince }
    }
    const turns = await jobCostsOf(runtime).workSince(ownersSince)
    const revision = records.lineageRevision?.() ?? null
    // Without new chats and new turns there is nothing to tell, which is most of the time.
    if (ownersSince > 0 && turns.length === 0 && revision !== null && revision === knownChats) {
      return { owners: [], readAt }
    }
    knownChats = revision
    const homes = new Map(
      runtime.parts.bots.records
        .list()
        .map((bot): [string, string] => [folderWorkspaceKey(bot.folderWorkspaceId), bot.id])
    )
    const chats = records.listRecords().map((record): OwnedChat => ({
      sessionId: record.sessionId,
      natives: record.providerHandleChain.map(({ handle: { agent, nativeId } }) => ({
        agent,
        nativeId
      })),
      botId: homes.get(record.location.workspaceId) ?? null
    }))
    return { owners: bookOwners(chats, turns), readAt }
  }

  const sync = async (): Promise<void> => {
    const [snapshot, { owners, readAt }] = await Promise.all([
      service()?.getUsageReadings(LOCAL_USAGE_READINGS_HOST_ID),
      readOwners()
    ])
    await invokeHostUsageAnalytics({
      method: 'usageBook:sync',
      params: { owners, limits: snapshot ? limitPeriods(snapshot) : [], botNames: botNames() }
    })
    ownersSince = Math.max(0, readAt - OWNERS_AGAIN_MS)
  }

  const itemTitles = async (uids: readonly string[]): Promise<Record<string, string>> => {
    const store = runtime.parts.bots.botItems.openedStore()
    const found = await Promise.all(
      uids.map(async (uid) => [uid, (await store?.get(uid))?.title] as const)
    )
    return Object.fromEntries(found.flatMap(([uid, title]) => (title ? [[uid, title]] : [])))
  }

  return {
    read: async (period) => {
      const limits = await readLimits()
      const asked = bookPeriod(period, limits, Date.now())
      // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: The usage service of this same build answers this method with a UsageBookView.
      const view = (await invokeHostUsageAnalytics({
        method: 'usageBook:read',
        params: asked
      })) as UsageBookView
      void sync().catch(warn)
      const uids = new Set(view.rows.flatMap(({ itemUid }) => itemUid ?? []))
      uids.delete(SEVERAL_ITEMS)
      const names = {
        bots: { ...view.botNames, ...botNames() },
        items: await itemTitles([...uids])
      }
      const accounts = await accountsUsage(asked, Date.now(), readRouterPlusKeySources).catch(
        (error: unknown) => {
          warn(error)
          return []
        }
      )
      // The page reads again soon, and then shows what they said.
      void checkDueAccounts().catch(warn)
      return { ...view, limits, names, accounts }
    },
    setReading: async (on) => {
      await invokeHostUsageAnalytics({ method: 'usageBook:setReading', params: { on } })
      await sync()
    },
    sync
  }
}

const warn = (error: unknown): void => console.warn('[usage-book] could not read new work', error)

const isReading = (value: unknown): value is ProviderRateLimits =>
  typeof value === 'object' && value !== null && 'provider' in value && 'updatedAt' in value

export function usageBookOf(runtime: OrcaRuntimeService): UsageBookRuntime {
  let book = runtimes.get(runtime)
  if (!book) {
    book = createUsageBook(runtime)
    runtimes.set(runtime, book)
  }
  return book
}
