// Whose item a chat's row is about: the bot its note names, else the bot whose turn or chat it stands
// in. A note of a bot's own write names nobody, and a room's workspace belongs to no single bot.
import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react'
import { callBotRpc, type BotRef } from '@/lib/bot-hosts'
import { useBotHostOffline } from '@/lib/bot-host-views'
import { useBotForChat } from '@/lib/bots/workspaces/bot-workspace'
import { useNativeChatVisualOwner } from '@/lib/agent-session/tab-identity/native-chat-visual-owner'
import { isSharedBotHost } from '@/runtime/hosts/shared-bot-hosts/shared-bot-host-catalog'
import { getRuntimeTargetHostId } from '@/runtime/rpc/targets/runtime-client-target'
import {
  botItemOwnerCheckError,
  type OwnerCheckResult
} from '@/components/bots/items/bot-item-owner-check'
import {
  LOCAL_EXECUTION_HOST_ID,
  type ExecutionHostId
} from '#shared/execution-host/execution-host'

/** In a group room, the member whose turn these rows are. */
export const NativeChatTurnBotContext = createContext<BotRef | null>(null)

/** The bot and its computer as the chat itself tells; either is null where it does not. */
export function useNativeChatItemBot(
  notedBotId: string | undefined,
  workspaceId: string | null = null
): { hostId: ExecutionHostId | null; botId: string | null } {
  const chat = useNativeChatVisualOwner()
  const turnBot = useContext(NativeChatTurnBotContext)
  const chatBot = useBotForChat(chat, workspaceId)
  const bot = turnBot ?? chatBot
  return {
    hostId: bot?.hostId ?? (chat ? getRuntimeTargetHostId(chat.target) : null),
    botId: notedBotId ?? bot?.id ?? null
  }
}

/** The item's bot, asked of its computer where the chat names none or the item moved to another. */
export function useNativeChatItemOwner(
  uid: string,
  notedBotId: string | undefined
): { bot: BotRef | null; failed: boolean; checkOwner: () => Promise<OwnerCheckResult> } {
  const { hostId, botId } = useNativeChatItemBot(notedBotId)
  const [found, setFound] = useState<BotRef | null>(null)
  const [failed, setFailed] = useState(false)
  const id = found?.hostId === hostId ? found.id : botId
  const shown = useRef(id)
  useEffect(() => {
    shown.current = id
  }, [id])
  const checkOwner = useCallback(async (): Promise<OwnerCheckResult> => {
    // A shared bot's computer answers only for that bot.
    if (!hostId || isSharedBotHost(hostId)) {
      return shown.current === null ? 'failed' : 'deleted'
    }
    try {
      const { item } = await callBotRpc<'bots.items.owner.show', { item: object }>(
        { hostId },
        'bots.items.owner.show',
        { item: uid, newest: true }
      )
      if (item.owner.botId !== shown.current) {
        setFound({ hostId, id: item.owner.botId })
      }
      return 'present'
    } catch (error) {
      return botItemOwnerCheckError(error)
    }
  }, [hostId, uid])
  const offline = useBotHostOffline(hostId ?? LOCAL_EXECUTION_HOST_ID)
  // Asked again once a computer that was away is back.
  const unnamed = id === null && !offline
  useEffect(() => {
    let live = true
    if (unnamed) {
      void checkOwner().then((result) => {
        if (live) {
          setFailed(result !== 'present')
        }
      })
    }
    return () => {
      live = false
    }
  }, [unnamed, checkOwner])
  return { bot: hostId && id ? { hostId, id } : null, failed: failed || offline, checkOwner }
}
