import { useEffect, useRef } from 'react'
import { readRememberedBrowserWindow } from '@/lib/browser/live-view/own-browser-window'
import { useAppStoreFields } from '@/store/use-app-store-keys'
import { popOutBrowser } from '../tab-bar/own-browser-window/own-browser-window-placement'

/** After a restart the page is in the window again, as soon as its own workspace is in front. */
export function useRestoredBrowserWindow(open: boolean): void {
  const remembered = useRef<ReturnType<typeof readRememberedBrowserWindow> | undefined>(undefined)
  if (remembered.current === undefined) {
    remembered.current = readRememberedBrowserWindow()
  }
  const ready = useAppStoreFields(
    ['workspaceSessionReady', 'activeWorktreeId', 'unifiedTabsByWorktree', 'browserTabsByWorktree'],
    (state) => {
      const place = remembered.current
      return (
        !!place &&
        state.workspaceSessionReady &&
        state.activeWorktreeId === place.worktreeId &&
        state.browserTabsByWorktree[place.worktreeId]?.some(
          ({ id }) => id === place.browserTabId
        ) === true &&
        state.unifiedTabsByWorktree[place.worktreeId]?.some(
          ({ contentType, entityId }) =>
            contentType === 'browser' && entityId === place.browserTabId
        ) === true
      )
    }
  )
  useEffect(() => {
    const place = remembered.current
    if (open) {
      remembered.current = null
    } else if (ready && place) {
      remembered.current = null
      popOutBrowser(
        { id: place.browserTabId, worktreeId: place.worktreeId },
        { focus: false, fromPane: place.fromPane === true }
      )
    }
  }, [open, ready])
}
