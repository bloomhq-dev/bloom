import { appendFileSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { afterEach, beforeEach, expect, it } from 'vitest'
import type { Bot } from '#shared/bot-types'
import { NO_BOT_SERVICES } from '#shared/bots/services/bot-services'
import { sessionMcpLaunchTools } from '../../mcp-servers/session-mcp-launch'
import { withTerminalMcpServers } from '../../mcp-servers/terminal/terminal-mcp-launch'
import { OrchestrationDb } from '../../runtime/orchestration/db/orchestration-db'
import { createRootDispatch } from '../../runtime/orchestration/db/root-dispatch-test-fixture'
import { structuredWorkerProcessIncarnation } from '../../runtime/orchestration/terminal-authority/structured-sessions/structured-worker-incarnation'
import { botToolRelay } from '../tool-relay/bot-tool-relay'
import { botToolsPath } from '../tools/bot-tools-path'
import { hostServiceKey } from './bot-service-list'
import { configureStarters, noteStarted, rulesFor, starterOfChat } from './bot-that-started'
import { configureServiceGate } from './service-gate-source'

const id = (digit: string) => `${digit.repeat(8)}-1111-4111-8111-${digit.repeat(12)}`
const LEAD = id('a')
const WORKER = id('b')
const DEEPER = id('c')
const MINE = id('d')
const SHOP = { id: 'shop-entry-1', name: 'shop', url: 'https://shop.example/mcp' }
const PROJECT = { provider: 'claude', location: { workspaceId: 'repo::/work' } } as const

let root: string
let host: string
let bot: Bot
let db: OrchestrationDb

const start = () =>
  configureStarters({
    db: () => db,
    homeBot: (sessionId) => (sessionId === LEAD ? 'scout' : null),
    workspaceBot: () => null,
    bots: () => [bot],
    folder: () => join(root, 'kept')
  })

function newDispatch(handle: string): string {
  const run = db.runs.createRun({
    objective: 'work',
    coordinatorHandle: 'coord',
    coordinatorPaneKey: 'tab:11111111-1111-4111-8111-111111111111'
  })
  const task = db.tasks.createTask({ runId: run.id, spec: 'work' })
  return createRootDispatch(db, task.id, handle).id
}

/** `by` gives `worker` its first work. */
function dispatch(by: string, worker: string): void {
  const dispatchId = newDispatch(`h-${worker}`)
  db.db
    .prepare(
      `UPDATE dispatch_contexts SET creator_orca_session_id = ?, assignee_orca_session_id = ?,
       process_incarnation = ? WHERE id = ?`
    )
    .run(by, worker, structuredWorkerProcessIncarnation(worker), dispatchId)
}

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'started-by-bot-'))
  host = join(root, 'host')
  mkdirSync(dirname(botToolsPath(host)), { recursive: true })
  writeFileSync(botToolsPath(host), JSON.stringify({ servers: [SHOP] }))
  bot = {
    id: 'scout',
    agent: 'claude',
    folder: join(root, 'home'),
    services: NO_BOT_SERVICES
  } as unknown as Bot
  db = new OrchestrationDb(':memory:')
  start()
  configureServiceGate({
    bots: () => [bot],
    workspaceKey: () => null,
    folder: () => join(root, 'pins'),
    hostFolder: () => host,
    homeFolder: () => bot.folder,
    changed: () => {}
  })
})
afterEach(() => {
  botToolRelay.close()
  db.close()
  rmSync(root, { recursive: true, force: true })
})

const launch = async () => {
  const rules = rulesFor(starterOfChat(DEEPER))
  const given = typeof rules === 'string' ? null : rules
  const { tools } = await sessionMcpLaunchTools(given, PROJECT, root, {
    hostFolder: host,
    ...(given ? { startedFrom: bot.folder } : {})
  })
  return tools
}

it('gives the worker of a worker what its bot may, and nothing of the owner', async () => {
  noteStarted(WORKER, { sessionId: LEAD, paneKey: null })
  noteStarted(DEEPER, { sessionId: WORKER, paneKey: null })
  // Also after a restart of the app.
  start()
  const nothing = await launch()
  expect(nothing.servers).toEqual([])
  expect(nothing.ownerLeftOut).toBe(true)

  const key = hostServiceKey(SHOP.id)
  bot = { ...bot, hostMcpServers: true, services: { levels: { [key]: 'ask' } } }
  const some = await launch()
  expect(some.servers.map((server) => 'url' in server && server.url)).toEqual([
    expect.stringContaining(`/bot-services/${key}/mcp`)
  ])
})

it('follows a worker from before the note back to its bot, and leaves the owner’s own alone', () => {
  dispatch(LEAD, WORKER)
  dispatch(WORKER, DEEPER)
  dispatch(id('e'), MINE)
  expect(starterOfChat(DEEPER)).toEqual({ botId: 'scout' })
  expect(starterOfChat(MINE)).toBeNull()
  expect(rulesFor(null)).toBe('own')
})

it('gives nothing when who started it can’t be read, or its bot is gone', () => {
  dispatch(id('e'), MINE)
  mkdirSync(join(root, 'kept'), { recursive: true })
  appendFileSync(join(root, 'kept', 'started-by-bots.jsonl'), '{"session":"')
  start()
  expect(rulesFor(starterOfChat(MINE))).toBe('nothing')
  expect(rulesFor({ botId: 'gone' })).toBe('nothing')
  db.close()
  expect(rulesFor(starterOfChat(WORKER))).toBe('nothing')
  db = new OrchestrationDb(':memory:')
})

it('gives a terminal worker of the bot none of the computer’s services', async () => {
  const dispatchId = newDispatch('h-terminal')
  db.db
    .prepare('UPDATE dispatch_contexts SET creator_orca_session_id = ? WHERE id = ?')
    .run(LEAD, dispatchId)
  db.db
    .prepare(
      `INSERT INTO worker_dispatches (dispatch_id, stage, worktree_id) VALUES (?, 'terminal_creating', ?)`
    )
    .run(dispatchId, 'repo::/work')
  const open = (worktreeId: string) =>
    withTerminalMcpServers(
      {
        launchAgent: 'claude',
        command: 'claude',
        env: { HOME: root },
        envToDelete: [],
        shell: 'posix',
        cwd: root,
        worktreeId,
        connectionId: undefined,
        isFreshLaunch: true,
        codexHome: null
      },
      { hostFolder: host }
    )
  expect((await open('repo::/work')).command).toBe('claude')
  expect((await open('repo::/mine')).command).not.toBe('claude')
})
