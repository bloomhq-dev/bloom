import * as z from 'zod'
import { lazyZodSchema } from '../../schema/lazy-zod-schema'
import { CLOUD_PROVIDERS, MOST_CLOUD_MACHINES } from '../../cloud-machines/cloud-machines'

const ID = lazyZodSchema(() => z.string().trim().min(1).max(500))
const Provider = lazyZodSchema(() => z.enum(CLOUD_PROVIDERS))

/** `known`: what Bloom holds itself, without asking a provider again. */
export const CloudViewParams = lazyZodSchema(() => z.object({ known: z.boolean().optional() }))

export const CloudConnectParams = lazyZodSchema(() =>
  z.object({ provider: Provider, key: z.string().trim().min(8).max(500) })
)
export const CloudProviderParams = lazyZodSchema(() => z.object({ provider: Provider }))
export const CloudLimitsParams = lazyZodSchema(() =>
  z.object({
    provider: Provider,
    maxMachines: z.number().int().min(1).max(MOST_CLOUD_MACHINES),
    maxPerMonth: z.number().min(1).max(100_000).nullable()
  })
)
export const CloudProjectParams = lazyZodSchema(() => z.object({ provider: Provider, repoId: ID }))
export const CloudAgreeParams = lazyZodSchema(() =>
  z.object({ provider: Provider, repoId: ID, envFiles: z.boolean() })
)

const Of = lazyZodSchema(() =>
  z.union([z.object({ botId: ID }).strict(), z.object({ sessionId: ID }).strict()])
)
export const CloudWorkersOnGetParams = lazyZodSchema(() => z.object({ of: Of }))
export const CloudWorkersOnSetParams = lazyZodSchema(() =>
  z.object({
    of: Of,
    on: z.union([z.literal('here'), Provider, z.templateLiteral(['server:', z.string().min(1)])]),
    nextOnly: z.boolean()
  })
)

export const CloudJobParams = lazyZodSchema(() => z.object({ jobId: ID }))
export const CloudTaskParams = lazyZodSchema(() => z.object({ task: ID }))
export const CloudMachineParams = lazyZodSchema(() =>
  z.object({ provider: Provider, machineId: ID })
)
