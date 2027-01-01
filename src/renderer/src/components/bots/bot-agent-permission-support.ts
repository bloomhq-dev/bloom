import { customAcpAgentPermissionModes } from '#shared/acp/custom-acp-agents'
import {
  structuredAgentPermissionModes,
  type AgentChatPermissionModeSupport
} from '#shared/agent-launch/permissions/agent-chat-permission-support'
import type { AgentChatPermissionMode } from '#shared/agent-launch/permissions/agent-chat-permission-mode'
import { LOCAL_EXECUTION_HOST_ID } from '#shared/execution-host/execution-host'
import { readRegisteredAgentPermissionModes } from '@/runtime/native-chat/agent-catalogs/host-structured-agents'
import { useAppStore } from '@/store'

/** Permission modes a bot agent offers, covering built-ins and registered custom ACP agents. */
export function botAgentPermissionSupport(
  agent: string,
  executionHostId?: string
): AgentChatPermissionModeSupport | null {
  const hostDeclared = readRegisteredAgentPermissionModes(agent, executionHostId)
  const allowLocalFallback = !executionHostId || executionHostId === LOCAL_EXECUTION_HOST_ID
  const custom = allowLocalFallback
    ? useAppStore.getState().settings?.customAcpAgents?.find((entry) => entry.id === agent)
    : undefined
  const declared = hostDeclared ?? (custom ? customAcpAgentPermissionModes(custom) : undefined)
  return structuredAgentPermissionModes(agent, declared)
}

/** The bot's permission override where `agent` offers it; otherwise the agent's default. */
export function permissionOn(
  agent: string,
  mode: AgentChatPermissionMode | undefined,
  hostId?: string
): AgentChatPermissionMode | undefined {
  return botAgentPermissionSupport(agent, hostId)?.modes.find((offered) => offered === mode)
}
