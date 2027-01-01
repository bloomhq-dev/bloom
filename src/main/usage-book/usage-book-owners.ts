// Whose work a chat is: the bot it belongs to or works for, and the items its turns were about.
import { USAGE_BOOK_AGENTS, type UsageBookAgent } from '#shared/usage-book/usage-book'
import type { BookOwner } from './usage-book-file'

/** An agent can write the last words of a turn, or of a helper, a little after it ended. */
const AFTER_TURN_MS = 5 * 60_000
const OPEN_END = Number.MAX_SAFE_INTEGER

export type OwnedChat = {
  sessionId: string
  /** Every id the agents themselves gave this chat. */
  natives: readonly { agent: string; nativeId: string }[]
  /** The bot in whose home it lives. */
  botId: string | null
}

export type WorkedTurn = {
  sessionId: string
  /** The chat whose message began the job this turn is part of. */
  rootSessionId: string | null
  startedAt: number
  endedAt: number | null
  /** What it was started for, else what it changed, else what its job was about. */
  itemUids: readonly string[]
}

const isCounted = (agent: string): agent is UsageBookAgent =>
  USAGE_BOOK_AGENTS.some((known) => known === agent)

function stretchesOf(turns: readonly WorkedTurn[]): NonNullable<BookOwner['items']> {
  const stretches: NonNullable<BookOwner['items']> = []
  const sorted = turns.toSorted((a, b) => a.startedAt - b.startedAt)
  sorted.forEach(({ startedAt, endedAt, itemUids }, index) => {
    const next = sorted[index + 1]?.startedAt ?? OPEN_END
    const to = Math.min(next - 1, endedAt === null ? OPEN_END : endedAt + AFTER_TURN_MS)
    const uids = [...new Set(itemUids)].sort()
    const last = stretches.at(-1)
    if (uids.length === 0 || to < startedAt) {
      return
    }
    if (last && last.to === startedAt - 1 && last.uids.join() === uids.join()) {
      last.to = to
    } else {
      stretches.push({ from: startedAt, to, uids })
    }
  })
  return stretches
}

/** Only chats something is known of; the book keeps what it knew of the others. */
export function bookOwners(chats: readonly OwnedChat[], turns: readonly WorkedTurn[]): BookOwner[] {
  const botOf = new Map(chats.map(({ sessionId, botId }) => [sessionId, botId]))
  const turnsOf = Map.groupBy(turns, (turn) => turn.sessionId)
  return chats.flatMap(({ sessionId, natives, botId }) => {
    const mine = turnsOf.get(sessionId) ?? []
    // A worker has no bot of its own: it works for the one whose job it is.
    const jobBots = mine.flatMap(({ rootSessionId }) => botOf.get(rootSessionId ?? '') ?? [])
    const ownerBotId = botId ?? jobBots.at(-1) ?? null
    const items = mine.length > 0 ? stretchesOf(mine) : null
    return ownerBotId === null && items === null
      ? []
      : natives.flatMap(({ agent, nativeId }) =>
          isCounted(agent) ? [{ agent, session: nativeId, botId: ownerBotId, items }] : []
        )
  })
}
