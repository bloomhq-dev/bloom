// Where the workers of a chat run: what was chosen for the next job, the chat itself, or its bot.
import type { WorkersOn } from '#shared/cloud-machines/cloud-machines'
import { botHomeOfSession } from '#shared/bots/chats/bot-home-of'
import { botOfSession } from '../bots/chats/bot-session-tabs'
import { botHomeRootOf } from '../bots/workspaces/bot-home-chat-name'
import { getStructuredAgentSessionHost } from '../native-chat/agent-session-wire/host/structured-agent-session-registry'
import type { OrcaRuntimeService } from '../runtime/orca-runtime'
import type { CloudSettings } from './cloud-settings'

const ONE_JOB_MS = 15 * 60_000

export type WorkerPlaceOwner = { botId: string } | { sessionId: string }

export class CloudWorkerPlaces {
  /** When the choice for one job was first used. */
  private readonly nextUsedAt = new Map<string, number>()

  constructor(
    private readonly runtime: OrcaRuntimeService,
    private readonly settings: CloudSettings
  ) {}

  private keysOf(sessionId: string): { chat: string; next: string; bot: string | null } {
    const host = getStructuredAgentSessionHost()
    const rootOf = host ? botHomeRootOf(host) : (id: string) => id
    const root = rootOf(sessionId)
    const bot = botOfSession(this.runtime.parts.bots.records, sessionId)
    return {
      chat: `chat:${root}`,
      next: `next:${root}`,
      bot: bot && botHomeOfSession(bot, sessionId, rootOf) ? `bot:${bot.id}` : null
    }
  }

  /** What was chosen for the next job wins, then the chat's own choice, then its bot's. */
  workersOn(of: WorkerPlaceOwner): { on: WorkersOn; nextOnly: boolean } {
    if ('botId' in of) {
      return { on: this.settings.workersOn(`bot:${of.botId}`) ?? 'here', nextOnly: false }
    }
    const keys = this.keysOf(of.sessionId)
    const usedAt = this.nextUsedAt.get(keys.next)
    const next =
      usedAt !== undefined && Date.now() - usedAt > ONE_JOB_MS
        ? null
        : this.settings.workersOn(keys.next)
    return {
      on:
        next ??
        this.settings.workersOn(keys.chat) ??
        (keys.bot === null ? null : this.settings.workersOn(keys.bot)) ??
        'here',
      nextOnly: next !== null
    }
  }

  async setWorkersOn(of: WorkerPlaceOwner, on: WorkersOn, nextOnly: boolean): Promise<void> {
    if ('botId' in of) {
      await this.settings.setWorkersOn(`bot:${of.botId}`, on === 'here' ? null : on)
      return
    }
    const keys = this.keysOf(of.sessionId)
    this.nextUsedAt.delete(keys.next)
    await this.settings.setWorkersOn(keys.next, nextOnly ? on : null)
    if (!nextOnly) {
      await this.settings.setWorkersOn(keys.chat, on)
    }
  }

  /** Where a start that names no place goes; `null` for here. The choice for one job ends some
   *  minutes after its first worker, so the ten of one job go to the same place. */
  placeOf(sessionId: string | undefined): string | null {
    if (!sessionId) {
      return null
    }
    const { on, nextOnly } = this.workersOn({ sessionId })
    const { next } = this.keysOf(sessionId)
    if (nextOnly && !this.nextUsedAt.has(next)) {
      this.nextUsedAt.set(next, Date.now())
      setTimeout(() => {
        if (this.nextUsedAt.delete(next)) {
          void this.settings.setWorkersOn(next, null)
        }
      }, ONE_JOB_MS).unref()
    }
    return on === 'here' ? null : on.startsWith('server:') ? on.slice('server:'.length) : on
  }
}
