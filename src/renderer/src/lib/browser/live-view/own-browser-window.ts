// The one window over the whole app that the person put a built-in browser in.
import { useSyncExternalStore } from 'react'
import { createListenerSet } from '#shared/collections/listener-set'

export type OwnBrowserWindow = { browserTabId: string; worktreeId: string }

const listeners = createListenerSet()
let shown: OwnBrowserWindow | null = null
let focusWanted = false
let takeFocus: (() => void) | null = null

const read = (): OwnBrowserWindow | null => shown

export function setOwnBrowserWindow(next: OwnBrowserWindow | null): void {
  if (shown?.browserTabId === next?.browserTabId) {
    return
  }
  shown = next
  listeners.notify()
}

export const getOwnBrowserWindow = read

export function useOwnBrowserWindow(): OwnBrowserWindow | null {
  return useSyncExternalStore(listeners.subscribe, read, read)
}

export function useIsInOwnBrowserWindow(browserTabId: string): boolean {
  const isIt = (): boolean => shown?.browserTabId === browserTabId
  return useSyncExternalStore(listeners.subscribe, isIt, isIt)
}

export function useOwnBrowserWindowOpen(): boolean {
  const isOpen = (): boolean => shown !== null
  return useSyncExternalStore(listeners.subscribe, isOpen, isOpen)
}

/** Gives the window the keyboard, now or as soon as it is drawn. */
export function focusOwnBrowserWindow(): void {
  if (takeFocus) {
    takeFocus()
  } else {
    focusWanted = true
  }
}

/** The drawn window says how it takes the keyboard, until the returned stop runs. */
export function offerOwnBrowserWindowFocus(take: () => void): () => void {
  takeFocus = take
  if (focusWanted) {
    focusWanted = false
    take()
  }
  return () => {
    if (takeFocus === take) {
      takeFocus = null
    }
  }
}
