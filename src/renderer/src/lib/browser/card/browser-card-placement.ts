// Puts pages in the Browser card of the right sidebar and brings it to the person.
import { getOwnBrowserWindow, setOwnBrowserWindow } from '../live-view/own-browser-window'
import { forgetLiveBrowserWindowPage } from '../live-view/live-browser-windows'
import { requestBrowserFocus } from '../navigation/browser-focus'
import { useAppStore } from '@/store'
import { changeBrowserCard, hasBrowserCard } from './browser-card'
import { openedByAgent, openedByPerson } from './browser-card-rules'

type CardTab = { id: string; worktreeId: string }

function takeFromWindows({ id }: CardTab): void {
  for (const page of useAppStore.getState().browserPagesByWorkspace[id] ?? []) {
    forgetLiveBrowserWindowPage(page.id)
  }
}

/** By a click of the person: the sidebar opens too. The keyboard stays where it is, unless a new page wants an address. */
export function showInBrowserCard(tab: CardTab, { address = false } = {}): void {
  takeFromWindows(tab)
  changeBrowserCard(tab.worktreeId, (card) => openedByPerson(card, tab.id))
  if (getOwnBrowserWindow()?.browserTabId === tab.id) {
    setOwnBrowserWindow(null)
  }
  const state = useAppStore.getState()
  if (!state.rightSidebarOpen) {
    state.setRightSidebarOpen(true)
  }
  const pageId = state.browserPagesByWorkspace[tab.id]?.[0]?.id
  if (address && pageId) {
    requestBrowserFocus({ pageId, target: 'address-bar' })
  }
}

/** A page an agent opens never opens a closed sidebar; the label above the message box tells of it. */
export function showAgentPageInBrowserCard(tab: CardTab): void {
  changeBrowserCard(tab.worktreeId, (card) => openedByAgent(card, tab.id))
}

/** New page: in the card beside a chat, terminal or file; as a tab in an empty pane or beside other pages. */
export async function openNewBrowserPage(groupId: string): Promise<void> {
  const state = useAppStore.getState()
  const [worktreeId, groups] =
    Object.entries(state.groupsByWorktree).find(([, each]) =>
      each.some(({ id }) => id === groupId)
    ) ?? []
  const front = groups?.find(({ id }) => id === groupId)?.activeTabId
  const shown = worktreeId
    ? state.unifiedTabsByWorktree[worktreeId]?.find(({ id }) => id === front)
    : undefined
  if (
    !worktreeId ||
    !shown ||
    shown.contentType === 'browser' ||
    !hasBrowserCard(state.settings, worktreeId)
  ) {
    await state.openNewBrowserTabInActiveWorkspace(groupId)
    return
  }
  const known = new Set(state.browserTabsByWorktree[worktreeId]?.map(({ id }) => id))
  await state.openNewBrowserTabInActiveWorkspace(groupId, undefined, {
    isCurrentRequest: () => true,
    // Called before the tab is drawn, so it never shows in the pane for a moment.
    canActivateBrowser: (id) => {
      showInBrowserCard({ id, worktreeId })
      return false
    }
  })
  const created = useAppStore
    .getState()
    .browserTabsByWorktree[worktreeId]?.find(({ id }) => !known.has(id))
  if (created) {
    showInBrowserCard(created, { address: true })
  }
}
