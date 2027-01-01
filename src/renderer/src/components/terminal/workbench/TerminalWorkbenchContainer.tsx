import type React from 'react'
import { useOwnBrowserWindowOpen } from '@/lib/browser/live-view/own-browser-window'
import { useAnyBrowserGuestNeedsPaint } from '../../browser-pane/host-guest/retention/browser-guest-paint-retention'

// Keep hidden browser guests compositing while a phone/agent drives them; display:none silently stops screencasts.
export function TerminalWorkbenchContainer({
  isVisible,
  children
}: {
  isVisible: boolean
  children: React.ReactNode
}): React.JSX.Element {
  const retainBrowserGuestPaint = useAnyBrowserGuestNeedsPaint(!isVisible)
  const drawsWindowPage = useOwnBrowserWindowOpen() && !isVisible
  return (
    <div
      className={
        isVisible
          ? 'flex flex-1 min-w-0 min-h-0'
          : drawsWindowPage
            ? 'own-browser-page-host absolute inset-0 flex'
            : retainBrowserGuestPaint
              ? // Remove the invisible workbench from flex flow so the active page keeps full height.
                'absolute inset-0 flex opacity-0 pointer-events-none'
              : 'hidden flex-1 min-w-0 min-h-0'
      }
      // Keep hidden paintable panes outside keyboard/accessibility navigation.
      inert={!isVisible && !drawsWindowPage}
      aria-hidden={!isVisible && !drawsWindowPage}
      data-terminal-workbench-container=""
    >
      {children}
    </div>
  )
}
