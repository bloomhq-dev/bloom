import { formatAgentTypeLabel } from '#shared/agent-status/presentation/agent-type-label'
import { useBotForChat } from '@/lib/bots/workspaces/bot-workspace'
import { useNativeChatVisualOwner } from '@/lib/agent-session/tab-identity/native-chat-visual-owner'

/** Who a reply in this chat is to: its bot by name, else the agent. */
export function useNativeChatAnswererName(agent: string): string {
  const bot = useBotForChat(useNativeChatVisualOwner())
  return bot?.name ?? formatAgentTypeLabel(agent)
}
