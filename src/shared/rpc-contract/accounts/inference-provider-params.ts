import { z } from 'zod'
import { lazyZodSchema } from '../../schema/lazy-zod-schema'

// An account's id; a Bloom from before the accounts sends the provider's, which is its first account.
const providerId = () => z.string().min(1).max(64)
const name = () => z.string().trim().min(1).max(40)

export const InferenceProviderParams = lazyZodSchema(() =>
  z.strictObject({ providerId: providerId() })
)

export const InferenceProviderSaveKeyParams = lazyZodSchema(() =>
  z.strictObject({
    providerId: providerId(),
    key: z.string().trim().min(1).max(512),
    name: name().optional()
  })
)

/** Names a computer, never a key: this one reads its own and sends it over the paired connection. */
export const InferenceProviderGiveKeyParams = lazyZodSchema(() =>
  z.strictObject({ providerId: providerId(), environmentId: z.string().min(1).max(256) })
)

export const InferenceProviderNameParams = lazyZodSchema(() =>
  z.strictObject({ providerId: providerId(), name: name() })
)
