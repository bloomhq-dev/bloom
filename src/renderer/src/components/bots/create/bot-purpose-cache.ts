import { createContext, useSyncExternalStore } from 'react'
import { createListenerSet } from '#shared/collections/listener-set'

// Each listed bot row's purpose line (its SOUL.md description), as the row last showed it.
// The row's own reader keeps it current; the Bots search reads it so it never reads SOUL.md itself.
const purposes = new Map<string, string>()
let reader = getBotPurpose
const listeners = createListenerSet()

function publish(): void {
  reader = (key) => getBotPurpose(key)
  listeners.notify()
}

// A second row of the same bot can come and go while the first still says its purpose.
const holders = new Map<string, number>()

/** Keeps a row's purpose until the last row of its bot lets go. */
export function holdBotPurpose(key: string): () => void {
  holders.set(key, (holders.get(key) ?? 0) + 1)
  return () => {
    const left = (holders.get(key) ?? 1) - 1
    if (left > 0) {
      holders.set(key, left)
    } else {
      holders.delete(key)
      setBotPurpose(key, null)
    }
  }
}

/** Sets or clears a row's purpose, keyed by `botSidebarEntryKey`. */
export function setBotPurpose(key: string, purpose: string | null): void {
  if ((purposes.get(key) ?? null) === purpose) {
    return
  }
  if (purpose === null) {
    purposes.delete(key)
  } else {
    purposes.set(key, purpose)
  }
  publish()
}

/** Set around rows that are there for a moment, which take the purpose from here and read nothing. */
export const KnownBotPurposes = createContext<typeof getBotPurpose | null>(null)

function read(): typeof getBotPurpose {
  return reader
}

export function getBotPurpose(key: string): string | null {
  return purposes.get(key) ?? null
}

/** A consistent render revision without copying the rows' text on each arrival or removal. */
export function useBotPurposeReader(): typeof getBotPurpose {
  return useSyncExternalStore(listeners.subscribe, read)
}
