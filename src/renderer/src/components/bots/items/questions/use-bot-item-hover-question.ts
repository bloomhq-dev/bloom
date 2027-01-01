// Shared answer-sending and multi-question step state for the right-panel Items list hover card,
// reusing the item view's pending-comment and question-step hooks directly.
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { toast } from 'sonner'
import { useTranslate } from '@/i18n/use-translate'
import { useBotHostOffline } from '@/lib/bot-host-views'
import { useLatestHandler } from '@/lib/use-latest-handler'
import type { Bot } from '#shared/bot-types'
import type { BotItem } from '#shared/bots/items/bot-items'
import { botItemQuestionEvent } from '#shared/bots/items/bot-item-question-view'
import { botItemHeldAnswersLimitNotice } from './bot-item-held-answers'
import { useBotItemPendingComments } from '../comments/use-bot-item-pending-comments'
import { useBotItemQuestionSteps } from './use-bot-item-question-steps'

export function useBotItemHoverQuestion({
  bot,
  item,
  question,
  onOpen,
  onClose
}: {
  bot: Bot
  item: BotItem
  question: NonNullable<BotItem['question']>
  onOpen: () => void
  onClose: () => void
}) {
  const t = useTranslate()
  const hostOffline = useBotHostOffline(bot.hostId)
  const events = useMemo(() => [botItemQuestionEvent(item, question)], [item, question])
  const pending = useBotItemPendingComments(bot, item.uid, events)
  const sentOnPick = useRef(false)
  const sendLatest = useLatestHandler(((text, paths = [], ...rest) => {
    sentOnPick.current = true
    pending.send(text, paths, item.lastEventId, ...rest)
  }) satisfies Parameters<typeof useBotItemQuestionSteps>[3])
  const { steps, quick } = useBotItemQuestionSteps(
    bot,
    item,
    events,
    sendLatest,
    pending.shown,
    true
  )
  const [sendingPick, setSendingPick] = useState<{ step: number } | null>(null)
  const answeredHere = useRef<string | null>(null)
  const focusNextStep = useRef(false)
  const stepsRef = useRef<HTMLDivElement | null>(null)

  // Keep options disabled whenever an in-flight, delivered, or failed send exists for this ask so a
  // failed answer stays on the item's Retry card and cannot be sent twice from the hover card.
  const askPending = pending.shown.find(
    (entry) => entry.intent?.askId === question.eventId || entry.origin === question.eventId
  )
  const delivered = Boolean(askPending && !askPending.failed && askPending.eventId !== null)

  useEffect(() => {
    if (answeredHere.current === question.eventId && delivered) {
      answeredHere.current = null
      onClose()
    }
  }, [delivered, onClose, question.eventId])

  const decisions = question.decisions ?? []
  const multiQuestion = decisions.length > 1
  const openStep = (() => {
    if (!multiQuestion || !steps) {
      return 0
    }
    const waits = (index: number): boolean => !steps.picks[index] && !steps.skipped.includes(index)
    const next =
      steps.reopened !== null && steps.lines.includes(steps.reopened)
        ? steps.reopened
        : steps.lines.find(waits)
    if (next !== undefined) {
      return next
    }
    return sendingPick?.step ?? Math.max(0, decisions.length - 1)
  })()

  useLayoutEffect(() => {
    if (!focusNextStep.current) {
      return
    }
    focusNextStep.current = false
    stepsRef.current
      ?.querySelector<HTMLElement>('button:not(:disabled), textarea:not(:disabled)')
      ?.focus({ preventScroll: true })
  }, [openStep])

  const disabled = hostOffline || Boolean(askPending)

  const handleOpen = (): void => {
    onClose()
    onOpen()
  }

  /** `words`: a picked reply's, several picks' or typed ones. False when they were not taken. */
  const handleAnswer = (stepIndex: number, words: string, keyboard: boolean): boolean => {
    if (disabled) {
      return false
    }
    if (multiQuestion && steps) {
      sentOnPick.current = false
      const over = steps.pick(stepIndex, words)
      if (over) {
        toast.error(botItemHeldAnswersLimitNotice(t, over))
        return false
      }
      const remainingOpen = steps.lines.some(
        (at) => at !== stepIndex && !steps.picks[at] && !steps.skipped.includes(at)
      )
      if (!remainingOpen) {
        if (sentOnPick.current) {
          answeredHere.current = question.eventId
          setSendingPick({ step: stepIndex })
        } else {
          // Final pick stayed held (e.g. a composer draft names a line): open the item without
          // discarding the draft so the user can review or send there.
          handleOpen()
        }
      } else if (keyboard) {
        focusNextStep.current = true
      }
      return true
    }
    const over = quick(words)
    if (over) {
      toast.error(botItemHeldAnswersLimitNotice(t, over))
      return false
    }
    answeredHere.current = question.eventId
    setSendingPick({ step: 0 })
    return true
  }

  return { openStep, disabled, stepsRef, handleAnswer, handleOpen }
}
