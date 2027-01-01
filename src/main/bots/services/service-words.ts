// What a service is called and what one of its tools does, in the gate's own reading.
import type { ServiceToolKind } from '#shared/bots/services/bot-services'
import {
  argumentsDelete,
  serviceToolKind,
  toolNameWords
} from '#shared/bots/services/service-tool-kind'
import { botToolTitle } from '#shared/bots/tools/bot-tool-labels'
import { catalogAppOf, type BotService } from './bot-service-list'
import { pinAsTool, type PinnedTool } from './service-pins'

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

export const callKind = (pin: PinnedTool, name: string, service: BotService, args: unknown) => {
  const kind = toolKind(pin, name, service)
  return kind !== 'any' && argumentsDelete(args, kind === 'look') ? 'delete' : kind
}
