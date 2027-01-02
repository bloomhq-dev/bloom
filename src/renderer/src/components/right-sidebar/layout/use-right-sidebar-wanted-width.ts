import { keepBrowserCardWidth, useBrowserCardWidth } from '@/lib/browser/card/browser-card'
import {
  useBrowserCardWorkspace,
  useShownBrowserCard
} from '@/lib/browser/card/use-shown-browser-card'
import { appStoreActions } from '@/store/actions'
import { useAppStoreKey } from '@/store/use-app-store-keys'

/** Wide enough to read a page, and the chat keeps the larger part. */
const automaticPageWidth = (room: number): number =>
  Math.round(Math.min(640, Math.max(400, room * 0.42)))

/** The width the person gave the sidebar. With a page open in its Browser card it has another, kept apart. */
export function useRightSidebarWantedWidth(
  windowWidth: number | null,
  occupiedWidth: number
): {
  width: number
  keepWidth: (width: number) => void
  hasPage: boolean
} {
  const savedWidth = useAppStoreKey('rightSidebarWidth')
  const hasPage = useShownBrowserCard(useBrowserCardWorkspace())?.card.folded === false
  const keptPageWidth = useBrowserCardWidth()
  return hasPage
    ? {
        width:
          keptPageWidth ??
          Math.max(savedWidth, automaticPageWidth((windowWidth ?? Infinity) - occupiedWidth)),
        keepWidth: keepBrowserCardWidth,
        hasPage
      }
    : { width: savedWidth, keepWidth: appStoreActions.setRightSidebarWidth, hasPage }
}
