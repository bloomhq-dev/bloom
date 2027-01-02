import { useLayoutEffect, useRef } from 'react'
import { useTranslate } from '@/i18n/use-translate'
import { cn } from '@/lib/class-names'
import { observeElementResize } from '@/lib/dom/shared-resize-observer'
import { useNativeChatMessageTimeWords } from '../../messages/rows/NativeChatMessageTimestamp'

/** Stands between what the person saw last and what came since; without a time, over what they never saw. */
export function NativeChatNewRowsMarker({
  marker: { at, done = false },
  className
}: {
  marker: { at: number; done?: boolean }
  /** Margins from the row, which knows what sits above and below the line. */
  className?: string
}): React.JSX.Element {
  const t = useTranslate()
  const time = useNativeChatMessageTimeWords(at)
  const words =
    at > 0
      ? t('components.native-chat.leftOff.line', 'You left here, {{time}}', { time })
      : t('components.native-chat.leftOff.lineNew', 'Not seen yet')
  const rule = (
    <span
      aria-hidden
      className={cn('h-px min-w-3 flex-1', done ? 'bg-chat-unread/25' : 'bg-chat-unread/45')}
    />
  )
  return (
    <div
      role="separator"
      aria-label={words}
      data-left-off-line=""
      data-native-chat-find-skip=""
      // Nothing to click; pulled up over your bubble's copy button, it must not take its clicks or hover.
      // The same height once it is read, so nothing moves.
      className={cn(
        'pointer-events-none flex h-7.5 items-center gap-2.5 overflow-hidden text-xs whitespace-nowrap select-none motion-safe:transition-colors',
        done ? 'text-chat-foreground-faint' : 'font-medium text-chat-unread',
        className
      )}
    >
      {rule}
      <span className="min-w-0 truncate">{words}</span>
      {rule}
    </div>
  )
}

/** In an answer that was still being written at the person's place: between its paragraphs, in room made over the first new one. */
export function NativeChatLeftOffCut({
  marker,
  messageId,
  blocks
}: {
  marker: { at: number; done?: boolean }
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
      <style>{`${text} > :nth-child(${blocks + 1}) { margin-top: calc(var(--spacing) * 9) !important }`}</style>
      <div ref={ref} className="absolute inset-x-0">
        <NativeChatNewRowsMarker marker={marker} />
      </div>
    </>
  )
}
