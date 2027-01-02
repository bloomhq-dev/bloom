import * as z from 'zod'
import { BOT_SERVICE_KEY_PATTERN, BOT_SERVICE_LEVELS } from '../bots/services/bot-services'
import { lazyZodSchema } from '../schema/lazy-zod-schema'

const BotId = z.string().min(1)
const Service = z.string().regex(BOT_SERVICE_KEY_PATTERN)
const ToolName = z.string().min(1).max(512)

export const BotServicesList = lazyZodSchema(() =>
  z.strictObject({
    botId: BotId,
    /** Also what the owner set up in their own agent, which starts that agent's program. */
    owner: z.boolean().optional()
  })
)

/** Every bot of this computer that waits for its owner here. */
export const BotServicesWaiting = lazyZodSchema(() => z.strictObject({}))

/** Which devices may choose here; with `allow`, after changing that for one; with `outside`, whether
 *  programs outside Bloom may ask for its services. */
export const BotServicesDevices = lazyZodSchema(() =>
  z.strictObject({
    allow: z.strictObject({ id: z.string().min(1).max(128), may: z.boolean() }).optional(),
    outside: z.boolean().optional()
  })
)

/** One thing the owner changes or answers; only a person can. */
export const BotServicesChange = lazyZodSchema(() =>
  z.discriminatedUnion('do', [
    z.strictObject({
      do: z.literal('level'),
      botId: BotId,
      service: Service,
      level: z.enum(BOT_SERVICE_LEVELS)
    }),
    /** Whether the bot also gets what its owner set up in their own agent. */
    z.strictObject({ do: z.literal('owner'), botId: BotId, on: z.boolean() }),
    z.strictObject({
      do: z.literal('answer'),
      botId: BotId,
      id: z.string().min(1).max(64),
      answer: z.enum(['once', 'session', 'no'])
    }),
    /** They looked at what these tools say now, each by the words they saw. */
    z.strictObject({
      do: z.literal('looked'),
      botId: BotId,
      service: Service,
      tools: z.array(z.strictObject({ name: ToolName, seen: z.string().max(64) })).max(1000)
    }),
    /** What a tool does, by the owner's word; null: as Bloom worked it out. */
    z.strictObject({
      do: z.literal('kind'),
      botId: BotId,
      service: Service,
      tool: ToolName,
      kind: z.enum(['look', 'change', 'delete', 'any']).nullable()
    })
  ])
)
export type BotServicesChangeParams = z.infer<typeof BotServicesChange>
