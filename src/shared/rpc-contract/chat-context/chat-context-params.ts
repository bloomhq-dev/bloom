import * as z from 'zod'
import { lazyZodSchema } from '../../schema/lazy-zod-schema'
import { CONTEXT_SIZES } from '../../team/context-sizes'

const ID = lazyZodSchema(() => z.string().trim().min(1).max(500))

export const ChatContextGetParams = lazyZodSchema(() => z.object({ sessionId: ID }))
/** `size` null: what the agent gives the model itself; `team`: what the Team page says, again. */
export const ChatContextSetParams = lazyZodSchema(() =>
  z.object({
    sessionId: ID,
    model: ID,
    size: z.union([z.literal(CONTEXT_SIZES), z.literal('team'), z.null()])
  })
)
