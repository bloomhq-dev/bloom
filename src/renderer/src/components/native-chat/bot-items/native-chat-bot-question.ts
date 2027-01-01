// What the chat's card of an item question shows: whether that ask still takes an answer, the answer it
// got, and what its agent said since. Read from the item's events, as the item page reads them.
import { useEffect, useMemo } from 'react'
import { useNow } from '@/lib/window-activity/use-now'
import type { BotRef } from '@/lib/bot-hosts'
import { useBotItemView, type BotItemViewRead } from '@/components/bots/items/use-bot-item-view'
import { botItemLastRead } from '@/components/bots/items/list/use-bot-items'
import { botNeedsYouItemsLastRead } from '@/components/bots/hosts/use-bot-needs-you-items'
import type { BotItemPendingComment } from '#shared/bots/items/bot-item-pending-comments'
import {
  isBotItemSnoozed,
  parseBotItemEventId,
  type BotItem,
  type BotItemEvent
} from '#shared/bots/items/bot-items'
import {
  botItemQuestionLine,
  botItemQuestionShape,
  type BotItemQuestionShape
} from '#shared/bots/items/bot-item-ask'
import { botItemAnswerWords } from '#shared/bots/items/bot-item-answer-lines'
import {
  botItemHostWaitingAsk,
  botItemQuestionPairing,
  botItemWaitingAsk,
  type BotItemQuestionAnswers
} from '#shared/bots/items/bot-item-question-answers'
import { botItemQuestionEvent } from '#shared/bots/items/bot-item-question-view'
import { botItemSentAnswers } from '#shared/bots/items/bot-item-sent-answers'
import { firstMarkdownPlainLine } from '#shared/markdown/markdown-plain-line'
import type { NativeChatBotAskedItem } from '#shared/native-chat/transcript/bot-chat/native-chat-bot-chat-rows'

const MINUTE_MS = 60_000
/** How far back a note without an id looks for its question. */
const UNNAMED_ASK_EVENTS = 300

export type NativeChatBotQuestion =
  /** `ask`: its question lines; null for one in prose, which the item's page answers. */
  | { state: 'open'; ask: BotItemQuestionAnswers | null }
  | { state: 'snoozed'; until: number; now: number }
  /** Takes no answer any more. `answer`: the owner's words, null when the item recorded none. */
  | { state: 'closed'; answer: string | null; replaced: boolean; reply: string | null }

/** The question's own event: an older host's note gives no id, so its words find it. */
function askedEventId(
  asked: NativeChatBotAskedItem,
  item: BotItem | null,
  events: readonly BotItemEvent[]
): string | null {
  return (
    asked.questionId ??
    events.findLast(
      ({ kind, actor, data }) =>
        kind === 'commented' && actor.kind !== 'owner' && data.text === asked.question
    )?.id ??
    (item?.question?.text === asked.question ? item.question.eventId : null)
  )
}

/** The item behind a chat's question, with its events back to that question. `settled`: nothing more
 *  will be read for it. */
export function useNativeChatBotQuestionItem(
  bot: BotRef,
  asked: NativeChatBotAskedItem
): {
  view: BotItemViewRead
  events: readonly BotItemEvent[]
  questionId: string | null
  settled: boolean
} {
  const { uid } = asked
  const listed =
    botNeedsYouItemsLastRead(bot)?.find((item) => item.uid === uid) ??
    botItemLastRead(bot, uid) ??
    undefined
  const view = useBotItemView(bot, uid, listed)
  const { item, eventsRead, hasEarlier, earlierFailed, loadEarlier } = view
  const earliest = view.events[0]?.id
  const questionId = askedEventId(asked, item, view.events)
  const loaded = view.events.some((event) => event.id === questionId)
  const older =
    eventsRead &&
    !loaded &&
    hasEarlier &&
    !earlierFailed &&
    (asked.questionId !== undefined || view.events.length < UNNAMED_ASK_EVENTS)
  useEffect(() => {
    if (older) {
      loadEarlier()
    }
  }, [older, earliest, loadEarlier])
  const events = useMemo(() => {
    const question = item?.question
    // The item holds its open question whole, so its options never wait on the event page.
    return !loaded &&
      item &&
      question?.eventId === questionId &&
      !question.partiallyAnswered &&
      botItemHostWaitingAsk(item) === questionId
      ? [botItemQuestionEvent(item, question), ...view.events]
      : view.events
  }, [loaded, item, questionId, view.events])
  return { view, events, questionId, settled: eventsRead && !older }
}

/** Per question line, the owner's words: a comment's the host has, or a send's on its way. */
function answeredLines(
  { shape, answers }: BotItemQuestionAnswers,
  sent: readonly (string | null)[] | undefined
): (string | null)[] {
  return shape.decisions.map((_, index) => {
    const answer = answers[index]
    return answer ? botItemAnswerWords(shape, index, answer.data) : (sent?.[index] ?? null)
  })
}

/** Its agent's newest comment after the answer, until it asks again; one that asks is a card of its own. */
function replySince(events: readonly BotItemEvent[], after: string): string | null {
  const from = events.findIndex((event) => event.id === after)
  if (from === -1) {
    return null
  }
  let reply: string | null = null
  for (const event of events.slice(from + 1)) {
    if (event.kind !== 'commented' || event.actor.kind !== 'bot') {
      continue
    }
    if (botItemQuestionShape(event.data).decisions.length > 0) {
      break
    }
    reply = typeof event.data.text === 'string' ? firstMarkdownPlainLine(event.data.text) : reply
  }
  return reply || null
}

/** Null until the ask's own event is read. */
export function nativeChatBotQuestion(
  item: BotItem,
  events: readonly BotItemEvent[],
  questionId: string,
  pending: readonly BotItemPendingComment[],
  now: number
): NativeChatBotQuestion | null {
  const ask = botItemQuestionPairing(item, events).questions.get(questionId)
  if (!ask) {
    return null
  }
  const lines = answeredLines(ask, botItemSentAnswers(pending).get(questionId))
  const sending = pending.filter((entry) => !entry.failed && entry.intent?.askId === questionId)
  const allTold = lines.every(
    (words, index) => words !== null || sending.some((entry) => entry.skipped?.includes(index))
  )
  // A failed send fills its lines too, but nothing has them: its question stays open with Retry.
  const told = allTold && (sending.length > 0 || ask.answers.every(Boolean))
  if (!told && botItemWaitingAsk(item, events)?.askId === questionId) {
    return isBotItemSnoozed(item, now) && item.snoozedUntil !== null
      ? { state: 'snoozed', until: item.snoozedUntil, now }
      : { state: 'open', ask }
  }
  const last = ask.answers
    .flatMap((answer) => (answer ? [answer.id] : []))
    .sort((a, b) => (parseBotItemEventId(a) ?? 0) - (parseBotItemEventId(b) ?? 0))
    .at(-1)
  return {
    state: 'closed',
    answer: lines.filter(Boolean).join(' · ') || null,
    replaced: ask.ended === 'replaced' && lines.some((words) => words === null),
    // An answer still on its way has no reply yet.
    reply: sending.length > 0 ? null : replySince(events, last ?? questionId)
  }
}

/** An ask that has no question lines, or whose event the item no longer shows: the item's status says
 *  whether it waits, and the owner's comment before that changed is the answer. */
export function nativeChatBotPlainQuestion(
  item: BotItem,
  events: readonly BotItemEvent[],
  asked: NativeChatBotAskedItem,
  questionId: string | null,
  now: number
): NativeChatBotQuestion {
  const { question } = item
  const isCurrent = question
    ? question.eventId === questionId || question.text === asked.question
    : botItemHostWaitingAsk(item) === null
  const askedAt = questionId === null ? null : parseBotItemEventId(questionId)
  const readTo = item.lastEventId ? parseBotItemEventId(item.lastEventId) : null
  // The note can land before the read that has its question.
  const unread = askedAt !== null && readTo !== null && readTo < askedAt
  if (unread || (item.status === 'needs_you' && isCurrent)) {
    return !unread && isBotItemSnoozed(item, now) && item.snoozedUntil !== null
      ? { state: 'snoozed', until: item.snoozedUntil, now }
      : { state: 'open', ask: null }
  }
  const from = events.findIndex((event) => event.id === questionId)
  const since = from === -1 ? [] : events.slice(from + 1)
  const moved = since.findIndex(
    ({ kind, data }) => kind === 'status' && typeof data.to === 'string' && data.to !== 'needs_you'
  )
  const answer = since
    .slice(0, moved === -1 ? undefined : moved)
    .find(({ kind, actor }) => kind === 'commented' && actor.kind === 'owner')
  const words = typeof answer?.data.text === 'string' ? answer.data.text : ''
  return {
    state: 'closed',
    answer: firstMarkdownPlainLine(words) || null,
    replaced: false,
    reply: answer ? replySince(events, answer.id) : null
  }
}

export function useNativeChatBotQuestion(
  { view: { item }, events, questionId, settled }: ReturnType<typeof useNativeChatBotQuestionItem>,
  asked: NativeChatBotAskedItem,
  pending: readonly BotItemPendingComment[]
): NativeChatBotQuestion | null {
  const now = useNow(MINUTE_MS)
  return useMemo(() => {
    if (!item) {
      return null
    }
    const paired = questionId ? nativeChatBotQuestion(item, events, questionId, pending, now) : null
    return (
      paired ?? (settled ? nativeChatBotPlainQuestion(item, events, asked, questionId, now) : null)
    )
  }, [item, events, questionId, settled, asked, pending, now])
}

/** An ask's questions on one line, as an answered card names them. */
export function nativeChatBotQuestionTitle(
  shape: BotItemQuestionShape | null,
  asked: string
): string {
  return shape && shape.decisions.length > 0
    ? shape.decisions.map(({ question }) => botItemQuestionLine(question)).join(' · ')
    : botItemQuestionLine(asked) || asked
}
