// The Browser card of each workspace: its pages, which one shows, whether it is folded and how wide it is.
import { useSyncExternalStore } from 'react'
import { windowLook } from '#shared/settings/blood-sidebar-layout'
import { createListenerSet } from '#shared/collections/listener-set'
import { isFloatingWorkspaceId } from '#shared/workspace/identity/floating-workspace-worktree'
import { isMainWindow } from '@/lib/workspace/ownership/window-ownership-client'
import { setCardTabsOutsidePanes } from '../live-view/own-browser-window'
import type { BrowserCard, CardPage } from './browser-card-rules'

const STORAGE_KEY = 'bloom.browserCard.v1'
const MAX_CARDS = 60
const MIN_WIDTH = 220

type Saved = { cards: Map<string, BrowserCard>; width: number | null }
type LookSettings = Parameters<typeof windowLook>[0]

const listeners = createListenerSet()
const busy = new Set<string>()
let on = false
let { cards, width } = read()

function readPage(value: unknown): CardPage[] {
  return typeof value === 'object' &&
    value !== null &&
    'tabId' in value &&
    typeof value.tabId === 'string'
    ? [
        {
          tabId: value.tabId,
          byAgent: 'byAgent' in value && value.byAgent === true,
          usedByPerson: 'usedByPerson' in value && value.usedByPerson === true,
          foldedByHand: 'foldedByHand' in value && value.foldedByHand === true
        }
      ]
    : []
}

function readCard(value: unknown): BrowserCard | null {
  if (typeof value !== 'object' || value === null || !('pages' in value)) {
    return null
  }
  const pages = Array.isArray(value.pages) ? value.pages.flatMap(readPage) : []
  const shownId = 'shownId' in value ? value.shownId : null
  const shown = pages.find(({ tabId }) => tabId === shownId) ?? pages.at(-1)
  return shown
    ? { pages, shownId: shown.tabId, folded: 'folded' in value && value.folded === true }
    : null
}

function read(): Saved {
  const none = { cards: new Map<string, BrowserCard>(), width: null }
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? 'null')
    if (typeof saved !== 'object' || saved === null) {
      return none
    }
    const entries = 'cards' in saved && Array.isArray(saved.cards) ? saved.cards : []
    return {
      cards: new Map(
        entries.flatMap((entry: unknown): [string, BrowserCard][] => {
          const [id, value] = Array.isArray(entry) ? entry : []
          const card = readCard(value)
          return typeof id === 'string' && card ? [[id, card]] : []
        })
      ),
      width:
        'width' in saved && typeof saved.width === 'number' && saved.width >= MIN_WIDTH
          ? saved.width
          : null
    }
  } catch {
    return none
  }
}

function changed(): void {
  setCardTabsOutsidePanes(
    on ? [...cards.values()].flatMap(({ pages }) => pages.map(({ tabId }) => tabId)) : []
  )
  // Windows of one app share this storage, and only the main one has the card.
  if (on) {
    try {
      localStorage.setItem(
        STORAGE_KEY,
        JSON.stringify({ cards: [...cards].slice(-MAX_CARDS), width })
      )
    } catch {
      // Without storage the pages are ordinary tabs after a restart.
    }
  }
  listeners.notify()
}

/** The card is a part of the Studio look; without it its pages are ordinary tabs. */
export const showsBrowserCard = (settings: LookSettings): boolean =>
  isMainWindow() && windowLook(settings) === 'studio'

export function setBrowserCardOn(next: boolean): void {
  if (on !== next) {
    on = next
    changed()
  }
}

/** The same, for words that are drawn without the store at hand. */
export const isBrowserCardOn = (): boolean => on

/** The panel of a floating workspace is a window already, and has no sidebar. */
export const hasBrowserCard = (settings: LookSettings, worktreeId: string): boolean =>
  showsBrowserCard(settings) && !isFloatingWorkspaceId(worktreeId)

export const getBrowserCard = (worktreeId: string): BrowserCard | null =>
  cards.get(worktreeId) ?? null

export function changeBrowserCard(
  worktreeId: string,
  change: (card: BrowserCard | null) => BrowserCard | null
): void {
  const before = getBrowserCard(worktreeId)
  const after = change(before)
  if (after === before) {
    return
  }
  const next = new Map(cards)
  next.delete(worktreeId)
  if (after) {
    next.set(worktreeId, after)
  }
  cards = next
  changed()
}

export function useBrowserCard(worktreeId: string | null): BrowserCard | null {
  const now = (): BrowserCard | null => (on && worktreeId ? getBrowserCard(worktreeId) : null)
  return useSyncExternalStore(listeners.subscribe, now, now)
}

const all = (): ReadonlyMap<string, BrowserCard> => cards

export function useBrowserCards(): ReadonlyMap<string, BrowserCard> {
  return useSyncExternalStore(listeners.subscribe, all, all)
}

export function isInBrowserCard(tabId: string): boolean {
  return on && [...cards.values()].some(({ pages }) => pages.some((page) => page.tabId === tabId))
}

export function useIsInBrowserCard(tabId: string): boolean {
  const now = (): boolean => isInBrowserCard(tabId)
  return useSyncExternalStore(listeners.subscribe, now, now)
}

/** Whether an agent is at work on the page, as the keeper of the card sees it. */
export const isCardPageBusy = (tabId: string): boolean => busy.has(tabId)
export function setCardPageBusy(tabId: string, isBusy: boolean): void {
  if (isBusy) {
    busy.add(tabId)
  } else {
    busy.delete(tabId)
  }
}

/** As the person left the sidebar with a page open; null is automatic. */
export function useBrowserCardWidth(): number | null {
  const now = (): number | null => width
  return useSyncExternalStore(listeners.subscribe, now, now)
}

export function keepBrowserCardWidth(next: number): void {
  width = next
  changed()
}
