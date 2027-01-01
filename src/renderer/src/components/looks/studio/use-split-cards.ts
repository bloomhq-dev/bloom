import { workspaceLayoutInView } from '@/components/tab-group/panes-in-view'
import { useTabsOutsidePanes } from '@/lib/browser/live-view/own-browser-window'
import { selectStartPageShown } from '@/store/slices/ui/start-page-state'
import { useAppStoreFieldsWhen } from '@/store/use-app-store-keys'

/** Whether the main area shows a split, whose parts are cards of their own instead of one card around them. */
export function useSplitCards(workbenchVisible: boolean): boolean {
  const outside = useTabsOutsidePanes()
  return useAppStoreFieldsWhen(
    workbenchVisible,
    [
      'activeView',
      'activeWorktreeId',
      'layoutByWorktree',
      'groupsByWorktree',
      'unifiedTabsByWorktree',
      'startPages'
    ],
    (state) =>
      state.activeWorktreeId !== null &&
      workspaceLayoutInView(state, state.activeWorktreeId, outside)?.type === 'split' &&
      !selectStartPageShown(state),
    false
  )
}
