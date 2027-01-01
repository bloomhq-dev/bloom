// What a bot's agent gets to hear of its services at launch: none of those at Nothing, and the
// gate's address for the rest. The gate judges each call again, whatever the agent was told.
import type { BotToolServer } from '#shared/bot-tools'
import { botServiceLevel, type BotServices } from '#shared/bots/services/bot-services'

export type LaunchedServices = {
  servers: BotToolServer[]
  /** The servers reached through the gate, each with its key there. */
  gated: ReadonlyMap<BotToolServer, string>
}

export function servicesAtLaunch(
  services: BotServices | undefined,
  servers: readonly BotToolServer[],
  keyOf: (server: BotToolServer) => string | undefined
): LaunchedServices {
  if (!services) {
    return { servers: [...servers], gated: new Map() }
  }
  const gated = new Map<BotToolServer, string>()
  const given = servers.filter((server) => {
    const key = keyOf(server)
    const level = key === undefined ? 'nothing' : botServiceLevel(services, key)
    if (key !== undefined && level !== 'nothing' && level !== 'before') {
      gated.set(server, key)
    }
    return level !== 'nothing'
  })
  return { servers: given, gated }
}
