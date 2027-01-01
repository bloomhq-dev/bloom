import { useEffect, useState } from 'react'

// As long as the slide in panels.css.
export const PANEL_SLIDE_MS = 260

export const panelSlideMs = (): number =>
  window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : PANEL_SLIDE_MS

/** False once the panel rests folded: then nothing of it is drawn or runs. */
export function useBodyDrawn(folded: boolean): boolean {
  const [resting, setResting] = useState(folded)
  useEffect(() => {
    if (!folded) {
      setResting(false)
      return
    }
    const timer = setTimeout(() => setResting(true), panelSlideMs())
    return () => clearTimeout(timer)
  }, [folded])
  return !folded || !resting
}
