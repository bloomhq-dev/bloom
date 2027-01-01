// The runtime's job costs: its ledger, the watch that fills it, and the answers the UI reads.
import { join } from 'node:path'
import type { BotItemJobCost, ChatJobCosts, RemoteWorkerCost } from '#shared/job-costs/job-cost'
import { tuiAgentDisplayName } from '#shared/agent-launch/catalog/tui-agent-display-names'
import { isTuiAgent } from '#shared/agent-launch/catalog/tui-agent-config'
import { botOfSession } from '../bots/chats/bot-session-tabs'
import { requireStructuredHost } from '../bots/hosts/bot-structured-host'
import { isHostShuttingDown } from '../host/host-shutdown-state'
import {
  getStructuredAgentSessionHost,
  onStructuredAgentSessionHostChanged
} from '../native-chat/agent-session-wire/host/structured-agent-session-registry'
import { getProfileUserDataPath } from '../orca-profiles/profile-storage-paths'
import type { OrcaRuntimeService } from '../runtime/orca-runtime'
import {
  readAgentSessionRecordStore,
  resolveLineageRunningSession
} from '../runtime/orchestration/addressing/session-lineage/structured-session-lineage'
import { JobCostLedger, type WorkedTurn } from './job-cost-ledger'
import { JobCostRecorder } from './job-cost-recorder'
import {
  agentCosts,
  agentCountOf,
  isRunning,
  jobCost,
  sumJobCosts,
  workedMs,
  type JobCostNames,
  type JobRows,
  type LimitRate
} from './job-cost-totals'
import { agentOnServer, taskTitleOfDispatch } from './job-dispatch-reads'
import { billingNow, readLimitRates } from './job-limit-rates'
import { jobIdOfForeignDispatch } from './job-turn-ownership'
import { agentHookServer } from '../agent-hooks/server/agent-hook-server'
import { invokeHostUsageAnalytics } from '../usage/host-usage-analytics'
import { readAgentRequests } from './agent-request-reader'
import { readOpenCodeSessionTokens } from './opencode-session-tokens'
import { RunningTokens, type TokensAsked } from './running-tokens'

const LEDGER_FILE = 'job-costs.sqlite'
const REMOTE_TIMEOUT_MS = 10_000
/** Agents write a turn's last figures shortly after it ends; the second look catches the late ones. */
const COUNT_AFTER_MS = [2_000, 15_000]
/** Of work that still runs. */
const COUNT_RUNNING_EVERY_MS = 60_000

export type JobCostsRuntime = {
  ofChat: (sessionId: string) => Promise<ChatJobCosts>
  ofItem: (itemUid: string) => Promise<BotItemJobCost | null>
  ofWorker: (dispatchId: string) => Promise<RemoteWorkerCost | null>
  /** For the day-book: what each turn was about, for every chat that worked since. */
  workSince: (since: number) => Promise<WorkedTurn[]>
  /** Of work that still runs, in the order asked; answers at once, null where nothing is known. */
  soFar: (asked: readonly TokensAsked[]) => (number | null)[]
  countRunning: () => void
  forgetDeletedChats: (sessionIds?: readonly string[]) => void
  turnEnded: (sessionId: string) => void
}

const runtimes = new WeakMap<object, JobCostsRuntime>()

function createJobCosts(runtime: OrcaRuntimeService): JobCostsRuntime {
  const ledger = JobCostLedger.open(join(getProfileUserDataPath(), LEDGER_FILE))
  ledger.begunAt(Date.now())
  const db = () => runtime.parts.orchestration.getExistingOrchestrationDb()
  const limits = () => runtime.parts.host.accounts.usageRateLimits()
  const items = () => runtime.parts.bots.botItems.openedStore()
  const recorder = new JobCostRecorder({
    ledger,
    db,
    jobTurns: async (sessionId, since, limit) =>
      (await (await requireStructuredHost(runtime)).journalReads(sessionId)).jobTurns(since, limit),
    billing: (provider) => billingNow(limits(), provider),
    remoteCost: (environmentId, dispatchId) =>
      runtime.parts.orchestration
        .callOrchestrationWorkerServer(
          environmentId,
          'jobCosts.worker',
          { dispatchId },
          REMOTE_TIMEOUT_MS,
          undefined,
          { readyOnly: true, observeOnly: true }
        )
        // An older or unreachable server: its worker's cost stays unknown.
        .then(
          ({ cost }) => cost,
          () => null
        ),
    itemsTouched: async (chatId, from, to) =>
      (await items()?.touchedByChat(chatId, from, to)) ?? [],
    now: Date.now
  })

  const names: JobCostNames = {
    agent: (sessionId) => {
      const provider = readAgentSessionRecordStore()?.getRecord(sessionId)?.provider
      return (
        botOfSession(runtime.parts.bots.records, sessionId)?.name ??
        (isTuiAgent(provider) ? tuiAgentDisplayName(provider) : null)
      )
    },
    serverAgent: (dispatchId) => {
      const opened = db()
      const agent = opened && agentOnServer(opened, dispatchId)
      return isTuiAgent(agent) ? tuiAgentDisplayName(agent) : null
    },
    task: (dispatchId) => {
      const opened = db()
      return opened && taskTitleOfDispatch(opened, dispatchId)
    }
  }
  const rowsOf = (jobId: string): JobRows => ({
    turns: ledger.turnsOfJob(jobId),
    dispatches: ledger.dispatchesOfJob(jobId)
  })
  const ratesFor = (jobs: ReadonlyMap<string, JobRows>): Promise<LimitRate> =>
    readLimitRates(limits(), ledger, jobs, Date.now())

  const itemsOfDispatch = new Map<string, readonly string[]>()
  const readDispatchItems = async (dispatchIds: readonly string[]): Promise<void> => {
    const store = items()
    const linked = new Set(store ? await store.linkedDispatchRefs() : [])
    for (const id of dispatchIds) {
      if (store && linked.has(id) && !itemsOfDispatch.has(id)) {
        itemsOfDispatch.set(id, await store.itemsLinking('dispatch', [id]))
      }
    }
  }

  const timers = new Map<string, NodeJS.Timeout[]>()
  const count = (sessionId: string): void => {
    if (!isHostShuttingDown() && readAgentSessionRecordStore()?.getRecord(sessionId)) {
      recorder
        .record(sessionId)
        .catch((error: unknown) => console.warn('[job-costs] could not count a chat', error))
    }
  }

  const running = new RunningTokens({
    rows: () => agentHookServer.getStatusSnapshot(),
    turnsOf: (sessionId) => ledger.turnsOfSession(sessionId),
    countChat: async (sessionId) => {
      if (readAgentSessionRecordStore()?.getRecord(sessionId)) {
        await recorder.recount(sessionId)
      }
    },
    openCodeIds: (sessionId) => {
      const record = readAgentSessionRecordStore()?.getRecord(sessionId)
      return record?.provider === 'opencode' || record?.provider === 'opencode2'
        ? record.providerHandleChain.map(({ handle }) => handle.nativeId)
        : null
    },
    readTerminal: async (provider, id) => {
      const read = await readAgentRequests({ provider, nativeIds: [id], helperIds: [] }, new Set())
      return read.complete ? read.requests : null
    },
    readOpenCode: async (ids) =>
      (await isOpenCodeReadingOn()) ? readOpenCodeSessionTokens(ids) : null
  })

  return {
    soFar: (asked) => running.soFar(asked),
    countRunning: () => {
      if (!isHostShuttingDown()) {
        void running.count()
      }
    },
    ofChat: async (sessionId) => {
      const { lineage } = resolveLineageRunningSession(readAgentSessionRecordStore(), sessionId)
      await recorder.record(sessionId)
      await recorder.refreshOpenDispatches(new Set(ledger.jobsBegunIn(lineage)))
      const jobs = new Map(ledger.jobsBegunIn([sessionId]).map((id) => [id, rowsOf(id)]))
      const rate = await ratesFor(jobs)
      return {
        jobs: [...jobs].flatMap(([id, rows]) => jobCost(id, rows, rate, names) ?? [])
      }
    },
    ofItem: async (itemUid) => {
      const store = items()
      if (!store) {
        return null
      }
      const linked = (await store.links(itemUid)).flatMap(({ kind, ref }) =>
        kind === 'dispatch' ? [ref] : []
      )
      const workers = ledger.workersUnder(linked)
      const jobIds = new Set([
        ...ledger.jobsTouching(itemUid),
        ...workers.map((worker) => worker.jobId)
      ])
      await recorder.refreshOpenDispatches(jobIds)
      const jobs = new Map<string, JobRows>()
      let ownPartShared = false
      for (const jobId of jobIds) {
        const rows = rowsOf(jobId)
        const refs = rows.dispatches.map((dispatch) => dispatch.dispatchId)
        const others = [
          ...ledger.itemsTouchedBy(jobId),
          ...(await store.itemsLinking('dispatch', refs))
        ]
        if (others.some((uid) => uid !== itemUid)) {
          ownPartShared = true
          const mine = new Set(workers.map((worker) => worker.dispatchId))
          const dispatches = rows.dispatches.filter(({ dispatchId }) => mine.has(dispatchId))
          const chats = new Set(dispatches.map((dispatch) => dispatch.sessionId))
          jobs.set(jobId, {
            dispatches,
            turns: rows.turns.filter(({ sessionId }) => chats.has(sessionId))
          })
        } else {
          jobs.set(jobId, rows)
        }
      }
      const rate = await ratesFor(new Map([...jobIds].map((id) => [id, rowsOf(id)])))
      const all = [...jobs.values()]
      const agents = all.flatMap((rows) => agentCosts(null, rows, rate, names))
      return agents.length === 0
        ? null
        : {
            jobs: all.filter((rows) => rows.turns.length + rows.dispatches.length > 0).length,
            agentCount: new Set(agents.map((agent) => agent.key)).size,
            workedMs: all.reduce(
              (sum, rows) => sum + workedMs([...rows.turns, ...rows.dispatches]),
              0
            ),
            running: all.some(isRunning),
            ownPartShared,
            ...sumJobCosts(agents)
          }
    },
    ofWorker: async (dispatchId) => {
      const jobId = jobIdOfForeignDispatch(dispatchId)
      const chats = new Set(ledger.turnsOfJob(jobId).map((turn) => turn.sessionId))
      for (const sessionId of chats) {
        await recorder.record(sessionId)
      }
      const rows = rowsOf(jobId)
      if (rows.turns.length === 0) {
        return null
      }
      const agents = agentCosts(null, rows, await ratesFor(new Map([[jobId, rows]])), names)
      return {
        agents: agentCountOf(agents),
        workedMs: workedMs([...rows.turns, ...rows.dispatches]),
        ...sumJobCosts(agents)
      }
    },
    workSince: async (since) => {
      const turns = ledger.workOfChatsSince(since)
      await readDispatchItems([...new Set(turns.flatMap((turn) => turn.dispatchId ?? []))])
      return turns.map(({ itemUids, jobItemUids, dispatchId, ...turn }) => ({
        ...turn,
        itemUids:
          itemsOfDispatch.get(dispatchId ?? '') ?? (itemUids.length > 0 ? itemUids : jobItemUids)
      }))
    },
    forgetDeletedChats: (sessionIds = ledger.sessionsBeginningJobs()) => {
      const records = readAgentSessionRecordStore()
      const gone = sessionIds.filter(
        (id) => records && !records.getRecord(id) && !records.isSessionUnreadable?.(id)
      )
      for (const sessionId of gone) {
        timers.get(sessionId)?.forEach(clearTimeout)
        timers.delete(sessionId)
      }
      if (gone.length > 0) {
        ledger.forgetChats(gone)
      }
    },
    turnEnded: (sessionId) => {
      timers.get(sessionId)?.forEach(clearTimeout)
      timers.set(
        sessionId,
        COUNT_AFTER_MS.map((delay) => {
          const timer = setTimeout(() => count(sessionId), delay)
          timer.unref?.()
          return timer
        })
      )
    }
  }
}

/** The one switch on the page of Stats & Usage. */
async function isOpenCodeReadingOn(): Promise<boolean> {
  const state = await invokeHostUsageAnalytics({ method: 'openCodeUsage:getScanState' }).catch(
    () => null
  )
  return typeof state === 'object' && state !== null && 'enabled' in state && state.enabled === true
}

export function jobCostsOf(runtime: OrcaRuntimeService): JobCostsRuntime {
  let costs = runtimes.get(runtime)
  if (!costs) {
    costs = createJobCosts(runtime)
    runtimes.set(runtime, costs)
  }
  return costs
}

/** Counts every chat's turns as they end, whether anyone looks or not, and drops deleted chats. */
export function countJobCosts(runtime: OrcaRuntimeService): void {
  let stops: (() => void)[] = []
  const follow = (): void => {
    stops.forEach((stop) => stop())
    stops = []
    const host = getStructuredAgentSessionHost()
    if (!host) {
      return
    }
    try {
      const costs = jobCostsOf(runtime)
      costs.forgetDeletedChats()
      const records = readAgentSessionRecordStore()
      const ticks = setInterval(costs.countRunning, COUNT_RUNNING_EVERY_MS)
      ticks.unref?.()
      stops = [
        () => clearInterval(ticks),
        host.subscribeTurnCompletions({
          id: 'job-costs',
          includeHeld: true,
          emit: (event) => {
            if (event.type === 'completion') {
              costs.turnEnded(event.completion.sessionId)
            }
          }
        }),
        records?.onRecordsChanged?.(costs.forgetDeletedChats) ?? (() => undefined)
      ]
    } catch (error) {
      console.warn('[job-costs] could not start counting', error)
    }
  }
  onStructuredAgentSessionHostChanged(follow)
  follow()
}
