// The owner changes what a bot may do. A bot from before the choice first gets all it has written
// down as it is, so choosing one thing takes nothing else away.
import type { Bot } from '#shared/bot-types'
import type { BotServiceChoice, BotServices } from '#shared/bots/services/bot-services'
import { mcpHostListFolder } from '../../mcp-servers/mcp-host-list-folder'
import { mcpServerEntriesForLaunch } from '../../mcp-servers/mcp-host-list-launch'
import { botHomeFolder } from '../workspaces/bot-home'
import { advanceBotToolsEpoch } from '../tools/bot-tools-revision'
import type { BotToolRelay } from '../tool-relay/bot-tool-relay'
import { levelOf, type BotService } from './bot-service-list'

/** The choice written out; for a bot from before it, everything as it was. */
export function writtenOut(bot: Bot, services: readonly BotService[]): BotServices {
  return (
    bot.services ?? {
      owner: true,
      levels: Object.fromEntries(
        services.flatMap((service) =>
          levelOf(bot, service) === 'nothing' ? [] : [[service.key, 'before' as const]]
        )
      )
    }
  )
}

export function withLevel(
  services: BotServices,
  key: string,
  level: BotServiceChoice
): BotServices {
  const { [key]: _was, ...levels } = services.levels
  return { ...services, levels: level === 'nothing' ? levels : { ...levels, [key]: level } }
}

/** The parts of the record that go together: with no service of the list, its token can't reach it. */
export const serviceUpdates = (
  services: BotServices
): Pick<Bot, 'services' | 'hostMcpServers'> => ({
  services,
  hostMcpServers: Object.keys(services.levels).some((key) => key.startsWith('host-'))
    ? true
    : undefined
})

type Records = {
  list(): readonly Bot[]
  update(
    botId: string,
    edit: (bot: Bot) => Pick<Bot, 'services' | 'hostMcpServers'> | null
  ): Promise<Bot>
}

/** What an old bot keeps is written out once, so a list that is not whole would take services away. */
async function assertWholeHostList(bot: Bot): Promise<void> {
  const list = await mcpServerEntriesForLaunch(bot.agent, { key: null }, mcpHostListFolder())
  if (list.entries.some(({ id }) => id === null)) {
    throw new Error(
      'A server in Settings › MCP servers was added outside Bloom. Save it there once, then choose here.'
    )
  }
}

/** A service without a sign-in goes to an agent as it is while it stays as before, so no key ends it. */
const isHeldBackNow = (before: BotServices, now: BotServices | undefined): boolean =>
  Object.entries(before.levels).some(
    ([key, level]) => level === 'before' && now?.levels[key] !== 'before'
  )

/** Saves the choice; what runs under the old one ends, and chats start again with the new. */
export async function changeBotServices(
  deps: {
    records: Records
    relay: BotToolRelay
    /** Ends what runs outside the bot's home with a service it got without the gate. */
    stopStarted?: (botId: string) => Promise<void>
  },
  botId: string,
  change: (services: BotServices) => BotServices,
  key?: string
): Promise<Bot> {
  const { records, relay } = deps
  const { gate } = relay
  const before = records.list().find((bot) => bot.id === botId)
  if (!gate || !before) {
    throw new Error('bot_not_found')
  }
  if (!before.services && before.hostMcpServers) {
    await assertWholeHostList(before)
  }
  const services = await gate.services(before)
  gate.keepSignIns(before, services, key)
  const bot = await records.update(botId, (current) =>
    serviceUpdates(change(writtenOut(current, services)))
  )
  gate.questions.drop(botId, key)
  relay.cutServices(botId)
  advanceBotToolsEpoch(botHomeFolder(bot))
  if (before.hostMcpServers && !bot.hostMcpServers) {
    await relay.revokeHostMcp(botId)
  }
  if (!before.services || isHeldBackNow(before.services, bot.services)) {
    await deps.stopStarted?.(botId)
  }
  return bot
}
