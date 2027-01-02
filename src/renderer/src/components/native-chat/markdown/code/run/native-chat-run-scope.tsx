import { createContext, useContext, useMemo, useState, type ReactNode } from 'react'
import type { AgentSessionHistoryPage } from '#shared/agent-session/agent-session-wire'
import type { NativeChatMessage } from '#shared/native-chat/native-chat-types'
import type { RuntimeClientTarget } from '#shared/remote-runtime/host-catalog/runtime-client-target'
import { toRuntimeExecutionHostId } from '#shared/execution-host/execution-host'
import { parseWorkspaceKey } from '#shared/workspace/identity/workspace-scope'
import { isWebClientLocation } from '@/app-shell/platform/web-client-location'
import { getRendererAppPlatform } from '@/app-shell/platform/renderer-app-platform'
import { workspaceMemberReason } from '@/lib/workspace/ownership/bot-member-limit'
import {
  EXECUTION_HOST_LABEL_FIELDS,
  selectExecutionHostDisplayLabel
} from '@/runtime/hosts/display/execution-host-display-label'
import { useAppStoreFields } from '@/store/use-app-store-keys'
import { workspaceOwnerKeys } from '@/lib/workspace/ownership/worktree-runtime-owner-state'
import { selectFolderWorkspaceOnHost } from '@/store/workspaces/catalog/folder-workspace-record-index'
import {
  getRemoteConnectionIdForWorktree,
  worktreeUsesWslPath
} from '@/store/terminals/tabs/creation/terminal-workspace-routing'
import type { NativeChatFileLinkContext } from '../../../links/actions/native-chat-file-link-context'
import { chatCameFromOutside } from './chat-came-from-outside'
import type { RunPlace } from './run-in-terminal-panel'

export type NativeChatRunScope = RunPlace & {
  /** The server cannot be reached now. */
  away: boolean
}

const NativeChatRunScopeContext = createContext<NativeChatRunScope | null>(null)

export const useNativeChatRunScope = (): NativeChatRunScope | null =>
  useContext(NativeChatRunScopeContext)

const NativeChatFromOutsideContext = createContext(true)

/** Whether someone outside Bloom wrote in this chat; yes as long as nobody looked. */
export const useNativeChatIsFromOutside = (): boolean => useContext(NativeChatFromOutsideContext)
export const NativeChatFromOutsideProvider = NativeChatFromOutsideContext.Provider

/** Where the commands of a chat run; none for chats from outside, another person's bot, SSH and WSL. */
export function NativeChatRunScopeProvider({
  target,
  sessionId,
  files,
  away,
  askers,
  messages,
  children
}: {
  target: RuntimeClientTarget
  sessionId: string
  files: NativeChatFileLinkContext | null
  away: boolean
  askers: AgentSessionHistoryPage['askers']
  messages: readonly NativeChatMessage[]
  children: ReactNode
}): React.JSX.Element {
  const environmentId = target.kind === 'environment' ? target.environmentId : null
  const worktreeId = files?.worktreeId ?? null
  const hostId = environmentId ? toRuntimeExecutionHostId(environmentId) : 'local'
  const links = useAppStoreFields(['folderWorkspaces', 'repos', 'projectGroups'], (state) => {
    const scope = worktreeId ? parseWorkspaceKey(worktreeId) : null
    return scope?.type === 'folder'
      ? selectFolderWorkspaceOnHost(state, scope.folderWorkspaceId, hostId)?.externalConversations
      : undefined
  })
  const outsideNow = useMemo(
    () => chatCameFromOutside({ sessionId, links, askers, messages }),
    [sessionId, links, askers, messages]
  )
  // Once seen it holds, also when the message that showed it leaves the loaded part.
  const [outsideChat, setOutsideChat] = useState<string | null>(null)
  if (outsideNow && outsideChat !== sessionId) {
    setOutsideChat(sessionId)
  }
  const outside = outsideNow || outsideChat === sessionId
  const reachable = useAppStoreFields(
    workspaceOwnerKeys,
    (state) =>
      worktreeId !== null &&
      !workspaceMemberReason(state, worktreeId) &&
      (environmentId !== null ||
        (!getRemoteConnectionIdForWorktree(state, worktreeId) &&
          !worktreeUsesWslPath(state, worktreeId)))
  )
  const computer = useAppStoreFields(EXECUTION_HOST_LABEL_FIELDS, (state) =>
    environmentId ? selectExecutionHostDisplayLabel(state, hostId) : null
  )
  const folder = files?.pathBase ?? files?.worktreePath ?? null
  const sameHost = (files?.runtimeEnvironmentId ?? null) === environmentId
  const runs =
    !outside &&
    reachable &&
    sameHost &&
    !files?.wslMove &&
    !isWebClientLocation() &&
    // A local terminal on Windows is no sh.
    (environmentId !== null || getRendererAppPlatform() !== 'win32')
  const scope = useMemo<NativeChatRunScope | null>(
    () => (runs && folder ? { chatKey: sessionId, environmentId, folder, computer, away } : null),
    [runs, folder, sessionId, environmentId, computer, away]
  )
  return (
    <NativeChatFromOutsideContext value={outside}>
      <NativeChatRunScopeContext value={scope}>{children}</NativeChatRunScopeContext>
    </NativeChatFromOutsideContext>
  )
}
