import { readChatLeftOff } from '@/attention/chat-left-off'
import { isBotHostDown } from '@/lib/bot-host-views'
import { isSharedBotPlaceholder } from '@/lib/shared-bot-placeholder'
import { getStructuredAgentSessionReadOwner } from '@/runtime/native-chat/session-read/structured-agent-session-read-owner'
import {
  structuredAgentSessionOwnerForTab,
  structuredAgentSessionTargetForHost
} from '@/runtime/native-chat/session-ownership/structured-agent-session-owner'
import { useAppStore } from '@/store'
import { selectActiveTabForWorktree } from '@/store/slices/tabs/active-tab-selection'
import { chatPaneKeySessionId } from '#shared/agent-session/view/chat-pane-address'
import type { SidebarThread } from '@/components/sidebar/threads/thread-record'
import { isStructuredTab } from '#shared/agent-session/view/structured-agent-session-tab'
import { isBotGroupMemberSession } from '#shared/bots/groups/bot-group'
import type { Bot } from '#shared/bot-types'
import {
  getWorktreeExecutionHostId,
  type ExecutionHostId
} from '#shared/execution-host/execution-host'
import { folderWorkspaceKey } from '#shared/workspace/identity/workspace-scope'

// The pointer rests on a row: the end of its chat is fetched, so a click finds it here. It goes with the chats
// kept for a quick return, under their limit, and says nothing about being read. A click asks too: the page it
// opens may still have to come.

/** Passing over a row asks for nothing. */
export const ROW_RESTS_MS = 80

function readAhead(sessionId: string, host: ExecutionHostId | null, clicked = false): void {
  const target = structuredAgentSessionTargetForHost(host)
  if (!host || !target || (!clicked && isBotHostDown(host)) || isBotGroupMemberSession(sessionId)) {
    return
  }
  getStructuredAgentSessionReadOwner(sessionId, target).readAhead?.(
    readChatLeftOff(sessionId)?.place !== undefined
  )
}

/** What is in front there, when that is a chat. False when nothing is. */
function readFrontChatAhead(worktreeId: string, clicked: boolean): boolean {
  const state = useAppStore.getState()
  const tab = selectActiveTabForWorktree(state, worktreeId)
  if (!tab) {
    return false
  }
  if (isStructuredTab(tab)) {
    readAhead(tab.entityId, structuredAgentSessionOwnerForTab(state, tab), clicked)
  }
  return true
}

/** `sessionId`: that chat of the bot; else what a click on the bot opens. */
function readBotChat(bot: Bot, sessionId: string | undefined, clicked: boolean): void {
  if (isSharedBotPlaceholder(bot)) {
    return
  }
  if (sessionId) {
    readAhead(sessionId, bot.hostId, clicked)
  } else if (
    !readFrontChatAhead(folderWorkspaceKey(bot.folderWorkspaceId), clicked) &&
    bot.chatSessionId
  ) {
    readAhead(bot.chatSessionId, bot.hostId, clicked)
  }
}

export const readBotChatAhead = (bot: Bot, sessionId?: string): void =>
  readBotChat(bot, sessionId, false)

/** Also over a connection still being made, which the page waits for too. */
export const readClickedBotChat = (bot: Bot): void => readBotChat(bot, undefined, true)

/** A session of a workspace; one that runs in a terminal has no chat to fetch. */
export function readThreadChatAhead({ paneKey, worktree, repo }: SidebarThread): void {
  const sessionId = chatPaneKeySessionId(paneKey)
  if (sessionId) {
    readAhead(sessionId, getWorktreeExecutionHostId(worktree, repo ?? undefined))
  }
}
