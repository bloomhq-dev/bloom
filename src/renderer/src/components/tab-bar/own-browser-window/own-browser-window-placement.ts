import { toast } from 'sonner'
import { translate } from '@/i18n/i18n'
import { moveTabToGroup, moveTabToNewPaneColumn } from '../pane-actions/tab-move-to-pane-column'
import { onceTabMoved } from '../pane-actions/once-tab-moved'
import { activateBrowserPagePaletteResult } from '@/lib/browser/palette/browser-page-palette-activation'
import { requestBrowserFocus } from '@/lib/browser/navigation/browser-focus'
import { forgetLiveBrowserWindowPage } from '@/lib/browser/live-view/live-browser-windows'
import {
  focusOwnBrowserWindow,
  getOwnBrowserWindow,
  setOwnBrowserWindow,
  type OwnBrowserWindow
} from '@/lib/browser/live-view/own-browser-window'
import { leaveOwnBrowserWindow } from './own-browser-window-focus'
import { markItemChatReveal } from '@/lib/text-input/focus/native-chat-composer-focus-intent'
import { useAppStore } from '@/store'
import type { AppState } from '@/store/types'
import type { BrowserWorkspace } from '#shared/browser/workspaces/browser-workspace-types'
import { isFloatingWorkspaceId } from '#shared/workspace/identity/floating-workspace-worktree'
import type { Tab, TabGroup } from '#shared/workspace-layout/tab-groups/tab-types'

type LayoutState = Pick<AppState, 'unifiedTabsByWorktree' | 'groupsByWorktree'>

function findBrowserTab(state: LayoutState, { browserTabId, worktreeId }: OwnBrowserWindow) {
  return state.unifiedTabsByWorktree[worktreeId]?.find(
    (tab) => tab.contentType === 'browser' && tab.entityId === browserTabId
  )
}

/** The panel of a floating workspace is a window already. */
export function canPopOutBrowser(worktreeId: string): boolean {
  return !isFloatingWorkspaceId(worktreeId)
}

function lastUsedOther(group: TabGroup, tabId: string): string | undefined {
  const others = group.tabOrder.filter((id) => id !== tabId)
  return group.recentTabIds?.findLast((id) => others.includes(id)) ?? others.at(-1)
}

const REVEAL_MS = 1000

/** A chat that comes forward takes the keyboard, and here the page keeps it. */
function bringForward(tabId: string): void {
  const release = markItemChatReveal(tabId)
  setTimeout(release, REVEAL_MS)
  useAppStore.getState().activateTab(tabId)
}

/** What stood behind the page shows again. A split with only this page gives its room to its neighbour. */
function stepAside(tab: Tab): void {
  const state = useAppStore.getState()
  const groups = state.groupsByWorktree[tab.worktreeId] ?? []
  const group = groups.find((each) => each.id === tab.groupId)
  if (!group || group.activeTabId !== tab.id) {
    return
  }
  const behind = lastUsedOther(group, tab.id)
  if (behind) {
    bringForward(behind)
    return
  }
  const neighbour =
    groups.find(
      (each) =>
        each.id !== group.id &&
        state.unifiedTabsByWorktree[tab.worktreeId]?.some(
          (other) => other.id === each.activeTabId && other.contentType === 'agent-session'
        )
    ) ?? groups.find((each) => each.id !== group.id)
  const front = neighbour?.activeTabId
  if (neighbour && front) {
    moveTabToGroup({
      worktreeId: tab.worktreeId,
      unifiedTabId: tab.id,
      groupId: neighbour.id
    })
    onceTabMoved(tab, () => bringForward(front))
  }
}

/** Takes the page out of its tab or split into the window over the app. The page itself stays where it is
 *  in the DOM, so it never loads again. */
export function popOutBrowser(
  browser: Pick<BrowserWorkspace, 'id' | 'worktreeId'>,
  { focus = true }: { focus?: boolean } = {}
): void {
  const place = { browserTabId: browser.id, worktreeId: browser.worktreeId }
  const state = useAppStore.getState()
  const tab = findBrowserTab(state, place)
  if (!tab || !canPopOutBrowser(browser.worktreeId)) {
    return
  }
  for (const page of state.browserPagesByWorkspace[browser.id] ?? []) {
    forgetLiveBrowserWindowPage(page.id)
  }
  const before = getOwnBrowserWindow()
  setOwnBrowserWindow(place)
  stepAside(tab)
  if (focus) {
    focusOwnBrowserWindow()
  }
  if (before && before.browserTabId !== place.browserTabId) {
    sayWhereThePageWent(before)
  }
}

const REPLACED_TOAST_ID = 'own-browser-window-replaced'

/** The page that made room is an ordinary tab again, with everything that was typed in it. */
function sayWhereThePageWent(before: OwnBrowserWindow): void {
  const state = useAppStore.getState()
  if (!findBrowserTab(state, before)) {
    return
  }
  toast(
    translate(
      'components.ownBrowserWindow.replaced',
      'The page that was in the window is in its tab now'
    ),
    {
      id: REPLACED_TOAST_ID,
      action: {
        label: translate('components.ownBrowserWindow.showReplaced', 'Show it again'),
        onClick: () => popOutBrowser({ id: before.browserTabId, worktreeId: before.worktreeId })
      }
    }
  )
}

/** Shows the page in its own tab again, in its own workspace. */
export function returnBrowserToTab(place: OwnBrowserWindow): void {
  const state = useAppStore.getState()
  const pages = state.browserPagesByWorkspace[place.browserTabId] ?? []
  const active = state.browserTabsByWorktree[place.worktreeId]?.find(
    (each) => each.id === place.browserTabId
  )?.activePageId
  const page = pages.find((each) => each.id === active) ?? pages[0]
  if (!page) {
    return
  }
  const shown = activateBrowserPagePaletteResult({
    pageId: page.id,
    workspaceId: place.browserTabId,
    worktreeId: place.worktreeId
  })
  if (shown.status === 'activated') {
    setOwnBrowserWindow(null)
    requestBrowserFocus({ pageId: page.id, target: shown.focusTarget })
  }
}

type BesideState = LayoutState &
  Pick<AppState, 'activeView' | 'activeWorktreeId' | 'activeGroupIdByWorktree'>

/** The pane the page would stand beside: the one in use, if it shows something else of the same workspace. */
function paneToStandBeside(state: BesideState, place: OwnBrowserWindow): TabGroup | null {
  if (state.activeView !== 'terminal' || state.activeWorktreeId !== place.worktreeId) {
    return null
  }
  const tab = findBrowserTab(state, place)
  const groups = state.groupsByWorktree[place.worktreeId] ?? []
  const used = groups.find((each) => each.id === state.activeGroupIdByWorktree[place.worktreeId])
  const group = used ?? groups[0]
  const others = group?.tabOrder.some((id) => id !== tab?.id)
  return tab && group && others ? group : null
}

export function canPutBrowserBeside(state: BesideState, place: OwnBrowserWindow): boolean {
  return paneToStandBeside(state, place) !== null
}

/** Puts the page in a split right of the chat, which keeps its place in front. */
export function putBrowserBeside(place: OwnBrowserWindow): void {
  const state = useAppStore.getState()
  const pane = paneToStandBeside(state, place)
  const tab = findBrowserTab(state, place)
  if (!pane || !tab) {
    return
  }
  // The window goes last: without a place of its own the page would be hidden, and a silent video stop.
  const keepChat = (): void => {
    setOwnBrowserWindow(null)
    useAppStore.getState().focusGroup(place.worktreeId, pane.id)
    leaveOwnBrowserWindow(null)
  }
  if (tab.groupId !== pane.id) {
    state.activateTab(tab.id)
    keepChat()
  } else {
    const front = pane.activeTabId === tab.id ? lastUsedOther(pane, tab.id) : undefined
    const moved = moveTabToNewPaneColumn({
      worktreeId: place.worktreeId,
      unifiedTabId: tab.id,
      groupId: tab.groupId,
      direction: 'right'
    })
    if (!moved) {
      return
    }
    onceTabMoved(tab, () => {
      if (front) {
        useAppStore.getState().activateTab(front)
      }
      keepChat()
    })
  }
}

/** Opens a new page in the window; an open window only gets the keyboard, so its page is never lost. */
export async function openBrowserInWindow(groupId?: string): Promise<void> {
  if (getOwnBrowserWindow()) {
    focusOwnBrowserWindow()
    return
  }
  const before = useAppStore.getState()
  const { activeWorktreeId } = before
  const pane =
    activeWorktreeId &&
    (groupId ??
      before.activeGroupIdByWorktree[activeWorktreeId] ??
      before.groupsByWorktree[activeWorktreeId]?.[0]?.id)
  if (!pane) {
    return
  }
  const known = new Set(before.browserTabsByWorktree[activeWorktreeId]?.map(({ id }) => id))
  // With a request to check it waits for the tab, which the main process may add a moment later.
  await before.openNewBrowserTabInActiveWorkspace(pane, undefined, { isCurrentRequest: () => true })
  const created = useAppStore
    .getState()
    .browserTabsByWorktree[activeWorktreeId]?.find(({ id }) => !known.has(id))
  if (created) {
    popOutBrowser(created)
  }
}

/** The close shortcut, pressed in a page of the window, closes the window and leaves the page open. */
export function closeOwnBrowserWindowOf(pageId: string): boolean {
  const place = getOwnBrowserWindow()
  const isIt =
    place !== null &&
    useAppStore
      .getState()
      .browserPagesByWorkspace[place.browserTabId]?.some(({ id }) => id === pageId) === true
  if (isIt) {
    setOwnBrowserWindow(null)
    leaveOwnBrowserWindow(null)
  }
  return isIt
}
