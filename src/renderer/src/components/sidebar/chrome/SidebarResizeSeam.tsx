import { useRef } from 'react'
import { SidebarResizeHandle } from '@/components/right-sidebar/layout/right-sidebar-resize-handle'
import { appStoreActions } from '@/store/actions'
import { useAppStoreKey } from '@/store/use-app-store-keys'
import {
  WORKSPACE_SIDEBAR_MAX_WIDTH,
  WORKSPACE_SIDEBAR_MIN_WIDTH
} from './use-workspace-sidebar-resize'

// Why: start on the divider pixel so pointing at the visible seam resizes instead of scrolling the list.
// No wider than the terminal's own padding, or it lies on the first column and eats its clicks.
const SEAM = '-right-1'
// Why: an open drawer covers the outer side of the seam, so keep the inner overlap wide enough to grab.
const SEAM_UNDER_DRAWER = '-right-1.5 w-3'

export function SidebarResizeSeam({
  drawerCoversSeam,
  isResizing,
  onResizeStart
}: {
  drawerCoversSeam: boolean
  isResizing: boolean
  onResizeStart: (event: React.MouseEvent) => void
}): React.JSX.Element {
  const handle = useRef<HTMLDivElement>(null)
  return (
    <SidebarResizeHandle
      side="left"
      handleRef={handle}
      data-sidebar-resize-handle=""
      data-under-drawer={drawerCoversSeam ? '' : undefined}
      className={drawerCoversSeam ? SEAM_UNDER_DRAWER : SEAM}
      isResizing={isResizing}
      width={useAppStoreKey('sidebarWidth')}
      minWidth={WORKSPACE_SIDEBAR_MIN_WIDTH}
      maxWidth={WORKSPACE_SIDEBAR_MAX_WIDTH}
      onResizeStart={onResizeStart}
      onWidthChange={appStoreActions.setSidebarWidth}
    />
  )
}
