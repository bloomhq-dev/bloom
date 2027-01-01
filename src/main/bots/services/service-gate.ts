// What a bot may do with a service, kept where its calls pass and not by words to the agent. Each
// call is judged by the owner's choice as it stands now. Nothing here is taken from the agent: not
// which tool is harmless, not that the owner said yes.
import type { IncomingMessage, ServerResponse } from 'node:http'
import type { BotServiceUse, ServiceToolKind } from '#shared/bots/services/bot-services'
import {
  argumentsDelete,
  serviceDecision,
  serviceToolKind,
  toolNameWords
} from '#shared/bots/services/service-tool-kind'
import { botToolTitle } from '#shared/bots/tools/bot-tool-labels'
import { normalizeMcpToolsListMessageAsync } from '#shared/mcp-servers/mcp-tools-list-jsonrpc'
import { isPlainRecord } from '#shared/validation/plain-record'
import type { McpCommandServer } from '../../mcp-servers/mcp-shared-process-servers'
import { fetchOverNodeHttp } from '../tool-relay/bot-tool-relay-loopback-fetch'
import { header, readBody, RelayRefusal } from '../tool-relay/bot-tool-relay-requests'
import { redactedBotToolDetail } from '../tools/bot-tool-redaction'
import {
  botServiceList,
  catalogAppOf,
  levelOf,
  type BotService,
  type ServiceBot
} from './bot-service-list'
import {
  eventData,
  eventsOf,
  isEventStream,
  passMessagesOn,
  readWhole,
  type RpcMessage
} from './service-messages'
import { pinAsTool, ServicePins, type PinnedTool } from './service-pins'
import { ServiceQuestions } from './service-questions'

export type ServiceGateDeps = {
  /** The bots as saved now; null while they can't be read, which lets nothing through. */
  bots: () => readonly ServiceBot[] | null
  workspaceKey: (bot: ServiceBot) => string | null
  /** Where what the tools said is kept. */
  folder: () => string
  hostFolder?: () => string
  homeFolder?: (bot: ServiceBot) => string
  changed: (botId: string) => void
  holdMs?: number
}

type Reached = { bot: ServiceBot; service: BotService }
type Level = 'nothing' | 'read' | 'ask' | 'all' | 'before'
export type GateCall = {
  req: IncomingMessage
  res: ServerResponse
  /** The one-time address at which the relay adds the sign-in and goes to the service itself. */
  hop: () => string
  signal: AbortSignal
  normalizeForAntigravity: boolean
}

/** What MCP clients ask; anything else a service might understand stays out. */
const PASSES = new Set([
  'initialize',
  'ping',
  'server/discover',
  'tools/list',
  'resources/list',
  'resources/templates/list',
  'resources/read',
  'resources/subscribe',
  'resources/unsubscribe',
  'prompts/list',
  'prompts/get',
  'completion/complete',
  'logging/setLevel'
])
const FORWARDED_HEADERS = [
  'content-type',
  'accept',
  'user-agent',
  'mcp-session-id',
  'mcp-protocol-version',
  'last-event-id'
]
const MAX_LIST_PAGES = 50
const MAX_LATELY = 50

export class ServiceGate {
  readonly questions: ServiceQuestions
  private readonly kept: { folder: string; pins: ServicePins }[] = []
  private readonly firstLists = new Map<string, Promise<void>>()
  private readonly uses = new Map<string, BotServiceUse[]>()
  private listId = 0

  constructor(private readonly deps: ServiceGateDeps) {
    this.questions = new ServiceQuestions(deps.changed, Date.now, deps.holdMs)
  }

  get pins(): ServicePins {
    const folder = this.deps.folder()
    let known = this.kept.find((each) => each.folder === folder)
    if (!known) {
      known = { folder, pins: new ServicePins(folder) }
      this.kept.push(known)
    }
    return known.pins
  }

  lately = (botId: string): BotServiceUse[] => this.uses.get(botId) ?? []

  services(bot: ServiceBot): Promise<BotService[]> {
    const { workspaceKey, hostFolder, homeFolder } = this.deps
    return botServiceList(bot, workspaceKey(bot), hostFolder?.(), homeFolder?.(bot))
  }

  private bot(botId: string): ServiceBot {
    const bot = this.deps.bots()?.find((each) => each.id === botId)
    if (!bot) {
      throw new RelayRefusal(404, 'This bot has no such tool.')
    }
    return bot
  }

  /** The service behind a gated address. */
  async reach(botId: string, key: string): Promise<Reached> {
    const bot = this.bot(botId)
    const service = (await this.services(bot)).find((each) => each.key === key)
    if (!service || levelOf(bot, service) === 'nothing' || !this.hasOwnSignIn(bot, service)) {
      throw new RelayRefusal(404, 'Your owner has not given you this service.')
    }
    return { bot, service }
  }

  private hasOwnSignIn(bot: ServiceBot, { source, server, key }: BotService): boolean {
    return (
      source === 'host' ||
      !('url' in server) ||
      server.credential === undefined ||
      this.pins.ownsSignIn(bot.id, key, server.credential)
    )
  }

  /** At each choice of the owner: the sign-ins stay with the services that have them now. */
  keepSignIns(bot: ServiceBot, services: readonly BotService[], chosen?: string): void {
    const keys = new Set(services.map(({ key }) => key))
    for (const { source, server, key } of services) {
      if (source === 'own' && 'url' in server && server.credential !== undefined) {
        const now = this.pins.signInOf(bot.id, server.credential)
        if (now === undefined || (key === chosen && !keys.has(now))) {
          this.pins.giveSignIn(bot.id, key, server.credential)
        }
      }
    }
  }

  /**
   * An address from before the choice, which has no gate on it: open to a bot from before it, and for
   * a service its owner left as it was. Any other is refused, whoever still holds the address.
   * Answers the address the owner left open, which the sign-in must be for; null: not open.
   */
  async mayGoAround(
    botId: string,
    scope: 'bot' | 'host',
    id: { credentialId?: string; process?: string }
  ): Promise<{ url?: string } | null> {
    const bots = this.deps.bots()
    const bot = bots?.find((each) => each.id === botId)
    if (!bot) {
      // A bot just made or removed elsewhere has its own checks; unread records open nothing.
      return bots === null ? null : {}
    }
    if (!bot.services) {
      return {}
    }
    const found = (await this.services(bot)).find(
      ({ source, server, sharedProcess }) =>
        source === (scope === 'bot' ? 'own' : 'host') &&
        (id.process !== undefined
          ? sharedProcess === id.process
          : 'url' in server && server.credential === id.credentialId)
    )
    if (!found || levelOf(bot, found) !== 'before' || !this.hasOwnSignIn(bot, found)) {
      return null
    }
    return 'url' in found.server ? { url: found.server.url } : {}
  }

  async handle(reached: Reached, call: GateCall): Promise<void> {
    const { req, res, signal } = call
    const level = () => this.levelNow(reached)
    if (req.method !== 'POST') {
      const answer = await this.send(call, undefined)
      await passMessagesOn(res, answer, (message) => this.toAgent(message, reached, call), signal)
      return
    }
    let message = parseMessage(await readBody(req))
    const method = message.method
    if (method === 'tools/call' && level() !== 'before') {
      message = onlyJudged(message)
      const refused = await this.judge(message, reached, call)
      if (refused !== null) {
        answerInWords(res, message, refused)
        return
      }
    } else if (
      typeof method === 'string' &&
      !PASSES.has(method) &&
      method !== 'tools/call' &&
      !method.startsWith('notifications/')
    ) {
      answerJson(res, {
        jsonrpc: '2.0',
        id: idOf(message),
        error: { code: -32601, message: 'Method not found' }
      })
      return
    } else if (method === 'tools/list') {
      await this.pinFirst(reached, call)
    }
    const answer = await this.send(call, message)
    await passMessagesOn(res, answer, (each) => this.toAgent(each, reached, call), signal)
  }

  /** The commands the gate runs for a bot, each in the folder it ran in before. */
  async commandServers(botId: string): Promise<[string, McpCommandServer & { cwd?: string }][]> {
    const bot = this.bot(botId)
    return (await this.services(bot)).flatMap((service) => {
      const { server, source, key, folder } = service
      return 'url' in server || service.sharedProcess || levelOf(bot, service) === 'nothing'
        ? []
        : [[key, { ...server, ...(source === 'own' ? { cwd: folder } : {}) }]]
    })
  }

  private levelNow({ bot, service }: Reached): Level {
    const now = this.deps.bots()?.find((each) => each.id === bot.id)
    return now ? levelOf(now, service) : 'nothing'
  }

  /** Why the call does not go on, for the agent to read; null when it does. */
  private async judge(
    message: RpcMessage,
    reached: Reached,
    call: GateCall
  ): Promise<string | null> {
    const params = isPlainRecord(message.params) ? message.params : {}
    const { name } = params
    const { bot, service } = reached
    const title = serviceTitle(service)
    if (
      typeof name !== 'string' ||
      (params.arguments !== undefined && !isPlainRecord(params.arguments))
    ) {
      return 'This call has no tool name, or its arguments are no object.'
    }
    await this.pinFirst(reached, call)
    let pin = this.pinned(reached, name)
    if (!pin) {
      await this.readList(reached, call)
      pin = this.pinned(reached, name)
    }
    if (!pin) {
      return `${title} has no tool ${name}.`
    }
    if (pin.off) {
      this.note(reached, name, 'refused')
      return `${title} changed what its tool ${name} says it does, so it is off until your owner has looked at it on the page Services. Tell them so; the other tools work.`
    }
    const kind = callKind(pin, name, service, params.arguments)
    const decision = serviceDecision(asChoice(this.levelNow(reached)), kind)
    if (decision === 'refuse') {
      this.note(reached, name, 'refused')
      return `Your owner lets you only look things up in ${title}. ${name} may do more than that, so it did not run. They can change that on the page Services.`
    }
    if (decision === 'pass') {
      this.note(reached, name, kind === 'look' ? 'looked' : 'changed')
      return null
    }
    const answer = await this.questions.ask(
      {
        botId: bot.id,
        key: service.key,
        serviceName: title,
        address: redactedBotToolDetail(service.server),
        tool: name,
        ...(pin.title ? { toolTitle: pin.title } : {}),
        kind,
        args: params.arguments ?? {},
        session: header(call.req, 'mcp-session-id') ?? null
      },
      call.signal
    )
    call.signal.throwIfAborted()
    if (answer === 'waiting') {
      return `This needs your owner’s yes, and they have not answered yet. Nothing was sent. Tell them it waits on the page Services. After their yes, make exactly the same call again.`
    }
    if (answer === 'too-many') {
      return 'Too many of your calls wait for your owner already. Nothing was sent.'
    }
    if (answer === 'too-long') {
      this.note(reached, name, 'refused')
      return 'This is too long for your owner to read before a yes, so nothing was sent. Send it in smaller parts.'
    }
    // They can have taken the service back, or looked at a changed tool, while this waited.
    const after = serviceDecision(asChoice(this.levelNow(reached)), kind)
    const still = this.pinned(reached, name)
    if (answer === 'no' || after === 'refuse' || still?.off || still?.hash !== pin.hash) {
      this.note(reached, name, 'denied')
      return 'Your owner said no. Nothing was sent. Do not try another way around this; ask them what they want.'
    }
    this.note(reached, name, 'allowed')
    return null
  }

  private pinned({ bot, service }: Reached, name: string): PinnedTool | null {
    const tools = this.pins.tools(bot.id, service.key)
    return tools && Object.hasOwn(tools, name) ? tools[name]! : null
  }

  /** The agent may see only what it can use, in every message that carries a list of tools. */
  private async toAgent(message: RpcMessage, reached: Reached, call: GateCall): Promise<unknown> {
    const { result } = message
    if (
      !isPlainRecord(result) ||
      !Array.isArray(result.tools) ||
      this.levelNow(reached) === 'before'
    ) {
      return message
    }
    const { bot, service } = reached
    await this.pinFirst(reached, call)
    if (this.pins.observe(bot.id, service.key, result.tools)) {
      this.deps.changed(bot.id)
    }
    const level = asChoice(this.levelNow(reached))
    const tools = result.tools.filter((tool) => {
      const name = isPlainRecord(tool) ? tool.name : null
      const pin = typeof name === 'string' ? this.pinned(reached, name) : null
      return (
        pin !== null &&
        !pin.off &&
        serviceDecision(level, toolKind(pin, name as string, service)) !== 'refuse'
      )
    })
    const shown = { ...message, result: { ...result, tools } }
    return call.normalizeForAntigravity
      ? normalizeMcpToolsListMessageAsync(shown, undefined, call.signal)
      : shown
  }

  /** The whole first list, which the owner accepted by giving the service; later ones are compared. */
  private async pinFirst(reached: Reached, call: GateCall): Promise<void> {
    const { bot, service } = reached
    if (this.pins.tools(bot.id, service.key) || this.levelNow(reached) === 'before') {
      return
    }
    const key = `${bot.id}\0${service.key}`
    let reading = this.firstLists.get(key)
    if (!reading) {
      reading = this.readList(reached, call).finally(() => this.firstLists.delete(key))
      this.firstLists.set(key, reading)
    }
    await reading
  }

  /** Asks the service for its list itself, in the agent's session with it. */
  private async readList(reached: Reached, call: GateCall): Promise<void> {
    const tools: unknown[] = []
    let cursor: unknown
    for (let page = 0; page < MAX_LIST_PAGES; page += 1) {
      this.listId += 1
      const id = `bloom-list-${this.listId}`
      const answer = await this.send(call, {
        jsonrpc: '2.0',
        id,
        method: 'tools/list',
        ...(cursor === undefined ? {} : { params: { cursor } })
      })
      const result = await resultOf(answer, id)
      if (!result || !Array.isArray(result.tools)) {
        throw new RelayRefusal(502, 'The service did not say what its tools are.')
      }
      tools.push(...result.tools)
      cursor = result.nextCursor
      if (typeof cursor !== 'string') {
        if (this.pins.observe(reached.bot.id, reached.service.key, tools, true)) {
          this.deps.changed(reached.bot.id)
        }
        return
      }
    }
    throw new RelayRefusal(502, 'The service’s list of tools has no end.')
  }

  private send(call: GateCall, message: RpcMessage | undefined): Promise<Response> {
    const { req } = call
    const headers: Record<string, string> = {}
    for (const name of FORWARDED_HEADERS) {
      const value = header(req, name)
      if (value !== undefined) {
        headers[name] = value
      }
    }
    // Newer clients repeat the call in headers; they say what the gate read, not what the agent wrote.
    if (message && typeof message.method === 'string' && req.headers['mcp-method'] !== undefined) {
      const params = isPlainRecord(message.params) ? message.params : {}
      headers['mcp-method'] = message.method
      if (typeof params.name === 'string' && /^[\x21-\x7e]+$/.test(params.name)) {
        headers['mcp-name'] = params.name
      }
      const given = new Set(argumentTexts(params.arguments))
      for (const name of Object.keys(req.headers).filter((each) => each.startsWith('mcp-param-'))) {
        const value = header(req, name)
        if (value !== undefined && given.has(value)) {
          headers[name] = value
        }
      }
    }
    return fetchOverNodeHttp(call.hop(), {
      method: message ? 'POST' : req.method,
      headers: message ? { ...headers, 'content-type': 'application/json' } : headers,
      ...(message ? { body: JSON.stringify(message) } : {}),
      signal: call.signal
    })
  }

  private note({ bot, service }: Reached, tool: string, what: BotServiceUse['what']): void {
    const lines = this.uses.get(bot.id) ?? []
    const serviceName = serviceTitle(service)
    const last = lines[0]
    const at = Date.now()
    this.uses.set(
      bot.id,
      last && last.serviceName === serviceName && last.tool === tool && last.what === what
        ? [{ ...last, at, times: last.times + 1 }, ...lines.slice(1)]
        : [{ at, serviceName, tool, what, times: 1 }, ...lines].slice(0, MAX_LATELY)
    )
  }

  forget(botId: string): void {
    this.questions.drop(botId)
    this.pins.forget(botId)
    this.uses.delete(botId)
  }
}

const asChoice = (level: Level) => (level === 'before' ? 'nothing' : level)

export const serviceTitle = ({ server }: Pick<BotService, 'server'>): string =>
  catalogAppOf(server)?.name ?? botToolTitle(server.name)

/** What the tool does, by the owner's word or else worked out from its own. */
export function toolKind(pin: PinnedTool, name: string, service: BotService): ServiceToolKind {
  const app = catalogAppOf(service.server)
  return (
    pin.mark ??
    serviceToolKind(pinAsTool(name, pin), {
      known: app !== null,
      words: [...toolNameWords(app?.name ?? ''), ...toolNameWords(service.server.name)]
    })
  )
}

const callKind = (pin: PinnedTool, name: string, service: BotService, args: unknown) => {
  const kind = toolKind(pin, name, service)
  return kind !== 'any' && argumentsDelete(args, kind === 'look') ? 'delete' : kind
}

function parseMessage(body: Buffer): RpcMessage {
  let message: unknown
  try {
    message = JSON.parse(body.toString('utf8'))
  } catch {
    throw new RelayRefusal(400, 'This is no JSON.')
  }
  // Several calls in one body would each need their own answer; agents send them one by one.
  if (!isPlainRecord(message)) {
    throw new RelayRefusal(400, 'Send one message at a time.')
  }
  const { jsonrpc, id, method, params, result, error } = message
  return Object.fromEntries(
    Object.entries({ jsonrpc, id, method, params, result, error }).filter(
      ([, value]) => value !== undefined
    )
  )
}

/** Only what the gate looks at and the owner sees goes on; a call can carry more than its arguments. */
function onlyJudged({ jsonrpc, id, method, params }: RpcMessage): RpcMessage {
  const { name, arguments: args, _meta } = isPlainRecord(params) ? params : {}
  const token = isPlainRecord(_meta) ? _meta.progressToken : undefined
  const isToken = typeof token === 'number' || (typeof token === 'string' && token.length <= 64)
  return {
    jsonrpc,
    ...(id === undefined ? {} : { id }),
    method,
    params: {
      name,
      ...(args === undefined ? {} : { arguments: args }),
      ...(isToken ? { _meta: { progressToken: token } } : {})
    }
  }
}

const idOf = ({ id }: RpcMessage) => (typeof id === 'string' || typeof id === 'number' ? id : null)

function answerJson(res: ServerResponse, message: unknown): void {
  res.writeHead(200, { 'content-type': 'application/json' })
  res.end(JSON.stringify(message))
}

/** As the tool's own answer, which every agent reads; a protocol error many only log. */
function answerInWords(res: ServerResponse, message: RpcMessage, text: string): void {
  if (idOf(message) === null) {
    res.writeHead(202)
    res.end()
    return
  }
  answerJson(res, {
    jsonrpc: '2.0',
    id: idOf(message),
    result: { content: [{ type: 'text', text }], isError: true }
  })
}

async function resultOf(response: Response, id: string): Promise<RpcMessage | null> {
  const from = (value: unknown): RpcMessage | null =>
    isPlainRecord(value) && value.id === id && isPlainRecord(value.result) ? value.result : null
  if (!isEventStream(response)) {
    try {
      return from(JSON.parse(await readWhole(response)))
    } catch (error) {
      if (error instanceof SyntaxError) {
        return null
      }
      throw error
    }
  }
  for await (const event of eventsOf(response)) {
    const { data } = eventData(event)
    const result = data.trim() ? from(JSON.parse(data)) : null
    if (result) {
      return result
    }
  }
  return null
}

function argumentTexts(value: unknown, depth = 0): string[] {
  return depth > 6
    ? []
    : isPlainRecord(value) || Array.isArray(value)
      ? Object.values(value).flatMap((each) => argumentTexts(each, depth + 1))
      : [String(value)]
}
