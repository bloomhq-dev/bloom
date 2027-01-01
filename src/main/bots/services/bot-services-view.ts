// What the page Services shows of a bot, and honestly what goes past the gate too.
import {
  canLeaveOwnerServicesOut,
  type BotServicesView,
  type BotServiceView,
  type ServiceToolView
} from '#shared/bots/services/bot-services'
import type { BotInheritedTool } from '#shared/bot-tools'
import { redactedBotToolDetail } from '../tools/bot-tool-redaction'
import { botOwnTools } from '../tools/bot-tools-file'
import { levelOf, type BotService, type ServiceBot } from './bot-service-list'
import { serviceTitle, toolKind, type ServiceGate } from './service-gate'

function toolViews(
  gate: ServiceGate,
  bot: ServiceBot,
  service: BotService
): ServiceToolView[] | undefined {
  const pins = gate.pins.tools(bot.id, service.key)
  return (
    (pins &&
      Object.entries(pins)
        .map(([name, pin]): ServiceToolView => ({
          name,
          ...(pin.title ? { title: pin.title } : {}),
          kind: toolKind(pin, name, service),
          ...(pin.mark ? { byOwner: true as const } : {}),
          ...(pin.off
            ? {
                off: {
                  why: pin.off.why,
                  seen: pin.off.now.hash,
                  now: pin.off.now.text,
                  ...(pin.off.why === 'changed' ? { before: pin.text } : {})
                }
              }
            : {})
        }))
        .sort((a, b) => a.name.localeCompare(b.name))) ??
    undefined
  )
}

const needsSignIn = (service: BotService): boolean => {
  const [tool] = botOwnTools([service.server], service.folder, { unreadable: true })
  return (
    tool?.keyMissing === true || (tool?.signIn !== undefined && tool.signIn.state !== 'signed-in')
  )
}

export async function botServicesView(
  gate: ServiceGate,
  bot: ServiceBot,
  /** Null when what the owner set up in their own agent can't be read. */
  inherited: readonly BotInheritedTool[] | null
): Promise<BotServicesView> {
  const services = (await gate.services(bot)).map((service): BotServiceView => {
    const tools = toolViews(gate, bot, service)
    return {
      key: service.key,
      name: serviceTitle(service),
      detail: redactedBotToolDetail(service.server),
      source: service.source,
      level: levelOf(bot, service),
      ...(needsSignIn(service) ? { signIn: true as const } : {}),
      ...(tools ? { tools } : {})
    }
  })
  const canLeaveOut = canLeaveOwnerServicesOut(bot.agent)
  return {
    chosen: bot.services !== undefined,
    services,
    owner: {
      on: bot.services === undefined || bot.services.owner === true || !canLeaveOut,
      canLeaveOut,
      names: [...(inherited ?? [])],
      ...(inherited === null ? { unknown: true as const } : {})
    },
    questions: gate.questions.open(bot.id),
    lately: gate.lately(bot.id)
  }
}
