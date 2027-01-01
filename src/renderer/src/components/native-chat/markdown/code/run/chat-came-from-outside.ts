import type { AgentSessionHistoryPage } from '#shared/agent-session/agent-session-wire'
import type { ExternalConversationLink } from '#shared/connectors/external-conversation-link'
import type { NativeChatMessage } from '#shared/native-chat/native-chat-types'

/**
 * Whether someone or something outside Bloom wrote in this chat: GitHub, a chat app, mail or a
 * webhook. Such a chat has no Run button at all. Of a long chat only the loaded messages are read; the
 * link and the list of people come from its computer and count for the whole chat.
 */
export function chatCameFromOutside({
  sessionId,
  links,
  askers,
  messages
}: {
  sessionId: string
  links: readonly Pick<ExternalConversationLink, 'sessionId'>[] | undefined
  askers: AgentSessionHistoryPage['askers']
  messages: readonly Pick<NativeChatMessage, 'asker' | 'automationRun'>[]
}): boolean {
  return (
    Boolean(askers?.length) ||
    links?.some((link) => link.sessionId === sessionId) === true ||
    messages.some(
      (message) => message.asker !== undefined || message.automationRun?.event !== undefined
    )
  )
}
