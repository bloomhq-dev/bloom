import type { ProviderAccountsStatus } from './provider-accounts'

/** What a computer tells about its keys: never the key, not even a part of it. */
type ProviderKeyState = {
  providerId: string
  /** `unreadable`: saved under another sign-in of this computer, so it has to be entered again. */
  key: 'saved' | 'none' | 'unreadable'
}

export type ProviderKeysStatus = {
  /** False where nothing can seal a key; then none is taken. */
  canSeal: boolean
  keys: ProviderKeyState[]
}

/** `keys` is what a Bloom from before the accounts reads. */
export type InferenceProvidersStatus = ProviderKeysStatus & ProviderAccountsStatus
