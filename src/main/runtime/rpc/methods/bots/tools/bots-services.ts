// bots.services.*: what each bot may do with each service. Its choices live on the bot's record, and
// only the owner makes them: in a window of Bloom here, or on a device that counts as theirs
// (owner-devices.ts). An `orca` command is refused whatever it claims, and so is a device that was
// paired by one. A bot that works as the owner can still write the files these choices are kept in.
import type { Bot } from '#shared/bot-types'
import {
  BotServicesChange,
  BotServicesDevices,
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
import { isPersonRpcCaller } from '../../../callers/rpc-caller-identity'
import { defineMethod, InvalidArgumentError, type RpcContext } from '../../../core'
import {
  allowOwnerDevice,
  mayChooseServices,
  ownerDevices
} from '../../../../../bots/services/owner-devices'
import { outsidePrograms, setOutsidePrograms } from '../../../../../bots/services/outside-programs'
import { stopAgentsStartedBy } from '../../../../../bots/chats/bot-pause-stop'
import { botToolsHome } from './bots-tools'
import { targetBot } from './tools-target'

/** The owner themselves, in a window here or on a device of theirs. */
const isOwner = (context: RpcContext): boolean =>
  mayChooseServices(context) &&
  (context.callerScope?.kind !== 'bot-share' || context.callerScope.viewedBy === 'owner')

/** For every way to choose what a bot may use, also the older switch for all at once. */
export function assertOwner(context: RpcContext): void {
  if (!isOwner(context)) {
    throw new InvalidArgumentError(
      isPersonRpcCaller(context)
        ? 'This device can’t choose here yet. Allow it on the page Services, in Bloom on the computer itself.'
        : 'Only your owner chooses this, on the page Services.'
    )
  }
}

const records = (context: RpcContext) => context.runtime.parts.bots.records

export const choosing = (context: RpcContext) => ({
  records: records(context),
  relay: botToolRelay,
  stopStarted: stopAgentsStartedBy
})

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
  await changeBotServices(choosing(context), bot.id, (services) => {
    if (before === undefined) {
      return withLevel(services, key, 'ask')
    }
    const { [before]: level, ...levels } = services.levels
    return { ...services, levels: level ? { ...levels, [key]: level } : levels }
  })
  // The notice of the write itself went out before this level was there.
  context.runtime.parts.bots.notifyBotsChanged({ botIds: [bot.id], kinds: ['settings'] })
}

export const CHANGE_BOT_SERVICES = defineMethod({
  name: 'bots.services.change',
  permission: 'workspace',
  share: 'not-shared',
  callers: { phone: 'execution-host', teammate: 'refused' },
  params: BotServicesChange,
  handler: async (params, context) => {
    assertOwner(context)
    const bot = targetBot(params, context)
    const gate = gateOf()
    const deps = choosing(context)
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
    name: 'bots.services.devices',
    permission: 'workspace',
    share: 'not-shared',
    callers: { phone: 'execution-host', teammate: 'refused' },
    params: BotServicesDevices,
    handler: async ({ allow, outside }, context) => {
      if (allow || outside !== undefined) {
        assertOwner(context)
        if (allow) {
          allowOwnerDevice(allow.id, allow.may)
        }
        if (outside !== undefined) {
          setOutsidePrograms(outside)
        }
        context.runtime.parts.bots.notifyBotsChanged({ kinds: ['settings'] })
      }
      const may = isOwner(context)
      const { caller } = context
      return {
        may,
        devices: may ? ownerDevices(caller?.kind === 'paired-device' ? caller.deviceId : null) : [],
        ...(may ? { outside: await outsidePrograms() } : {})
      }
    }
  }),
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
