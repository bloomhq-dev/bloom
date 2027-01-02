import {
  NATIVE_CHAT_UNKERNED_CSS,
  nativeChatTextHasUnkernedRun
} from '@/components/native-chat/composer/editor/native-chat-unkerned-runs'
import type { NativeChatSentReplyQuote } from '#shared/native-chat/input/quotes/native-chat-reply-quote'
import { NativeChatReplyQuoteFull } from '../composer/reply/NativeChatReplyQuoteChip'

/** An opened queued card: the user's words first, then a reply's whole quotes, muted. */
export function QueuedMessageFullText({
  id,
  text,
  quotes
}: {
  id: string
  text: string
  quotes: readonly NativeChatSentReplyQuote[]
}): React.JSX.Element {
  return (
    <div id={id} className="scrollbar-sleek mt-1 max-h-60 overflow-y-auto">
      {text ? (
        <p
          className="whitespace-pre-wrap break-words text-sm text-foreground"
          style={nativeChatTextHasUnkernedRun(text) ? NATIVE_CHAT_UNKERNED_CSS : undefined}
        >
          {text}
        </p>
      ) : null}
      {quotes.map((quote, at) => (
        <NativeChatReplyQuoteFull key={at} quote={quote} />
      ))}
    </div>
  )
}
