import { useEffect, useRef } from 'react'
import { useDrivenBrowserPageId } from '@/lib/browser/agent-activity/browser-agent-activity-state'
import { hasBrowserCard, isInBrowserCard } from '@/lib/browser/card/browser-card'
import { showAgentPageInBrowserCard } from '@/lib/browser/card/browser-card-placement'
import { useBrowserCardWorkspace } from '@/lib/browser/card/use-shown-browser-card'
import { resolveBrowserWorkspaceOwner } from '@/lib/browser/workspace/browser-workspace-source-resolution'
import { useAppStore } from '@/store'
import { useAppStoreFields } from '@/store/use-app-store-keys'
import type { BrowserWorkspace } from '#shared/browser/workspaces/browser-workspace-types'

/** An agent uses its new page soon; an older tab is the person's, and stays where it is. */
const NEW_FOR_MS = 60_000
/** One list, so a workspace without pages does not look changed at each draw. */
const NO_TABS: readonly BrowserWorkspace[] = []

/** A server does not say who opened a page, so a new tab out of sight that an agent works in counts as the agent's. */
export function useAgentPagesOfServers(): void {
  const worktreeId = useBrowserCardWorkspace()
  // Without a list yet there are no pages, so the first one that comes is new.
  const tabs = useAppStoreFields(['browserTabsByWorktree', 'workspaceSessionReady'], (state) =>
    worktreeId && state.workspaceSessionReady
      ? (state.browserTabsByWorktree[worktreeId] ?? NO_TABS)
      : undefined
  )
  // Its chat may have claimed the page, so this asks the pages themselves; the newest stands last.
  const pageId = useDrivenBrowserPageId(
    (tabs ?? [])
      .filter(({ id }) => !isInBrowserCard(id))
      .map(({ activePageId }) => activePageId)
      .toReversed()
  )
  const since = useRef<{ worktreeId: string; tabs: Map<string, number> } | null>(null)
  useEffect(() => {
    if (!worktreeId || !tabs) {
      return
    }
    if (since.current?.worktreeId !== worktreeId) {
      since.current = { worktreeId, tabs: new Map(tabs.map(({ id }) => [id, -Infinity])) }
      return
    }
    for (const { id } of tabs) {
      if (!since.current.tabs.has(id)) {
        since.current.tabs.set(id, performance.now())
      }
    }
  }, [tabs, worktreeId])
  useEffect(() => {
    const state = useAppStore.getState()
    if (!worktreeId || !pageId || !hasBrowserCard(state.settings, worktreeId)) {
      return
    }
    const id = resolveBrowserWorkspaceOwner(state, pageId, worktreeId)?.workspaceId
    const at = id && since.current?.worktreeId === worktreeId && since.current.tabs.get(id)
    const tab = state.unifiedTabsByWorktree[worktreeId]?.find(
      ({ contentType, entityId }) => contentType === 'browser' && entityId === id
    )
    const isFront = state.groupsByWorktree[worktreeId]?.some(
      ({ activeTabId }) => activeTabId === tab?.id
    )
    if (
      id &&
      tab &&
      !isFront &&
      !isInBrowserCard(id) &&
      typeof at === 'number' &&
      performance.now() - at < NEW_FOR_MS
    ) {
      showAgentPageInBrowserCard({ id, worktreeId })
    }
  }, [pageId, tabs, worktreeId])
}
