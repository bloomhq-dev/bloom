// An item's question in the chat that asked it. Open, it takes the answer here; once answered anywhere,
// it is one line: the question, the answer, the item's status now and, under it, what its agent said since.
import { useRef } from 'react'
import { AlarmClock, Check, Minus } from 'lucide-react'
import { useTranslate } from '@/i18n/use-translate'
import { cn } from '@/lib/class-names'
import { useLatestHandler } from '@/lib/use-latest-handler'
import { useBotHostOffline } from '@/lib/bot-host-views'
import { AgentQuestionIcon } from '@/components/agent/status/AgentQuestionIcon'
import { BotItemOfflineContext } from '@/components/bots/items/bot-item-offline-context'
import { returnBotItemCommentDraft } from '@/components/bots/items/comments/bot-item-comment-draft'
import { useBotItemPendingComments } from '@/components/bots/items/comments/use-bot-item-pending-comments'
import { BotItemStatusIcon } from '@/components/bots/items/status/BotItemStatusIcon'
import { botItemStatusName } from '@/components/bots/items/status/bot-item-status-name'
import { formatBotItemSnoozeTime } from '@/components/bots/items/status/bot-item-snooze-time'
import type { Bot } from '#shared/bot-types'
import { botItemHostWaitingAsk } from '#shared/bots/items/bot-item-question-answers'
import { botItemQuestionLine, botItemQuestionShape } from '#shared/bots/items/bot-item-ask'
import type { NativeChatBotAskedItem } from '#shared/native-chat/transcript/bot-chat/native-chat-bot-chat-rows'
import { NativeChatBotOpenQuestion } from './NativeChatBotOpenQuestion'
import {
  nativeChatBotQuestionTitle,
  useNativeChatBotQuestion,
  useNativeChatBotQuestionItem
} from './native-chat-bot-question'
import { useKeepsLostFocus } from './use-keeps-lost-focus'

/** On an open question's card, by its ask: what the button above the message box scrolls to. */
export const NATIVE_CHAT_BOT_QUESTION_ATTRIBUTE = 'data-bot-question-card'

const FRAME =
  'rounded-xl border border-border bg-card font-sans text-sm text-card-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring'
const LINE_BUTTON =
  'min-w-0 rounded-md text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring'

/** What a question was when it was asked, where nothing tells whether it still needs the owner. */
export function NativeChatBotAskedLine({
  question,
  unknown,
  onOpenItem
}: {
  question: string
  /** False while it is still being read. */
  unknown: boolean
  onOpenItem?: () => void
}): React.JSX.Element {
  const t = useTranslate()
  const line = botItemQuestionLine(question) || question
  const words = (
    <>
      {/* Kept while it is read, so the words stay where they are when its sign comes. */}
      <span aria-hidden className="size-3.5 shrink-0">
        {unknown ? <AgentQuestionIcon className="size-3.5 text-muted-foreground" /> : null}
      </span>
      {unknown ? (
        <span className="shrink-0 text-xs text-muted-foreground">
          {t('components.native-chat.botQuestion.askedYou', 'Asked you')}
        </span>
      ) : null}
      <span className="min-w-0 flex-1 truncate text-muted-foreground">{line}</span>
    </>
  )
  const hint = unknown
    ? `${line}\n${t('components.native-chat.botQuestion.unknownHint', 'Can’t check now whether this still needs you')}`
    : line
  return (
    <div
      data-bot-needs-you=""
      data-bot-question-state={unknown ? 'unknown' : 'reading'}
      className={cn(FRAME, 'px-3 py-1.5')}
    >
      {onOpenItem ? (
        <button
          type="button"
          title={hint}
          className={cn(LINE_BUTTON, 'flex w-full items-center gap-2')}
          onClick={onOpenItem}
        >
          {words}
        </button>
      ) : (
        <div title={hint} className="flex items-center gap-2">
          {words}
        </div>
      )}
    </div>
  )
}

export function NativeChatBotQuestionCard({
  bot,
  asked,
  onOpenItem,
  answeredLine
}: {
  /** The bot that owns the item. */
  bot: Bot
  asked: NativeChatBotAskedItem
  onOpenItem: () => void
  /** Says the answer where the whole line has no room, as on a hover card. */
  answeredLine?: (answer: string) => React.ReactNode
}): React.JSX.Element {
  const t = useTranslate()
  const offline = useBotHostOffline(bot.hostId)
  const read = useNativeChatBotQuestionItem(bot, asked)
  const { view, events, questionId } = read
  const { item } = view
  const pending = useBotItemPendingComments(bot, asked.uid, events)
  const question = useNativeChatBotQuestion(read, asked, pending.shown)
  const root = useRef<HTMLDivElement | null>(null)
  const open = question?.state === 'open'
  // Answering here removes the control that had focus; the card keeps it, so typing still finds the chat.
  const onFocus = useKeepsLostFocus(root, open)
  const askEvent = events.find((event) => event.id === questionId)
  const title = nativeChatBotQuestionTitle(
    askEvent ? botItemQuestionShape(askEvent.data) : null,
    asked.question
  )
  const openItem = useLatestHandler(onOpenItem)
  // An answer stands whatever happened since; the rest can have changed while nothing could be read.
  const unknown =
    (offline || view.failed) && !view.refreshed && !view.deleted && question?.state !== 'closed'
  if (unknown || (!question && !view.deleted)) {
    return <NativeChatBotAskedLine question={title} unknown={unknown} onOpenItem={openItem} />
  }
  const askedWord = t('components.native-chat.botQuestion.askedYou', 'Asked you')
  const openWord = offline ? askedWord : botItemStatusName('needs_you', t)
  if (item && question?.state === 'open' && !question.ask && !view.deleted) {
    return (
      <div
        ref={root}
        data-bot-needs-you=""
        data-bot-question-state="open"
        tabIndex={-1}
        className={cn(FRAME, 'px-3 py-1.5')}
      >
        <button
          type="button"
          title={title}
          className={cn(LINE_BUTTON, 'flex w-full items-center gap-2')}
          onClick={openItem}
        >
          <AgentQuestionIcon
            className={cn('size-3.5 shrink-0', offline && 'text-muted-foreground')}
          />
          <span
            className={cn(
              'shrink-0 text-xs',
              offline ? 'text-muted-foreground' : 'font-medium text-agent-question-text'
            )}
          >
            {openWord}
          </span>
          <span className="min-w-0 flex-1 truncate">{title}</span>
        </button>
      </div>
    )
  }
  if (item && questionId && question?.state === 'open' && question.ask && !view.deleted) {
    return (
      <div
        ref={root}
        {...{ [NATIVE_CHAT_BOT_QUESTION_ATTRIBUTE]: questionId }}
        data-bot-needs-you=""
        data-bot-question-state="open"
        role="group"
        aria-label={`${openWord}: ${title}`}
        tabIndex={-1}
        onFocus={onFocus}
        className={cn(FRAME, 'px-3.5 pt-2.5 pb-2')}
      >
        <button
          type="button"
          className={cn(
            LINE_BUTTON,
            'mb-1 flex max-w-full items-center gap-1.5 text-xs text-muted-foreground hover:text-foreground'
          )}
          title={t('components.native-chat.botQuestion.openItem', 'Open item')}
          onClick={openItem}
        >
          <BotItemStatusIcon status="needs_you" stale={offline} />
          <span className="shrink-0">{openWord}</span>
          <span className="min-w-0 truncate">
            · #{item.number} {item.title}
          </span>
        </button>
        <BotItemOfflineContext value={offline}>
          <NativeChatBotOpenQuestion
            bot={bot}
            item={item}
            events={events}
            eventsRead={view.eventsRead}
            questionId={questionId}
            ask={question.ask}
            onOpenItem={openItem}
          />
        </BotItemOfflineContext>
      </div>
    )
  }
  const closed = question?.state === 'closed' ? question : null
  const answer = closed?.answer ?? null
  if (answer && answeredLine) {
    return (
      <div
        ref={root}
        data-bot-question-state="closed"
        tabIndex={-1}
        className="rounded-md outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        {answeredLine(answer)}
      </div>
    )
  }
  const fact = view.deleted
    ? t('bots.items.view.deleted', 'This item was deleted.')
    : question?.state === 'snoozed'
      ? t('bots.items.snooze.until', 'Snoozed until {{when}}', {
          when: formatBotItemSnoozeTime(question.until, question.now)
        })
      : closed && (closed.replaced || !answer)
        ? t('components.native-chat.botQuestion.noLongerNeedsYou', 'No longer needs you')
        : null
  const words = [answer, fact].filter(Boolean).join(' · ')
  const why = closed?.replaced
    ? t('bots.items.ask.replacedByNewer', 'Replaced by a newer question')
    : null
  // The host takes no second answer to a question; a correction goes to the agent as a comment, in the
  // owner's own words. While the item asks something else, a prepared one could be read as its answer.
  const change = (): void => {
    if (item && botItemHostWaitingAsk(item) === null) {
      returnBotItemCommentDraft(
        bot,
        asked.uid,
        `${t('components.native-chat.botQuestion.changeDraft', 'Change my answer to “{{question}}” to:', { question: title })} `
      )
    }
    openItem()
  }
  return (
    <div
      ref={root}
      data-bot-needs-you=""
      data-bot-question-state={question?.state ?? 'reading'}
      tabIndex={-1}
      className={cn(FRAME, '@container px-3 py-1.5')}
    >
      <div className="flex min-w-0 items-start gap-2 @md:items-center">
        <button
          type="button"
          disabled={view.deleted}
          title={[[title, words].filter(Boolean).join(': '), why].filter(Boolean).join('\n')}
          className={cn(
            LINE_BUTTON,
            'flex flex-1 items-start gap-2 hover:[&>span]:text-foreground @md:items-center [&>svg]:mt-0.75 @md:[&>svg]:mt-0'
          )}
          onClick={openItem}
        >
          {question?.state === 'snoozed' ? (
            <AlarmClock aria-hidden className="size-3.5 shrink-0 text-muted-foreground" />
          ) : answer ? (
            <Check aria-hidden className="size-3.5 shrink-0 text-muted-foreground" />
          ) : question ? (
            <Minus aria-hidden className="size-3.5 shrink-0 text-muted-foreground" />
          ) : null}
          {/* A long question gives way first, so the answer stays readable; a narrow chat gives each its line. */}
          <span className="flex min-w-0 flex-1 flex-col text-muted-foreground @md:flex-row @md:gap-1">
            <span className="min-w-0 truncate">
              {words ? `${title.replace(/[?:：？.。\s]+$/u, '')}:` : title}
            </span>
            {words ? (
              <span className="shrink-0 truncate @md:max-w-[65%]">
                {answer ? <b className="font-medium">{answer}</b> : null}
                {answer && fact ? ' · ' : null}
                {fact}
              </span>
            ) : null}
          </span>
          {/* While it asks something else, that question's own card says so. */}
          {item && question && !view.deleted && item.status !== 'needs_you' ? (
            <span
              data-bot-question-item-status={item.status}
              className="flex h-5 shrink-0 items-center gap-1.5 text-xs text-muted-foreground"
            >
              <BotItemStatusIcon status={item.status} />
              <span className="sr-only @md:not-sr-only">{botItemStatusName(item.status, t)}</span>
            </span>
          ) : null}
        </button>
        {answer && !view.deleted ? (
          <button
            type="button"
            className={cn(
              LINE_BUTTON,
              'h-5 shrink-0 px-1 text-xs text-muted-foreground hover:text-foreground'
            )}
            title={t(
              'components.native-chat.botQuestion.changeHint',
              'Tell the agent on the item; it already has your answer'
            )}
            onClick={change}
          >
            {t('bots.items.ask.change', 'Change')}
          </button>
        ) : null}
      </div>
      {closed?.reply ? (
        <p title={closed.reply} className="truncate pl-5.5 text-xs text-muted-foreground">
          {t('components.native-chat.botQuestion.reply', '{{name}}: {{text}}', {
            name: bot.name,
            text: closed.reply
          })}
        </p>
      ) : null}
    </div>
  )
}
