// The words a reply sends: a quote of the message it answers, written for the agent, and how the
// app reads that quote back out of sent text.

import type { NativeChatReplyQuote } from './native-chat-reply-target'
import { fencedLines } from '../../../../../shared/native-chat/input/composer/native-chat-markdown-lines'
import type { NativeChatSendClassification } from '../../../../../shared/native-chat/input/commands/native-chat-slash-commands'
import {
  NATIVE_CHAT_REPLY_OWN_HEAD,
  nativeChatReplyQuotesOf
} from '#shared/native-chat/input/quotes/native-chat-reply-quote'

export { nativeChatReplyQuotesOf }

/** Quote length: enough to identify the message without resending it. */
export const NATIVE_CHAT_REPLY_EXCERPT_MAX = 500
/** For a message the agent no longer holds in full, such as one from before a summary. */
export const NATIVE_CHAT_REPLY_FORGOTTEN_EXCERPT_MAX = 4000

/** The message's own words: an earlier reply's quote, fence delimiters and prose markers are left out. */
function nativeChatReplyOwnWords(text: string): string {
  const own = nativeChatReplyQuotesOf(text)?.rest ?? text
  const lines: string[] = []
  for (const { line, block, closes } of fencedLines(own.replaceAll('\r\n', '\n'))) {
    if (closes || block?.open.start === line.start) {
      continue
    }
    const words = block ? line.text : line.text.replace(/^\s{0,3}(#{1,6}\s+|>\s?|[-*+]\s+)/, '')
    if (lines.length > 0) {
      lines.push(words)
    } else if (words.trim()) {
      lines.push(block ? words : words.trimStart())
    }
  }
  return lines.join('\n').trimEnd()
}

/** The message's own words up to the cap, counted in characters; a cut one ends in "…" within it. */
export function nativeChatReplyExcerpt(
  text: string,
  max: number = NATIVE_CHAT_REPLY_EXCERPT_MAX
): string {
  const trimmed = nativeChatReplyOwnWords(text)
  const characters = Array.from(trimmed)
  if (characters.length <= max) {
    return trimmed
  }
  return `${characters
    .slice(0, max - 1)
    .join('')
    .trimEnd()}…`
}

type QuotedWords = Pick<NativeChatReplyQuote, 'author' | 'excerpt' | 'agentLabel'>

function quoteForAgent(quote: QuotedWords, agentLabel: string): string {
  const quoted = quote.excerpt
    .split(/\r?\n/)
    .map((line) => (line.trim() ? `> ${line}` : '>'))
    .join('\n')
  const head =
    quote.author === 'agent'
      ? `> Replying to the earlier message from ${quote.agentLabel ?? agentLabel}:`
      : NATIVE_CHAT_REPLY_OWN_HEAD
  return `${head}\n${quoted}`
}

/** The text a reply sends: each quote it answers, in order, written for the agent, then the user's words. */
export function withNativeChatReplyContext(
  text: string,
  target: { quotes: readonly QuotedWords[] } | null,
  agentLabel: string
): string {
  if (!target) {
    return text
  }
  const quotes = target.quotes.map((quote) => quoteForAgent(quote, agentLabel)).join('\n\n')
  return text.trim() ? `${quotes}\n\n${text}` : quotes
}

/** Whether a terminal chat's send carries the selected reply's quote: only a message does. A command,
 *  the chat's own or the agent's, is typed as-is and keeps the reply for the next message; so is a
 *  slash-like token sent alone, which the terminal types as a command. With images it is a message. */
export function nativeChatSendCarriesReply(
  classification: NativeChatSendClassification,
  imageCount: number
): boolean {
  return classification === 'chat' || (classification === 'unknown-token' && imageCount > 0)
}
