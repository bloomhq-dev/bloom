import { useEffect, useSyncExternalStore } from 'react'
import { chatHasUnseen, roomLeftOffKey, subscribeChatLeftOff } from '@/attention/chat-left-off'
import { nativeChatMarksNewMessages } from '#shared/native-chat/settings/native-chat-appearance-settings'
import { useAppStore } from '@/store'
import { useAppStoreKey } from '@/store/use-app-store-keys'
import { isWorkspaceFlagSet } from '@/store/slices/workspace-attention/workspace-unread-flag-reads'
import { isOrcaWindowForegroundFocused } from '@/attention/orca-window-foreground-focus'
import { folderWorkspaceKey } from '../../../../../shared/workspace/identity/workspace-scope'

/** An open room reads the unread a member's reply raised on its home while it was already on
 *  screen; the window's scan settles the flag only when a screen arrives. */
export function useBotGroupRoomRead(
  folderWorkspaceId: string | undefined,
  roomId: string,
  isVisible: boolean
): void {
  const workspaceId = folderWorkspaceId === undefined ? null : folderWorkspaceKey(folderWorkspaceId)
  const marks = useAppStoreKey('settings', (settings) => nativeChatMarksNewMessages(settings))
  // What came below the line is read when it was looked at, not when the room shows.
  const unseen = useSyncExternalStore(
    subscribeChatLeftOff,
    () => marks && chatHasUnseen(roomLeftOffKey(roomId))
  )
  const unread = useAppStore((s) => workspaceId !== null && isWorkspaceFlagSet(s, workspaceId))
  useEffect(() => {
    if (unread && !unseen && isVisible && workspaceId !== null && isOrcaWindowForegroundFocused()) {
      useAppStore
        .getState()
        .readOnScreenAttention(
          { workspaceIds: [workspaceId], targets: [] },
          { screenArrived: true }
        )
    }
  }, [unread, unseen, isVisible, workspaceId])
}
