import { toast } from 'sonner'
import { readClickedBotChat } from '@/lib/agent-session/open/read-chat-ahead'
import { openBotWorkspace } from '@/lib/bot-catalog'
import { openBotGroup, selectActiveBotGroupRoomId } from '@/lib/bot-group-catalog'
import { endSharedBotPendingOpen, rememberSharedBotOpen } from '@/lib/shared-bot-pending-open'
import { isBotHomeOpenableHere } from '@/lib/workspace/ownership/route-bot-open'
import { routeWorkspaceSelectionToOwner } from '@/lib/workspace/ownership/window-ownership-client'
import { dialSharedBotHostNow } from '@/runtime/hosts/shared-bot-hosts/shared-bot-host-catalog'
import { endTeammateView } from '@/runtime/teammate-view/teammate-view-owner'
import { useAppStore } from '@/store'
import type { Bot } from '#shared/bot-types'
import type { BotGroup } from '#shared/bots/groups/bot-group'
import {
  homeOfPersonWorkspace,
  isPersonWorkspaceKey
} from '#shared/workspace/identity/person-workspace-key'
import { folderWorkspaceKey } from '#shared/workspace/identity/workspace-scope'
import { botErrorMessage, botErrorText } from '../../core/bot-presentation'

// Each row open; a fallback Home open still in flight yields to any later sidebar open.
let rowOpenClick = 0

function startSidebarBotOpen(bot: Bot, onOpened: () => void, current?: () => boolean): void {
  void openBotWorkspace(bot, current ? { current } : undefined)
    .then((opened) => {
      if (opened) {
        onOpened()
      }
    })
    .catch((error: unknown) => {
      toast.error(botErrorMessage(error))
    })
}

/** Opens the bot's workspace on its last active tab (falling back to Home if none); `onOpened` runs once opened. */
export function openBotFromSidebar(bot: Bot, onOpened: () => void): boolean {
  endSharedBotPendingOpen()
  rowOpenClick += 1
  const home = folderWorkspaceKey(bot.folderWorkspaceId)
  if (routeWorkspaceSelectionToOwner(home, bot.hostId)) {
    return false
  }
  const active = useAppStore.getState().activeWorktreeId
  // Clicking the agent's row while viewing a teammate's workspace leaves the view (settling unsaved edits first).
  if (active && isPersonWorkspaceKey(active) && homeOfPersonWorkspace(active) === home) {
    const click = rowOpenClick
    endTeammateView(home, 'agent-row', () => {
      startSidebarBotOpen(bot, onOpened, () => click === rowOpenClick)
    })
    return true
  }
  dialSharedBotHostNow(bot.hostId)
  readClickedBotChat(bot)
  // A shared agent its host hasn't listed has no home to open yet: it opens once listed.
  if (rememberSharedBotOpen(bot, (listed, current) => openBotWorkspace(listed, { current }))) {
    onOpened()
    return true
  }
  const click = rowOpenClick
  startSidebarBotOpen(bot, onOpened, () => click === rowOpenClick)
  return true
}

/** Opens a group's room; `onOpen` runs only where this window shows it. */
export function openBotGroupFromSidebar(group: BotGroup, onOpen: () => void): void {
  const opensHere = isBotHomeOpenableHere(group)
  void openBotGroup(group)
    .then((roomId) => {
      // Another window shows the room then, so this one stays as it is.
      const front = selectActiveBotGroupRoomId(useAppStore.getState())
      if (roomId !== null && opensHere && front === roomId) {
        onOpen()
      }
    })
    .catch((error: unknown) => toast.error(botErrorText(error)))
}
