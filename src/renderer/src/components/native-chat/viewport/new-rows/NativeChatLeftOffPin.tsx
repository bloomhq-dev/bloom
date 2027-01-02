import { useContext, useState } from 'react'
import { Bookmark, X } from 'lucide-react'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { useTranslate } from '@/i18n/use-translate'
import { cn } from '@/lib/class-names'
import { useNativeChatMessageTimeWords } from '../../messages/rows/NativeChatMessageTimestamp'
import {
  keepFocusOnPress,
  NATIVE_CHAT_FLOATING_BUTTON_CLASS
} from '../scroll/native-chat-floating-button'
import { NativeChatForwardedGestureContext } from '../scroll/native-chat-reader-scroll-input'
import type { ChatPin } from './chat-place-keeper'
import { LINE_PX } from './chat-seen'

const PART_CLASS =
  'flex h-full items-center rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring'

/** Over the chat, at the top right: the way back to where the person was, or to what they never saw. */
export function NativeChatLeftOffPin({
  pin: shownPin,
  going,
  onGo,
  onClose
}: {
  pin: ChatPin | null
  /** Older rows are read to get there. */
  going: boolean
  onGo: () => void
  onClose: () => void
}): React.JSX.Element {
  const t = useTranslate()
  const forwardGesture = useContext(NativeChatForwardedGestureContext)
  // It comes and goes under a resting pointer, so the wheel goes on to the chat below it.
  const passWheel = ({ currentTarget, deltaY, deltaMode, ctrlKey }: React.WheelEvent): void => {
    const scroller = currentTarget
      .closest('[data-transcript-controls]')
      ?.querySelector('[data-native-chat-scroll]')
    if (!scroller || ctrlKey || deltaY === 0) {
      return
    }
    forwardGesture?.({ kind: 'wheel', deltaY, zoom: false })
    scroller.scrollTop += deltaMode === WheelEvent.DOM_DELTA_PIXEL ? deltaY : deltaY * LINE_PX
  }
  const shown = shownPin !== null
  // It fades out with the words it had.
  const [last, setLast] = useState(shownPin)
  if (shownPin && shownPin !== last) {
    setLast(shownPin)
  }
  const pin = shownPin ?? last
  const { kind, at, count, more } = pin ?? { kind: 'new', at: 0, count: 0, more: false }
  const time = useNativeChatMessageTimeWords(at)
  const words =
    kind === 'here'
      ? t('components.native-chat.leftOff.pin', 'You were here, {{time}}', { time })
      : null
  const fresh = more
    ? t('components.native-chat.leftOff.freshAtLeast', '{{count}}+ new', { count })
    : t('components.native-chat.leftOff.fresh', '{{count}} new', { count })
  const back =
    kind === 'here'
      ? t('components.native-chat.leftOff.back', 'Back to where you were')
      : t('components.native-chat.leftOff.toNew', 'Go to what you have not seen')
  const whole = [words, count > 0 ? fresh : null].filter((part) => part !== null).join('. ')
  const close = t('components.native-chat.leftOff.close', 'Close')
  // Said once for each place: what comes while it stands would say it again and again.
  const [said, setSaid] = useState<{ at: number; words: string } | null>(null)
  if (shown && said?.at !== at) {
    setSaid({ at, words: whole })
  }
  return (
    <>
      <div aria-live="polite" className="sr-only">
        {shown ? said?.words : null}
      </div>
      {pin ? (
        <div className="pointer-events-none absolute top-2 right-3 z-20 max-w-[calc(100%-1.5rem)]">
          <div
            data-left-off-pin=""
            data-shown={shown}
            inert={!shown}
            aria-hidden={!shown || undefined}
            onWheel={passWheel}
            className={cn(
              NATIVE_CHAT_FLOATING_BUTTON_CLASS,
              'text-xs whitespace-nowrap motion-safe:starting:opacity-0 tabular-nums data-[shown=false]:top-0 data-[shown=false]:right-0 data-[shown=false]:-translate-y-1'
            )}
          >
            <Tooltip>
              <TooltipTrigger asChild>
                <button
                  type="button"
                  aria-label={`${whole}. ${back}`}
                  aria-busy={going || undefined}
                  onMouseDown={keepFocusOnPress}
                  onClick={onGo}
                  className={cn(PART_CLASS, 'min-w-0 gap-1.5 pr-1 pl-2.5')}
                >
                  <Bookmark
                    className={cn(
                      'size-3.5 shrink-0 fill-current text-chat-unread',
                      going && 'motion-safe:animate-pulse'
                    )}
                  />
                  {words ? (
                    <span className="truncate [@container(width<30rem)]:hidden">{words}</span>
                  ) : null}
                  {count > 0 ? <span className="font-medium text-chat-unread">{fresh}</span> : null}
                </button>
              </TooltipTrigger>
              <TooltipContent side="bottom" sideOffset={4}>
                {back}
              </TooltipContent>
            </Tooltip>
            <button
              type="button"
              aria-label={close}
              onMouseDown={keepFocusOnPress}
              onClick={onClose}
              className={cn(
                PART_CLASS,
                'w-7 shrink-0 justify-center text-muted-foreground hover:text-foreground'
              )}
            >
              <X className="size-3.5" />
            </button>
          </div>
        </div>
      ) : null}
    </>
  )
}
