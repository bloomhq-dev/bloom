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
import { botOfSession } from '../bots/chats/bot-session-tabs'
import { botHomeRootOf } from '../bots/workspaces/bot-home-chat-name'
import { getStructuredAgentSessionHost } from '../native-chat/agent-session-wire/host/structured-agent-session-registry'
import { getProfileUserDataPath } from '../orca-profiles/profile-storage-paths'
import {
  readAgentSessionRecordStore,
  resolveLineageRunningSession
} from '../runtime/orchestration/addressing/session-lineage/structured-session-lineage'
import { OrchestrationError } from '../runtime/orchestration/orchestration-error'
import type { OrcaRuntimeService } from '../runtime/orca-runtime'
import { CARE_DIAL_FILE, CareDialStore } from './care-dial-store'
import { dispatchOfChat, openWorkersUnder, starterOfDispatch } from './care-dial-workers'

type Of = z.infer<typeof CareDialGetParams>['of']
export type CareInForce = { step: CareStep; sessionId: string }

const MAX_CLIMB = 64

const botKey = (botId: string) => `bot:${botId}`
const agentKey = (agent: string) => `agent:${agent}`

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

  const ofBot = (botId: string, by?: number): CareChoice | null => {
    const own = store.read(botKey(botId), by)
    if (own !== undefined) {
      return own
    }
    const bot = runtime.parts.bots.records.list().find(({ id }) => id === botId)
    // Without a model of its own a bot runs what new chats run.
    return bot && !bot.launch?.model ? (store.read(agentKey(bot.agent), by) ?? null) : null
  }

  /** What a chat nobody turned the dial in began with. */
  const begunWith = (sessionId: string): CareChoice | null => {
    const record = recordOf(sessionId)
    const bot = botOfSession(runtime.parts.bots.records, sessionId)
    return bot
      ? ofBot(bot.id, record?.createdAt)
      : record
        ? (store.read(agentKey(record.provider), record.createdAt) ?? null)
        : null
  }

  /** The step that a chat's workers follow: its own, else that of the chat it was started for. */
  const inForce = (from: { sessionId?: string; dispatchId?: string }): CareInForce | null => {
    const orchestration = db()
    let { sessionId, dispatchId } = from
    for (let climb = 0; climb < MAX_CLIMB; climb++) {
      const own = sessionId && holding(sessionId, store.read(chatKey(sessionId)))
      if (sessionId && own) {
        return { step: own.step, sessionId }
      }
      const work =
        orchestration && (dispatchId ?? (sessionId && dispatchOfChat(orchestration, sessionId)))
      if (!orchestration || !work) {
        const begun = sessionId && holding(sessionId, begunWith(sessionId))
        return sessionId && begun ? { step: begun.step, sessionId } : null
      }
      const starter = starterOfDispatch(orchestration, work)
      sessionId = starter.sessionId ?? undefined
      dispatchId = starter.dispatchId ?? undefined
      if (!sessionId && !dispatchId) {
        return null
      }
    }
    return null
  }

  const ofChat = (sessionId: string): CareChoice | null => {
    const own = store.read(chatKey(sessionId))
    if (own !== undefined) {
      return own
    }
    const orchestration = db()
    const work = orchestration && dispatchOfChat(orchestration, sessionId)
    if (!work) {
      return begunWith(sessionId)
    }
    const provider = recordOf(sessionId)?.provider
    const step = inForce({ sessionId })?.step
    return step && isCareAgent(provider) ? careChoice(provider, step) : null
  }

  return {
    chosen: async (of: Of): Promise<CareChoice | null> => {
      await store.open()
      return of.kind === 'chat'
        ? ofChat(of.sessionId)
        : of.kind === 'bot'
          ? ofBot(of.botId)
          : (store.read(agentKey(of.agent)) ?? null)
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

    inForce: async (from: Parameters<typeof inForce>[0]): Promise<CareInForce | null> => {
      await store.open()
      return inForce(from)
    },

    /** Refuses one worker too many; the Task being started does not count against itself. */
    assertRoomForWorker: (care: CareInForce, taskId: string | undefined): void => {
      const orchestration = db()
      if (!orchestration) {
        return
      }
      const { lineage } = resolveLineageRunningSession(
        readAgentSessionRecordStore(),
        care.sessionId
      )
      const limit = CARE_WORKER_LIMIT[care.step]
      const open = openWorkersUnder(orchestration, lineage, taskId)
      if (open.length >= limit) {
        throw new OrchestrationError(
          'care_worker_limit',
          `This chat is on ${care.step === 'light' ? 'Light' : care.step === 'balanced' ? 'Balanced' : 'Thorough'}, which has at most ${limit} ${limit === 1 ? 'worker' : 'workers'} at work at once, helpers included, and ${open.length} ${open.length === 1 ? 'is' : 'are'} (${open.join(', ')}). No effects were applied.`,
          {
            effectsApplied: false,
            nextSteps: [
              'Do this part yourself, or start it when one of them is done.',
              'If the user, or the instructions you work under, asked for more workers, repeat the start with --more-workers.'
            ]
          }
        )
      }
    }
  }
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
