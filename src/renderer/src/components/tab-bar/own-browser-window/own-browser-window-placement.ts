import { toast } from 'sonner'
import { translate } from '@/i18n/i18n'
import { moveTabToGroup, moveTabToNewPaneColumn } from '../pane-actions/tab-move-to-pane-column'
import { browserPageActivationFailureMessage } from '../create-entry/open-tab-selection-routing'
import { onceTabMoved } from '../pane-actions/once-tab-moved'
import { activateBrowserPagePaletteResult } from '@/lib/browser/palette/browser-page-palette-activation'
import { requestBrowserFocus } from '@/lib/browser/navigation/browser-focus'
import {
  changeBrowserCard,
  hasBrowserCard,
  isCardPageBusy,
  isInBrowserCard
} from '@/lib/browser/card/browser-card'
import { keptInCard, leftCard, openedByPerson } from '@/lib/browser/card/browser-card-rules'
import { forgetLiveBrowserWindowPage } from '@/lib/browser/live-view/live-browser-windows'
import {
  focusOwnBrowserWindow,
  getOwnBrowserWindow,
  getTabsOutsidePanes,
  holdOutsidePanes,
  isTabOutsidePanes,
  setOwnBrowserWindow,
  type OwnBrowserWindow
} from '@/lib/browser/live-view/own-browser-window'
import { leaveOwnBrowserWindow } from './own-browser-window-focus'
import { markItemChatReveal } from '@/lib/text-input/focus/native-chat-composer-focus-intent'
import { groupsOutOfView } from '@/components/tab-group/panes-in-view'
import { useAppStore } from '@/store'
import { subscribeAppStoreKeys } from '@/store/use-app-store-keys'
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

/** Never another page that stands outside the panes: the two would hand the pane to each other forever. */
function lastUsedOther(state: LayoutState, group: TabGroup, tab: Tab): string | undefined {
  const away = new Set(
    state.unifiedTabsByWorktree[tab.worktreeId]?.filter(isTabOutsidePanes).map(({ id }) => id)
  )
  const others = group.tabOrder.filter((id) => id !== tab.id && !away.has(id))
  return group.recentTabIds?.findLast((id) => others.includes(id)) ?? others.at(-1)
}

const REVEAL_MS = 1000
const MOVE_MS = 3000

/** A chat that comes forward takes the keyboard, and here the page keeps it. */
function bringForward(tabId: string, worktreeId: string): void {
  const release = markItemChatReveal(tabId)
  setTimeout(release, REVEAL_MS)
  useAppStore.getState().activateTab(tabId, { worktreeId })
}

/** The pane that takes the room of this one: one with a chat, or else the first that is drawn. */
function paneInView(state: LayoutState, tab: Tab): TabGroup | undefined {
  const groups = state.groupsByWorktree[tab.worktreeId] ?? []
  const tabs = state.unifiedTabsByWorktree[tab.worktreeId] ?? []
  const hidden = groupsOutOfView(groups, tabs, getTabsOutsidePanes())
  const others = groups.filter(({ id }) => id !== tab.groupId && !hidden.has(id))
  const showsChat = (group: TabGroup): boolean =>
    tabs.some(({ id, contentType }) => id === group.activeTabId && contentType === 'agent-session')
  return others.find(showsChat) ?? others[0]
}

/** What stood behind the page shows again, and a pane with only this page hands the keyboard to its neighbour. */
function stepAside(tab: Tab): void {
  const state = useAppStore.getState()
  const group = state.groupsByWorktree[tab.worktreeId]?.find(({ id }) => id === tab.groupId)
  if (!group || group.activeTabId !== tab.id) {
    return
  }
  const behind = lastUsedOther(state, group, tab)
  if (behind) {
    bringForward(behind, tab.worktreeId)
    return
  }
  const isUsed = state.activeGroupIdByWorktree[tab.worktreeId] === group.id
  const neighbour = isUsed ? paneInView(state, tab) : undefined
  if (neighbour?.activeTabId) {
    bringForward(neighbour.activeTabId, tab.worktreeId)
  } else if (neighbour) {
    state.focusGroup(tab.worktreeId, neighbour.id)
  }
}

/** Whatever picks the page's tab while the page is in the window or the card, its pane never comes back by itself. */
export function keepPageOutOfPanes(place: OwnBrowserWindow): () => void {
  let queued = false
  const check = (): void => {
    queued = false
    const tab = findBrowserTab(useAppStore.getState(), place)
    const inWindow = getOwnBrowserWindow()?.browserTabId === place.browserTabId
    if (tab && (inWindow || isTabOutsidePanes(tab))) {
      stepAside(tab)
    }
  }
  const later = (): void => {
    // After the publish: a selection made during it would be overwritten.
    if (!queued) {
      queued = true
      queueMicrotask(check)
    }
  }
  later()
  return subscribeAppStoreKeys(['groupsByWorktree', 'activeGroupIdByWorktree'], later)
}

const cardTakes = (place: OwnBrowserWindow): boolean =>
  !place.fromPane && hasBrowserCard(useAppStore.getState().settings, place.worktreeId)

/** Out of the window the page waits in the card of the sidebar or, when it had a pane, as a quiet tab: the pane
 *  it had alone does not open again. */
function tuckAway(place: OwnBrowserWindow): void {
  if (cardTakes(place)) {
    changeBrowserCard(place.worktreeId, (card) => keptInCard(card, place.browserTabId))
    return
  }
  joinNeighbour(place, 'behind')
}

/** Moves a page that has a pane of its own to the pane beside it, to wait there or to be shown; false when nothing
 *  has to move. */
function joinNeighbour(place: OwnBrowserWindow, as: 'behind' | ((tab: Tab) => void)): boolean {
  const state = useAppStore.getState()
  const tab = findBrowserTab(state, place)
  const group = state.groupsByWorktree[place.worktreeId]?.find(({ id }) => id === tab?.groupId)
  const neighbour = tab && paneInView(state, tab)
  if (!tab || !group || lastUsedOther(state, group, tab) || !neighbour) {
    return false
  }
  const front = neighbour.activeTabId
  const used = state.activeGroupIdByWorktree[place.worktreeId]
  const release = holdOutsidePanes(place.browserTabId)
  const moved = moveTabToGroup({
    worktreeId: place.worktreeId,
    unifiedTabId: tab.id,
    groupId: neighbour.id
  })
  if (!moved) {
    release()
    return false
  }
  const timer = setTimeout(release, MOVE_MS)
  onceTabMoved(tab, () => {
    clearTimeout(timer)
    const now = useAppStore.getState()
    if (as !== 'behind') {
      release()
      as(tab)
      return
    }
    if (front) {
      now.activateTab(front, { worktreeId: place.worktreeId, recordFocus: false })
    }
    if (used && used !== tab.groupId) {
      now.focusGroup(place.worktreeId, used)
    }
    release()
  })
  return true
}

/** Closes only the window; the page stays open, in the card of the sidebar or as a tab. */
export function closeOwnBrowserWindow(): void {
  const place = getOwnBrowserWindow()
  if (place) {
    tuckAway(place)
    setOwnBrowserWindow(null)
  }
}

/** Takes the page out of its tab or split into the window over the app. The page itself stays where it is
 *  in the DOM, so it never loads again. Its tab keeps its place in the saved layout, undrawn, so it can go back there. */
export function popOutBrowser(
  browser: Pick<BrowserWorkspace, 'id' | 'worktreeId'>,
  {
    focus = true,
    fromPane = !isInBrowserCard(browser.id)
  }: { focus?: boolean; fromPane?: boolean } = {}
): void {
  const place: OwnBrowserWindow = {
    browserTabId: browser.id,
    worktreeId: browser.worktreeId,
    ...(fromPane ? { fromPane } : {})
  }
  const state = useAppStore.getState()
  const tab = findBrowserTab(state, place)
  if (!tab || !canPopOutBrowser(browser.worktreeId)) {
    return
  }
  for (const page of state.browserPagesByWorkspace[browser.id] ?? []) {
    forgetLiveBrowserWindowPage(page.id)
  }
  const before = getOwnBrowserWindow()
  const replaced = before && before.browserTabId !== place.browserTabId ? before : null
  if (replaced) {
    tuckAway(replaced)
  }
  setOwnBrowserWindow(place, { hasPane: !isInBrowserCard(browser.id) })
  leaveCard(place)
  stepAside(tab)
  if (focus) {
    focusOwnBrowserWindow()
  }
  if (replaced) {
    sayWhereThePageWent(replaced)
  }
}

/** The page has another place now. */
function leaveCard({ browserTabId, worktreeId }: OwnBrowserWindow): void {
  changeBrowserCard(worktreeId, (card) => card && leftCard(card, browserTabId, isCardPageBusy))
}

const REPLACED_TOAST_ID = 'own-browser-window-replaced'

/** The page that made room waits in the card or its tab, with everything that was typed in it. */
function sayWhereThePageWent(before: OwnBrowserWindow): void {
  const state = useAppStore.getState()
  if (!findBrowserTab(state, before)) {
    return
  }
  toast(
    cardTakes(before)
      ? translate(
          'components.ownBrowserWindow.replacedInCard',
          'The page that was in the window is in the sidebar now'
        )
      : translate(
          'components.ownBrowserWindow.replaced',
          'The page that was in the window is in its tab now'
        ),
    {
      id: REPLACED_TOAST_ID,
      action: {
        label: translate('components.ownBrowserWindow.showReplaced', 'Show it again'),
        onClick: () =>
          popOutBrowser(
            { id: before.browserTabId, worktreeId: before.worktreeId },
            { fromPane: before.fromPane === true }
          )
      }
    }
  )
}

/** Out of the window and in front of the person, in its own workspace; false when that one cannot be shown. */
function showInBloom(place: OwnBrowserWindow): boolean {
  const state = useAppStore.getState()
  const pages = state.browserPagesByWorkspace[place.browserTabId] ?? []
  const active = state.browserTabsByWorktree[place.worktreeId]?.find(
    (each) => each.id === place.browserTabId
  )?.activePageId
  const page = pages.find((each) => each.id === active) ?? pages[0]
  if (!page) {
    return false
  }
  const window = getOwnBrowserWindow()
  const wasInWindow = window?.browserTabId === place.browserTabId
  // First, or the tab would only bring the window forward.
  if (wasInWindow) {
    setOwnBrowserWindow(null)
  }
  const shown = activateBrowserPagePaletteResult({
    pageId: page.id,
    workspaceId: place.browserTabId,
    worktreeId: place.worktreeId
  })
  if (shown.status === 'activated') {
    requestBrowserFocus({ pageId: page.id, target: shown.focusTarget })
    return true
  }
  if (wasInWindow) {
    setOwnBrowserWindow(window, { hasPane: !isInBrowserCard(place.browserTabId) })
  }
  if (shown.status === 'failed') {
    toast.error(browserPageActivationFailureMessage(shown.reason))
  }
  return false
}

/** From the window into a tab beside the other tabs, in front, wherever the page came from. */
export function showBrowserInTab(place: OwnBrowserWindow): void {
  if (!joinNeighbour(place, () => showInBloom(place))) {
    showInBloom(place)
  }
}

export function canShowBrowserInSidebar(
  state: Pick<AppState, 'settings'>,
  { worktreeId }: OwnBrowserWindow
): boolean {
  return hasBrowserCard(state.settings, worktreeId)
}

/** From the window into the Browser card, also a page that came out of a tab or split. */
export function showBrowserInSidebar(place: OwnBrowserWindow): void {
  changeBrowserCard(place.worktreeId, (card) => openedByPerson(card, place.browserTabId))
  if (showInBloom(place)) {
    useAppStore.getState().setRightSidebarOpen(true)
  } else {
    leaveCard(place)
  }
}

/** Out of the card into a tab beside the other tabs, never into a pane of its own. */
export function openCardPageInTab(place: OwnBrowserWindow): void {
  const show = ({ id }: Tab): void => bringForward(id, place.worktreeId)
  const moves = joinNeighbour(place, show)
  leaveCard(place)
  const tab = findBrowserTab(useAppStore.getState(), place)
  if (!moves && tab) {
    show(tab)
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
  return tab && group && lastUsedOther(state, group, tab) ? group : null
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
    if (getOwnBrowserWindow()?.browserTabId === place.browserTabId) {
      setOwnBrowserWindow(null)
    }
    leaveCard(place)
    useAppStore.getState().focusGroup(place.worktreeId, pane.id)
    leaveOwnBrowserWindow(null)
  }
  if (tab.groupId !== pane.id) {
    state.activateTab(tab.id)
    keepChat()
  } else {
    const front = pane.activeTabId === tab.id ? lastUsedOther(state, pane, tab) : undefined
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
    popOutBrowser(created, { fromPane: false })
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
    closeOwnBrowserWindow()
    leaveOwnBrowserWindow(null)
  }
  return isIt
}
