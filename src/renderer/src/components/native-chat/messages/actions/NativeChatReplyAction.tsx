import { useState } from 'react'
import { Reply } from 'lucide-react'
import { cn } from '@/lib/class-names'
import { useTranslate } from '@/i18n/use-translate'
import { startNativeChatReply } from '../../composer/reply/native-chat-reply-context'
import type { NativeChatReplySource } from '@/store/native-chat/replies/native-chat-reply-target'

/** Reply, first in a row's action bar: the next message from this chat's message box answers this one. */
export function NativeChatReplyAction({
  source,
  className
}: {
  source: NativeChatReplySource
  className?: string
}): React.JSX.Element {
  const t = useTranslate()
  const label = t('components.native-chat.reply.action', 'Reply')
  // A tooltip only where a narrow chat hides the word, so it never repeats what stands there.
  const [wordless, setWordless] = useState(false)
  return (
    <button
      type="button"
      data-native-chat-reply-action=""
      onClick={(event) => startNativeChatReply(event.currentTarget, source)}
      onPointerEnter={(event) =>
        setWordless(event.currentTarget.querySelector('span')?.offsetWidth === 0)
      }
      aria-label={label}
      title={wordless ? label : undefined}
      className={cn(
        'flex h-6 min-w-6 shrink-0 items-center justify-center gap-1 rounded-md px-1.25 text-xs text-chat-foreground-faint transition-colors hover:bg-accent hover:text-accent-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
        // A subagent's transcript has no composer of its own to reply from.
        '[[data-native-chat-subagent-view]_&]:hidden',
        className
      )}
    >
      <Reply className="size-3.5 shrink-0" />
      <span className="[@container(width<22rem)]:hidden">{label}</span>
    </button>
  )
}
