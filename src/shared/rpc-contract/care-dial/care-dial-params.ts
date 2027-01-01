import * as z from 'zod'
import { lazyZodSchema } from '../../schema/lazy-zod-schema'
import { CARE_STEPS } from '../../care-dial/care-dial'

const ID = lazyZodSchema(() => z.string().trim().min(1).max(500))
const Agent = lazyZodSchema(() => z.enum(['claude', 'codex']))

/** One chat, one bot, or the person's new chats with an agent. */
const Of = lazyZodSchema(() =>
  z.discriminatedUnion('kind', [
    z.object({ kind: z.literal('chat'), sessionId: ID }),
    z.object({ kind: z.literal('bot'), botId: ID }),
    z.object({ kind: z.literal('agent'), agent: Agent })
  ])
)

export const CareDialGetParams = lazyZodSchema(() => z.object({ of: Of }))
/** `step` null: the person chose the model themselves. */
export const CareDialSetParams = lazyZodSchema(() =>
  z.object({ of: Of, agent: Agent, step: z.enum(CARE_STEPS).nullable() })
)
