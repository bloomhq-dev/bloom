// Which step of the dial a chat, a bot or a new chat is on, and what that asks of its workers.
import { join } from 'node:path'
import type { z } from 'zod'
import {
  CARE_WORKER_LIMIT,
  careChoice,
  careChoiceHolds,
  isCareAgent,
  type CareAgent,
  type CareChoice,
  type CareStep
} from '#shared/care-dial/care-dial'
import { botHomeOfSession, botHomes } from '#shared/bots/chats/bot-home-of'
import type { CareDialGetParams } from '#shared/rpc-contract/care-dial/care-dial-params'
import { getAppEnvironment } from '#shared/app-lifecycle/app-environment'
import { readCloudSettings } from '../cloud-machines/cloud-settings'
import { botOfSession } from '../bots/chats/bot-session-tabs'
import { botHomeRootOf } from '../bots/workspaces/bot-home-chat-name'
import { getStructuredAgentSessionHost } from '../native-chat/agent-session-wire/host/structured-agent-session-registry'
import { getProfileUserDataPath } from '../orca-profiles/profile-storage-paths'
import {
  readAgentSessionRecordStore,
  resolveLineageRunningSession
} from '../runtime/orchestration/addressing/session-lineage/structured-session-lineage'
import { orchestrationReader } from '../runtime/orchestration/db/reader-worker/orchestration-reader-client'
import type { OrchestrationReads } from '../runtime/orchestration/db/reader-worker/orchestration-reader-protocol'
import {
  ABANDONED_HERE,
  isRemoteDispatchTerminal
} from '../runtime/orchestration/db/remote-owned/remote-dispatch-records'
import { OrchestrationError } from '../runtime/orchestration/orchestration-error'
import type { OrcaRuntimeService } from '../runtime/orca-runtime'
import { CARE_DIAL_FILE, CareDialStore } from './care-dial-store'
import type { CareClimbStep } from './care-dial-worker-reads'

/** A chat's button can ask before the chat it stands in is written down. */
const RECORD_WAIT_MS = 10_000

type Of = z.infer<typeof CareDialGetParams>['of']
export type CareInForce = { step: CareStep; sessionId: string }

const botKey = (botId: string) => `bot:${botId}`
const agentKey = (agent: string) => `agent:${agent}`

async function recorded(sessionId: string): Promise<void> {
  const store = readAgentSessionRecordStore()
  if (!store?.onRecordsChanged || store.getRecord(sessionId)) {
    return
  }
  const { promise, resolve } = Promise.withResolvers<void>()
  const timer = setTimeout(resolve, RECORD_WAIT_MS)
  const stop = store.onRecordsChanged((ids) => {
    if (ids.includes(sessionId)) {
      resolve()
    }
  })
  await promise
  clearTimeout(timer)
  stop()
}

function createCareDial(runtime: OrcaRuntimeService) {
  const store = new CareDialStore(join(getProfileUserDataPath(), CARE_DIAL_FILE))
  const db = () => runtime.parts.orchestration.getExistingOrchestrationDb()
  const rootOf = (sessionId: string): string => {
    const host = getStructuredAgentSessionHost()
    return host ? botHomeRootOf(host)(sessionId) : sessionId
  }
  /** A cleared chat goes on as the same chat. */
  const chatKey = (sessionId: string) => `chat:${rootOf(sessionId)}`
  const recordOf = (sessionId: string) => readAgentSessionRecordStore()?.getRecord(sessionId)

  const holding = (sessionId: string, choice: CareChoice | null | undefined) => {
    const record = recordOf(sessionId)
    return record && careChoiceHolds(choice, record.provider, record.options) ? choice : null
  }

  const startsBalanced = () =>
    runtime.parts.host.store?.getSettings().newChatsStartBalanced === true
  /** Without a step or a start on Balanced there is nothing to look up. */
  const inUse = () => store.used || startsBalanced()
  /** What new chats with this agent are on; a new install starts on Balanced. */
  const ofAgent = (agent: string, by?: number): CareChoice | null => {
    const own = store.read(agentKey(agent), by)
    return own === undefined && isCareAgent(agent) && startsBalanced()
      ? careChoice(agent, 'balanced')
      : (own ?? null)
  }

  const held = new Set<{ chat: string }>()
  let roomChanges = 0

  const ofBot = (botId: string, by?: number): CareChoice | null => {
    const own = store.read(botKey(botId), by)
    if (own !== undefined) {
      return own
    }
    const bot = runtime.parts.bots.records.list().find(({ id }) => id === botId)
    // Without a model of its own a bot runs what new chats run.
    return bot && !bot.launch?.model ? ofAgent(bot.agent, by) : null
  }

  /** What a chat nobody turned the dial in began with. */
  const begunWith = (sessionId: string): CareChoice | null => {
    const record = recordOf(sessionId)
    const bot = botOfSession(runtime.parts.bots.records, sessionId)
    return bot
      ? ofBot(bot.id, record?.createdAt)
      : record
        ? ofAgent(record.provider, record.createdAt)
        : null
  }

  /** From this chat up to the one its work began in; only this chat while it is nobody's worker. */
  const climb = async (from: CareClimbStep): Promise<CareClimbStep[]> => {
    const orchestration = db()
    return orchestration
      ? orchestrationReader().read(orchestration, 'careClimb', from)
      : [{ ...from, dispatchId: null }]
  }

  /** The step that a chat's workers follow: its own, else that of the chat it was started for. */
  const inForce = (steps: readonly CareClimbStep[]): CareInForce | null => {
    for (const { sessionId, dispatchId } of steps) {
      const held =
        sessionId &&
        (holding(sessionId, store.read(chatKey(sessionId))) ??
          (dispatchId ? null : holding(sessionId, begunWith(sessionId))))
      if (sessionId && held) {
        return { step: held.step, sessionId }
      }
    }
    return null
  }

  const ofChat = async (sessionId: string): Promise<CareChoice | null> => {
    const own = store.read(chatKey(sessionId))
    if (own !== undefined || !inUse()) {
      return own ?? null
    }
    await recorded(sessionId)
    const steps = await climb({ sessionId, dispatchId: null })
    if (!steps[0]?.dispatchId) {
      return begunWith(sessionId)
    }
    const provider = recordOf(sessionId)?.provider
    const step = inForce(steps)?.step
    return step && isCareAgent(provider) ? careChoice(provider, step) : null
  }

  return {
    chosen: async (of: Of): Promise<CareChoice | null> => {
      await store.open()
      return of.kind === 'chat'
        ? ofChat(of.sessionId)
        : of.kind === 'bot'
          ? ofBot(of.botId)
          : ofAgent(of.agent)
    },

    /** Kept where a picked model is kept: on the chat, and for what starts after it on its bot or agent. */
    choose: async (of: Of, agent: CareAgent, step: CareStep | null): Promise<CareChoice | null> => {
      await store.open()
      const choice = step && careChoice(agent, step)
      const keys: string[] = []
      if (of.kind === 'chat') {
        keys.push(chatKey(of.sessionId))
        const host = getStructuredAgentSessionHost()
        const bot = botOfSession(runtime.parts.bots.records, of.sessionId)
        if (!bot) {
          keys.push(agentKey(agent))
        } else if (
          host &&
          bot.agent === agent &&
          botHomeOfSession(bot, of.sessionId, botHomeRootOf(host)) === 'owner'
        ) {
          keys.push(botKey(bot.id))
        }
      } else {
        keys.push(of.kind === 'bot' ? botKey(of.botId) : agentKey(of.agent))
        // A Home Chat takes its bot's model with its next message, so it takes the step too.
        const bot =
          of.kind === 'bot' && runtime.parts.bots.records.list().find(({ id }) => id === of.botId)
        keys.push(...(bot ? botHomes(bot).map((home) => chatKey(home.sessionId)) : []))
      }
      store.write(keys, choice, Date.now())
      return choice
    },

    inForce: async (from: {
      sessionId?: string
      dispatchId?: string
    }): Promise<CareInForce | null> => {
      await store.open()
      return inUse()
        ? inForce(
            await climb({ sessionId: from.sessionId ?? null, dispatchId: from.dispatchId ?? null })
          )
        : null
    },

    /** Keeps a place for one more worker, or refuses it. Let it go once the Dispatch is written: from
     *  then on the database counts it. The Task being started does not count against itself. */
    holdRoom: async (care: CareInForce, taskId: string | undefined): Promise<() => void> => {
      const chat = chatKey(care.sessionId)
      const { lineage } = resolveLineageRunningSession(
        readAgentSessionRecordStore(),
        care.sessionId
      )
      for (;;) {
        const seen = roomChanges
        const orchestration = db()
        const onCloudMachines = await cloudTasks()
        const open = orchestration
          ? openWorkers(
              await orchestrationReader().read(orchestration, 'openWorkersUnder', {
                sessionIds: lineage,
                exceptTaskId: taskId ?? null
              }),
              onCloudMachines
            )
          : []
        // A start that got or left its place meanwhile may be counted twice, or not at all.
        if (seen !== roomChanges) {
          continue
        }
        const starting = [...held].filter((place) => place.chat === chat).length
        assertRoom(care, open, starting)
        const place = { chat }
        held.add(place)
        roomChanges += 1
        return () => {
          if (held.delete(place)) {
            roomChanges += 1
          }
        }
      }
    }
  }
}

/** The dial keeps the person's own computers free; cloud machines have a number of their own. */
async function cloudTasks(): Promise<ReadonlySet<string>> {
  const settings = await readCloudSettings(getAppEnvironment().getPath('userData')).catch(
    () => null
  )
  return new Set(settings?.jobs.map((job) => job.taskId))
}

const openWorkers = (
  { here, onServers }: OrchestrationReads['openWorkersUnder']['value'],
  onCloudMachines: ReadonlySet<string>
) => [
  ...here,
  ...onServers.flatMap((placed) =>
    onCloudMachines.has(placed.task_id)
      ? []
      : placed.dispatch_id === null
        ? [placed.task_id]
        : isRemoteDispatchTerminal(placed) || placed.task_settled_here === ABANDONED_HERE
          ? []
          : [placed.dispatch_id]
  )
]

function assertRoom({ step }: CareInForce, open: readonly string[], starting: number): void {
  const limit = CARE_WORKER_LIMIT[step]
  const busy = open.length + starting
  if (busy < limit) {
    return
  }
  const named = open.length > 0 ? ` (${open.join(', ')})` : ''
  throw new OrchestrationError(
    'care_worker_limit',
    `This chat is on ${step === 'light' ? 'Light' : step === 'balanced' ? 'Balanced' : 'Thorough'}, which has at most ${limit} ${limit === 1 ? 'worker' : 'workers'} at work at once, helpers included, and ${busy} ${busy === 1 ? 'is' : 'are'}${named}. No effects were applied.`,
    {
      effectsApplied: false,
      nextSteps: [
        'Do this part yourself, or start it when one of them is done.',
        'If the user, or the instructions you work under, asked for more workers, repeat the start with --more-workers.'
      ]
    }
  )
}

export type CareDialRuntime = ReturnType<typeof createCareDial>

const runtimes = new WeakMap<object, CareDialRuntime>()

export function careDialOf(runtime: OrcaRuntimeService): CareDialRuntime {
  let dial = runtimes.get(runtime)
  if (!dial) {
    dial = createCareDial(runtime)
    runtimes.set(runtime, dial)
  }
  return dial
}
