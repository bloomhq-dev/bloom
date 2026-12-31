import { createEncryptedApiKeyFileStore } from '../credentials/encrypted-api-key-file-store'
import { getSecretStore } from '../../shared/secure-storage/secret-store'
import type { SandboxProviderId } from './sandbox-provider'

const storeFor = (id: SandboxProviderId) =>
  createEncryptedApiKeyFileStore({
    fileName: `sandbox-${id}-key.enc`,
    envelopePrefix: 'bloom-sandbox-key:v1:',
    providerLabel: id,
    logScope: 'sandbox-providers'
  })

/** These keys spend money, so unlike other keys here they are never written without the keychain. */
export async function saveSandboxKey(id: SandboxProviderId, key: string): Promise<void> {
  if (!getSecretStore().isEncryptionAvailable()) {
    throw new Error('The keychain of this Mac is not available, so the key was not saved.')
  }
  await storeFor(id).save(key)
}

export const readSandboxKey = (id: SandboxProviderId): Promise<string | null> => storeFor(id).read()
export const hasSandboxKey = (id: SandboxProviderId): Promise<boolean> => storeFor(id).has()
export const forgetSandboxKey = (id: SandboxProviderId): Promise<void> => storeFor(id).clear()
