import { useContext, useState } from 'react'
import { Reply } from 'lucide-react'
import { useTranslate, type Translate } from '@/i18n/use-translate'
import { cn } from '@/lib/class-names'
import type { NativeChatSentReplyQuote } from '#shared/native-chat/input/quotes/native-chat-reply-quote'
import { NativeChatQuotedMessageJumpContext } from './native-chat-reply-context'

function repliedToLabel(quote: NativeChatSentReplyQuote, t: Translate): string {
  return quote.author === 'agent'
    ? t('components.native-chat.reply.repliedTo', 'Replied to {{name}}', {
        name: quote.label ?? ''
      })
    : t('components.native-chat.reply.repliedToYou', 'Replied to your message')
}

const firstLine = (text: string): string => text.split(/\r?\n/).find((line) => line.trim()) ?? ''

/** The one-line summary leaves out quotes or quoted lines, so only the full quote shows them. */
export function nativeChatReplySummaryOmits(quotes: readonly NativeChatSentReplyQuote[]): boolean {
  return (
    quotes.length > 1 ||
    quotes.some(({ excerpt }) => excerpt.split(/\r?\n/).filter((line) => line.trim()).length > 1)
  )
}

/** The quote the agent received, shown to the user as one compact, muted line beside their words. */
export function NativeChatReplyQuoteChip({
  quote,
  more = 0,
  className,
  measureExcerpt
}: {
  quote: NativeChatSentReplyQuote
  /** Quotes this line stands for besides its own, on a card with room for one. */
  more?: number
  className?: string
  /** Reports whether the excerpt is cut off, for a card that offers its full quote. */
  measureExcerpt?: (line: HTMLElement | null) => void
}): React.JSX.Element {
  const t = useTranslate()
  return (
    <div
      className={cn(
        'flex max-w-full min-w-0 items-center gap-1 text-xs text-muted-foreground',
        className
      )}
      title={quote.excerpt}
    >
      <Reply aria-hidden className="size-3 shrink-0" />
      <span className="shrink-0">{repliedToLabel(quote, t)}</span>
      <span aria-hidden>·</span>
      <span ref={measureExcerpt} className="min-w-0 truncate">
        {firstLine(quote.excerpt)}
      </span>
      {more > 0 ? <span className="shrink-0">+{more}</span> : null}
    </div>
  )
}

/** A sent reply's quote, which goes to the message it answers. */
export function NativeChatReplyQuoteLink({
  quote,
  messageId
}: {
  quote: NativeChatSentReplyQuote
  messageId: string
}): React.JSX.Element {
  const t = useTranslate()
  const jump = useContext(NativeChatQuotedMessageJumpContext)
  const [missing, setMissing] = useState(false)
  if (!jump) {
    return <NativeChatReplyQuoteChip quote={quote} />
  }
  if (missing) {
    return (
      <div className="flex max-w-full min-w-0 items-center gap-1 text-xs text-muted-foreground">
        <Reply aria-hidden className="size-3 shrink-0" />
        <span role="status" className="shrink-0 italic">
          {t('components.native-chat.reply.originalUnavailable', 'Message unavailable')}
        </span>
        <span aria-hidden>·</span>
        <span className="min-w-0 truncate">{firstLine(quote.excerpt)}</span>
      </div>
    )
  }
  const showOriginal = t('components.native-chat.reply.showOriginal', 'Show the original message')
  return (
    <button
      type="button"
      title={showOriginal}
      aria-label={`${repliedToLabel(quote, t)}: ${firstLine(quote.excerpt)}. ${showOriginal}`}
      onClick={(event) =>
        jump(
          { quote, messageId },
          // detail 0: pressed with Enter or Space, so the focus goes along.
          { focus: event.detail === 0, onMissing: () => setMissing(true) }
        )
      }
      className="flex max-w-full min-w-0 items-center gap-1 rounded-sm text-left text-xs text-muted-foreground hover:text-foreground hover:underline focus-visible:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
    >
      <Reply aria-hidden className="size-3 shrink-0" />
      <span className="shrink-0">{repliedToLabel(quote, t)}</span>
      <span aria-hidden>·</span>
      <span className="min-w-0 truncate">{firstLine(quote.excerpt)}</span>
    </button>
  )
}

/** The whole quote under an opened queued card, muted so the user's own words lead. */
export function NativeChatReplyQuoteFull({
  quote
}: {
  quote: NativeChatSentReplyQuote
}): React.JSX.Element {
  const t = useTranslate()
  return (
    <div className="mt-1.5 border-l-2 border-border pl-2 text-xs text-muted-foreground">
      <div className="flex items-center gap-1">
        <Reply aria-hidden className="size-3 shrink-0" />
        <span>{repliedToLabel(quote, t)}</span>
      </div>
      <p className="mt-0.5 whitespace-pre-wrap break-words">{quote.excerpt}</p>
    </div>
  )
}
