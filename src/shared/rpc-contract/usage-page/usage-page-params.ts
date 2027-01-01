import * as z from 'zod'
import { lazyZodSchema } from '../../schema/lazy-zod-schema'

export const UsagePageReadParams = lazyZodSchema(() =>
  z.object({ period: z.enum(['now', 'month', 'quarter']) })
)
export const UsagePageSetReadingParams = lazyZodSchema(() => z.object({ on: z.boolean() }))
