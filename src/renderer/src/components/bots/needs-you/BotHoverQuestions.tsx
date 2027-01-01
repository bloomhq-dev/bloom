// The bot's own open questions on its hover card, answered in place: its chat's, then its items', one at
// a time. What was answered here stays a line until the card closes.
import { useMemo, useState } from 'react'
import { botTarget } from '@/lib/bot-hosts'
import { useNow } from '@/lib/window-activity/use-now'
import type { Bot } from '#shared/bot-types'
import { isBotItemSnoozed } from '#shared/bots/items/bot-items'
import type { NativeChatBotAskedItem } from '#shared/native-chat/transcript/bot-chat/native-chat-bot-chat-rows'
import { openBotPageItem } from '../../native-chat/bot-items/NativeChatBotNeedsYouCard'
import { NativeChatBotQuestionCard } from '../../native-chat/bot-items/NativeChatBotQuestionCard'
import { AgentAnsweredLine } from '../answer-card/AgentQuestion'
import { ChatCardBody } from '../answer-card/AgentCardBody'
import { useBotNeedsYouItems } from '@/components/bots/hosts/use-bot-needs-you-items'

const MINUTE_MS = 60_000

type AskedItem = NativeChatBotAskedItem & { questionId: string }

export function BotHoverChatQuestion({
  bot,
  sessionId,
  onOpenChat
}: {
  bot: Bot
  sessionId: string
  onOpenChat: () => void
}): React.JSX.Element {
  const target = useMemo(() => botTarget(bot), [bot])
  return (
    <ChatCardBody
      target={target}
      sessionId={sessionId}
      showsMessage={false}
      onOpenChat={onOpenChat}
    />
  )
}

/** Those shown while the card is open; null reads nothing. `waiting`: how many of them still wait. */
export function useBotHoverItemQuestions(bot: Bot | null): {
  shown: readonly AskedItem[]
  waiting: number
} {
  const { read } = useBotNeedsYouItems(bot)
  const now = useNow(MINUTE_MS)
  const [shown, setShown] = useState<readonly AskedItem[]>([])
  const open = useMemo(
    () =>
      (read?.items ?? []).flatMap((item): AskedItem[] => {
        const { question } = item
        return question?.decisions?.length && !isBotItemSnoozed(item, now)
          ? [{ uid: item.uid, question: question.text, questionId: question.eventId }]
          : []
      }),
    [read, now]
  )
  const isOpen = ({ questionId }: AskedItem): boolean =>
    open.some((each) => each.questionId === questionId)
  const next = shown.some(isOpen) ? undefined : open[0]
  if (next) {
    setShown([...shown, next])
  }
  return { shown, waiting: shown.filter(isOpen).length }
}

export function BotHoverItemQuestions({
  bot,
  shown
}: {
  bot: Bot
  shown: readonly AskedItem[]
}): React.JSX.Element | null {
  if (shown.length === 0) {
    return null
  }
  return (
    <div className="flex flex-col gap-1.5">
      {shown.map((asked) => (
        <NativeChatBotQuestionCard
          key={asked.questionId}
          bot={bot}
          asked={asked}
          onOpenItem={() => openBotPageItem(bot, asked.uid)}
          answeredLine={(answer) => <AgentAnsweredLine words={answer} />}
        />
      ))}
    </div>
  )
}
