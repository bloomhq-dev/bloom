import { z } from 'zod'
import { CARE_STEPS } from '../care-dial/care-dial'
import { lazyZodSchema } from '../schema/lazy-zod-schema'
import { SECOND_LOOKS } from './team-roles'

const word = () => z.string().trim().min(1).max(512)

const TeamSetupSchema = lazyZodSchema(() =>
  z.union([
    z.object({ agent: word().optional(), step: z.enum(CARE_STEPS) }).strict(),
    z.object({ agent: word(), model: word().optional(), effort: word().optional() }).strict()
  ])
)

export const TeamRolesSchema = lazyZodSchema(() =>
  z.object({
    workers: TeamSetupSchema.optional(),
    small: TeamSetupSchema.optional(),
    secondLook: z.enum(SECOND_LOOKS).optional(),
    context: z.record(word(), z.number().int().positive()).optional()
  })
)
