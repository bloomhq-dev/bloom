import { useBots } from '@/lib/bot-catalog'
import type { Bot } from '#shared/bot-types'
import type { ExecutionHostId } from '#shared/execution-host/execution-host'
import { folderWorkspaceKey } from '#shared/workspace/identity/workspace-scope'

/** The bot whose home this workspace is, so a row of its chat can carry its name and face. */
export function useBotOfWorkspace(
  workspaceId: string,
  hostId: ExecutionHostId | null | undefined
): Bot | null {
  return (
    useBots().find(
      (bot) =>
        folderWorkspaceKey(bot.folderWorkspaceId) === workspaceId &&
        (!hostId || bot.hostId === hostId)
    ) ?? null
  )
}
