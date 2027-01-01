import { useMemo } from 'react'
import { useAppStoreFields } from '@/store/use-app-store-keys'
import { useShallow } from '@/store/shallow'
import { selectPendingCreationShown } from '@/lib/workspace/creation/worktree-creation-surface'
import type { BrowserPage } from '#shared/browser/workspaces/browser-workspace-types'
import { useBrowserCard } from './browser-card'
import type { BrowserCard, CardPage } from './browser-card-rules'

export type ShownBrowserCard = {
  worktreeId: string
  card: BrowserCard
  shown: CardPage
  page: BrowserPage
}

/** The workspace in front, whose card the right sidebar shows. */
export function useBrowserCardWorkspace(): string | null {
  return useAppStoreFields(
    [
      'activeView',
      'activeWorktreeId',
      'activePendingCreationId',
      'pendingWorktreeCreations',
      'startPages'
    ],
    (state) =>
      state.activeView === 'terminal' && !selectPendingCreationShown(state)
        ? state.activeWorktreeId
        : null
  )
}

/** Null until one of its pages is there. */
export function useShownBrowserCard(worktreeId: string | null): ShownBrowserCard | null {
  const card = useBrowserCard(worktreeId)
  const { shown, page } = useAppStoreFields(
    ['browserTabsByWorktree', 'browserPagesByWorkspace'],
    useShallow((state) => {
      const tabs = worktreeId ? state.browserTabsByWorktree[worktreeId] : undefined
      const here = card?.pages.filter((each) => tabs?.some(({ id }) => id === each.tabId)) ?? []
      const front = here.find(({ tabId }) => tabId === card?.shownId) ?? here.at(-1)
      const tab = tabs?.find(({ id }) => id === front?.tabId)
      const pages = front ? state.browserPagesByWorkspace[front.tabId] : undefined
      return { shown: front, page: pages?.find(({ id }) => id === tab?.activePageId) ?? pages?.[0] }
    })
  )
  return useMemo(
    () => (worktreeId && card && shown && page ? { worktreeId, card, shown, page } : null),
    [card, page, shown, worktreeId]
  )
}
