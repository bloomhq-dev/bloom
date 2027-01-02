import { useCallback, useEffect, type MutableRefObject } from 'react'
import { returnFocusAfterCancel } from '@/components/dismiss/use-cancelled-dialog-focus'
import { takesTyping } from '@/lib/text-input/focus/takes-typing'

/** Whether the user was typing outside the browser tab; an inline rename is gone once search takes focus. */
export function returnsToFieldOutsideBrowser(
  browserTarget: 'webview' | 'address-bar',
  focused: HTMLElement | null
): boolean {
  return browserTarget === 'webview' && focused?.isConnected === true && takesTyping(focused)
}

/** Gives the keyboard back to where it was; when that is gone, to the tab in front and not to any other. */
export function usePaletteFallbackFocus(
  outerFrameRef: MutableRefObject<number | null>,
  innerFrameRef: MutableRefObject<number | null>
): (preferredTarget?: HTMLElement | null) => void {
  const cancelFrames = useCallback((): void => {
    if (outerFrameRef.current !== null) {
      cancelAnimationFrame(outerFrameRef.current)
      outerFrameRef.current = null
    }
    if (innerFrameRef.current !== null) {
      cancelAnimationFrame(innerFrameRef.current)
      innerFrameRef.current = null
    }
  }, [innerFrameRef, outerFrameRef])

  useEffect(() => cancelFrames, [cancelFrames])

  return useCallback(
    (preferredTarget?: HTMLElement | null) => {
      cancelFrames()
      outerFrameRef.current = requestAnimationFrame(() => {
        outerFrameRef.current = null
        innerFrameRef.current = requestAnimationFrame(() => {
          innerFrameRef.current = null
          returnFocusAfterCancel(preferredTarget)
        })
      })
    },
    [cancelFrames, innerFrameRef, outerFrameRef]
  )
}

/** For a command that runs where the person was: resolves once that place has the keyboard again. */
export async function returnPaletteFocusNow(preferredTarget: HTMLElement | null): Promise<void> {
  for (let frame = 0; frame < 2; frame += 1) {
    await new Promise<void>((resolve) => {
      // A hidden window draws no frames.
      const timer = window.setTimeout(resolve, 60)
      requestAnimationFrame(() => {
        window.clearTimeout(timer)
        resolve()
      })
    })
  }
  resolvePaletteFocusRestoreTarget(preferredTarget)?.focus({ preventScroll: true })
}

export function resolvePaletteFocusRestoreTarget(
  preferredTarget: HTMLElement | null,
  doc: Document = document
): HTMLElement | null {
  if (preferredTarget && preferredTarget.isConnected) {
    return preferredTarget
  }
  const xterm = doc.querySelector('.xterm-helper-textarea')
  if (xterm instanceof HTMLElement) {
    return xterm
  }
  const monaco = doc.querySelector('.monaco-editor textarea')
  return monaco instanceof HTMLElement ? monaco : null
}
