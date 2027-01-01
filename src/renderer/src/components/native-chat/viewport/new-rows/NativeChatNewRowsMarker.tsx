import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { useTranslate } from '@/i18n/use-translate'
import { cn } from '@/lib/class-names'
import { observeElementResize } from '@/lib/dom/shared-resize-observer'
import { useNativeChatMessageTimeWords } from '../../messages/rows/NativeChatMessageTimestamp'
import { leftOffLineIn } from './left-off-line-element'

/** One box for the line and its copy at the top, so the change from one to the other shows nothing. */
const LINE_CLASS =
  'flex h-7.5 items-center gap-2.5 text-xs font-semibold whitespace-nowrap text-chat-unread select-none'

function useLeftOffWords(at: number): string {
  const t = useTranslate()
  return t('components.native-chat.leftOff.line', 'You left here, {{time}}', {
    time: useNativeChatMessageTimeWords(at)
  })
}

function Line({ words }: { words: string }): React.JSX.Element {
  return (
    <>
      <span aria-hidden className="h-px min-w-3 flex-1 bg-chat-unread/45" />
      <span className="min-w-0 truncate">{words}</span>
      <span aria-hidden className="h-px min-w-3 flex-1 bg-chat-unread/45" />
    </>
  )
}

/** Stands between what was on screen when the reader left and what came since. */
export function NativeChatNewRowsMarker({
  marker: { at, leaving = false },
  className
}: {
  marker: { at: number; leaving?: boolean }
  /** Margins from the row, which knows what sits above and below the line. */
  className?: string
}): React.JSX.Element {
  const words = useLeftOffWords(at)
  return (
    <div
      role="separator"
      aria-label={words}
      data-left-off-line=""
      data-native-chat-find-skip=""
      // Nothing to click; pulled up over your bubble's copy button, it must not take its clicks or hover.
      className={cn(
        'pointer-events-none overflow-hidden motion-safe:transition-[height,opacity,margin] motion-safe:duration-[260ms] motion-safe:ease-out',
        className,
        // With the row gap under it, so nothing jumps when it is gone.
        leaving ? '-mb-4 h-0 opacity-0' : 'h-7.5'
      )}
    >
      <div className={LINE_CLASS}>
        <Line words={words} />
      </div>
    </div>
  )
}

/** In an answer that was cut by leaving: between its paragraphs, in room made over the first new one. */
export function NativeChatLeftOffCut({
  marker,
  messageId,
  blocks
}: {
  marker: { at: number; leaving?: boolean }
  messageId: string
  blocks: number
}): React.JSX.Element {
  const ref = useRef<HTMLDivElement>(null)
  const text = `[data-native-chat-find-entry="${CSS.escape(messageId)}"]`
  useLayoutEffect(() => {
    const line = ref.current
    const body = line?.parentElement?.querySelector<HTMLElement>(text)
    if (!line || !body) {
      return
    }
    // Written at once, not in state: the line has to move in the frame its paragraph moves.
    const place = (): void => {
      const block = body.children[blocks]
      line.hidden = !(block instanceof HTMLElement)
      if (block instanceof HTMLElement) {
        line.style.top = `${block.offsetTop - line.offsetHeight}px`
      }
    }
    place()
    return observeElementResize(body, place)
  })
  return (
    <>
      {marker.leaving ? null : (
        <style>{`${text} > :nth-child(${blocks + 1}) { margin-top: calc(var(--spacing) * 9) !important }`}</style>
      )}
      <div ref={ref} className="absolute inset-x-0">
        <NativeChatNewRowsMarker marker={marker} />
      </div>
    </>
  )
}

/** The line's copy at the top of the view, as long as something of the first screen of news is in it. */
function PinnedLine({
  at,
  scrollRef
}: {
  /** When they left; null without a line. */
  at: number | null
  scrollRef: React.RefObject<HTMLElement | null>
}): React.JSX.Element | null {
  const words = useLeftOffWords(at ?? 0)
  const [shown, setShown] = useState(false)
  useEffect(() => {
    const scroller = scrollRef.current
    if (at === null || !scroller) {
      setShown(false)
      return
    }
    const measure = (): void => {
      const line = leftOffLineIn(scroller)
      const past = line
        ? scroller.getBoundingClientRect().top - line.getBoundingClientRect().top
        : 0
      setShown(past > 1 && past < scroller.clientHeight)
    }
    measure()
    scroller.addEventListener('scroll', measure, { passive: true })
    const stop = observeElementResize(scroller, measure)
    return () => {
      scroller.removeEventListener('scroll', measure)
      stop()
    }
  }, [at, scrollRef])
  if (at === null) {
    return null
  }
  return (
    <div
      aria-hidden
      data-left-off-pinned={shown}
      className={cn(
        'pointer-events-none absolute inset-x-0 top-0 z-10 bg-chat-pane px-4',
        LINE_CLASS,
        !shown && 'invisible'
      )}
    >
      <Line words={words} />
    </div>
  )
}

/** Keep the live region mounted before inserting text so screen readers announce it. */
function Announcement({
  at,
  count
}: {
  /** When they left, once they are back with news below; null otherwise. */
  at: number | null
  count: number
}): React.JSX.Element {
  const t = useTranslate()
  const words = useLeftOffWords(at ?? 0)
  // Said once for a visit: what comes after they are back is read as it comes.
  const [said, setSaid] = useState<{ at: number | null; count: number }>({ at: null, count: 0 })
  if (said.at !== at) {
    setSaid({ at, count })
  }
  return (
    <div aria-live="polite" className="sr-only">
      {at === null || said.at !== at
        ? null
        : `${words}. ${t('components.native-chat.leftOff.came', '{{count}} new since then', { count: said.count })}`}
    </div>
  )
}

/** Over the transcript: the line at the top of the view, and the words for a screen reader. */
export function NativeChatLeftOffOverlay({
  at,
  here,
  came,
  scrollRef
}: {
  /** When they left; null without a line. */
  at: number | null
  /** They are back. */
  here: boolean
  /** How much came meanwhile. */
  came: number
  scrollRef: React.RefObject<HTMLElement | null>
}): React.JSX.Element {
  return (
    <>
      <PinnedLine at={at} scrollRef={scrollRef} />
      <Announcement at={here ? at : null} count={came} />
    </>
  )
}
