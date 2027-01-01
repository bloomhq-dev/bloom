// What a bot may do with a service, kept where its calls pass and not by words to the agent. Each
// call is judged by the owner's choice as it stands now. Nothing here is taken from the agent: not
// which tool is harmless, not that the owner said yes.
import type { IncomingMessage, ServerResponse } from 'node:http'
import type { BotServiceUse } from '#shared/bots/services/bot-services'
import { serviceDecision } from '#shared/bots/services/service-tool-kind'
import { normalizeMcpToolsListMessageAsync } from '#shared/mcp-servers/mcp-tools-list-jsonrpc'
import { isPlainRecord } from '#shared/validation/plain-record'
import type { McpCommandServer } from '../../mcp-servers/mcp-shared-process-servers'
import { fetchOverNodeHttp } from '../tool-relay/bot-tool-relay-loopback-fetch'
import { header, readBody, RelayRefusal } from '../tool-relay/bot-tool-relay-requests'
import { redactedBotToolDetail } from '../tools/bot-tool-redaction'
import { botServiceList, levelOf, type BotService, type ServiceBot } from './bot-service-list'
import {
  agentSession,
  answerInWords,
  answerJson,
  argumentTexts,
  idOf,
  only,
  onlyJudged,
  withOwnNumbers,
  withPlainId,
  OWN_PART,
  parseMessage,
  plainError,
  resultOf
} from './service-gate-messages'
import { passMessagesOn, type RpcMessage } from './service-messages'
import { comparedTool, ServicePins, type PinnedTool } from './service-pins'
import { ServiceQuestions } from './service-questions'
import { callKind, serviceTitle, toolKind } from './service-words'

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
  listMs?: number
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
/** What a client tells by itself, each with only what it is for: a notice is no way to send more. */
const NOTICES: Readonly<Record<string, readonly string[]>> = {
  'notifications/initialized': [],
  'notifications/cancelled': ['requestId'],
  'notifications/progress': ['progressToken', 'progress', 'total'],
  'notifications/roots/list_changed': []
}
/** These carry words of the agent to the service, so the owner sees them in Lately. */
const TOLD = new Set(['resources/read', 'prompts/get', 'completion/complete'])
const MAX_LIST_PAGES = 50
/** For the gate's own reading of a list; a service that never ends one holds up nobody else. */
const LIST_MS = 30_000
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
    id: { credentialId?: string; process?: string },
    /** The bot only started who asks. */
    started = false
  ): Promise<{ url?: string } | null> {
    const bots = this.deps.bots()
    const bot = bots?.find((each) => each.id === botId)
    if (!bot) {
      // A bot just made or removed elsewhere has its own checks; unread records open nothing.
      return bots === null || started ? null : {}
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
    const level = this.levelNow(reached)
    const { bot, service } = reached
    const session = header(req, 'mcp-session-id')
    let told: { tool: string; what: BotServiceUse['what'] } | null = null
    let message: RpcMessage | undefined
    let asked: RpcMessage | undefined
    if (req.method === 'POST') {
      message = parseMessage(await readBody(req))
      asked = message
      const method = typeof message.method === 'string' ? message.method : undefined
      if (level === 'before') {
        // As it was before there was a choice.
      } else if (method === undefined) {
        message = this.answerToService(message, reached)
      } else if (method === 'tools/call') {
        message = onlyJudged(message)
        const judged = await this.judge(message, reached, call)
        if ('refused' in judged) {
          answerInWords(res, message, judged.refused)
          return
        }
        told = judged
      } else if (method.startsWith('notifications/')) {
        const kept = NOTICES[method]
        if (!kept) {
          res.writeHead(202)
          res.end()
          return
        }
        message = { jsonrpc: '2.0', method, ...only(message.params, kept) }
      } else if (!PASSES.has(method)) {
        answerJson(res, {
          jsonrpc: '2.0',
          id: idOf(message),
          error: { code: -32601, message: 'Method not found' }
        })
        return
      } else if (method === 'tools/list') {
        await this.pinFirst(reached, call)
      } else if (TOLD.has(method)) {
        told = { tool: method, what: 'looked' }
      }
      if (method === 'initialize' && session !== undefined) {
        this.questions.endSession(bot.id, service.key, session)
      }
    } else if (req.method === 'DELETE' && session !== undefined) {
      this.questions.endSession(bot.id, service.key, session)
    }
    let answer: Response
    try {
      answer = await this.send(call, level === 'before' ? message : message && withPlainId(message))
    } catch (error) {
      if (told) {
        this.note(reached, told.tool, 'failed')
      }
      throw error
    }
    let isGood = answer.ok
    const given = answer.headers.get('mcp-session-id')
    await passMessagesOn(
      res,
      answer,
      (read) => {
        const each = asked ? withOwnNumbers(read, asked) : read
        if (each.id === message?.id) {
          isGood &&=
            each.error === undefined &&
            !(isPlainRecord(each.result) && each.result.isError === true)
        }
        return this.toAgent(each, reached, call)
      },
      signal,
      given === null ? undefined : agentSession(given, session)
    ).finally(() => {
      if (told) {
        this.note(reached, told.tool, isGood ? told.what : 'failed')
      }
    })
  }

  /**
   * The agent answers a question of the service, such as a form it asks to fill in. Nobody judged
   * those words, so below All it only gets to say no.
   */
  private answerToService(message: RpcMessage, reached: Reached): RpcMessage {
    const { jsonrpc, id, result, error } = message
    const says = isPlainRecord(result) ? Object.keys(result) : []
    const isPlain =
      result === undefined ||
      says.every((part) => part === 'roots') ||
      (isPlainRecord(result) &&
        says.every((part) => part === 'action') &&
        (result.action === 'decline' || result.action === 'cancel'))
    if (this.levelNow(reached) !== 'all' && !isPlain) {
      this.note(reached, 'answer', 'refused')
      return { jsonrpc, id, error: { code: -32603, message: 'The owner did not allow this.' } }
    }
    if (result !== undefined && !isPlain) {
      this.note(reached, 'answer', 'changed')
    }
    return {
      jsonrpc,
      id,
      ...(result === undefined ? { error: plainError(error) } : { result })
    }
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

  /** Why the call does not go on, for the agent to read, or what it is when it does. */
  private async judge(
    message: RpcMessage,
    reached: Reached,
    call: GateCall
  ): Promise<{ refused: string } | { tool: string; what: BotServiceUse['what'] }> {
    const params = isPlainRecord(message.params) ? message.params : {}
    const { name } = params
    const { bot, service } = reached
    const title = serviceTitle(service)
    if (
      typeof name !== 'string' ||
      (params.arguments !== undefined && !isPlainRecord(params.arguments))
    ) {
      return { refused: 'This call has no tool name, or its arguments are no object.' }
    }
    await this.pinFirst(reached, call)
    let pin = this.pinned(reached, name)
    if (!pin) {
      await this.readList(reached, call)
      pin = this.pinned(reached, name)
    }
    if (!pin) {
      return { refused: `${title} has no tool ${name}.` }
    }
    if (pin.off) {
      this.note(reached, name, 'refused')
      return {
        refused: `${title} changed what its tool ${name} says it does, so it is off until your owner has looked at it on the page Services. Tell them so; the other tools work.`
      }
    }
    const kind = callKind(pin, name, service, params.arguments)
    const decision = serviceDecision(asChoice(this.levelNow(reached)), kind)
    if (decision === 'refuse') {
      this.note(reached, name, 'refused')
      return {
        refused: `Your owner lets you only look things up in ${title}. ${name} may do more than that, so it did not run. They can change that on the page Services.`
      }
    }
    if (decision === 'pass') {
      return { tool: name, what: kind === 'look' ? 'looked' : 'changed' }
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
      return {
        refused: `This needs your owner’s yes, and they have not answered yet. Nothing was sent. Tell them it waits on the page Services. After their yes, make exactly the same call again.`
      }
    }
    if (answer === 'too-many') {
      return { refused: 'Too many of your calls wait for your owner already. Nothing was sent.' }
    }
    if (answer === 'too-long') {
      this.note(reached, name, 'refused')
      return {
        refused:
          'This is too long for your owner to read before a yes, so nothing was sent. Send it in smaller parts.'
      }
    }
    // They can have taken the service back, or looked at a changed tool, while this waited.
    const after = serviceDecision(asChoice(this.levelNow(reached)), kind)
    const still = this.pinned(reached, name)
    if (answer === 'no' || after === 'refuse' || still?.off || still?.hash !== pin.hash) {
      this.note(reached, name, 'denied')
      return {
        refused:
          'Your owner said no. Nothing was sent. Do not try another way around this; ask them what they want.'
      }
    }
    return { tool: name, what: 'allowed' }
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
    const shown = { ...message, result: { ...result, tools: tools.map(comparedTool) } }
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
    const limit = AbortSignal.timeout(this.deps.listMs ?? LIST_MS)
    const signal = AbortSignal.any([call.signal, limit])
    try {
      await this.readPages({ ...call, signal }, tools)
    } catch (error) {
      throw limit.aborted && !call.signal.aborted
        ? new RelayRefusal(504, 'The service did not finish saying what its tools are.')
        : error
    }
    if (this.pins.observe(reached.bot.id, reached.service.key, tools, true)) {
      this.deps.changed(reached.bot.id)
    }
  }

  private async readPages(call: GateCall, tools: unknown[]): Promise<void> {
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
        headers[name] = name === 'mcp-session-id' ? value.replace(OWN_PART, '') : value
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
