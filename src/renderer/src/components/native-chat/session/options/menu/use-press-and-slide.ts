import { useEffect, useRef } from 'react'

/** Further than a click that trembles. */
const SLIDE_PX = 8
const PICKS = '[cmdk-item], [data-care-step], [role="radio"], [role="tab"], [data-slot="toggle"]'
/** As Enter on them: takes it and is done. */
const CLOSES = '[cmdk-item], [data-care-step]'

/** Press the button, slide to a row and let go: that row is picked. A plain click opens as always. */
export function usePressAndSlide({
  open,
  canOpen,
  onOpen,
  onClose
}: {
  open: boolean
  canOpen: boolean
  onOpen: () => void
  onClose: () => void
}): {
  onPointerDown: React.PointerEventHandler<HTMLButtonElement>
  onMouseDown: React.MouseEventHandler<HTMLButtonElement>
  /** Call first on a click: true for the one that ends the press that opened the menu. */
  isEndOfPress: () => boolean
} {
  const press = useRef<(() => void) | null>(null)
  const latest = useRef(onClose)
  useEffect(() => {
    latest.current = onClose
  })
  useEffect(() => () => press.current?.(), [])
  return {
    isEndOfPress: () => press.current !== null,
    onMouseDown: (event) => {
      // The menu has the focus by now; the press may not take it back.
      if (press.current) {
        event.preventDefault()
      }
    },
    onPointerDown: (event) => {
      if (
        open ||
        !canOpen ||
        event.button !== 0 ||
        event.ctrlKey ||
        event.pointerType !== 'mouse'
      ) {
        return
      }
      const trigger = event.currentTarget
      const { clientX, clientY } = event
      const listening = new AbortController()
      const { signal } = listening
      press.current = () => listening.abort()
      const end = (): void => {
        listening.abort()
        // The click of this press comes right after; it may not close what the press opened.
        setTimeout(() => {
          press.current = null
        })
      }
      window.addEventListener(
        'pointerup',
        (up) => {
          end()
          const menu = document.getElementById(trigger.getAttribute('aria-controls') ?? '')
          const under = document.elementFromPoint(up.clientX, up.clientY)
          const row = menu?.contains(under) ? under?.closest<HTMLElement>(PICKS) : null
          if (!row || Math.hypot(up.clientX - clientX, up.clientY - clientY) <= SLIDE_PX) {
            return
          }
          row.click()
          if (row.matches(CLOSES) && !row.matches(':disabled, [aria-disabled="true"]')) {
            latest.current()
          }
        },
        { signal, capture: true }
      )
      window.addEventListener('pointercancel', end, { signal })
      onOpen()
    }
  }
}
