import type { NativeChatReplySource } from '@/store/native-chat/replies/native-chat-reply-target'
import type { NativeChatReplyBot } from './native-chat-reply-context'

/** The message of this chat a Reply answers, and where in the chat it was picked. */
export type NativeChatReplyPick = { source: NativeChatReplySource; from: Element }

/** A Reply to only the selected part of an answer; null in a helper agent's transcript, which is not
 *  this chat's to reply to. */
export function nativeChatPartReply(
  { text, source }: { text: string; source: Element },
  botOf: (messageId: string) => NativeChatReplyBot | null | undefined
): NativeChatReplyPick | null {
  const messageId = source
    .closest('[data-native-chat-find-entry]')
    ?.getAttribute('data-native-chat-find-entry')
  return !messageId || source.closest('[data-native-chat-subagent-view]')
    ? null
    : {
        source: { messageId, author: 'agent', text, part: true, ...botOf(messageId) },
        from: source
      }
}
