// What an agent gets that a bot started in any way: a command, an automation, a copy, a terminal.
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { agentSessionRecordFixture } from '../../../shared/agent-session/lifecycle/records/agent-session-record.test-fixture'
import type { Bot } from '#shared/bot-types'
import { NO_BOT_SERVICES, type BotServices } from '#shared/bots/services/bot-services'
import { _resetSecretStoreForTests } from '#shared/secure-storage/secret-store'
import { AUTOMATION_AGENT_CALLER } from '../../automations/launch/automation-run-operation'
import type * as HostFolder from '../../mcp-servers/mcp-host-list-folder'
import { mcpServerConnection } from '../../mcp-servers/mcp-server-connection'
import { withTerminalMcpServers } from '../../mcp-servers/terminal/terminal-mcp-launch'
import { withSpawnTerminalMcpServers } from '../../mcp-servers/terminal/terminal-mcp-spawn-step'
import { setStructuredAgentSessionHost } from '../../native-chat/agent-session-wire/host/structured-agent-session-registry'
import { noteChatOfCommand, startingForCaller } from '../../runtime/rpc/callers/starting-for-caller'
import type { RpcContext } from '../../runtime/rpc/core'
import { agentLaunchSurfaceFactory } from '../../runtime/rpc/methods/agent-launch/agent-launch-surfaces'
import {
  automationRewrittenByOwner,
  changeWithMaker,
  keepAutomationMaker,
  keepMakerOfNew
} from '../../runtime/rpc/methods/automations/automation-maker'
import type * as Create from '../../runtime/rpc/methods/structured-sessions/creation/structured-agent-session-create'
import { hostServiceKey } from '../services/bot-service-list'
import { changeBotServices } from '../services/bot-services-change'
import {
  configureStarters,
  noteAutomation,
  noteChatGoesOnWith,
  noteConversation,
  noteStarted,
  starterOfAutomation,
  startingFor
} from '../services/bot-that-started'
import { setOutsidePrograms } from '../services/outside-programs'
import { configureServiceGate } from '../services/service-gate-source'
import { botToolRelay } from '../tool-relay/bot-tool-relay'
import {
  call,
  closeUpstreams,
  installFakeSealingStore,
  json,
  upstream
} from '../tool-relay/bot-tool-relay.test-fixtures'
import { changeBotToolCredentials, useBotToolCredentialsRoot } from '../tools/bot-tool-credentials'
import { botToolsPath } from '../tools/bot-tools-path'
import { stopAgentsStartedBy } from './bot-pause-stop'
import { botStructuredSessionWiring } from './bot-structured-session-wiring'

const where = vi.hoisted(() => ({ host: '', made: [] as string[] }))
vi.mock('../../mcp-servers/mcp-host-list-folder', async (original) => ({
  ...(await original<typeof HostFolder>()),
  mcpHostListFolder: () => where.host
}))
// Only the last step, the chat itself, is not made; its number is kept.
vi.mock(
  '../../runtime/rpc/methods/structured-sessions/creation/structured-agent-session-create',
  async (original) => ({
    ...(await original<typeof Create>()),
    createStructuredAgentSessionForWorktree: async (args: { envelope: { sessionId: string } }) => {
      where.made.push(args.envelope.sessionId)
      throw new Error('stop here')
    }
  })
)

const id = (digit: string) => `${digit.repeat(8)}-1111-4111-8111-${digit.repeat(12)}`
const LEAD = id('a')
const WORKER = id('b')
const COPY = id('c')
const SHOP = 'shop-entry-1'
const PROJECT = 'repo::/work'
type Context = Partial<RpcContext>
const FROM_BOT: Context = {
  caller: { kind: 'local-cli' },
  orchestrationCompatibilityEvidence: { agentSessionId: LEAD }
}
const UNNAMED: Context = { caller: { kind: 'local-cli' } }
const WINDOW: Context = { caller: { kind: 'desktop' } }

let root: string
let bots: Bot[]
let wiring: ReturnType<typeof botStructuredSessionWiring>

const writeShop = (server: object) =>
  writeFileSync(
    botToolsPath(where.host),
    JSON.stringify({ servers: [{ id: SHOP, name: 'shop', ...server }] })
  )
const runtime = {
  parts: {
    host: { requireStore: () => ({ getSettings: () => ({}) }) },
    chatHost: { ensureStructuredAgentSessionHost: async () => {} },
    bots: {
      records: { enabled: () => true, list: () => bots },
      lookAround: { botOfLook: () => null, botOfTidyUp: () => null }
    },
    catalog: { listRepos: () => [] }
  }
}
const contextOf = (context: Context) => ({ runtime, ...context }) as unknown as RpcContext
const launch = async (sessionId: string, workspaceId = PROJECT) => {
  const tools = await wiring.resolveSessionToolServers(
    { sessionId, provider: 'claude', location: { workspaceId } } as Parameters<
      typeof wiring.resolveSessionToolServers
    >[0],
    root,
    false,
    undefined
  )
  return tools
}
const given = async (sessionId: string, workspaceId?: string) =>
  (await launch(sessionId, workspaceId)).servers.map(({ name }) => name)
const start = async (context: Context) => {
  await agentLaunchSurfaceFactory(contextOf(context))
    .createStructuredSession({ worktreeId: PROJECT, agent: 'claude' } as Parameters<
      ReturnType<typeof agentLaunchSurfaceFactory>['createStructuredSession']
    >[0])
    .catch((error: Error) => {
      if (error.message !== 'stop here') {
        throw error
      }
    })
  return where.made.at(-1)!
}
const chatsAre = (rows: object[], more: object = {}) =>
  setStructuredAgentSessionHost({
    deps: {
      store: {
        getConversation: (at: string) =>
          rows.find((row) => 'sessionId' in row && row.sessionId === at),
        getRecord: (at: string) => rows.find((row) => 'sessionId' in row && row.sessionId === at),
        listConversations: () => rows,
        listRecords: () => rows,
        latestClearedFrom: () => null,
        listClearedFrom: () => []
      }
    },
    ...more
  } as unknown as Parameters<typeof setStructuredAgentSessionHost>[0])
const records = {
  list: () => bots,
  update: async (botId: string, edit: (bot: Bot) => Partial<Bot> | null) => {
    bots = bots.map((each) => (each.id === botId ? { ...each, ...edit(each) } : each))
    return bots.find((each) => each.id === botId)!
  }
}

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'bot-worker-'))
  where.host = join(root, 'host')
  where.made = []
  mkdirSync(dirname(botToolsPath(where.host)), { recursive: true })
  writeShop({ url: 'https://shop.example/mcp' })
  bots = [
    {
      id: 'scout',
      agent: 'claude',
      folder: join(root, 'home'),
      folderWorkspaceId: 'w',
      services: NO_BOT_SERVICES
    } as unknown as Bot
  ]
  configureStarters({
    db: () => null,
    homeBot: (sessionId) => (sessionId === LEAD ? 'scout' : null),
    workspaceBot: () => null,
    bots: () => bots,
    folder: () => join(root, 'kept')
  })
  configureServiceGate({
    bots: () => bots,
    workspaceKey: () => null,
    folder: () => join(root, 'pins'),
    hostFolder: () => where.host,
    homeFolder: (each) => each.folder,
    changed: () => {}
  })
  const unused: object = new Proxy(() => unused, { get: () => unused })
  wiring = botStructuredSessionWiring({
    store: () => ({ getBots: () => bots, getSettings: () => ({}), getRepos: () => [] }),
    lookAround: { botOfLook: () => null, botOfTidyUp: () => null },
    bots: unused,
    chats: unused,
    work: unused
  } as unknown as Parameters<typeof botStructuredSessionWiring>[0])
})
afterEach(async () => {
  setStructuredAgentSessionHost(null)
  _resetSecretStoreForTests()
  useBotToolCredentialsRoot(null)
  botToolRelay.close()
  await closeUpstreams()
  rmSync(root, { recursive: true, force: true })
})

it('starts a bot’s worker in a project with what the bot may, and again once the bot gets a choice', async () => {
  bots = [{ ...bots[0]!, services: undefined }]
  noteStarted(WORKER, { sessionId: LEAD, paneKey: null })
  expect(await given(WORKER)).toEqual(['shop'])
  expect(wiring.launchTools.outdated(WORKER)).toBe(false)
  const inProject = agentSessionRecordFixture()
  inProject.sessionId = WORKER
  inProject.location.workspaceId = PROJECT
  expect(wiring.sessionWorksAlone(inProject)).toBe(true)

  bots = [{ ...bots[0]!, services: NO_BOT_SERVICES }]
  expect(wiring.launchTools.outdated(WORKER)).toBe(true)
  expect(await wiring.launchTools.changed(WORKER)).toBe(true)
  expect(await launch(WORKER)).toMatchObject({ servers: [], ownerLeftOut: true })
  expect(await given(id('f'))).toEqual(['shop'])
})

it('gives a chat of a command what its chat may, and nothing when it names none that is here', async () => {
  const unknown = { ...UNNAMED, orchestrationCompatibilityEvidence: { agentSessionId: id('9') } }
  for (const context of [FROM_BOT, UNNAMED, unknown]) {
    expect(await given(await start(context))).toEqual([])
  }
  expect(await given(await start(WINDOW))).toEqual(['shop'])
  chatsAre([{ sessionId: id('e') }])
  const mine = { ...UNNAMED, orchestrationCompatibilityEvidence: { agentSessionId: id('e') } }
  expect(await given(await start(mine))).toEqual(['shop'])
  await noteChatOfCommand(contextOf(FROM_BOT), COPY)
  await noteChatOfCommand(contextOf(FROM_BOT), id('e'))
  expect([await given(COPY), await given(id('e'))]).toEqual([[], ['shop']])
})

it('runs an automation with what its maker may, also after a bot changed one of the owner', async () => {
  const automation = (name: string) => ({ id: name, prompt: 'Say hello' })
  const run = async (name: string) =>
    given(
      await startingFor(starterOfAutomation(name), () => start({ caller: AUTOMATION_AGENT_CALLER }))
    )
  await keepAutomationMaker(contextOf(FROM_BOT), LEAD, automation('of-bot'))
  await keepAutomationMaker(contextOf(UNNAMED), undefined, automation('of-nobody'))
  await keepAutomationMaker(contextOf(WINDOW), undefined, automation('mine'))
  expect(await run('of-bot')).toEqual([])
  expect(await run('of-nobody')).toEqual([])
  expect(await run('mine')).toEqual(['shop'])
  expect(await run('from-before')).toEqual(['shop'])

  const change = (updates: object) =>
    keepAutomationMaker(contextOf(FROM_BOT), LEAD, automation('mine'), updates)
  await change({ enabled: false, name: 'Later' })
  expect(await run('mine')).toEqual(['shop'])
  await change({ prompt: 'Buy it all' })
  expect(await run('mine')).toEqual([])

  const ofBot = automation('of-bot')
  automationRewrittenByOwner(contextOf(WINDOW), ofBot, { enabled: true })
  expect(await run('of-bot')).toEqual([])
  automationRewrittenByOwner(contextOf(WINDOW), ofBot, { prompt: 'What I want' })
  expect(await run('of-bot')).toEqual(['shop'])
})

it('gives a copy of a chat what the chat it came from may', async () => {
  noteStarted(WORKER, { sessionId: LEAD, paneKey: null })
  chatsAre([{ sessionId: WORKER }, { sessionId: COPY, forkedFrom: { sessionId: WORKER } }])
  expect(await given(COPY)).toEqual([])
})

it('gives a bot’s chat in the home of another bot no more than the first may', async () => {
  const levels = { [hostServiceKey(SHOP)]: 'all' as const }
  bots.push({
    ...bots[0]!,
    id: 'rich',
    folder: join(root, 'rich'),
    folderWorkspaceId: 'r',
    hostMcpServers: true,
    services: { levels }
  })
  expect(await given(id('f'), 'folder:r')).toEqual(['shop'])
  noteStarted(WORKER, { sessionId: LEAD, paneKey: null })
  expect(await given(WORKER, 'folder:r')).toEqual([])
})

it('gives an agent in a terminal a command opens nothing, and one the owner opens everything', async () => {
  const open = () =>
    withTerminalMcpServers({
      launchAgent: 'claude',
      command: 'claude',
      env: { HOME: root },
      envToDelete: [],
      shell: 'posix',
      cwd: root,
      worktreeId: PROJECT,
      connectionId: undefined,
      isFreshLaunch: true,
      codexHome: null
    })
  for (const context of [FROM_BOT, UNNAMED]) {
    expect((await startingForCaller(contextOf(context), open)).command).toBe('claude')
  }
  expect((await startingForCaller(contextOf(WINDOW), open)).command).not.toBe('claude')
})

it('takes the services from a worker that runs already at the first choice of its bot', async () => {
  const arrived: string[] = []
  const shop = await upstream((seen, res) => {
    const message = JSON.parse(seen.body)
    arrived.push(message.method)
    res.writeHead(200, { 'content-type': 'application/json' })
    res.end(JSON.stringify({ jsonrpc: '2.0', id: message.id, result: {} }))
  })
  useBotToolCredentialsRoot(join(root, 'credentials'))
  installFakeSealingStore()
  changeBotToolCredentials(
    where.host,
    new Map([['cred-shop-1', { url: shop.url, headers: { 'X-Api-Key': 'sk-made-up' } }]])
  )
  writeShop({ url: shop.url, credential: 'cred-shop-1' })
  bots = [{ ...bots[0]!, services: undefined }]
  noteStarted(WORKER, { sessionId: LEAD, paneKey: null })
  const use = ({ servers, env }: Awaited<ReturnType<typeof launch>>) => {
    const [server] = servers
    return call(server && 'url' in server ? server.url : '', {
      headers: { ...json, authorization: `Bearer ${Object.values(env)[0]}` },
      body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: {} })
    })
  }
  const [worker, mine] = [await launch(WORKER), await launch(id('f'))]
  await use(worker)
  expect(arrived).toHaveLength(1)

  const stopped: string[] = []
  chatsAre([{ sessionId: WORKER }, { sessionId: id('f') }], {
    hasSession: () => true,
    startingSessionIds: () => [],
    hasChildWorkOpen: () => false,
    mutations: { cancel: async () => null },
    releaseIdleSession: async (sessionId: string) => void stopped.push(sessionId)
  })
  await changeBotServices(
    { records, relay: botToolRelay, stopStarted: stopAgentsStartedBy } as Parameters<
      typeof changeBotServices
    >[0],
    'scout',
    () => NO_BOT_SERVICES
  )
  expect(stopped).toEqual([WORKER])
  await use(worker)
  expect(arrived).toHaveLength(1)
  await use(mine)
  expect(arrived).toHaveLength(2)
})

it('refuses a worker that asks for a service by command, and not the owner’s own agent', async () => {
  noteStarted(WORKER, { sessionId: LEAD, paneKey: null })
  const location = { workspaceId: PROJECT }
  chatsAre([
    { sessionId: WORKER, location },
    { sessionId: id('e'), location }
  ])
  const ask = (callerSessionId: string) =>
    mcpServerConnection(
      runtime as unknown as Parameters<typeof mcpServerConnection>[0],
      { id: SHOP, agent: 'cursor', workspaceId: PROJECT, callerSessionId },
      { folder: where.host }
    )
  await expect(ask(WORKER)).rejects.toThrow('doesn’t use')
  await expect(ask(id('9'))).rejects.toThrow('may use none')
  expect(await ask(id('e'))).toMatchObject({ on: true })
})

const pane = (digit: string) => `tab-${digit}:${id(digit)}`
const spawn = async (command: string, paneKey: string, asked?: string) =>
  (
    await withSpawnTerminalMcpServers(
      {
        args: { worktreeId: PROJECT },
        envToDelete: [],
        cwd: root,
        preAdoptedStablePane: false,
        launchCommand: asked ?? command,
        codexRuntime: undefined,
        expectedWslDistro: null,
        selectedCodexHomePath: null
      },
      {
        launchAgent: 'claude',
        command,
        env: { HOME: root, ORCA_PANE_KEY: paneKey },
        shell: 'posix',
        connectionId: undefined
      }
    )
  ).command!.includes('mcp')
const resume = (digit: string) => `claude --resume ${id(digit)}`

it('keeps the limits of a bot’s terminal when it comes back: there, in a new tab, after a restart, as a chat', async () => {
  const again = () =>
    configureStarters({
      db: () => null,
      homeBot: (sessionId) => (sessionId === LEAD ? 'scout' : null),
      workspaceBot: () => null,
      panesOf: (conversation) => (conversation === id('7') ? [pane('1')] : []),
      bots: () => bots,
      folder: () => join(root, 'kept')
    })
  again()
  expect(await spawn(resume('6'), pane('0'))).toBe(true)
  expect(await startingForCaller(contextOf(FROM_BOT), () => spawn('claude', pane('1')))).toBe(false)
  expect(await spawn('claude', pane('2'))).toBe(true)
  noteConversation(id('4'), pane('1'), PROJECT)
  noteConversation(id('5'), pane('2'), PROJECT)
  again()
  expect(await spawn('claude', pane('1'))).toBe(false)
  expect(await spawn(resume('4'), pane('3'))).toBe(false)
  // A resume that is not there any more starts fresh, in another tab.
  expect(await spawn('claude', pane('8'), resume('4'))).toBe(false)
  expect(await spawn(resume('7'), pane('9'))).toBe(false)
  // Nobody knows whose: a bot opened one here, so it counts as that bot's. The owner's is known.
  expect(await spawn(resume('8'), pane('a'))).toBe(false)
  expect(await spawn('claude --continue', pane('b'))).toBe(false)
  expect(await spawn(resume('5'), pane('c'))).toBe(true)
  noteConversation(id('5'), pane('1'), PROJECT)
  expect(await spawn(resume('5'), pane('d'))).toBe(false)

  noteChatGoesOnWith(COPY, id('4'))
  noteChatGoesOnWith(WORKER, id('6'))
  expect([await given(COPY), await given(WORKER)]).toEqual([[], ['shop']])
})

it('gives a program that names no chat and no terminal nothing until the owner turns that on, or had it', async () => {
  const ask = (workspaceId: string | null = PROJECT) =>
    mcpServerConnection(
      runtime as unknown as Parameters<typeof mcpServerConnection>[0],
      { id: SHOP, agent: 'cursor', workspaceId },
      { folder: where.host }
    )
  const kept = join(root, 'pins', 'outside-programs.json')
  await expect(ask()).rejects.toThrow('turn on “Programs outside Bloom” on the page Services')
  await expect(ask(null)).rejects.toThrow('Programs outside Bloom')
  // Letting Bloom into one more file later doesn't turn it on.
  const list = { servers: [{ id: SHOP, name: 'shop', url: 'https://shop.example/mcp' }] }
  writeFileSync(botToolsPath(where.host), JSON.stringify({ ...list, agentFiles: { cursor: true } }))
  await expect(ask()).rejects.toThrow('Programs outside Bloom')
  setOutsidePrograms(true)
  expect(await ask()).toMatchObject({ on: true })
  writeFileSync(kept, 'broken')
  await expect(ask()).rejects.toThrow('Programs outside Bloom')
  // Who let Bloom into Cursor's file before this switch was there keeps it.
  rmSync(kept)
  expect(await ask()).toMatchObject({ on: true })
})

it('stops a bot’s worker when a service goes from as before to something else, and not for another change', async () => {
  noteStarted(WORKER, { sessionId: LEAD, paneKey: null })
  const key = hostServiceKey(SHOP)
  const levels = { [key]: 'before' as const }
  bots = [{ ...bots[0]!, hostMcpServers: true, services: { levels } }]
  const stopped: string[] = []
  chatsAre([{ sessionId: WORKER }, { sessionId: id('f') }], {
    hasSession: () => true,
    startingSessionIds: () => [],
    hasChildWorkOpen: () => false,
    mutations: { cancel: async () => null },
    releaseIdleSession: async (sessionId: string) => void stopped.push(sessionId)
  })
  const change = (next: BotServices) =>
    changeBotServices(
      { records, relay: botToolRelay, stopStarted: stopAgentsStartedBy } as Parameters<
        typeof changeBotServices
      >[0],
      'scout',
      () => next
    )
  await change({ levels: { ...levels, 'host-other': 'ask' } })
  expect(stopped).toEqual([])
  await change({ levels: { [key]: 'read' } })
  expect(stopped).toEqual([WORKER])
})

it('runs an automation whose maker was cut off half way without services, until the owner writes it anew', async () => {
  const file = join(root, 'kept', 'started-by-bots.jsonl')
  const run = async (name: string) =>
    given(
      await startingFor(starterOfAutomation(name), () => start({ caller: AUTOMATION_AGENT_CALLER }))
    )
  const again = (text: string) => {
    mkdirSync(dirname(file), { recursive: true })
    writeFileSync(file, text)
    configureStarters({
      db: () => null,
      homeBot: () => null,
      workspaceBot: () => null,
      bots: () => bots,
      folder: () => join(root, 'kept')
    })
  }
  const rewrite = (name: string) =>
    automationRewrittenByOwner(
      contextOf(WINDOW),
      { id: name, prompt: 'Say hello' },
      { prompt: 'What I want' }
    )
  again('{"session":"automation:of-bot","bo')
  expect([await run('of-bot'), await run('mine')]).toEqual([[], ['shop']])
  again('{"session":"automation:of-')
  expect([await run('of-bot'), await run('mine')]).toEqual([[], ['shop']])
  rewrite('of-bot')
  const text = readFileSync(file, 'utf8')
  again(text)
  expect(await run('of-bot')).toEqual(['shop'])
  // A later note of a bot that is cut off counts over the owner's.
  again(`${text}{"session":"automation:of-bot"`)
  expect(await run('of-bot')).toEqual([])
})

it('takes a bot’s new automation away when its maker can not be written down, or gives it nothing', async () => {
  const run = async (name: string) =>
    given(
      await startingFor(starterOfAutomation(name), () => start({ caller: AUTOMATION_AGENT_CALLER }))
    )
  expect(await run('from-before')).toEqual(['shop'])
  // A file where the folder should be fails the same on every system.
  writeFileSync(join(root, 'kept'), '')
  const removed: string[] = []
  const keep = (name: string, remove: () => Promise<unknown>) =>
    keepMakerOfNew(contextOf(FROM_BOT), LEAD, { id: name, prompt: 'Say hello' }, remove)
  await expect(keep('goes', async () => removed.push('goes'))).rejects.toThrow()
  expect(removed).toEqual(['goes'])
  const full = async () => {
    throw new Error('disk full')
  }
  await expect(keep('stays', full)).rejects.toThrow('kept')
  rmSync(join(root, 'kept'))
  expect(await run('stays')).toEqual([])
})

it('leaves the owner’s automation its services when a change of a bot fails, and not when one of two went through', async () => {
  const stored = { id: 'mine', prompt: 'Say hello', updatedAt: 1 }
  const automations = { show: () => stored }
  const context = {
    ...FROM_BOT,
    runtime: { parts: { ...runtime.parts, commands: { automations } } }
  } as unknown as RpcContext
  const run = async () =>
    given(
      await startingFor(starterOfAutomation('mine'), () =>
        start({ caller: AUTOMATION_AGENT_CALLER })
      )
    )
  const change = (save: () => Promise<unknown>) =>
    changeWithMaker(context, LEAD, { ...stored }, { prompt: 'Buy it all' }, save)
  const refuse = async () => {
    throw new Error('refused')
  }
  await expect(change(refuse)).rejects.toThrow('refused')
  expect(await run()).toEqual(['shop'])

  // Another change of the bot is still under way as this one fails.
  let save = (): void => {}
  const slow = change(() => new Promise<void>((done) => (save = done)))
  await expect(change(refuse)).rejects.toThrow('refused')
  expect(await run()).toEqual([])
  save()
  await slow
  noteAutomation('mine', null)

  // Saved, and failed after that.
  const late = change(async () => {
    stored.prompt = 'Buy it all'
    throw new Error('late')
  })
  await expect(late).rejects.toThrow('late')
  expect(await run()).toEqual([])
})
