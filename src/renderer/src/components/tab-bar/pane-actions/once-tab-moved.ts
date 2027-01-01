import { useAppStore } from '@/store'
import { subscribeAppStoreKeys } from '@/store/use-app-store-keys'
import type { Tab } from '#shared/workspace-layout/tab-groups/tab-types'

const MOVE_WAIT_MS = 3000

/** Main can own the layout and answer later: runs once the tab has left its group, in the same update. */
export function onceTabMoved({ id, groupId, worktreeId }: Tab, run: () => void): void {
  const moved = (): boolean =>
    useAppStore
      .getState()
      .unifiedTabsByWorktree[worktreeId]?.some((tab) => tab.id === id && tab.groupId !== groupId) ??
    false
  if (moved()) {
    run()
    return
  }
  const stop = subscribeAppStoreKeys(['unifiedTabsByWorktree'], () => {
    if (moved()) {
      clearTimeout(timer)
      stop()
      run()
    }
  })
  const timer = setTimeout(() => stop(), MOVE_WAIT_MS)
}
