// The one window over the whole app that the person put a built-in browser in.
import { useSyncExternalStore } from 'react'
import { isTabWindow } from '@/lib/workspace/ownership/window-ownership-client'
import { createListenerSet } from '#shared/collections/listener-set'
import type { Tab } from '#shared/workspace-layout/tab-groups/tab-types'

const STORAGE_KEY = 'bloom.ownBrowserWindow.v1'

export type OwnBrowserWindow = {
  browserTabId: string
  worktreeId: string
  /** Out of its own tab or split, and back to there; otherwise it goes to the card in the sidebar. */
  fromPane?: true
}

const listeners = createListenerSet()
let shown: OwnBrowserWindow | null = null
/** Pages that left the window and are still on their way to a quiet tab. */
const leaving = new Set<string>()
/** Pages in the Browser card of the right sidebar. */
let inCard: readonly string[] = []
const NONE: ReadonlySet<string> = new Set()
let outside = NONE
/** Whether the window holds the page; until then its pane stays, or the page would have no size for a moment. */
let drawn = false
let focusWanted = false
let takeFocus: (() => void) | null = null

const read = (): OwnBrowserWindow | null => shown

export function setOwnBrowserWindow(
  next: OwnBrowserWindow | null,
  { hasPane = true }: { hasPane?: boolean } = {}
): void {
  if (shown?.browserTabId === next?.browserTabId) {
    return
  }
  shown = next
  drawn = !hasPane
  remember(next)
  changed()
}

function changed(): void {
  const ids = [...leaving, ...inCard, ...(shown && drawn ? [shown.browserTabId] : [])]
  outside = ids.length > 0 ? new Set(ids) : NONE
  listeners.notify()
}

export function noteOwnBrowserWindowDrawn(browserTabId: string): void {
  if (shown?.browserTabId === browserTabId && !drawn) {
    drawn = true
    changed()
  }
}

export function setCardTabsOutsidePanes(browserTabIds: readonly string[]): void {
  if (browserTabIds.join() !== inCard.join()) {
    inCard = browserTabIds
    changed()
  }
}

function remember(place: OwnBrowserWindow | null): void {
  // Windows of one app share this storage.
  if (isTabWindow()) {
    return
  }
  try {
    if (place) {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(place))
    } else {
      localStorage.removeItem(STORAGE_KEY)
    }
  } catch {
    // Without storage the page is back in its pane after a restart.
  }
}

/** The page that was in the window when the app closed. */
export function readRememberedBrowserWindow(): OwnBrowserWindow | null {
  if (isTabWindow()) {
    return null
  }
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? 'null')
    return saved &&
      typeof saved === 'object' &&
      'browserTabId' in saved &&
      'worktreeId' in saved &&
      typeof saved.browserTabId === 'string' &&
      typeof saved.worktreeId === 'string'
      ? {
          browserTabId: saved.browserTabId,
          worktreeId: saved.worktreeId,
          ...('fromPane' in saved && saved.fromPane === true ? { fromPane: true } : {})
        }
      : null
  } catch {
    return null
  }
}

/** Keeps a page out of the panes until the returned stop runs, so none flashes up while its tab moves. */
export function holdOutsidePanes(browserTabId: string): () => void {
  leaving.add(browserTabId)
  changed()
  return () => {
    if (leaving.delete(browserTabId)) {
      changed()
    }
  }
}

/** Browser tabs that stand outside the panes: no pane, no tab and no placeholder is drawn for them. */
export const getTabsOutsidePanes = (): ReadonlySet<string> => outside

export function useTabsOutsidePanes(): ReadonlySet<string> {
  return useSyncExternalStore(listeners.subscribe, getTabsOutsidePanes, getTabsOutsidePanes)
}

export const isTabOutsidePanes = (tab: Pick<Tab, 'contentType' | 'entityId'>): boolean =>
  outside.size > 0 && tab.contentType === 'browser' && outside.has(tab.entityId)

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
