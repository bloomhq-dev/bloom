// What a bot may do with each service it can reach. The choice is the owner's, per bot and service,
// and the tool relay on the bot's computer keeps it; the words here are the same everywhere.
import * as z from 'zod'
import { lazyZodSchema } from '../../schema/lazy-zod-schema'

/** What the owner can choose. */
export const BOT_SERVICE_LEVELS = ['nothing', 'read', 'ask', 'all'] as const
export type BotServiceChoice = (typeof BOT_SERVICE_LEVELS)[number]
/** `before`: as it was before there was a choice, past the gate. Kept for bots older than the choice. */
export type BotServiceLevel = BotServiceChoice | 'before'

/** A service's id on its bot; also its address on the relay. */
export const BOT_SERVICE_KEY_PATTERN = /^(own|host)-[A-Za-z0-9_-]{22}$/

export const BotServicesSchema = lazyZodSchema(() =>
  z.object({
    /** A service that is not in here is Nothing, so a new one never starts with more. */
    levels: z.record(z.string().max(64), z.enum(['read', 'ask', 'all', 'before'])),
    /** It also gets what its owner set up in their own Claude, Codex or other agent. */
    owner: z.literal(true).optional()
  })
)
export type BotServices = z.infer<typeof BotServicesSchema>

/** A new bot, and one whose saved choice can't be read. */
export const NO_BOT_SERVICES: BotServices = { levels: {} }

/** Without a choice on its record, a bot is from before the choice and keeps all it has. */
export function botServiceLevel(services: BotServices | undefined, key: string): BotServiceLevel {
  return services
    ? Object.hasOwn(services.levels, key)
      ? services.levels[key]!
      : 'nothing'
    : 'before'
}

/** Whether the bot also gets what its owner set up in their own agent. */
export const keepsOwnerServices = (bot: { services?: BotServices }): boolean =>
  bot.services === undefined || bot.services.owner === true

/** The agents Bloom can start without what their owner set up in them. */
export const canLeaveOwnerServicesOut = (agent: string): boolean =>
  agent === 'claude' || agent === 'codex'

export const leavesOwnerServicesOut = (bot: { services?: BotServices }, agent: string): boolean =>
  !keepsOwnerServices(bot) && canLeaveOwnerServicesOut(agent)

/** What a tool does, as far as the owner has to know. `any`: whatever it is told, such as a script. */
export type ServiceToolKind = 'look' | 'change' | 'delete' | 'any'

export type ServiceToolView = {
  name: string
  title?: string
  kind: ServiceToolKind
  /** The owner said so; otherwise Bloom worked it out. */
  byOwner?: true
  /** Off until the owner looked: its words changed, or it came later. */
  off?: { why: 'changed' | 'new'; before?: string; now: string; seen: string }
}

export type BotServiceView = {
  key: string
  name: string
  /** The address, or the command without its secrets. */
  detail: string
  /** own: added to this bot. host: from the list of services of its computer. */
  source: 'own' | 'host'
  level: BotServiceLevel
  /** Needs a sign-in on the bot's computer before it does anything. */
  signIn?: true
  /** Known once the bot used it behind the gate. */
  tools?: ServiceToolView[]
}

/** A call that waits for the owner. */
/** What a field is when it is no text; the same signs can be either. */
export type ServiceFieldKind = 'number' | 'switch' | 'nothing' | 'parts'

export type BotServiceQuestion = {
  id: string
  service: string
  serviceName: string
  /** Where it goes, without secrets; absent from an older Bloom. */
  address?: string
  tool: string
  toolTitle?: string
  kind: ServiceToolKind
  /** Exactly what is sent, one line for each field. */
  fields: { name: string; value: string; kind?: ServiceFieldKind }[]
  at: number
  /** A yes can count for the rest of the agent's session. */
  wider?: true
  /** The bot no longer waits at the other end; a yes counts for its next try. */
  parked?: true
}

/** One line of what happened at the gate. */
export type BotServiceUse = {
  at: number
  serviceName: string
  tool: string
  /** `failed`: it went on, and no good answer came back. */
  what: 'looked' | 'changed' | 'allowed' | 'denied' | 'refused' | 'failed'
  times: number
}

/** What waits for the owner at one bot. */
export type BotServicesWaiting = {
  botId: string
  questions: BotServiceQuestion[]
  /** Tools that are off until the owner looked. */
  off: number
}

export type BotServicesView = {
  /** False: from before the choice, and it keeps all it has until the owner changes something. */
  chosen: boolean
  services: BotServiceView[]
  owner: {
    /** Whether it gets them now. */
    on: boolean
    /** Whether Bloom can leave them out for this agent. */
    canLeaveOut: boolean
    /** Absent until it was asked for. */
    names?: { name: string; plugin?: true }[]
    /** The list could not be read. */
    unknown?: true
  }
  questions: BotServiceQuestion[]
  lately: BotServiceUse[]
}

/** A paired device, and whether it may choose here as the window on the computer itself can. */
export type BotServicesDevice = {
  id: string
  /** As it called itself, so no proof of whose it is. */
  name: string
  pairedAt: number
  may: boolean
  /** The one that asks. */
  self?: true
}
export type BotServicesDevices = {
  /** Whether who asks may choose. */
  may: boolean
  /** Only for who may. */
  devices: BotServicesDevice[]
  /** Whether a program that names no chat or terminal gets the services; absent on an older host. */
  outside?: boolean
}
