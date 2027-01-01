// Keep mounted for fading; hidden state is inert and excluded from assistive technology.
// A glass circle, or a pill that says how much is new below: a translucent blurred panel fill and the composer's hairline keep it light over busy text.
// Over a worker pill or its open card it rides 8px above them (--native-chat-worker-jump-lift);
// in a pane too short for both it steps aside while the card is open.

import { useCallback } from 'react'
import { ArrowDown } from 'lucide-react'
import { observeElementResize } from '@/lib/dom/shared-resize-observer'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { useTranslate } from '@/i18n/use-translate'
import { cn } from '@/lib/class-names'
import { keepFocusOnPress, NATIVE_CHAT_FLOATING_BUTTON_CLASS } from './native-chat-floating-button'

/** With words it is wider than the room the composer's details leave it. */
const WIDTH = '--native-chat-jump-width'

export function NativeChatJumpToLatest({
  visible,
  onJump,
  label,
  newBelow = 0,
  asksBelow = 0,
  beside
}: {
  visible: boolean
  onJump: () => void
  /** Jump to latest by default; names the button and its tooltip. */
  label?: string
  /** Messages and cards that came since the reader left; 0 shows only the arrow. */
  newBelow?: number
  /** Questions among them that wait for the person. */
  asksBelow?: number
  /** Another floating button sharing its row, before it. */
  beside?: React.ReactNode
}): React.JSX.Element {
  const t = useTranslate()
  const latest = label ?? t('components.native-chat.jumpToLatest', 'Jump to latest')
  const below =
    newBelow <= 0
      ? null
      : asksBelow > 0
        ? t('components.native-chat.leftOff.questionsBelow', '{{count}} questions below', {
            count: asksBelow,
            defaultValue_one: '{{count}} question below'
          })
        : t('components.native-chat.leftOff.newBelow', '{{count}} new below', { count: newBelow })
  const asks = below !== null && asksBelow > 0
  const shown = visible && below !== null
  const publishWidth = useCallback(
    (button: HTMLButtonElement | null) => {
      const view = button?.closest<HTMLElement>('[data-transcript-controls]')
      if (!button || !view || !shown) {
        return
      }
      const stop = observeElementResize(button, () =>
        view.style.setProperty(WIDTH, `${button.offsetWidth}px`)
      )
      return () => {
        stop()
        view.style.removeProperty(WIDTH)
      }
    },
    [shown]
  )
  const name = below ?? latest
  return (
    <div
      data-native-chat-jump-latest=""
      className="pointer-events-none absolute inset-x-0 bottom-[max(calc(var(--spacing)*3),var(--native-chat-worker-jump-lift,0px))] flex items-end justify-center gap-2 px-12 @max-lg:px-3"
    >
      {beside}
      <Tooltip>
        <TooltipTrigger asChild>
          <button
            ref={publishWidth}
            type="button"
            aria-label={name}
            data-shown={visible}
            inert={!visible}
            aria-hidden={!visible || undefined}
            onMouseDown={keepFocusOnPress}
            onClick={onJump}
            className={cn(
              NATIVE_CHAT_FLOATING_BUTTON_CLASS,
              'shrink-0',
              below ? 'gap-1.5 px-3.5 text-xs whitespace-nowrap tabular-nums' : 'w-8'
            )}
          >
            {asks ? <span aria-hidden className="size-2 rounded-full bg-agent-question" /> : null}
            {below}
            <ArrowDown className={below ? 'size-3.5' : 'size-4'} />
          </button>
        </TooltipTrigger>
        <TooltipContent side="top" sideOffset={4}>
          {asks ? t('components.native-chat.leftOff.toQuestion', 'Go to the question') : latest}
        </TooltipContent>
      </Tooltip>
    </div>
  )
}
