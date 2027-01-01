// The window over a chat that shows a live page, and where that page is drawn.
import { useSyncExternalStore } from 'react'
import { createListenerSet } from '#shared/collections/listener-set'

export type LiveBrowserWindowState = {
  /** `small`: only the label, which then also stays after the agent is done. */
  view: 'open' | 'small'
  pageId: string
}

/** A window that draws a page: the page's own pane goes to this CSS anchor, without being moved in the DOM. */
export type LiveBrowserFloat = {
  owner: string
  anchorName: string
  /** The person's own window over the whole app: they use the page there, also while its tab is in front. */
  own?: true
  /** The Browser card in the right sidebar; folded it keeps the page's size, out of sight. */
  card?: 'opening' | 'open' | 'folding' | 'folded'
}

const listeners = createListenerSet()
const windows = new Map<string, LiveBrowserWindowState>()
const floats = new Map<string, { worktreeId: string; float: LiveBrowserFloat }>()
/** Pages the person put beside a chat, by page: they keep the window's controls there. */
const beside = new Map<string, string>()

export function setLiveBrowserWindow(
  sessionId: string,
  state: LiveBrowserWindowState | null
): void {
  const previous = windows.get(sessionId)
  if (state ? previous?.view === state.view && previous.pageId === state.pageId : !previous) {
    return
  }
  if (state) {
    windows.set(sessionId, state)
  } else {
    windows.delete(sessionId)
  }
  listeners.notify()
}

export function useLiveBrowserWindow(sessionId: string): LiveBrowserWindowState | null {
  const read = (): LiveBrowserWindowState | null => windows.get(sessionId) ?? null
  return useSyncExternalStore(listeners.subscribe, read, read)
}

/** Draws a browser tab in a window until the returned stop runs; the newest window has it. */
export function floatBrowserTab(
  browserTabId: string,
  worktreeId: string,
  float: LiveBrowserFloat
): () => void {
  floats.set(browserTabId, { worktreeId, float })
  listeners.notify()
  return () => {
    if (floats.get(browserTabId)?.float === float) {
      floats.delete(browserTabId)
      listeners.notify()
    }
  }
}

export function useFloatedBrowserTab(browserTabId: string | null): LiveBrowserFloat | null {
  const read = (): LiveBrowserFloat | null =>
    browserTabId ? (floats.get(browserTabId)?.float ?? null) : null
  return useSyncExternalStore(listeners.subscribe, read, read)
}

export function useWorktreeFloatsBrowserTab(worktreeId: string): boolean {
  const read = (): boolean => {
    for (const each of floats.values()) {
      if (each.worktreeId === worktreeId) {
        return true
      }
    }
    return false
  }
  return useSyncExternalStore(listeners.subscribe, read, read)
}

export function setBrowserPageBeside(pageId: string, sessionId: string | null): void {
  if ((beside.get(pageId) ?? null) === sessionId) {
    return
  }
  if (sessionId) {
    beside.set(pageId, sessionId)
  } else {
    beside.delete(pageId)
  }
  listeners.notify()
}

export function useBrowserPageBeside(pageId: string | null): string | null {
  const read = (): string | null => (pageId ? (beside.get(pageId) ?? null) : null)
  return useSyncExternalStore(listeners.subscribe, read, read)
}

export function forgetLiveBrowserWindowPage(pageId: string): void {
  let changed = beside.delete(pageId)
  for (const [sessionId, state] of windows) {
    if (state.pageId === pageId) {
      windows.delete(sessionId)
      changed = true
    }
  }
  if (changed) {
    listeners.notify()
  }
}
