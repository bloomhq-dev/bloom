// Which message a sent reply quotes. The sent text names no message, so its words find it.
import {
  NATIVE_CHAT_REPLY_FORGOTTEN_EXCERPT_MAX,
  nativeChatReplyExcerpt
} from '@/store/native-chat/replies/native-chat-reply-quote'
import {
  nativeChatNoticeBlock,
  nativeChatNoticeLook
} from '#shared/native-chat/transcript/notices/native-chat-notice'
import type { NativeChatSentReplyQuote } from '#shared/native-chat/input/quotes/native-chat-reply-quote'
import type { NativeChatMessage } from '#shared/native-chat/native-chat-types'
import { nativeChatRowCopyText } from '../../messages/actions/native-chat-message-copy-text'

/** Letters and digits only: a selected part is quoted as drawn, without the message's markup. */
const wordsOf = (text: string): string =>
  text.replace(/\]\([^)\n]*\)/g, ']').replace(/[^\p{L}\p{N}]+/gu, '')

/** A message a reply may quote, as its Copy gives its words. */
export type NativeChatQuotable = { id: string; author: 'agent' | 'user'; text: string }

export function nativeChatQuotableOf(message: NativeChatMessage): NativeChatQuotable | null {
  const author =
    message.role === 'assistant'
      ? 'agent'
      : message.role === 'user' && message.from === undefined
        ? 'user'
        : null
  return author && { id: message.id, author, text: nativeChatRowCopyText(message) }
}

const PICKED_MAX = 200
/** The message each quote was last picked on in this window, for quotes that fit more than one. */
const picked = new Map<string, string>()
const pickedKey = ({
  author,
  excerpt
}: Pick<NativeChatSentReplyQuote, 'author' | 'excerpt'>): string => `${author}\n${excerpt}`

export function rememberNativeChatQuotedMessage(
  quote: Pick<NativeChatSentReplyQuote, 'author' | 'excerpt'>,
  messageId: string
): void {
  const key = pickedKey(quote)
  picked.delete(key)
  picked.set(key, messageId)
  const oldest = picked.size > PICKED_MAX ? picked.keys().next().value : undefined
  if (oldest !== undefined) {
    picked.delete(oldest)
  }
}

/** The nearest message above the reply with the quoted words, whole messages first. */
export function findNativeChatQuotedMessage(
  messages: readonly NativeChatQuotable[],
  { author, excerpt }: Pick<NativeChatSentReplyQuote, 'author' | 'excerpt'>
): string | null {
  const said = messages.filter((message) => message.author === author)
  const known = picked.get(pickedKey({ author, excerpt }))
  if (known !== undefined && said.some(({ id }) => id === known)) {
    return known
  }
  const whole = said.findLast(
    ({ text }) =>
      nativeChatReplyExcerpt(text) === excerpt ||
      nativeChatReplyExcerpt(text, NATIVE_CHAT_REPLY_FORGOTTEN_EXCERPT_MAX) === excerpt
  )
  const part = wordsOf(excerpt)
  const found = whole ?? (part ? said.findLast(({ text }) => wordsOf(text).includes(part)) : null)
  return found?.id ?? null
}

/** The messages above the reply, or all of them when it is not among them. */
export function nativeChatMessagesAbove(
  messages: readonly NativeChatMessage[],
  replyId: string
): NativeChatQuotable[] {
  const end = messages.findIndex(({ id }) => id === replyId)
  return messages
    .slice(0, end === -1 ? undefined : end)
    .flatMap((message) => nativeChatQuotableOf(message) ?? [])
}

/** Whether the agent's history was summarized or went to another agent after this message. */
export function isNativeChatMessageForgotten(
  messages: readonly NativeChatMessage[],
  messageId: string
): boolean {
  const index = messages.findIndex(({ id }) => id === messageId)
  return (
    index !== -1 &&
    messages.slice(index + 1).some(({ id, blocks }) => {
      const notice = nativeChatNoticeBlock(blocks)
      const look = notice && nativeChatNoticeLook(notice, id)
      return (
        (look?.kind === 'compaction' && !look.failure) ||
        (look?.kind === 'harness-switched' && !look.sameAgent)
      )
    })
  )
}
