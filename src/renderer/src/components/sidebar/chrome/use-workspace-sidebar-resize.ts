import { useLayoutEffect } from 'react'
import { useSidebarResize } from '@/hooks/useSidebarResize'
import { appStoreActions } from '@/store/actions'
import { useAppStoreKey } from '@/store/use-app-store-keys'
import { observeSidebarLiveWidth } from './sidebar-live-width'

export const SIDEBAR_MIN_WIDTH = 220
export const SIDEBAR_MAX_WIDTH = 500

// Why the drawn width: the docked left column can render the list wider than its saved width (a wider titlebar).
export function useWorkspaceSidebarResize(
  isOpen: boolean
): ReturnType<typeof useSidebarResize<HTMLDivElement>> {
  const sidebarWidth = useAppStoreKey('sidebarWidth')
  const resize = useSidebarResize<HTMLDivElement>({
    isOpen,
    width: sidebarWidth,
    minWidth: SIDEBAR_MIN_WIDTH,
    maxWidth: SIDEBAR_MAX_WIDTH,
    deltaSign: 1,
    setWidth: appStoreActions.setSidebarWidth,
    measureStartSize: (shell) => Math.round(shell.getBoundingClientRect().width),
    // A left drag from a titlebar-widened edge moves nothing on screen, so it must not raise the saved width.
    resolveFinalWidth: (draft, start) => (draft < start ? Math.min(draft, sidebarWidth) : draft)
  })
  const { containerRef } = resize
  useLayoutEffect(
    () => (containerRef.current ? observeSidebarLiveWidth(containerRef.current) : undefined),
    [containerRef]
  )
  return resize
}
