// Which bot started an agent outside its own home, so that agent gets what the bot may and no more.
// Written down when the agent is made, in Bloom's own data; for an agent from before that it is
// followed back through who gave it its work. The same is kept for an automation of a project.
import { AsyncLocalStorage } from 'node:async_hooks'
import { appendFileSync, mkdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import type { Bot } from '#shared/bot-types'
import { chatPaneKeySessionId } from '#shared/agent-session/view/chat-pane-address'
import { isFileMissing } from '#shared/errors/errno-code'
import { isPlainRecord } from '#shared/validation/plain-record'
import type { OrchestrationDb } from '../../runtime/orchestration/db/orchestration-db'
import { createChatOrcaSessionIdResolver } from '../../runtime/orchestration/addressing/session-lineage/canonical-orca-session-id'
import { readAgentSessionRecordStore } from '../../runtime/orchestration/addressing/session-lineage/structured-session-lineage'
import { structuredWorkerProcessIncarnation } from '../../runtime/orchestration/terminal-authority/structured-sessions/structured-worker-incarnation'

/** `unknown`: by a command or an agent, and whose can't be read, so it gets nothing. */
export type Starter = { botId: string } | 'unknown' | null

type Started = {
  db: () => OrchestrationDb | null
  /** The bot whose home a chat is in. */
  homeBot: (sessionId: string) => string | null
  /** The bot a workspace was made by. */
  workspaceBot: (workspaceId: string) => string | null
  /** The pane of a terminal that is open here now; absent where there are none. */
  openPane?: (terminal: { handle?: string; paneKey?: string }) => string | null
  /** The panes an agent's conversation ran in, as far as Bloom remembers. */
  panesOf?: (conversation: string) => readonly string[]
  bots: () => readonly Bot[] | null
  folder: () => string
}
type Creator = { sessionId: string | null; paneKey: string | null }
/** What a command says of where it comes from. */
export type CommandPlace = { agentSessionId?: string; terminalHandle?: string; paneKey?: string }

/** Stands in the file where the starter is not known. */
const UNKNOWN = '?'
/** Stands at what is the owner's where that is not clear by itself. */
const OWNERS = '='
const AUTOMATION = 'automation:'
const automationKey = (id: string): string => `${AUTOMATION}${id}`
const isAutomation = (key: string): boolean => key.startsWith(AUTOMATION)
/** An agent's own number for a conversation, which it keeps in another pane, or as a chat. */
const CONVERSATION = 'conversation:'
const openedInKey = (workspaceId: string): string => `opened-in:${workspaceId}`

let source: Started | null = null
type Notes = {
  folder: string
  bots: Map<string, string>
  lost: boolean
  unread: boolean
  cut: string[]
}
let notes: Notes | null = null
/** The conversation last seen in each pane, so its many events ask only once. */
const seenInPane = new Map<string, string>()
/** Automations whose maker could not be written down. */
const makerNotKept = new Set<string>()
/** What Bloom itself is starting now, and for whom. */
const starting = new AsyncLocalStorage<{ starter: Starter }>()

export function configureStarters(from: Started): void {
  source = from
  notes = null
  seenInPane.clear()
  makerNotKept.clear()
}

/** As much of its key as a line that was cut off still has. */
const keyIn = (line: string): string => /^\{"session":"([^"]*)/.exec(line)?.[1] ?? ''
/** Whether a line that was cut off can have been about this one. */
const isCutOff = ({ cut }: Notes, key: string): boolean => cut.some((part) => key.startsWith(part))

function read(folder: string): Notes {
  if (notes?.folder === folder) {
    return notes
  }
  const bots = new Map<string, string>()
  let lost = false
  let unread = false
  const cut: string[] = []
  try {
    for (const line of readFileSync(join(folder, 'started-by-bots.jsonl'), 'utf8').split('\n')) {
      if (!line) {
        continue
      }
      try {
        const { session, bot } = JSON.parse(line)
        put(bots, String(session), String(bot))
      } catch {
        // A line half written as the computer went down.
        lost = true
        const key = keyIn(line)
        cut.push(key)
        // The owner's own word on an automation from before that line counts no more.
        for (const [known, bot] of bots) {
          if (bot === OWNERS && isAutomation(known) && known.startsWith(key)) {
            bots.delete(known)
          }
        }
      }
    }
  } catch (error) {
    unread = !isFileMissing(error)
    lost = unread
  }
  notes = { folder, bots, lost, unread, cut }
  return notes
}

/** The last line counts; an empty one takes it back. */
function put(bots: Map<string, string>, key: string, bot: string): void {
  if (bot) {
    bots.set(key, bot)
  } else {
    bots.delete(key)
  }
}

function write(key: string, bot: string): void {
  if (!source) {
    return
  }
  const folder = source.folder()
  const known = read(folder)
  if ((known.bots.get(key) ?? '') === bot) {
    return
  }
  mkdirSync(folder, { recursive: true })
  // After a line that was cut off the next one starts on its own.
  appendFileSync(
    join(folder, 'started-by-bots.jsonl'),
    `${known.lost ? '\n' : ''}${JSON.stringify({ session: key, bot })}\n`,
    { mode: 0o600 }
  )
  put(known.bots, key, bot)
}

const asNote = (starter: Starter): string =>
  starter === null ? '' : starter === 'unknown' ? UNKNOWN : starter.botId
const asStarter = (note: string): NonNullable<Starter> =>
  note === UNKNOWN ? 'unknown' : { botId: note }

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

/** A chat and the chats it goes on from: the ones cleared into it, and the one it is a copy of. */
function chatsBefore(sessionId: string, root: (id: string) => string): string[] {
  const store = readAgentSessionRecordStore()
  const all = [sessionId]
  for (const at of all) {
    for (const before of [
      root(at),
      ...(store?.listClearedFrom?.(at) ?? []),
      store?.getRecord(at)?.forkedFrom?.sessionId
    ]) {
      if (before !== undefined && !all.includes(before)) {
        all.push(before)
      }
    }
  }
  return all
}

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
    const chats = named ? chatsBefore(named, root) : []
    for (const chat of chats) {
      const note = known.get(chat)
      const bot = from.homeBot(chat)
      if (bot || note) {
        return bot ? { botId: bot } : asStarter(note!)
      }
    }
    const note = named ? undefined : known.get(at)
    if (note) {
      return asStarter(note)
    }
    const row = named
      ? chats.map((chat) => workerRow(db, chat)).find(Boolean)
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
  if (starter) {
    write(sessionId, asNote(starter))
  }
}

/**
 * Whose command this is: of the chat it comes from, or the terminal. A command can leave that out, so
 * then, and for a chat or terminal that is not here, it is not known.
 */
export function starterOfCommand(place: CommandPlace | undefined): Starter {
  return asked((from) => {
    const sessionId = place?.agentSessionId
    if (sessionId) {
      const starter = follow(from, { sessionId, paneKey: null })
      const here =
        starter !== null ||
        readAgentSessionRecordStore()?.getRecord(sessionId) ||
        workerRow(from.db(), createChatOrcaSessionIdResolver()(sessionId))
      return here ? starter : 'unknown'
    }
    const paneKey = from.openPane?.({ handle: place?.terminalHandle, paneKey: place?.paneKey })
    return paneKey ? follow(from, { sessionId: null, paneKey }) : 'unknown'
  })
}

/** Who opened an agent's terminal, by its pane. */
export const starterOfPane = (paneKey: string | null): Starter =>
  asked((from) => follow(from, { sessionId: null, paneKey }))

export const isSameStarter = (one: Starter, other: Starter): boolean =>
  asNote(one) === asNote(other)

/** Runs `start` for this starter: what it opens itself gets what that one may. */
export const startingFor = <T>(starter: Starter, start: () => T): T =>
  starting.run({ starter }, start)

export const isStartingFor = (): boolean => starting.getStore() !== undefined

/** For whom a caller starts an agent: Bloom itself says so, a person or plugin is the owner's. */
export function starterNow(byCommand: boolean, place: CommandPlace | undefined): Starter {
  const now = starting.getStore()
  return now ? now.starter : byCommand ? starterOfCommand(place) : null
}

/** At the making of a chat by a command, before its agent starts. */
export function noteStartedFor(key: string, starter: Starter): void {
  if (starter) {
    write(key, asNote(starter))
  }
}

/** Whose a conversation is that an agent goes on with; undefined when nothing says so. */
function starterOfConversation(from: Started, id: string): Starter | undefined {
  const note = read(from.folder()).bots.get(`${CONVERSATION}${id}`)
  if (note) {
    return note === OWNERS ? null : asStarter(note)
  }
  const chat = readAgentSessionRecordStore()?.providerAliasOwner?.(id)
  const panes = from.panesOf?.(id) ?? []
  const starters = [
    ...(chat ? [follow(from, { sessionId: chat, paneKey: null })] : []),
    ...panes.map((paneKey) => follow(from, { sessionId: null, paneKey }))
  ]
  return starters.find(Boolean) ?? (starters.length > 0 ? null : undefined)
}

/** Every conversation a bot's agent had that one of these commands names, in any agent's spelling. */
const notedIn = (known: ReadonlyMap<string, string>, commands: readonly string[]): string[] =>
  [...known.keys()].flatMap((key) => {
    const id = key.startsWith(CONVERSATION) ? key.slice(CONVERSATION.length) : ''
    return id && commands.some((command) => command.includes(id)) ? [id] : []
  })

/** An agent that starts in a terminal, for the first time or again. */
export type TerminalStart = {
  paneKey: string | undefined
  workspaceId: string | null
  commands: readonly string[]
  /** What it goes on with; null where the command leaves out which conversation. */
  resumes: readonly (string | null)[]
}

/**
 * Who an agent in a terminal works for: who starts it now, else who opened that terminal before, or
 * had the conversation it goes on with. One that nothing is known of, in a project where a bot
 * opened an agent, counts as that bot's. Written down before anything runs in it.
 */
export function starterOfTerminalStart(start: TerminalStart): Starter {
  const { paneKey, workspaceId, commands, resumes } = start
  const starter = asked((from) => {
    const known = read(from.folder()).bots
    const now = starting.getStore()?.starter
    const before = now ?? (paneKey ? follow(from, { sessionId: null, paneKey }) : null)
    if (before) {
      return before
    }
    const ids = [...notedIn(known, commands), ...resumes]
    const had = ids.map((id) => (id === null ? undefined : starterOfConversation(from, id)))
    const ofBot = had.find(Boolean)
    const openedHere = workspaceId ? known.get(openedInKey(workspaceId)) : undefined
    return ofBot ?? (had.includes(undefined) && openedHere ? asStarter(openedHere) : null)
  })
  if (paneKey && starter) {
    write(paneKey, asNote(starter))
  }
  const opened = starter ?? starterOfTerminal(workspaceId)
  if (workspaceId && opened) {
    noteOpenedIn(workspaceId, opened)
  }
  return opened
}

function noteOpenedIn(workspaceId: string, starter: NonNullable<Starter>): void {
  const key = openedInKey(workspaceId)
  const was = source && read(source.folder()).bots.get(key)
  write(key, !was || was === asNote(starter) ? asNote(starter) : UNKNOWN)
}

/** An agent in a terminal says which conversation it has, also a new one after a clear. */
export function noteConversation(
  id: string,
  paneKey: string,
  workspaceId: string | undefined
): void {
  if (!source || seenInPane.get(paneKey) === id) {
    return
  }
  seenInPane.set(paneKey, id)
  const key = `${CONVERSATION}${id}`
  try {
    const known = read(source.folder()).bots
    const was = known.get(key)
    if (was && was !== OWNERS) {
      return
    }
    const starter = starterOfPane(paneKey)
    const bot = starter ? asNote(starter) : workspaceId && source.workspaceBot(workspaceId)
    if (bot) {
      write(key, bot)
    } else if (!was && workspaceId && known.has(openedInKey(workspaceId))) {
      write(key, OWNERS)
    }
  } catch (error) {
    seenInPane.delete(paneKey)
    console.warn('[bot-services] whose a conversation is could not be written down', error)
  }
}

/** A chat that goes on with what an agent did in a terminal keeps the limits of that one. */
export function noteChatGoesOnWith(sessionId: string, conversation: string): void {
  const starter = asked((from) =>
    read(from.folder()).bots.has(sessionId)
      ? null
      : (starterOfConversation(from, conversation) ?? null)
  )
  noteStartedFor(sessionId, starter)
}

/** Who last said what an automation of a project does; null: the owner, or it is from before this. */
export const starterOfAutomation = (id: string): Starter =>
  asked((from) => {
    if (makerNotKept.has(id)) {
      return 'unknown'
    }
    const known = read(from.folder())
    const key = automationKey(id)
    const note = known.bots.get(key)
    if (note) {
      return note === OWNERS ? null : asStarter(note)
    }
    return known.unread || isCutOff(known, key) ? 'unknown' : null
  })

export function noteAutomation(id: string, by: Starter): void {
  const key = automationKey(id)
  const isUnclear = source !== null && isCutOff(read(source.folder()), key)
  write(key, by === null && isUnclear ? OWNERS : asNote(by))
  makerNotKept.delete(id)
}

/** For a new one that can't be taken away again either: nobody's until its maker is written down. */
export const noteMakerNotKept = (id: string): void => void makerNotKept.add(id)

/** Who is written down as the starter of a chat in a bot's home: it can be another bot. */
export const starterInHome = (sessionId: string): Starter =>
  asked((from) => {
    const { bots } = read(from.folder())
    const note = chatsBefore(sessionId, createChatOrcaSessionIdResolver())
      .map((chat) => bots.get(chat))
      .find(Boolean)
    return note ? asStarter(note) : null
  })

/** Whether the bot started this chat outside its own home. */
export const isStartedElsewhereBy = (sessionId: string, botId: string): boolean =>
  !source?.homeBot(sessionId) && isSameStarter(starterOfChat(sessionId), { botId })

/** Who started a chat that is in no bot's home. */
export function starterOfChat(sessionId: string): Starter {
  return asked((from) => {
    const by = follow(from, { sessionId, paneKey: null })
    const root = createChatOrcaSessionIdResolver()(sessionId)
    return by ?? (read(from.folder()).lost && workerRow(from.db(), root) ? 'unknown' : null)
  })
}

/** Who starts an agent's terminal: the bot that made the workspace, or whose worker is being placed there now. */
export function starterOfTerminal(workspaceId: string | null): Starter {
  const now = starting.getStore()
  if (now?.starter) {
    return now.starter
  }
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
