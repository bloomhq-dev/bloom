import type { ReactNode } from 'react'
import { UserRound } from 'lucide-react'
import { AgentTypeIcon } from '@/components/agent/icons/agent-type-icon'
import { BotAvatarTile } from '@/components/bots/avatars/BotAvatar'
import type { BotChatIdentity } from '@/components/bots/chats/use-bot-chat-identity'
import { useTranslate } from '@/i18n/use-translate'
import { cn } from '@/lib/class-names'
import { NativeChatMessageTimestamp } from '../messages/rows/NativeChatMessageTimestamp'

/** Who speaks, and when. The picture hangs in the transcript's gutter, or before the name in a narrow chat. */
function SpeakerHead({
  picture,
  name,
  nameStaysWhole = false,
  timestamp,
  children
}: {
  picture: ReactNode
  name: string
  /** In a narrow chat the time gives way instead. */
  nameStaysWhole?: boolean
  timestamp: number | null
  children?: ReactNode
}): React.JSX.Element {
  return (
    <div
      data-native-chat-speaker=""
      className="-ml-(--chat-speaker-gutter) flex h-6 w-[calc(100%+var(--chat-speaker-gutter))] min-w-0 items-start gap-2.5"
    >
      <span aria-hidden className="-mb-2 flex size-(--chat-speaker-picture) shrink-0">
        {picture}
      </span>
      <div className="flex min-h-6 min-w-0 flex-1 items-center gap-2">
        <span
          className={cn(
            'text-sm font-semibold text-chat-foreground-strong',
            nameStaysWhole ? 'shrink-0 whitespace-nowrap' : 'min-w-0 truncate'
          )}
        >
          {name}
        </span>
        <NativeChatMessageTimestamp
          timestamp={timestamp}
          className={nameStaysWhole ? 'min-w-0 truncate' : undefined}
        />
        {children}
      </div>
    </div>
  )
}

const PICTURE_CLASS =
  'flex size-full items-center justify-center rounded-full border border-border bg-popover text-chat-foreground-faint'

export function NativeChatPersonHead({
  name,
  timestamp,
  children
}: {
  /** Someone else who typed here; absent for the person at this window. */
  name?: string
  timestamp: number | null
  children?: ReactNode
}): React.JSX.Element {
  const t = useTranslate()
  return (
    <SpeakerHead
      // Orca keeps no picture of the person.
      picture={
        <span className={PICTURE_CLASS}>
          <UserRound className="size-[55%]" />
        </span>
      }
      name={name ?? t('studio.chat.you', 'You')}
      nameStaysWhole={name === undefined}
      timestamp={timestamp}
    >
      {children}
    </SpeakerHead>
  )
}

export function NativeChatAgentHead({
  bot,
  agent,
  name,
  timestamp,
  children
}: {
  bot: BotChatIdentity | null | undefined
  agent: string | undefined
  name: string
  timestamp: number | null
  children?: ReactNode
}): React.JSX.Element {
  return (
    <SpeakerHead
      picture={
        bot ? (
          <BotAvatarTile
            src={bot.src}
            outfit={bot.outfit}
            fallback={bot.fallback}
            className="size-full rounded-full"
          />
        ) : (
          <span className={PICTURE_CLASS}>
            <AgentTypeIcon agentType={agent} size={18} className="size-[55%]" />
          </span>
        )
      }
      name={bot?.name ?? name}
      timestamp={timestamp}
    >
      {children}
    </SpeakerHead>
  )
}
