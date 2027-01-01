// "1 question", over the transcript's end beside the worker chip: open item questions this chat asked
// whose cards are out of view. Pressing it goes to the newest one.
import { useCallback, useEffect, useMemo, useState, type RefObject } from 'react'
import { useTranslate } from '@/i18n/use-translate'
import { cn } from '@/lib/class-names'
import { AgentQuestionIcon } from '@/components/agent/status/AgentQuestionIcon'
import { useLatestHandler } from '@/lib/use-latest-handler'
import { observeElementResize } from '@/lib/dom/shared-resize-observer'
import { useNow } from '@/lib/window-activity/use-now'
import { useBotHostOffline } from '@/lib/bot-host-views'
import { useBotForChat } from '@/lib/bots/workspaces/bot-workspace'
import { useNativeChatVisualOwner } from '@/lib/agent-session/tab-identity/native-chat-visual-owner'
import { useBotNeedsYouItems } from '@/components/bots/hosts/use-bot-needs-you-items'
import { LOCAL_EXECUTION_HOST_ID } from '#shared/execution-host/execution-host'
import { isBotItemSnoozed } from '#shared/bots/items/bot-items'
import type { NativeChatTranscriptSlot } from '../conversation/slots/native-chat-transcript-slots'
import { WORKER_DOCK_SURFACE_CLASS } from '../tools/tasks/dock/WorkerDockPill'
import { NATIVE_CHAT_BOT_QUESTION_ATTRIBUTE } from './NativeChatBotQuestionCard'

const MINUTE_MS = 60_000
/** How much of a card counts as seen: its question line and first option. */
const SEEN_PX = 64
const WIDTH = '--native-chat-open-questions-width'

export type NativeChatOpenQuestion = { questionId: string; uid: string; ownerBotId: string }

function askedQuestionIds(slots: readonly NativeChatTranscriptSlot[]): ReadonlySet<string> {
  return new Set(
    slots.flatMap((slot) =>
      slot.kind === 'message'
        ? (slot.needsYou ?? []).flatMap(({ questionId }) => questionId ?? [])
        : []
    )
  )
}

function isInView(scroller: HTMLElement, questionId: string): boolean {
  const card = scroller.querySelector(
    `[${NATIVE_CHAT_BOT_QUESTION_ATTRIBUTE}="${CSS.escape(questionId)}"]`
  )
  if (!card) {
    return false
  }
  const shown = card.getBoundingClientRect()
  const view = scroller.getBoundingClientRect()
  const seen = Math.min(shown.bottom, view.bottom) - Math.max(shown.top, view.top)
  return seen >= Math.min(SEEN_PX, shown.height)
}

/** Whether a card out of view stands under it. Rows far off are not drawn, so those go by their place in the list. */
function isBelowView(
  scroller: HTMLElement,
  slots: readonly NativeChatTranscriptSlot[],
  questionId: string
): boolean {
  const top = scroller.getBoundingClientRect().top
  const card = scroller.querySelector(
    `[${NATIVE_CHAT_BOT_QUESTION_ATTRIBUTE}="${CSS.escape(questionId)}"]`
  )
  if (card) {
    return card.getBoundingClientRect().top > top
  }
  const inView = [
    ...scroller.querySelectorAll<HTMLElement>('[data-native-chat-window] > [data-index]')
  ].find((row) => row.getBoundingClientRect().bottom > top)
  const at = slots.findIndex(
    (slot) =>
      slot.kind === 'message' && slot.needsYou?.some((asked) => asked.questionId === questionId)
  )
  return at > Number(inView?.dataset.index ?? 0)
}

const NO_QUESTIONS: readonly NativeChatOpenQuestion[] = []

const sameQuestions = (
  a: readonly NativeChatOpenQuestion[],
  b: readonly NativeChatOpenQuestion[]
): boolean => a.length === b.length && a.every((question, index) => question === b[index])

export function NativeChatOpenQuestions({
  slots,
  sessionId,
  scrollRef,
  isVisible,
  besideJump,
  onShow,
  onBelow
}: {
  slots: readonly NativeChatTranscriptSlot[]
  sessionId: string | null
  scrollRef: RefObject<HTMLDivElement | null>
  isVisible: boolean
  /** Jump to latest shows, in the middle. */
  besideJump: boolean
  onShow: (question: NativeChatOpenQuestion) => void
  /** Set while the jump button counts what is new: it names these questions then, and this button steps aside. */
  onBelow?: ((questions: readonly NativeChatOpenQuestion[]) => void) | null
}): React.JSX.Element | null {
  const t = useTranslate()
  const bot = useBotForChat(useNativeChatVisualOwner())
  const offline = useBotHostOffline(bot?.hostId ?? LOCAL_EXECUTION_HOST_ID)
  const { read } = useBotNeedsYouItems(isVisible ? bot : null, false)
  const now = useNow(MINUTE_MS)
  const asked = useMemo(() => askedQuestionIds(slots), [slots])
  const open = useMemo(
    () =>
      (read?.items ?? []).flatMap((item): NativeChatOpenQuestion[] => {
        const question = item.question
        if (!question?.decisions?.length || isBotItemSnoozed(item, now)) {
          return []
        }
        const asker = question.asked?.actor
        // One asked further back than the loaded history counts too; showing it loads up to it.
        const isHere =
          asked.has(question.eventId) || (asker?.kind === 'bot' && asker.chatId === sessionId)
        return isHere
          ? [{ questionId: question.eventId, uid: item.uid, ownerBotId: item.owner.botId }]
          : []
      }),
    [read, asked, now, sessionId]
  )
  const [away, setAway] = useState(NO_QUESTIONS)
  const [below, setBelow] = useState(NO_QUESTIONS)
  const measure = useLatestHandler(() => {
    const scroller = scrollRef.current
    const next = scroller ? open.filter(({ questionId }) => !isInView(scroller, questionId)) : []
    setAway((last) => (sameQuestions(last, next) ? last : next))
    const under =
      scroller && onBelow
        ? next.filter(({ questionId }) => isBelowView(scroller, slots, questionId))
        : NO_QUESTIONS
    setBelow((last) => (sameQuestions(last, under) ? last : under))
  })
  useEffect(() => {
    onBelow?.(offline ? NO_QUESTIONS : below)
    return () => onBelow?.(NO_QUESTIONS)
  }, [below, offline, onBelow])
  useEffect(() => {
    const scroller = scrollRef.current
    if (!scroller || open.length === 0) {
      measure()
      return
    }
    let frame = 0
    // A frame later the window has drawn the rows a scroll brought in.
    const later = (): void => {
      cancelAnimationFrame(frame)
      frame = requestAnimationFrame(measure)
    }
    later()
    scroller.addEventListener('scroll', later, { passive: true })
    const content = scroller.firstElementChild
    const stops = [
      observeElementResize(scroller, later),
      ...(content ? [observeElementResize(content, later)] : [])
    ]
    return () => {
      cancelAnimationFrame(frame)
      scroller.removeEventListener('scroll', later)
      stops.forEach((stop) => stop())
    }
  }, [open, slots, scrollRef, measure, onBelow])
  // In the middle, the composer's details end before it, as they do before the worker chip.
  const publishWidth = useCallback(
    (button: HTMLButtonElement | null) => {
      const view = button?.closest<HTMLElement>(
        '[data-native-chat-open-questions-row]'
      )?.parentElement
      if (!button || !view || besideJump) {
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
    [besideJump]
  )
  const newest = (onBelow ? away.filter((question) => !below.includes(question)) : away).at(-1)
  if (!newest || offline) {
    return null
  }
  return (
    <div
      data-native-chat-open-questions-row=""
      className={cn(
        'pointer-events-none absolute bottom-0 z-20 flex',
        // Beside the worker chip (or Jump to latest), which keeps the middle.
        '[[style*="--native-chat-worker-chip-width"]_&]:right-1 [[style*="--native-chat-worker-chip-width"]_&]:left-[calc(50%+var(--native-chat-worker-chip-width)/2+var(--native-chat-live-browser-label-room,0px)+var(--spacing)*1.5)] [[style*="--native-chat-worker-chip-width"]_&]:justify-start',
        besideJump
          ? cn(
              'right-3 left-[calc(50%+max(var(--native-chat-jump-width,0px)/2+var(--spacing)*2,var(--spacing)*6))] justify-start',
              // With its count that button leaves no room beside it in a narrow chat, only above.
              onBelow && '@max-lg:inset-x-3 @max-lg:bottom-12 @max-lg:justify-center'
            )
          : 'inset-x-3 justify-center'
      )}
    >
      <button
        ref={publishWidth}
        type="button"
        data-native-chat-open-questions=""
        className={cn(
          WORKER_DOCK_SURFACE_CLASS,
          'flex h-6.5 min-w-0 items-center gap-2 rounded-xl px-2.5 font-sans text-xs whitespace-nowrap shadow-sm hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring'
        )}
        onClick={() => onShow(newest)}
      >
        <AgentQuestionIcon className="size-3.5 shrink-0" />
        <span className="min-w-0 truncate">
          {t('components.native-chat.botQuestion.count', '{{count}} questions', {
            count: away.length,
            defaultValue_one: '{{count}} question'
          })}
        </span>
      </button>
    </div>
  )
}
