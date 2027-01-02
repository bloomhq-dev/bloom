import { useEffect, useRef } from 'react'
import { CollapsePresence } from '@/components/ui/collapse'
import { cn } from '@/lib/class-names'
import { useTranslate } from '@/i18n/use-translate'
import { formatAgentTypeLabel } from '#shared/agent-status/presentation/agent-type-label'
import {
  nativeChatReplyWasCancelled,
  removeNativeChatReplyQuote,
  useNativeChatReplyTarget,
  type NativeChatReplyQuote
} from '@/store/native-chat/replies/native-chat-reply-target'
import { NativeChatReplyStripRow, replyStripWords } from './NativeChatReplyStripRow'

const ANNOUNCE_DELAY_MS = 100

/** The quotes at the top of the message box: what the next send answers, in the order it is sent. */
export function NativeChatReplyStrip({
  scopeKey,
  agent,
  onDone
}: {
  scopeKey: string
  agent?: string
  /** Hands the user back to the message box after a quote is taken off. */
  onDone: () => void
}): React.JSX.Element {
  const t = useTranslate()
  const target = useNativeChatReplyTarget(scopeKey)
  const agentName = agent
    ? formatAgentTypeLabel(agent)
    : t('components.native-chat.reply.agentFallback', 'Agent')
  const newest = target?.quotes.at(-1)
  const announcement = newest
    ? replyStripWords(newest, agentName, t).label
    : // Only a user's cancel is announced; a send that uses the reply ends it silently.
      nativeChatReplyWasCancelled(scopeKey)
      ? t('components.native-chat.reply.cancelled', 'Reply cancelled')
      : ''
  const liveRef = useRef<HTMLSpanElement>(null)
  const targetId = target?.id
  useEffect(() => {
    const live = liveRef.current
    if (!live) {
      return
    }
    // A newly picked reply may have the same words as the last; clearing first, then speaking in a
    // later task, makes screen readers hear it again.
    live.textContent = ''
    const timer = setTimeout(() => {
      live.textContent = announcement
    }, ANNOUNCE_DELAY_MS)
    return () => clearTimeout(timer)
  }, [announcement, targetId])
  return (
    <>
      {/* Always mounted, so screen readers hear each change rather than a region appearing. */}
      <span ref={liveRef} className="sr-only" role="status" aria-live="polite" />
      <CollapsePresence value={target?.quotes ?? null}>
        {(quotes) => (
          <ReplyStripQuotes
            quotes={quotes}
            agentName={agentName}
            onRemove={(id) => {
              removeNativeChatReplyQuote(scopeKey, id)
              onDone()
            }}
          />
        )}
      </CollapsePresence>
    </>
  )
}

function ReplyStripQuotes({
  quotes,
  agentName,
  onRemove
}: {
  quotes: readonly NativeChatReplyQuote[]
  agentName: string
  onRemove: (id: string) => void
}): React.JSX.Element {
  const ref = useRef<HTMLDivElement>(null)
  const newestId = quotes.at(-1)?.id
  // A quote added below the shown ones comes into view.
  useEffect(() => {
    ref.current?.scrollTo({ top: ref.current.scrollHeight })
  }, [newestId])
  const several = quotes.length > 1
  return (
    <div
      ref={ref}
      // Three lines and a part of the fourth, so it shows that there are more.
      className={cn(
        'mb-1.5 rounded-lg bg-muted/70 py-1',
        several && 'scrollbar-sleek max-h-[5.75rem] overflow-y-auto'
      )}
    >
      {quotes.map((quote, at) => (
        <NativeChatReplyStripRow
          key={quote.id}
          quote={quote}
          agentName={agentName}
          among={several ? (at === 0 ? 'first' : 'later') : undefined}
          onRemove={() => onRemove(quote.id)}
        />
      ))}
    </div>
  )
}
