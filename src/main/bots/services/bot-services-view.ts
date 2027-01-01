// What the page Services shows of a bot, and honestly what goes past the gate too.
import {
  canLeaveOwnerServicesOut,
  type BotServicesView,
  type BotServicesWaiting,
  type BotServiceView,
  type ServiceToolView
} from '#shared/bots/services/bot-services'
import type { BotInheritedTool } from '#shared/bot-tools'
import { redactedBotToolDetail } from '../tools/bot-tool-redaction'
import { botOwnTools } from '../tools/bot-tools-file'
import { levelOf, type BotService, type ServiceBot } from './bot-service-list'
import type { ServiceGate } from './service-gate'
import { serviceTitle, toolKind } from './service-words'
import type { PinnedTool } from './service-pins'
import { withHiddenSigns } from './service-questions'

/** What of the tool's other words differs, each with the field it stands at. */
function differing(from: string | undefined, to: string | undefined): [string, string] {
  const [before, now] = [leavesOf(from), leavesOf(to)]
  const at = [...new Set([...before.keys(), ...now.keys()])].filter(
    (path) => before.get(path) !== now.get(path)
  )
  const lines = (leaves: ReadonlyMap<string, string>) =>
    at.map((path) => `${path}: ${leaves.get(path) ?? '–'}`).join('\n')
  return [lines(before), lines(now)]
}

/** Each text or value under its own place: `inputSchema › properties › title › description`. */
function leavesOf(json: string | undefined): Map<string, string> {
  const leaves = new Map<string, string>()
  const walk = (value: unknown, path: string): void => {
    if (typeof value === 'object' && value !== null && Object.keys(value).length > 0) {
      for (const [key, inner] of Object.entries(value)) {
        walk(inner, path ? `${path} › ${key}` : key)
      }
    } else {
      leaves.set(path, typeof value === 'string' ? value : JSON.stringify(value))
    }
  }
  try {
    walk(JSON.parse(json ?? '{}'), '')
  } catch {
    // Longer than what was kept: shown as the text it is.
    leaves.set('…', json ?? '')
  }
  return leaves
}

function changedWords(pin: PinnedTool): { before?: string; now: string } {
  const now = pin.off!.now
  if (pin.off!.why === 'new') {
    return { now: withHiddenSigns([now.text, now.more].filter(Boolean).join('\n')) }
  }
  const [was, is] = differing(pin.more, now.more)
  const words = (title: string | undefined, said: string, more: string) =>
    withHiddenSigns(
      [pin.title === now.title ? '' : (title ?? '–'), said, more].filter(Boolean).join('\n')
    )
  const [before, after] = [words(pin.title, pin.text, was), words(now.title, now.text, is)]
  return before === after ? { before, now: `${after}\n…` } : { before, now: after }
}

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
                  ...changedWords(pin)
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
  /** What the owner set up in their own agent; null when it can't be read, absent when not asked. */
  inherited?: readonly BotInheritedTool[] | null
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
      ...(inherited ? { names: [...inherited] } : {}),
      ...(inherited === null ? { unknown: true as const } : {})
    },
    questions: gate.questions.open(bot.id),
    lately: gate.lately(bot.id)
  }
}

/** Only what is known without asking a service or starting a program. */
export async function botServicesWaiting(
  gate: ServiceGate,
  bots: readonly ServiceBot[]
): Promise<BotServicesWaiting[]> {
  const all = await Promise.all(
    bots
      .filter((bot) => bot.services)
      .map(async (bot): Promise<BotServicesWaiting> => {
        const used = (await gate.services(bot)).filter(
          (service) => !['nothing', 'before'].includes(levelOf(bot, service))
        )
        return {
          botId: bot.id,
          questions: gate.questions.open(bot.id),
          off: used.reduce(
            (sum, { key }) =>
              sum +
              Object.values(gate.pins.tools(bot.id, key) ?? {}).filter((pin) => pin.off).length,
            0
          )
        }
      })
  )
  return all.filter(({ questions, off }) => questions.length > 0 || off > 0)
}
