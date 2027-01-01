// A bot chat's row glyphs, the same in the Activity panel and the sidebar; never the bot's picture.
import type { ComponentType } from 'react'
import { Activity, CalendarClock, House, MessageSquare } from 'lucide-react'
import { GaugeMaxIcon } from '@/components/icons/GaugeMaxIcon'
import { AgentQuestionIcon } from '@/components/agent/status/AgentQuestionIcon'
import { AgentWorkingSpinner } from '@/components/agent/status/AgentWorkingSpinner'
import { StateIndicatorTooltip } from '@/components/agent/status/StateIndicatorTooltip'
import { useIntlLocale, useTranslate } from '@/i18n/use-translate'
import { cn } from '@/lib/class-names'
import type {
  BotChatOrigin,
  BotChatTreeChat
} from '../../../../../shared/bots/chat-tree/bot-chat-tree'
import { CONNECTOR_SOURCE_NAMES } from '../../../../../shared/connectors/external-conversation-link'
import { CONNECTOR_SOURCE_ICONS } from '../../native-chat/NativeChatConnectorAskerTag'
import { usageLimitStopTip } from '../core/BotUsageLimitMark'
import type { BotUsageLimitStop } from '../core/use-bot-usage-limit-stops'

export const BOT_CHAT_ICONS: Record<BotChatOrigin, ComponentType<{ className?: string }>> = {
  home: House,
  ...CONNECTOR_SOURCE_ICONS,
  automation: CalendarClock,
  side: MessageSquare
}

const isKnownOrigin = (origin: string): origin is BotChatOrigin =>
  Object.hasOwn(BOT_CHAT_ICONS, origin)
const knownOrigin = (origin: string): BotChatOrigin => (isKnownOrigin(origin) ? origin : 'side')

type ChatKind = Pick<BotChatTreeChat, 'origin' | 'homeOf'>

/** Another person's Home Chat draws a house, as the viewer's own does; unknown origins fall back to MessageSquare. */
export const botChatIconKind = ({
  origin,
  homeOf
}: {
  origin: string
  homeOf?: string
}): BotChatOrigin => (homeOf ? 'home' : knownOrigin(origin))

function useChatKindLabel({ origin, homeOf }: ChatKind): string {
  const t = useTranslate()
  if (homeOf) {
    return t('bots.chats.personHome', '{{name}}’s Home', { name: homeOf })
  }
  const kind = knownOrigin(origin)
  switch (kind) {
    case 'home':
      return t('bots.chats.home', 'Home Chat')
    case 'slack':
      return t('bots.chats.kindSlack', 'Slack thread')
    case 'linear':
      return t('bots.chats.kindLinear', 'Linear issue')
    case 'github':
      return t('bots.chats.kindGithub', 'GitHub thread')
    case 'discord':
    case 'teams':
    case 'telegram':
    case 'lark':
    case 'imessage':
      return t('bots.chats.kindConnector', '{{source}} chat', {
        source: CONNECTOR_SOURCE_NAMES[kind]
      })
    case 'plugin':
      return t('bots.chats.kindPlugin', 'Chat app')
    case 'automation':
      return t('bots.chats.kindAutomation', 'Automation run')
    case 'side':
      return t('bots.chats.kindSide', 'Side chat')
  }
}

/** "Replying", "Waiting on its background task" or "Waiting for you" while the chat is live; null while idle. */
export function useBotChatStateLabel({
  live,
  waitsOnBackground
}: Pick<BotChatTreeChat, 'live' | 'waitsOnBackground'>): string | null {
  const t = useTranslate()
  return live === 'replying'
    ? waitsOnBackground
      ? t('bots.activity.waitsOnBackground', 'Waiting on its background task')
      : t('bots.chats.replyingState', 'Replying')
    : live === 'needs-you'
      ? t('bots.chats.waiting', 'Waiting for you')
      : null
}

/** A chat row's spoken name: title · kind · state, the kind skipped when the title already says it. */
export function useBotChatLabel(
  chat: Pick<BotChatTreeChat, 'origin' | 'live' | 'waitsOnBackground' | 'homeOf'>,
  title: string
): string {
  const kind = useChatKindLabel(chat)
  const state = useBotChatStateLabel(chat)
  return [title, kind === title ? null : kind, state].filter(Boolean).join(' · ')
}

// A 1 px gap around the corner badge, which sits 3 px past the icon's edge.
const badgeCutout = (radius: number): React.CSSProperties => ({
  maskImage: `radial-gradient(circle at calc(100% - 0.5px) calc(100% - 0.5px), transparent ${radius}px, #000 ${radius + 0.5}px)`
})
const BADGE_CUTOUT = badgeCutout(4.5)
const QUESTION_CUTOUT = badgeCutout(5.5)

/** A chat's glyph slot: its icon always, with a corner badge while live: the spinner while the bot
 *  replies there, the question sign while it waits on the owner. The tooltip names the kind of chat. */
export function BotChatStatusSlot({
  chat,
  className,
  iconClassName = 'size-3',
  stop = null,
  onClick
}: {
  chat: Pick<BotChatTreeChat, 'origin' | 'live' | 'waitsOnBackground' | 'homeOf'>
  className?: string
  iconClassName?: string
  /** Stopped on its usage limit while quiet: the corner shows the stopped mark. */
  stop?: BotUsageLimitStop | null
  onClick?: (event: React.MouseEvent) => void
}): React.JSX.Element {
  const t = useTranslate()
  const intlLocale = useIntlLocale()
  const kind = useChatKindLabel(chat)
  const liveState = useBotChatStateLabel(chat)
  const stopped = liveState === null && stop !== null
  const state = stopped ? usageLimitStopTip(t, stop, intlLocale) : liveState
  const Icon = BOT_CHAT_ICONS[botChatIconKind(chat)]
  return (
    <StateIndicatorTooltip label={state ? `${kind} · ${state}` : kind}>
      {/* The row's label carries kind and state. */}
      <span
        aria-hidden
        className={cn('relative flex size-3 shrink-0 items-center justify-center', className)}
        onClick={onClick}
      >
        <span className={cn('relative shrink-0', iconClassName)}>
          <span
            className="block size-full"
            style={
              state
                ? !stopped && chat.live === 'needs-you'
                  ? QUESTION_CUTOUT
                  : BADGE_CUTOUT
                : undefined
            }
          >
            <Icon className="block size-full text-muted-foreground" />
          </span>
          {state ? (
            <span className="absolute -right-[3px] -bottom-[3px] flex size-[7px]">
              {stopped ? (
                <GaugeMaxIcon className="size-[8px] text-status-warning" strokeWidth={3} />
              ) : chat.live === 'replying' ? (
                chat.waitsOnBackground ? (
                  <Activity className="size-[8px] text-agent-working-text" strokeWidth={3} />
                ) : (
                  <AgentWorkingSpinner size={7} />
                )
              ) : (
                <AgentQuestionIcon className="-m-px size-[9px]" />
              )}
            </span>
          ) : null}
        </span>
      </span>
    </StateIndicatorTooltip>
  )
}
