import { useCallback, useMemo } from 'react'
import { toast } from 'sonner'
import { openBotWorkspace, useBots } from '@/lib/bot-catalog'
import type { BotRef } from '@/lib/bot-hosts'
import { useShallow } from '@/store/shallow'
import type { Bot } from '#shared/bot-types'
import { useBotForChat, useBotGroupForWorkspace } from '@/lib/bots/workspaces/bot-workspace'
import { botErrorMessage } from '@/components/bots/core/bot-presentation'
import { BotItemOwnerCheck } from '@/components/bots/items/bot-item-owner-check'
import { openBotItem } from '@/components/bots/items/opening/bot-item-open'
import type { NativeChatBotAskedItem } from '#shared/native-chat/transcript/bot-chat/native-chat-bot-chat-rows'
import { useNativeChatVisualOwner } from '@/lib/agent-session/tab-identity/native-chat-visual-owner'
import { NativeChatBotAskedLine, NativeChatBotQuestionCard } from './NativeChatBotQuestionCard'
import { useNativeChatItemOwner } from './native-chat-item-bot'

function useRosterBot(ref: BotRef | null): Bot | null {
  const { hostId, id } = ref ?? {}
  const select = useShallow((bots: readonly Bot[]) =>
    bots.filter((bot) => bot.id === id && bot.hostId === hostId)
  )
  return useBots(id !== undefined, 'roster', select)[0] ?? null
}

/** The bot's page first: its panel is where the item shows. */
export function openBotPageItem(bot: Bot, uid: string): void {
  void openBotWorkspace(bot).then(
    (opened) => {
      if (opened) {
        openBotItem(bot, uid)
      }
    },
    (error: unknown) => toast.error(botErrorMessage(error))
  )
}

/** One question a note says the owner was asked, as its item has it now. */
function AskedQuestion({
  item,
  home,
  notedBotId
}: {
  item: NativeChatBotAskedItem
  home: BotRef | null
  notedBotId?: string
}): React.JSX.Element {
  const { bot: owner, failed, checkOwner } = useNativeChatItemOwner(item.uid, notedBotId)
  const bot = useRosterBot(owner)
  const open = useCallback(() => {
    if (home) {
      openBotItem(home, item.uid, owner?.id)
    } else if (bot) {
      openBotPageItem(bot, item.uid)
    }
  }, [home, bot, owner?.id, item.uid])
  if (!bot) {
    return (
      <NativeChatBotAskedLine
        question={item.question}
        unknown={failed || owner !== null}
        onOpenItem={home ? open : undefined}
      />
    )
  }
  return (
    <BotItemOwnerCheck value={checkOwner}>
      <NativeChatBotQuestionCard bot={bot} asked={item} onOpenItem={open} />
    </BotItemOwnerCheck>
  )
}

export function NativeChatBotNeedsYouCards({
  items,
  ownerBotId
}: {
  items: readonly NativeChatBotAskedItem[]
  ownerBotId?: string
}): React.JSX.Element {
  const owner = useNativeChatVisualOwner()
  const bot = useBotForChat(owner)
  const group = useBotGroupForWorkspace(bot ? null : (owner?.worktreeId ?? null))
  const { hostId, id } = bot ?? group ?? {}
  const home = useMemo(() => (hostId && id ? { hostId, id } : null), [hostId, id])
  return (
    <div className="flex flex-col gap-1.5">
      {items.map((item) => (
        <AskedQuestion
          key={item.questionId ?? item.uid}
          item={item}
          home={home}
          notedBotId={ownerBotId}
        />
      ))}
    </div>
  )
}
