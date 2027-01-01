// What work that still runs has used so far. Counted in the background, from what was added to the
// agents' logs since; whoever asks gets what is known at once.
import { chatPaneKeySessionId } from '#shared/agent-session/view/chat-pane-address'
import type { AgentStatusIpcPayload } from '#shared/agent-status/contracts/agent-status-ipc-payload'
import type { JobCostProvider } from '#shared/job-costs/job-cost'
import type { LedgerTurn } from './job-cost-ledger'

export type TokensAsked = {
  paneKey: string
  /** When the job began; left out, the turn that runs now. */
  since?: number
}
type Spent = { at: number; tokens: number }
type WorkingRow = Pick<
  AgentStatusIpcPayload,
  'paneKey' | 'state' | 'agentType' | 'providerSession' | 'receivedAt'
>

export type RunningTokensDeps = {
  rows: () => readonly WorkingRow[]
  turnsOf: (sessionId: string) => readonly LedgerTurn[]
  /** Brings the ledger up to date for one chat. */
  countChat: (sessionId: string) => Promise<void>
  /** The ids an agent the ledger does not count gave this chat; null for one it does. */
  openCodeIds: (sessionId: string) => readonly string[] | null
  readTerminal: (provider: JobCostProvider, id: string) => Promise<readonly Spent[] | null>
  /** Null while the person has not switched this reading on. */
  readOpenCode: (ids: readonly string[]) => Promise<readonly Spent[] | null>
}

const MAX_KEPT = 200
/** A Dispatch's start is kept in whole seconds, and a status a moment after its turn. */
const SLACK_MS = 5_000

function sumSince(spent: readonly Spent[], since: number): number | null {
  const own = spent.filter(({ at }) => at >= since - SLACK_MS)
  return own.reduce((sum, { tokens }) => sum + tokens, 0) || null
}

export class RunningTokens {
  /** Of terminals and OpenCode, by pane; the ledger keeps the chats. */
  private readonly spent = new Map<string, readonly Spent[]>()
  private readonly askedAt = new Map<string, number>()
  private pass: Promise<void> | null = null

  constructor(private readonly deps: RunningTokensDeps) {}

  /** One pass at a time, one agent after the other. */
  count(): Promise<void> {
    this.pass ??= this.countAll().finally(() => {
      this.pass = null
    })
    return this.pass
  }

  private async countAll(): Promise<void> {
    for (const row of this.deps.rows()) {
      if (row.state !== 'working') {
        continue
      }
      try {
        await this.countRow(row)
      } catch (error) {
        console.warn('[job-costs] could not count running work', error)
      }
    }
    for (const kept of [this.spent, this.askedAt]) {
      for (const key of [...kept.keys()].slice(0, Math.max(0, kept.size - MAX_KEPT))) {
        kept.delete(key)
      }
    }
  }

  private async countRow(row: WorkingRow): Promise<void> {
    const { paneKey, agentType, providerSession, receivedAt } = row
    const sessionId = chatPaneKeySessionId(paneKey)
    const ids = sessionId
      ? this.deps.openCodeIds(sessionId)
      : agentType === 'opencode' || agentType === 'opencode2'
        ? [providerSession?.id ?? ''].filter(Boolean)
        : null
    if (ids) {
      // Its database is asked whole each time, and holds a message only once that is over.
      if (this.askedAt.get(paneKey) !== receivedAt) {
        this.keep(paneKey, ids.length > 0 ? await this.deps.readOpenCode(ids) : null)
        this.askedAt.set(paneKey, receivedAt)
      }
    } else if (sessionId) {
      await this.deps.countChat(sessionId)
    } else if (providerSession && (agentType === 'claude' || agentType === 'codex')) {
      const provider: JobCostProvider = agentType === 'claude' ? 'claude' : 'codex'
      this.keep(paneKey, await this.deps.readTerminal(provider, providerSession.id))
    }
  }

  private keep(paneKey: string, spent: readonly Spent[] | null): void {
    this.spent.delete(paneKey)
    if (spent) {
      this.spent.set(paneKey, spent)
    }
  }

  /** In the order asked; null where nothing is known. */
  soFar(asked: readonly TokensAsked[]): (number | null)[] {
    return asked.map(({ paneKey, since }) => {
      const sessionId = chatPaneKeySessionId(paneKey)
      const spent = this.spent.get(paneKey)
      if (spent) {
        return sumSince(spent, since ?? 0)
      }
      const turns = sessionId ? this.deps.turnsOf(sessionId) : []
      const own = since === undefined ? turns.slice(-1) : turns
      // A turn that just began has no figure yet; any other gap would make the sum too low.
      const counted = own.at(-1)?.tokens === null ? own.slice(0, -1) : own
      const mine = counted.filter(({ startedAt }) => startedAt >= (since ?? 0) - SLACK_MS)
      return mine.some(({ tokens }) => tokens === null)
        ? null
        : sumSince(
            mine.map(({ startedAt, tokens }) => ({ at: startedAt, tokens: tokens ?? 0 })),
            since ?? 0
          )
    })
  }
}
