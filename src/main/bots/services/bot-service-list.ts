// The services a bot can reach through Bloom: its own, and its computer's list. The owner's own agent
// config is no part of it; the page names those apart.
import { createHash } from 'node:crypto'
import type { Bot } from '#shared/bot-types'
import type { BotToolServer } from '#shared/bot-tools'
import { botServiceLevel, type BotServiceLevel } from '#shared/bots/services/bot-services'
import { BOT_MCP_APPS, botMcpAppUrlPlace } from '#shared/bots/connectors/bot-mcp-apps'
import { COMPOSIO_SESSION_MCP_URL } from '#shared/composio/composio-apps'
import { mcpHostListFolder } from '../../mcp-servers/mcp-host-list-folder'
import { mcpServerEntriesForLaunch } from '../../mcp-servers/mcp-host-list-launch'
import { readBotToolServers } from '../tools/bot-tools-file'
import { botHomeFolder } from '../workspaces/bot-home'

export type ServiceBot = Pick<
  Bot,
  'id' | 'agent' | 'folder' | 'folderWorkspaceId' | 'projectId' | 'hostMcpServers' | 'services'
>

export type BotService = {
  key: string
  source: 'own' | 'host'
  server: BotToolServer
  /** The folder its saved sign-in is kept for. */
  folder: string
  /** Its id in the computer's list. */
  hostId?: string
  /** The computer's list runs it once for every session. */
  sharedProcess?: string
}

const digest = (value: unknown): string =>
  createHash('sha256').update(JSON.stringify(value)).digest('base64url').slice(0, 22)

/**
 * A bot can write its own tools file, so what it points at is part of the key: another address or
 * command under a known name is another service, and starts with Nothing.
 */
export function ownServiceKey(server: BotToolServer): string {
  const target =
    'url' in server
      ? // Composio makes a new address for the same sign-ins now and then.
        COMPOSIO_SESSION_MCP_URL.test(server.url)
        ? ['composio']
        : ['url', server.url]
      : ['command', server.command, server.args, server.env ?? {}]
  return `own-${digest([server.name, ...target])}`
}

export const hostServiceKey = (id: string): string => `host-${digest(id)}`

/** Every service the bot could get, whatever its level. */
export async function botServiceList(
  bot: ServiceBot,
  workspaceKey: string | null,
  hostFolder = mcpHostListFolder(),
  folder = botHomeFolder(bot)
): Promise<BotService[]> {
  const [own, host] = await Promise.all([
    readBotToolServers(folder),
    mcpServerEntriesForLaunch(bot.agent, { key: workspaceKey }, hostFolder).catch(() => null)
  ])
  return [
    ...own.map((server): BotService => ({
      key: ownServiceKey(server),
      source: 'own',
      server,
      folder
    })),
    ...(host?.entries ?? []).flatMap(({ id, server }): BotService[] => {
      const shared = host?.sharedProcesses.get(server.name)
      // An entry without an id was written outside Bloom; the list gives it one when it is next saved.
      return id === null
        ? []
        : [
            {
              key: hostServiceKey(id),
              source: 'host',
              server,
              folder: hostFolder,
              hostId: id,
              ...(shared ? { sharedProcess: shared } : {})
            }
          ]
    })
  ]
}

export function levelOf(
  bot: ServiceBot,
  service: Pick<BotService, 'key' | 'source'>
): BotServiceLevel {
  return !bot.services && service.source === 'host' && bot.hostMcpServers !== true
    ? 'nothing'
    : botServiceLevel(bot.services, service.key)
}

/** The app of Bloom's own catalog at this address; its labels may be believed beside its names. */
export function catalogAppOf(server: BotToolServer): { id: string; name: string } | null {
  if (!('url' in server) || !server.url.startsWith('https://')) {
    return null
  }
  const { url } = server
  return (
    BOT_MCP_APPS.find((app) => {
      const place = botMcpAppUrlPlace(app, url)
      // A typed host is not the vendor's own.
      return app.variable
        ? place !== null && (place.isDefault || 'choices' in app.variable)
        : new URL(app.url).href === new URL(url).href
    }) ?? null
  )
}
