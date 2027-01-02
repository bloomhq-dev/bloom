import { useEffect, useRef, useState } from 'react'
import { ArrowUpRight, Reply, X } from 'lucide-react'
import { Trans } from 'react-i18next'
import { i18n } from '@/i18n/i18n'
import { cn } from '@/lib/class-names'
import { useTranslate, type Translate } from '@/i18n/use-translate'
import type { NativeChatReplyQuote } from '@/store/native-chat/replies/native-chat-reply-target'
import {
  NATIVE_CHAT_MESSAGES_CHANGED_EVENT,
  requestNativeChatMessageReveal
} from './native-chat-reply-context'

const EXCERPT_CLASS =
  'min-w-0 truncate @max-[16em]/reply:line-clamp-2 @max-[16em]/reply:whitespace-normal [overflow-wrap:anywhere]'

/** Whole sentences per author, so each language words "your message" and a name its own way. */
export function replyStripWords(
  quote: NativeChatReplyQuote,
  agentName: string,
  t: Translate
): { short: string; label: string; heading: string } {
  // A quote rebuilt from sent text names the agent it was written for; the send keeps that name too.
  const name = quote.agentLabel ?? agentName
  return quote.author === 'user'
    ? {
        short: t('bots.groups.you', 'You'),
        label: t('components.native-chat.reply.replyingToYouLabel', 'Replying to your message'),
        heading: t(
          'components.native-chat.reply.replyingToYouName',
          'Replying to <name>your message</name>'
        )
      }
    : {
        short: name,
        label: t('components.native-chat.reply.replyingToLabel', 'Replying to {{name}}', { name }),
        heading: t(
          'components.native-chat.reply.replyingToName',
          'Replying to <name>{{name}}</name>',
          { name }
        )
      }
}

/** One quote above the message box. Alone it says who is answered in a sentence; `among` others it
 *  is a single line that starts with the name. */
export function NativeChatReplyStripRow({
  quote,
  agentName,
  among,
  onRemove
}: {
  quote: NativeChatReplyQuote
  agentName: string
  among?: 'first' | 'later'
  onRemove: () => void
}): React.JSX.Element {
  const t = useTranslate()
  const words = replyStripWords(quote, agentName, t)
  const ref = useRef<HTMLDivElement>(null)
  // A reply rebuilt from sent text names no message: it keeps its quote and offers no jump.
  const linked = quote.messageId !== ''
  // A rewind or clear can take the message out of this chat.
  const [available, setAvailable] = useState(true)
  // Passive, so the transcript's layout-time answer is already listening; asked again whenever
  // the transcript's messages change, so a removed or returning original shows correctly.
  useEffect(() => {
    if (!linked) {
      return
    }
    const probe = (): void =>
      setAvailable(requestNativeChatMessageReveal(ref.current, quote, { probe: true }))
    probe()
    const root = ref.current?.closest('[data-native-chat-root]')
    root?.addEventListener(NATIVE_CHAT_MESSAGES_CHANGED_EVENT, probe)
    return () => root?.removeEventListener(NATIVE_CHAT_MESSAGES_CHANGED_EVENT, probe)
  }, [linked, quote])
  const snippet = quote.excerpt.split(/\r?\n/).find((line) => line.trim()) ?? ''
  const showOriginal = t('components.native-chat.reply.showOriginal', 'Show the original message')
  const unavailable = t('components.native-chat.reply.originalUnavailable', 'Message unavailable')
  const cancelLabel = t('components.native-chat.reply.cancel', 'Cancel reply')
  return (
    <div
      ref={ref}
      role="group"
      aria-label={words.label}
      className={cn(
        'grid min-w-0 grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-x-1.5 pr-1 pl-2 text-xs text-muted-foreground',
        // Without the container's name the narrow two-line layout never applies.
        !among && '@container/reply'
      )}
    >
      <Reply
        aria-hidden
        className={cn(
          'size-3.5 text-primary @max-[16em]/reply:size-3',
          among === 'later' && 'invisible'
        )}
      />
      <div
        className={cn(
          'flex min-w-0 items-center gap-x-1.5 @max-[16em]/reply:contents',
          !among && 'flex-wrap'
        )}
      >
        {among ? (
          <span
            className="max-w-[40%] shrink-0 truncate font-medium text-foreground"
            title={words.label}
          >
            {words.short}
          </span>
        ) : (
          <>
            {/* One sentence, so each language orders "Replying to" and the name its own way. */}
            <span className="truncate @max-[16em]/reply:hidden" title={words.label}>
              <Trans
                i18n={i18n}
                defaults={words.heading}
                components={{ name: <span className="font-medium text-foreground" /> }}
              />
            </span>
            <span
              className="-mx-0.5 hidden truncate text-2xs font-medium text-foreground @max-[16em]/reply:block"
              title={words.label}
            >
              {words.short}
            </span>
          </>
        )}
        {!linked ? (
          <span
            className={cn(EXCERPT_CLASS, 'flex-[1_1_10em] @max-[16em]/reply:col-span-full')}
            title={snippet}
          >
            {snippet}
          </span>
        ) : available ? (
          <button
            type="button"
            title={showOriginal}
            aria-label={`${showOriginal}: ${snippet}`}
            onClick={(event) => {
              // detail 0: activated from the keyboard (Enter or Space), not a pointer click.
              const fromKeyboard = event.detail === 0
              if (
                !requestNativeChatMessageReveal(ref.current, quote, {
                  probe: false,
                  focus: fromKeyboard
                })
              ) {
                setAvailable(false)
              }
            }}
            className={cn(
              '@max-[16em]/reply:col-span-full @max-[16em]/reply:min-h-5 @max-[16em]/reply:justify-between @max-[16em]/reply:pr-1.5',
              'group/snip flex min-w-0 flex-[1_1_10em] items-center gap-1 rounded-sm text-left text-muted-foreground',
              'hover:text-foreground focus-visible:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring'
            )}
          >
            <span
              className={cn(
                EXCERPT_CLASS,
                'group-hover/snip:underline group-focus-visible/snip:underline'
              )}
            >
              {snippet}
            </span>
            <ArrowUpRight aria-hidden className="size-3 shrink-0 opacity-70" />
          </button>
        ) : (
          // The cue never truncates; only the snippet after it does, and its words stay in the title.
          <span
            className="flex min-w-0 flex-[1_1_14em] items-center gap-1 @max-[16em]/reply:col-span-full @max-[16em]/reply:block"
            title={snippet ? `${unavailable}: ${snippet}` : unavailable}
          >
            <span className="max-w-full shrink-0 italic [overflow-wrap:anywhere]">
              {unavailable}
            </span>
            {snippet ? (
              <span className={EXCERPT_CLASS}>
                <span className="@max-[16em]/reply:hidden">· </span>
                {snippet}
              </span>
            ) : null}
          </span>
        )}
      </div>
      <button
        type="button"
        aria-label={among ? `${cancelLabel}: ${snippet}` : cancelLabel}
        title={cancelLabel}
        onClick={onRemove}
        className="col-start-3 row-start-1 flex size-6 items-center justify-center rounded-md hover:bg-accent hover:text-accent-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        <X className="size-3.5" />
      </button>
    </div>
  )
}
