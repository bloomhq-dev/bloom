// The bot row hover card's Needs you part: what each ask is, in a line, and one way to answer them.
// A bare "4 need you" says neither what nor where, so the card names them and opens the bot's Needs you.
import React, { useState } from 'react'
import { ArrowRight, Inbox } from 'lucide-react'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { useTranslate } from '@/i18n/use-translate'
import { openBotHomeTab, useListedBotItemsNeedingOwner } from '@/lib/bot-catalog'
import type { BotRef } from '@/lib/bot-hosts'
import { cn } from '@/lib/class-names'
import type { Bot } from '#shared/bot-types'
import { botNeedsYouCount } from '#shared/bots/needs-you/bot-now'
import {
  BotHoverChatQuestion,
  BotHoverItemQuestions,
  useBotHoverItemQuestions
} from './BotHoverQuestions'
import { askOf } from './bot-need-words'
import { useBotNow } from './use-bot-now'
import { openBotItemList } from '../items/opening/bot-item-open'
import { visibleWithOverflow } from '#shared/list-overflow'

/** Asks listed by name; the rest are counted. */
const SHOWN = 3
const GLYPH = 'size-3 shrink-0 stroke-[2.25]'

/** Null while nothing needs the owner. `onReview` opens the bot with its Needs you showing. */
export function BotHoverNeedsYou({
  bot,
  onReview
}: {
  bot: Bot
  onReview: () => void
}): React.JSX.Element | null {
  const t = useTranslate()
  const now = useBotNow(bot)
  const items = useListedBotItemsNeedingOwner(bot) ?? 0
  const total = botNeedsYouCount(now.needsYou, items)
  const chatAsks = now.ownNeeds.some(({ kind }) => kind === 'chat')
  // Once shown they stay, so an answer given here is still read after nothing waits any more.
  const [answers, setAnswers] = useState({ chat: chatAsks, items: items > 0 })
  if ((chatAsks && !answers.chat) || (items > 0 && !answers.items)) {
    setAnswers({ chat: answers.chat || chatAsks, items: answers.items || items > 0 })
  }
  const asked = useBotHoverItemQuestions(answers.items ? bot : null)
  const moreItems = items - asked.waiting
  const questions = (
    <>
      {answers.chat && bot.chatSessionId ? (
        <BotHoverChatQuestion
          key={bot.chatSessionId}
          bot={bot}
          sessionId={bot.chatSessionId}
          onOpenChat={() => void openBotHomeTab(bot)}
        />
      ) : null}
      {answers.items ? <BotHoverItemQuestions bot={bot} shown={asked.shown} /> : null}
    </>
  )
  if (total === 0) {
    return <div className="mt-2.5 flex flex-col gap-2 empty:hidden">{questions}</div>
  }
  const shownNeeds = visibleWithOverflow(
    now.ownNeeds.filter(({ kind }) => kind !== 'chat' || !bot.chatSessionId),
    SHOWN
  )
  const asks = shownNeeds.visible.map((need) => askOf(need, bot, t))
  const moreAsks = shownNeeds.hiddenCount
  return (
    <div className="mt-2.5 flex flex-col gap-1.5 border-t border-border pt-2">
      {/* The heading is the way in: it opens the bot's Home, where Needs you leads. */}
      <button
        type="button"
        className="group/needs -mx-1 flex min-w-0 cursor-pointer items-center gap-1 rounded-sm px-1 py-0.5 text-left text-xs font-medium text-foreground outline-none hover:bg-accent focus-visible:ring-[3px] focus-visible:ring-ring/50"
        onClick={(event) => {
          event.stopPropagation()
          onReview()
        }}
      >
        <span className="min-w-0 flex-1 truncate">
          {t('bots.hover.needsYouHeading', '{{count}} things need you', {
            count: total,
            defaultValue_one: '1 thing needs you'
          })}
        </span>
        <span className="flex shrink-0 items-center gap-0.5 font-normal text-muted-foreground group-hover/needs:text-foreground">
          {t('bots.hover.review', 'Review')}
          <ArrowRight className="size-3" />
        </span>
      </button>
      {questions}
      {asks.map((ask) => (
        <Tooltip key={ask.key}>
          <TooltipTrigger asChild>
            <div className="flex min-w-0 items-center gap-1.5 text-xs leading-4">
              {ask.icon}
              <span className="min-w-0 truncate text-foreground">{ask.title}</span>
              <span className="max-w-[65%] shrink-0 truncate text-muted-foreground">
                · {ask.detail}
              </span>
            </div>
          </TooltipTrigger>
          <TooltipContent side="left" className="max-w-80 break-words">
            {ask.title} · {ask.detail}
          </TooltipContent>
        </Tooltip>
      ))}
      {moreAsks > 0 ? (
        <div className="pl-[18px] text-xs leading-4 text-muted-foreground">
          {t('bots.hover.moreAsks', '+{{count}} more asks', {
            count: moreAsks,
            defaultValue_one: '+{{count}} more ask'
          })}
        </div>
      ) : null}
      {moreItems > 0 ? (
        <div className="flex min-w-0 items-center gap-1.5 text-xs leading-4">
          <Inbox className={cn(GLYPH, 'text-muted-foreground')} />
          <span className="min-w-0 truncate text-foreground">
            {t('bots.hover.itemsNeedYou', '{{count}} items it flagged for you', {
              count: moreItems,
              defaultValue_one: '{{count}} item it flagged for you'
            })}
          </span>
        </div>
      ) : null}
    </div>
  )
}

/** Shows the open bot's panel at its Home tab, where Needs you leads, and moves focus into it.
 *  Call once the bot's page is open; the panel mounts a frame or two later. */
export function revealBotHome(bot: BotRef): void {
  openBotItemList(bot)
  let frames = 0
  const focusPanel = (): void => {
    const panel = document.querySelector<HTMLElement>('[data-bot-home-panel]')
    if (panel) {
      panel.focus({ preventScroll: true })
    } else if (++frames < 30) {
      requestAnimationFrame(focusPanel)
    }
  }
  requestAnimationFrame(focusPanel)
}
