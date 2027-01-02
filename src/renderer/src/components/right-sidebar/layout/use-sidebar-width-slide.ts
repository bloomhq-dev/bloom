import { useLayoutEffect, useRef, type RefObject } from 'react'
import { PANEL_SLIDE_MS } from '@/components/panel-heights/use-body-drawn'
import { holdPtyResizesForPanelDrag } from '@/lib/pane-manager/pane-layout/pty-resize-hold-for-drag'

/** The sidebar slides to its width with a page and back; a shell hears its new size once, at the end. */
export function useSidebarWidthSlide(
  panel: RefObject<HTMLElement | null>,
  open: boolean,
  wide: boolean
): void {
  const before = useRef({ open, wide })
  useLayoutEffect(() => {
    const element = panel.current
    const slides = before.current.open && open && before.current.wide !== wide
    before.current = { open, wide }
    if (!element || !slides) {
      return
    }
    const release = holdPtyResizesForPanelDrag()
    element.setAttribute('data-width-slides', '')
    const timer = setTimeout(end, PANEL_SLIDE_MS + 40)
    function end(): void {
      clearTimeout(timer)
      element?.removeAttribute('data-width-slides')
      release()
    }
    return end
  }, [open, panel, wide])
}
