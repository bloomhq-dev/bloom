import { agentHookServer } from '../../agent-hooks/server/agent-hook-server'
import type { Store } from '../../persistence/loading-store/store'

/** The panes this conversation ran in: as agents report it, and as saved for after a restart. */
export function panesOfConversation(
  store: Pick<Store, 'getWorkspaceSessionHostIds' | 'getWorkspaceSession'> | null,
  conversation: string
): string[] {
  const reported = agentHookServer
    .getProviderSessionSourceRowsForSessionId(conversation)
    .map(({ paneKey }) => paneKey)
  const saved = (store?.getWorkspaceSessionHostIds() ?? []).flatMap((hostId) =>
    Object.entries(store?.getWorkspaceSession(hostId).sleepingAgentSessionsByPaneKey ?? {})
      .filter(([, record]) => record.providerSession.id === conversation)
      .map(([paneKey]) => paneKey)
  )
  return [...new Set([...reported, ...saved])]
}
