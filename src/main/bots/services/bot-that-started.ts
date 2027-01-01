// Which bot started an agent outside its own home, so that agent gets what the bot may and no more.
// Written down when the agent is made, in Bloom's own data; for an agent from before that it is
// followed back through who gave it its work.
import { appendFileSync, mkdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import type { Bot } from '#shared/bot-types'
import { chatPaneKeySessionId } from '#shared/agent-session/view/chat-pane-address'
import { isFileMissing } from '#shared/errors/errno-code'
import { isPlainRecord } from '#shared/validation/plain-record'
import type { OrchestrationDb } from '../../runtime/orchestration/db/orchestration-db'
import { createChatOrcaSessionIdResolver } from '../../runtime/orchestration/addressing/session-lineage/canonical-orca-session-id'
import { structuredWorkerProcessIncarnation } from '../../runtime/orchestration/terminal-authority/structured-sessions/structured-worker-incarnation'

/** `unknown`: an agent started it, and which one can't be read, so it gets nothing. */
export type Starter = { botId: string } | 'unknown' | null

type Started = {
  db: () => OrchestrationDb | null
  /** The bot whose home a chat is in. */
  homeBot: (sessionId: string) => string | null
  /** The bot a workspace was made by. */
  workspaceBot: (workspaceId: string) => string | null
  bots: () => readonly Bot[] | null
  folder: () => string
}
type Creator = { sessionId: string | null; paneKey: string | null }

let source: Started | null = null
let notes: { folder: string; bots: Map<string, string>; lost: boolean } | null = null

export function configureStarters(from: Started): void {
  source = from
  notes = null
}

function read(folder: string): NonNullable<typeof notes> {
  if (notes?.folder === folder) {
    return notes
  }
  const bots = new Map<string, string>()
  let lost = false
  try {
    for (const line of readFileSync(join(folder, 'started-by-bots.jsonl'), 'utf8').split('\n')) {
      if (!line) {
        continue
      }
      try {
        const { session, bot } = JSON.parse(line)
        bots.set(String(session), String(bot))
      } catch {
        // A line half written as the computer went down.
        lost = true
      }
    }
  } catch (error) {
    lost = !isFileMissing(error)
  }
  notes = { folder, bots, lost }
  return notes
}

const textOf = (row: unknown, column: string): string | null => {
  const value = isPlainRecord(row) ? row[column] : null
  return typeof value === 'string' && value !== '' ? value : null
}

/** Who gave a worker's chat its first work; work given later to a chat of the owner makes it no worker. */
const workerRow = (db: OrchestrationDb | null, root: string): unknown =>
  db?.db
    .prepare(
      `SELECT creator_orca_session_id, creator_pane_key FROM dispatch_contexts
       WHERE assignee_orca_session_id = ? AND process_incarnation = ? ORDER BY rowid LIMIT 1`
    )
    .get(root, structuredWorkerProcessIncarnation(root))

/** Back along who gave whom its work, to the first that is a bot's. */
function follow(from: Started, first: Creator): Starter {
  const db = from.db()
  const root = createChatOrcaSessionIdResolver()
  const known = read(from.folder()).bots
  const seen = new Set<string>()
  let creator: Creator = first
  for (;;) {
    const named = creator.sessionId ?? (creator.paneKey && chatPaneKeySessionId(creator.paneKey))
    const at = named ? root(named) : creator.paneKey
    if (!at || seen.has(at)) {
      return null
    }
    seen.add(at)
    const bot = named
      ? (from.homeBot(named) ?? from.homeBot(at) ?? known.get(named) ?? known.get(at))
      : undefined
    if (bot) {
      return { botId: bot }
    }
    const row = named
      ? workerRow(db, at)
      : db?.db
          .prepare(
            `SELECT creator_orca_session_id, creator_pane_key FROM dispatch_contexts
             WHERE assignee_pane_key = ? ORDER BY rowid DESC LIMIT 1`
          )
          .get(at)
    if (!row) {
      return null
    }
    creator = {
      sessionId: textOf(row, 'creator_orca_session_id'),
      paneKey: textOf(row, 'creator_pane_key')
    }
  }
}

function asked(of: (from: Started) => Starter): Starter {
  if (!source) {
    return null
  }
  try {
    return of(source)
  } catch (error) {
    console.warn('[bot-services] who started an agent could not be read', error)
    return 'unknown'
  }
}

/** At the making of a chat by an agent, before it starts; a failed write refuses it. */
export function noteStarted(sessionId: string, by: Creator): void {
  const starter = asked((from) => follow(from, by))
  if (source && starter && starter !== 'unknown') {
    const folder = source.folder()
    const known = read(folder)
    mkdirSync(folder, { recursive: true })
    appendFileSync(
      join(folder, 'started-by-bots.jsonl'),
      `${JSON.stringify({ session: sessionId, bot: starter.botId })}\n`,
      { mode: 0o600 }
    )
    known.bots.set(sessionId, starter.botId)
  }
}

/** Who started a chat that is in no bot's home. */
export function starterOfChat(sessionId: string): Starter {
  return asked((from) => {
    const known = read(from.folder())
    const root = createChatOrcaSessionIdResolver()(sessionId)
    const bot = known.bots.get(sessionId) ?? known.bots.get(root)
    if (bot) {
      return { botId: bot }
    }
    const by = follow(from, { sessionId: root, paneKey: null })
    return by ?? (known.lost && workerRow(from.db(), root) ? 'unknown' : null)
  })
}

/** Who starts an agent's terminal: the bot that made the workspace, or whose worker is being placed there now. */
export function starterOfTerminal(workspaceId: string | null): Starter {
  return asked((from) => {
    if (!workspaceId) {
      return null
    }
    const bot = from.workspaceBot(workspaceId)
    if (bot) {
      return { botId: bot }
    }
    const placing =
      from
        .db()
        ?.db.prepare(
          `SELECT d.creator_orca_session_id, d.creator_pane_key FROM worker_dispatches w
           JOIN dispatch_contexts d ON d.id = w.dispatch_id
           WHERE w.worktree_id = ? AND w.stage = 'terminal_creating' AND w.state = 'starting'`
        )
        .all(workspaceId) ?? []
    for (const row of placing) {
      const starter = follow(from, {
        sessionId: textOf(row, 'creator_orca_session_id'),
        paneKey: textOf(row, 'creator_pane_key')
      })
      if (starter) {
        return starter
      }
    }
    return null
  })
}

/** What holds for an agent with this starter. `own`: as any agent of the owner, without limits. */
export function rulesFor(starter: Starter): Bot | 'nothing' | 'own' {
  if (starter === null) {
    return 'own'
  }
  const bots = source?.bots() ?? null
  if (bots === null) {
    return 'nothing'
  }
  if (starter === 'unknown') {
    return bots.some((bot) => bot.services) ? 'nothing' : 'own'
  }
  const bot = bots.find(({ id }) => id === starter.botId)
  return !bot ? 'nothing' : bot.services ? bot : 'own'
}
