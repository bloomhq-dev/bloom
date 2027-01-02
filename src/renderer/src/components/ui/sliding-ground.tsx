import { useLayoutEffect, useRef } from 'react'
import { cn } from '@/lib/class-names'

const TONES = {
  /** The coral ground of a selected row. */
  selected: 'rounded-md bg-worktree-sidebar-accent',
  /** The raised piece in a field of choices. */
  thumb: 'rounded-sm bg-popover shadow-xs inset-ring-1 inset-ring-foreground/12'
}

function placeGround(span: HTMLSpanElement | null, chosen: string, slides: boolean): void {
  const target = span?.parentElement?.querySelector<HTMLElement>(chosen)
  if (!span || !target || target.offsetWidth === 0) {
    span?.setAttribute('hidden', '')
    span?.removeAttribute('data-slides')
    return
  }
  // Only a ground that stood somewhere has `data-slides`.
  const stood = span.dataset.slides !== undefined
  span.removeAttribute('hidden')
  span.dataset.slides = String(slides && stood)
  span.style.transform = `translate(${target.offsetLeft}px, ${target.offsetTop}px)`
  span.style.width = `${target.offsetWidth}px`
  span.style.height = `${target.offsetHeight}px`
}

/**
 * The coloured ground under the chosen one of a group. It slides only from a place it really had:
 * the first drawing and a change of size put it there at once. The group needs `relative isolate`.
 */
export function SlidingGround({
  of: chosen,
  at,
  tone
}: {
  /** Finds the chosen one in the group. */
  of: string
  /** Which one that is now; the ground moves when it changes. */
  at: string | null | undefined
  tone: keyof typeof TONES
}): React.JSX.Element {
  const ground = useRef<HTMLSpanElement>(null)
  useLayoutEffect(() => placeGround(ground.current, chosen, true), [chosen, at])
  useLayoutEffect(() => {
    const group = ground.current?.parentElement
    if (!group) {
      return
    }
    // Also once at the start: a menu gets its width only after it is first drawn.
    const resized = new ResizeObserver(() => placeGround(ground.current, chosen, false))
    resized.observe(group)
    return () => resized.disconnect()
  }, [chosen])
  return (
    <span
      ref={ground}
      aria-hidden
      data-sliding-ground=""
      className={cn(
        'pointer-events-none absolute top-0 left-0 -z-10 data-[slides=true]:transition-[transform,width,height] data-[slides=true]:duration-150 data-[slides=true]:ease-out motion-reduce:transition-none!',
        TONES[tone]
      )}
    />
  )
}
