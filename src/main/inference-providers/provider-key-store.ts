// The keys of the providers Bloom sets up, each sealed in a file of its own on the computer that uses it.
import { getSecretStore } from '#shared/secure-storage/secret-store'
import { managedProvider, MANAGED_PROVIDERS } from '#shared/inference-providers/inference-providers'
import type { ProviderKeysStatus } from '#shared/inference-providers/provider-keys'
import { createEncryptedApiKeyFileStore } from '../credentials/encrypted-api-key-file-store'
import {
  refuseCredentialSealedElsewhere,
  savedCredentialUnreadable
} from '../credentials/saved-credential-readability'

const MAX_KEY_LENGTH = 512

const stores = new Map(
  MANAGED_PROVIDERS.map(({ id, name }) => [
    id,
    createEncryptedApiKeyFileStore({
      fileName: `inference-provider-${id}.enc`,
      envelopePrefix: `bloom-inference-provider-${id}:v1:`,
      providerLabel: name,
      logScope: 'inference-providers'
    })
  ])
)

/** Read without waiting by the model lists; every look at the files renews it. */
const present = new Set<string>()
const changed = new Set<() => void>()

export const onProviderKeysChanged = (listener: () => void): (() => void) => {
  changed.add(listener)
  return () => changed.delete(listener)
}

function storeOf(providerId: string) {
  const provider = managedProvider(providerId)
  const store = stores.get(providerId)
  if (!provider || !store) {
    throw new Error('Bloom keeps no key for this provider.')
  }
  return { provider, store }
}

function note(providerId: string, has: boolean): void {
  if (present.has(providerId) !== has) {
    if (has) {
      present.add(providerId)
    } else {
      present.delete(providerId)
    }
    changed.forEach((listener) => listener())
  }
}

export const providerKeyPresent = (providerId: string): boolean => present.has(providerId)

/** These keys spend money, so they are never written where nothing can seal them. */
export async function saveProviderKey(providerId: string, key: string): Promise<void> {
  const { provider, store } = storeOf(providerId)
  const trimmed = key.trim()
  // Printable, in one piece: it goes into a request header.
  if (!/^[\x21-\x7e]+$/.test(trimmed) || trimmed.length > MAX_KEY_LENGTH) {
    throw new Error(`That is not a key of ${provider.name}.`)
  }
  if (!getSecretStore().isEncryptionAvailable()) {
    throw new Error(
      `This computer cannot keep a key safely, so the key of ${provider.name} was not saved.`
    )
  }
  if ((await savedCredentialUnreadable(store.envelopeFile())) === 'sealed-elsewhere') {
    refuseCredentialSealedElsewhere(`key of ${provider.name}`)
  }
  await store.save(trimmed)
  if ((await store.protection()) !== 'sealed') {
    await store.clear()
    note(providerId, false)
    throw new Error(`The key of ${provider.name} could not be sealed, so it was not saved.`)
  }
  note(providerId, true)
}

export async function forgetProviderKey(providerId: string): Promise<void> {
  await storeOf(providerId).store.clear()
  note(providerId, false)
}

export const hasProviderKey = (providerId: string): Promise<boolean> =>
  storeOf(providerId).store.has()

/** Null without one; throws a line without the key where it cannot be opened. */
export async function readProviderKey(providerId: string): Promise<string | null> {
  const { provider, store } = storeOf(providerId)
  const key = await store.read().catch(() => {
    throw new Error(
      `The key of ${provider.name} cannot be opened on this computer. Enter it again in Settings, Providers.`
    )
  })
  note(providerId, key !== null)
  return key
}

export async function providerKeysStatus(): Promise<ProviderKeysStatus> {
  const keys = await Promise.all(
    [...stores].map(async ([providerId, store]) => {
      const has = await store.has()
      const unreadable = has && (await savedCredentialUnreadable(store.envelopeFile()))
      note(providerId, has && !unreadable)
      return {
        providerId,
        key: !has ? ('none' as const) : unreadable ? ('unreadable' as const) : ('saved' as const)
      }
    })
  )
  return { canSeal: getSecretStore().isEncryptionAvailable(), keys }
}
