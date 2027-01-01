// bots.services.*: what each bot may do with each service. Its choices live on the bot's record,
// which the bot can't write, and only a person makes them: an agent's `orca` command is refused
// whatever it claims, so no bot gives itself more or says yes to itself.
import type { Bot } from '#shared/bot-types'
import {
  BotServicesChange,
  BotServicesList,
  BotServicesWaiting
} from '#shared/rpc-contract/bots-services-params'
import { botToolRelay } from '../../../../../bots/tool-relay/bot-tool-relay'
import { changeBotServices, withLevel } from '../../../../../bots/services/bot-services-change'
import { botServicesView, botServicesWaiting } from '../../../../../bots/services/bot-services-view'
import { ownServiceKey } from '../../../../../bots/services/bot-service-list'
import { inheritedTools } from '../../../../../bots/tools/bot-tools-host'
import { readBotToolServers } from '../../../../../bots/tools/bot-tools-file'
import { botHomeFolder } from '../../../../../bots/workspaces/bot-home'
import { defineMethod, InvalidArgumentError, type RpcContext } from '../../../core'
import { isPersonRpcCaller } from '../../../callers/rpc-caller-identity'
import { botToolsHome } from './bots-tools'
import { targetBot } from './tools-target'

/** The owner themselves, in a window or on their phone. */
const isOwner = (context: RpcContext): boolean =>
  isPersonRpcCaller(context) &&
  (context.callerScope?.kind !== 'bot-share' || context.callerScope.viewedBy === 'owner')

const records = (context: RpcContext) => context.runtime.parts.bots.records

function gateOf() {
  const { gate } = botToolRelay
  if (!gate) {
    throw new Error('runtime_unavailable')
  }
  return gate
}

async function viewOf(bot: Bot, context: RpcContext, owner = false) {
  if (!owner) {
    return botServicesView(gateOf(), bot)
  }
  const inherited = await botToolsHome(context.runtime, bot)
    .then(inheritedTools)
    .catch((error: unknown) => {
      console.warn('[bot-services] what the owner set up in their agent could not be read', error)
      return null
    })
  return botServicesView(gateOf(), bot, inherited)
}

/**
 * The owner added or changed a tool of a bot that has the choice: a new one starts at Ask me first,
 * and one they gave another address keeps its level. Added by the bot itself it stays at Nothing.
 */
export async function keepServiceLevel(
  context: RpcContext,
  bot: Bot,
  name: string,
  before?: string
): Promise<void> {
  const current = records(context)
    .list()
    .find((each) => each.id === bot.id)
  if (!isOwner(context) || !current?.services) {
    return
  }
  const server = (await readBotToolServers(botHomeFolder(bot))).find((each) => each.name === name)
  const key = server && ownServiceKey(server)
  if (key && 'url' in server && server.credential !== undefined) {
    gateOf().pins.giveSignIn(bot.id, key, server.credential)
  }
  if (!key || key === before || Object.hasOwn(current.services.levels, key)) {
    return
  }
  await changeBotServices(
    { records: records(context), relay: botToolRelay },
    bot.id,
    (services) => {
      if (before === undefined) {
        return withLevel(services, key, 'ask')
      }
      const { [before]: level, ...levels } = services.levels
      return { ...services, levels: level ? { ...levels, [key]: level } : levels }
    }
  )
}

export const CHANGE_BOT_SERVICES = defineMethod({
  name: 'bots.services.change',
  permission: 'workspace',
  share: 'not-shared',
  callers: { phone: 'execution-host', teammate: 'refused' },
  params: BotServicesChange,
  handler: async (params, context) => {
    if (!isOwner(context)) {
      throw new InvalidArgumentError('Only your owner chooses this, on the page Services.')
    }
    const bot = targetBot(params, context)
    const gate = gateOf()
    const deps = { records: records(context), relay: botToolRelay }
    let changed = bot
    if (params.do === 'level') {
      const { service, level } = params
      if (!(await gate.services(bot)).some((each) => each.key === service)) {
        throw new InvalidArgumentError('This bot no longer has this service.')
      }
      changed = await changeBotServices(
        deps,
        bot.id,
        (services) => withLevel(services, service, level),
        service
      )
    } else if (params.do === 'owner') {
      changed = await changeBotServices(
        deps,
        bot.id,
        ({ owner: _was, ...services }) => ({
          ...services,
          ...(params.on ? { owner: true as const } : {})
        }),
        // No service of its own changes by this, so no answer is lost.
        'owner'
      )
    } else if (params.do === 'answer') {
      if (!gate.questions.answer(bot.id, params.id, params.answer)) {
        throw new InvalidArgumentError('This question is no longer open.')
      }
    } else if (params.do === 'looked') {
      gate.pins.accept(
        bot.id,
        params.service,
        new Map(params.tools.map(({ name, seen }) => [name, seen]))
      )
    } else {
      gate.pins.mark(bot.id, params.service, params.tool, params.kind)
    }
    context.runtime.parts.bots.notifyBotsChanged({ botIds: [bot.id], kinds: ['settings'] })
    return viewOf(changed, context)
  }
})

export const BOT_SERVICES_METHODS = [
  defineMethod({
    name: 'bots.services.list',
    permission: 'workspace',
    share: 'not-shared',
    callers: { phone: 'execution-host', teammate: 'refused' },
    params: BotServicesList,
    handler: async (params, context) => viewOf(targetBot(params, context), context, params.owner)
  }),
  defineMethod({
    name: 'bots.services.waiting',
    permission: 'workspace',
    share: 'not-shared',
    callers: { phone: 'execution-host', teammate: 'refused' },
    params: BotServicesWaiting,
    handler: async (_params, context) => ({
      bots: await botServicesWaiting(gateOf(), records(context).list())
    })
  }),
  CHANGE_BOT_SERVICES
]
