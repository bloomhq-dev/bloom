import { useAppStore } from '@/store/index'
import { usePluginViewCaptureStore } from '@/store/plugins/capture/plugin-view-capture'
import {
  clampRightSidebarPanelWidth,
  computeMaxRightSidebarPanelWidth,
  selectRightSidebarActivityBarWidth,
  selectRightSidebarOccupiedWidth
} from './right-sidebar-width'
import { useRightSidebarWantedWidth } from './use-right-sidebar-wanted-width'
import { useWindowWidth } from './use-window-width'

/** The widest the panel may be now, and the width to draw. The saved width is not changed. */
export function useRightSidebarPanelWidth(): {
  maxWidth: number
  renderedWidth: number
  keepWidth: (width: number) => void
  hasPage: boolean
} {
  const windowWidth = useWindowWidth()
  // `orca plugin shot --width` sizes the panel for one capture, so it may cover the left column.
  const captureWidth = usePluginViewCaptureStore((s) => s.panelWidth)
  const occupiedWidth = useAppStore(
    captureWidth === null ? selectRightSidebarOccupiedWidth : selectRightSidebarActivityBarWidth
  )
  const { width, keepWidth, hasPage } = useRightSidebarWantedWidth(windowWidth, occupiedWidth)
  return {
    keepWidth,
    hasPage,
    maxWidth: computeMaxRightSidebarPanelWidth(windowWidth, occupiedWidth),
    renderedWidth: clampRightSidebarPanelWidth(captureWidth ?? width, windowWidth, occupiedWidth)
  }
}
