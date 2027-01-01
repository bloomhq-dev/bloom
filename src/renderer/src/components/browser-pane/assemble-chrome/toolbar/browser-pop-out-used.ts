import { useSyncExternalStore } from 'react'
import { createListenerSet } from '#shared/collections/listener-set'

const STORAGE_KEY = 'bloom.browserPopOutUsed.v1'
const listeners = createListenerSet()
let used: boolean | null = null

function readUsed(): boolean {
  if (used === null) {
    try {
      used = localStorage.getItem(STORAGE_KEY) !== null
    } catch {
      used = false
    }
  }
  return used
}

/** The button says its name until it was pressed once. */
export function useBrowserPopOutUsed(): boolean {
  return useSyncExternalStore(listeners.subscribe, readUsed)
}

export function noteBrowserPopOutUsed(): void {
  if (readUsed()) {
    return
  }
  used = true
  try {
    localStorage.setItem(STORAGE_KEY, '1')
  } catch {
    // Without storage the name comes back after a restart.
  }
  listeners.notify()
}
