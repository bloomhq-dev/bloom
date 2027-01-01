// A sidebar's resize edge: a pointer drag, or keyboard resizing as a separator. Arrow moves 16px,
// Shift+Arrow 64px, Home and End go to the narrowest and widest. Away from the sidebar widens it.
import { useCallback } from 'react'
import { useTranslate } from '@/i18n/use-translate'
import { cn } from '@/lib/class-names'
import { PanelDragHandleBand } from '../../pane-resize/PaneSplitResizeHandle'
import { RIGHT_SIDEBAR_MIN_WIDTH } from './right-sidebar-width'

const KEY_STEP_PX = 16
const KEY_BIG_STEP_PX = 64

/** The width a key on a sidebar's resize handle asks for, or null when the key doesn't resize. */
function keyboardWidth(
  side: 'left' | 'right',
  event: Pick<KeyboardEvent, 'key' | 'shiftKey'>,
  width: number,
  minWidth: number,
  maxWidth: number
): number | null {
  const step = event.shiftKey ? KEY_BIG_STEP_PX : KEY_STEP_PX
  const target =
    event.key === (side === 'left' ? 'ArrowRight' : 'ArrowLeft')
      ? width + step
      : event.key === (side === 'left' ? 'ArrowLeft' : 'ArrowRight')
        ? width - step
        : event.key === 'Home'
          ? minWidth
          : event.key === 'End'
            ? maxWidth
            : null
  return target === null ? null : Math.min(maxWidth, Math.max(minWidth, target))
}

/** A pointer drag's draft-width callback that keeps the handle's read-out current; the store commits on release. */
export function useWidthReadout(
  handleRef: React.RefObject<HTMLDivElement | null>
): (width: number) => void {
  return useCallback(
    (width: number) => {
      handleRef.current?.setAttribute('aria-valuenow', String(Math.round(width)))
      handleRef.current?.setAttribute('aria-valuetext', `${Math.round(width)}px`)
    },
    [handleRef]
  )
}

export function SidebarResizeHandle({
  side,
  className,
  handleRef,
  isResizing,
  width,
  minWidth,
  maxWidth,
  onResizeStart,
  onWidthChange,
  ...data
}: {
  side: 'left' | 'right'
  className: string
  'data-sidebar-resize-handle'?: string
  'data-under-drawer'?: string
  handleRef: React.RefObject<HTMLDivElement | null>
  isResizing: boolean
  width: number
  minWidth: number
  maxWidth: number
  onResizeStart: (event: React.MouseEvent) => void
  onWidthChange: (width: number) => void
}): React.JSX.Element {
  const t = useTranslate()
  return (
    <div
      {...data}
      ref={handleRef}
      data-look-divider={side}
      data-dragging={isResizing ? '' : undefined}
      // Why no-drag: the handle's top runs through the titlebar's drag region, which would take the press.
      className={cn(
        'absolute top-0 z-20 h-full w-1 cursor-col-resize [-webkit-app-region:no-drag]',
        className,
        isResizing && 'is-dragging'
      )}
      role="separator"
      tabIndex={0}
      aria-orientation="vertical"
      aria-label={
        side === 'left'
          ? t('components.paneResize.resizeLeftSidebar', 'Width of the left sidebar')
          : t('components.paneResize.resizeRightSidebar', 'Width of the right sidebar')
      }
      aria-valuemin={Math.round(minWidth)}
      aria-valuemax={Math.round(maxWidth)}
      aria-valuenow={Math.round(width)}
      aria-valuetext={`${Math.round(width)}px`}
      onMouseDown={(event) => {
        if (document.activeElement === event.currentTarget) {
          event.currentTarget.blur()
        }
        onResizeStart(event)
      }}
      onKeyDown={(event) => {
        // Modified arrows belong to app and OS shortcuts; a pointer drag in progress owns the width.
        if (isResizing || event.metaKey || event.ctrlKey || event.altKey) {
          return
        }
        const next = keyboardWidth(side, event, width, minWidth, maxWidth)
        if (next === null) {
          return
        }
        event.preventDefault()
        event.stopPropagation()
        if (next !== width) {
          onWidthChange(next)
        }
      }}
    >
      <PanelDragHandleBand />
    </div>
  )
}

export function RightSidebarResizeHandle(
  props: Omit<React.ComponentProps<typeof SidebarResizeHandle>, 'side' | 'className' | 'minWidth'>
): React.JSX.Element {
  return (
    <SidebarResizeHandle
      {...props}
      side="right"
      className="panel-drag-handle is-vertical is-edge-left left-0"
      minWidth={RIGHT_SIDEBAR_MIN_WIDTH}
    />
  )
}
