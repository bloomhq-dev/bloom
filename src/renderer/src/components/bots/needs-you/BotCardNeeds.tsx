// What a bot in a group's hover card waits for, under its row: each question in a line with where it is
// asked, a click away.
import { useMemo } from 'react'
import { useTranslate } from '@/i18n/use-translate'
import { useBotGroups } from '@/lib/bot-group-list'
import { useNow } from '@/lib/window-activity/use-now'
import type { Bot } from '#shared/bot-types'
import {
  botGroupItemSource,
  botGroupNeedSource,
  botNeedChat,
  botWorkerChatMap
} from '#shared/bots/groups/bot-group-items-scope'
import { botItemsByDispatch } from '#shared/bots/bot-item-groups'
import { isBotItemSnoozed } from '#shared/bots/items/bot-items'
import { visibleWithOverflow } from '#shared/list-overflow'
import { openBotPageItem } from '../../native-chat/bot-items/NativeChatBotNeedsYouCard'
import { useBotChatTree } from '../chat-tree/use-bot-chat-tree'
import { botGroupSourceLabels } from '../groups/bot-group-source-labels'
import { useBotNeedsYouItems } from '../hosts/use-bot-needs-you-items'
import { botNeedOpener } from './bot-need-open'
import { askOf } from './bot-need-words'
import { useBotNow, type BotNeedView } from './use-bot-now'

const SHOWN = 3
const MINUTE_MS = 60_000
const NO_IDS: ReadonlySet<string> = new Set()
const LINE =
  'flex h-6 min-w-0 shrink-0 items-center gap-1 rounded-md pl-[34px] pr-1.5 text-left text-xs outline-none'

type Line = {
  key: string
  title: React.ReactNode
  place: React.ReactNode
  open: (() => void) | null
}

export function BotCardNeeds({
  bot,
  onMore
}: {
  bot: Bot
  /** Opens the bot, for what does not fit here. */
  onMore: () => void
}): React.JSX.Element | null {
  const t = useTranslate()
  const clock = useNow(MINUTE_MS)
  const { ownNeeds } = useBotNow(bot)
  const { chats } = useBotChatTree(bot)
  const { read } = useBotNeedsYouItems(bot)
  const allGroups = useBotGroups()
  const lines = useMemo(() => {
    const groups = allGroups.filter(({ hostId }) => hostId === bot.hostId)
    const labels = botGroupSourceLabels(t)
    const items = read?.items ?? []
    const byDispatch = botItemsByDispatch(items)
    const itemOf = (id: string) => byDispatch.get(id) ?? null
    const workers = botWorkerChatMap(chats)
    const lookup = {
      homeChatId: bot.chatSessionId ?? null,
      itemOf,
      workerChatOf: (key: string) => workers.get(key)?.chatId ?? null
    }
    const context = { groupHostId: bot.hostId, groupIds: NO_IDS, hostGroups: groups, labels }
    const ofNeed = (need: BotNeedView): Line => {
      const ask = askOf(need, bot, t)
      const open = botNeedOpener(bot, need)
      if (need.kind === 'connector' || need.kind === 'access' || need.kind === 'paired-ask') {
        return { key: need.key, title: ask.title, place: ask.detail, open }
      }
      const chatId = botNeedChat(need, lookup)
      const chat = chats.find((each) => each.chatId === chatId) ?? null
      const place = botGroupNeedSource(need, bot, context, { chatId, chat }, itemOf)
      // A chat's own name is where it is asked, so the line starts with what it is.
      return {
        key: need.key,
        title: need.kind === 'session' ? ask.title : ask.detail,
        place: place ?? ask.detail,
        open
      }
    }
    return [
      ...ownNeeds.map(ofNeed),
      ...items
        .filter((item) => !isBotItemSnoozed(item, clock))
        .map((item) => ({
          key: `item:${item.uid}`,
          title: item.title,
          place: botGroupItemSource(item, groups, labels),
          open: () => openBotPageItem(bot, item.uid)
        }))
    ]
  }, [allGroups, bot, chats, clock, ownNeeds, read, t])
  const { visible, hiddenCount } = visibleWithOverflow(lines, SHOWN)
  if (lines.length === 0) {
    return null
  }
  return (
    <>
      {visible.map(({ key, title, place, open }) => (
        <button
          key={key}
          type="button"
          disabled={!open}
          onClick={open ?? undefined}
          className={`${LINE} text-foreground enabled:cursor-pointer enabled:hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset`}
        >
          <span className="min-w-0 truncate">{title}</span>
          {place ? (
            <span className="max-w-[50%] shrink-0 truncate text-muted-foreground">· {place}</span>
          ) : null}
        </button>
      ))}
      {hiddenCount > 0 ? (
        <button
          type="button"
          onClick={onMore}
          className={`${LINE} cursor-pointer text-muted-foreground hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset`}
        >
          {t('bots.hover.moreAsks', '+{{count}} more asks', {
            count: hiddenCount,
            defaultValue_one: '+{{count}} more ask'
          })}
        </button>
      ) : null}
    </>
  )
}
