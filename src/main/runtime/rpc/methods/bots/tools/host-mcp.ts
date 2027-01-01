// bots.tools.setHostMcpServers: whether a bot's sessions also take its host's MCP server list. The
// choice lives on the bot's record, which the bot can't write (its home folder it can), and only who
// may choose on the page Services sets it, so a bot never grants itself the owner's servers.
import { BotToolsSetHostMcpServers } from '#shared/rpc-contract/bots-tools-params'
import { botHomeFolder } from '../../../../../bots/workspaces/bot-home'
import { advanceBotToolsEpoch } from '../../../../../bots/tools/bot-tools-revision'
import { changeBotServices, withLevel } from '../../../../../bots/services/bot-services-change'
import { botToolRelay } from '../../../../../bots/tool-relay/bot-tool-relay'
import { defineMethod } from '../../../core'
import { assertOwner, choosing } from './bots-services'
import { targetBot } from './tools-target'

export const BOT_TOOLS_HOST_MCP_METHODS = [
  defineMethod({
    name: 'bots.tools.setHostMcpServers',
    permission: 'workspace',
    share: 'not-shared',
    callers: { phone: 'execution-host', teammate: 'accountWide' },
    params: BotToolsSetHostMcpServers,
    handler: async (params, context) => {
      assertOwner(context)
      const target = targetBot(params, context)
      if (target.services) {
        // One switch for all is from before the choice for each: on gives each one Ask me first.
        const keys = (await botToolRelay.gate?.services(target))
          ?.filter(({ source }) => source === 'host')
          .map(({ key }) => key)
        const chosen = await changeBotServices(choosing(context), target.id, (services) =>
          (keys ?? []).reduce(
            (next, key) =>
              params.enabled && Object.hasOwn(next.levels, key)
                ? next
                : withLevel(next, key, params.enabled ? 'ask' : 'nothing'),
            services
          )
        )
        return { hostMcpServers: chosen.hostMcpServers === true }
      }
      let changed = false
      const bot = await context.runtime.parts.bots.records.update(target.id, (current) => {
        changed = (current.hostMcpServers === true) !== params.enabled
        return { hostMcpServers: params.enabled ? true : undefined }
      })
      // A tools change: the bot's running chats relaunch with it on their next turn.
      if (changed) {
        const home = botHomeFolder(bot)
        advanceBotToolsEpoch(home)
        if (!params.enabled) {
          await botToolRelay.revokeHostMcp(bot.id, home)
        }
      }
      return { hostMcpServers: bot.hostMcpServers === true }
    }
  })
]
