const AGENT_HEAD = /^> Replying to the earlier message from (.+):$/
export const NATIVE_CHAT_REPLY_OWN_HEAD = '> Replying to my earlier message:'

export type NativeChatSentReplyQuote = {
  author: 'agent' | 'user'
  label: string | null
  excerpt: string
}

/** A sent reply's quotes in order, read back so the user's own bubble can show them compactly.
 *  `rest` is the user's words exactly as typed. */
export function nativeChatReplyQuotesOf(
  text: string
): { quotes: NativeChatSentReplyQuote[]; rest: string } | null {
  const quotes: NativeChatSentReplyQuote[] = []
  let rest = text
  for (let next = leadingQuoteOf(rest); next; next = leadingQuoteOf(rest)) {
    quotes.push(next.quote)
    rest = next.rest
  }
  return quotes.length > 0 ? { quotes, rest } : null
}

function leadingQuoteOf(text: string): { quote: NativeChatSentReplyQuote; rest: string } | null {
  // Most messages are not replies; skip the split on every row render.
  if (!text.startsWith('> Replying to ')) {
    return null
  }
  const lines = text.split(/\r?\n/)
  const agentHead = AGENT_HEAD.exec(lines[0] ?? '')
  if (!agentHead && lines[0] !== NATIVE_CHAT_REPLY_OWN_HEAD) {
    return null
  }
  let end = 1
  while (end < lines.length && lines[end].startsWith('>')) {
    end += 1
  }
  // A reply always carries a quote line (a bare ">" for an empty one); a heading alone is just text.
  if (end === 1) {
    return null
  }
  const excerpt = lines
    .slice(1, end)
    .map((line) => line.replace(/^>\s?/, ''))
    .join('\n')
    // Keeps a first code line's indentation.
    .replace(/^(?:[^\S\n]*\n)+/, '')
    .trimEnd()
  // The words exactly as sent, line endings included, after the one blank line the format adds.
  let offset = 0
  for (let line = 0; line < end; line += 1) {
    const next = text.indexOf('\n', offset)
    offset = next === -1 ? text.length : next + 1
  }
  return {
    quote: { author: agentHead ? 'agent' : 'user', label: agentHead?.[1] ?? null, excerpt },
    rest: text.slice(offset).replace(/^\r?\n/, '')
  }
}
