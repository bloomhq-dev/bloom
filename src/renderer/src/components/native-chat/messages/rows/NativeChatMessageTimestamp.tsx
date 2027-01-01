import { useMemo } from 'react'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { useIntlLocale, useTranslate, type Translate } from '@/i18n/use-translate'
import { useNowSnapshot } from '@/lib/window-activity/use-now'
import { cn } from '@/lib/class-names'
import type { NativeChatCardClock } from '../../turn-cards/native-chat-card-clock'
import {
  getNativeChatMessageDay,
  getNativeChatMessageTimeFormatter,
  nativeChatTimeShapes
} from '../../../../../../shared/native-chat/transcript/messages/native-chat-message-time'

/** The full spoken time a timestamp shows, for a control that names its row by words and time. */
export function useNativeChatMessageTimeLabel(timestamp: number | null | undefined): string | null {
  const intlLocale = useIntlLocale()
  // A row with no time, such as waiting agent mail, keeps no clock running.
  const today = useNowSnapshot(30_000, getNativeChatMessageDay, timestamp != null)
  if (timestamp === null || timestamp === undefined) {
    return null
  }
  const date = new Date(timestamp)
  return Number.isNaN(date.getTime())
    ? null
    : getNativeChatMessageTimeFormatter(intlLocale, today).formatFull(date)
}

type MessageDay = ReturnType<typeof getNativeChatMessageDay>

/** `underAt`: when the message above was sent, which already names the day. */
function messageTimeWords(
  timestamp: number,
  { date: now, ...zone }: MessageDay,
  underAt: number | null | undefined,
  intlLocale: string,
  t: Translate
): string {
  const formatter = getNativeChatMessageTimeFormatter(intlLocale, zone)
  const date = new Date(timestamp)
  const yesterday = (time: string): string =>
    t('nativeChat.messageTime.yesterday', 'Yesterday {{time}}', { time })
  return underAt == null
    ? formatter.format(date, now, yesterday)
    : formatter.formatUnder(
        date,
        new Date(underAt),
        now,
        (time) => t('nativeChat.messageTime.today', 'Today {{time}}', { time }),
        yesterday
      )
}

/** The time as a message shows it, for a sentence; another day than today is named. */
export function useNativeChatMessageTimeWords(timestamp: number): string {
  const intlLocale = useIntlLocale()
  const t = useTranslate()
  const today = useNowSnapshot(30_000, getNativeChatMessageDay)
  return messageTimeWords(timestamp, today, null, intlLocale, t)
}

/** Every width a card's times have, one on a line, for a column that fits them all. */
export function useNativeChatCardTimeShapes(clock: NativeChatCardClock | undefined): string {
  const intlLocale = useIntlLocale()
  const t = useTranslate()
  const today = useNowSnapshot(30_000, getNativeChatMessageDay)
  return useMemo(
    () =>
      nativeChatTimeShapes(
        (clock?.hours ?? []).map((at) =>
          messageTimeWords(at, today, clock?.messageAt, intlLocale, t)
        )
      ).join('\n'),
    [clock, today, intlLocale, t]
  )
}

export function NativeChatMessageTimestamp({
  timestamp,
  underAt,
  focusable = false,
  className
}: {
  timestamp: number | null
  /** When the message this stands under was sent: on that day the time alone is enough. */
  underAt?: number | null
  focusable?: boolean
  className?: string
}): React.JSX.Element | null {
  const intlLocale = useIntlLocale()
  const today = useNowSnapshot(30_000, getNativeChatMessageDay)
  const t = useTranslate()
  if (timestamp === null) {
    return null
  }
  const date = new Date(timestamp)
  if (Number.isNaN(date.getTime())) {
    return null
  }
  const fullLabel = getNativeChatMessageTimeFormatter(intlLocale, today).formatFull(date)

  return (
    <Tooltip>
      {/* The label already carries the full date in every reading mode; the tooltip would repeat it. */}
      <TooltipTrigger asChild aria-describedby={undefined}>
        <time
          dateTime={date.toISOString()}
          aria-label={fullLabel}
          tabIndex={focusable ? 0 : undefined}
          className={cn(
            'rounded-md text-xs whitespace-nowrap text-chat-foreground-faint tabular-nums focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
            className
          )}
        >
          {messageTimeWords(timestamp, today, underAt, intlLocale, t)}
        </time>
      </TooltipTrigger>
      <TooltipContent side="top" sideOffset={4}>
        {fullLabel}
      </TooltipContent>
    </Tooltip>
  )
}
