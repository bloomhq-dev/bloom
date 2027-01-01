// React hooks over the session's live chat-item cache: mounted rows read their item and follow notices.
import { useCallback, useSyncExternalStore } from 'react'
import type { BotRef } from '@/lib/bot-hosts'
import { botItemLastRead } from '@/components/bots/items/list/use-bot-items'
import type { BotItem } from '#shared/bots/items/bot-items'
import { getLiveItem, liveItemKey, subscribeLiveItem } from './bot-item-live-cache'
import { subscribeToNothing } from '#shared/collections/subscribe-to-nothing'

/** Null until the host's own read lands: a list read carries no waiting ask, so it cannot stand in. */
export function useBotItemLiveRead(bot: BotRef | null, uid: string): BotItem | null {
  const hostId = bot?.hostId ?? null
  const id = bot?.id ?? null
  const subscribe = useCallback(
    (listener: () => void) =>
      hostId && id ? subscribeLiveItem({ hostId, id }, uid, listener) : subscribeToNothing(),
    [hostId, id, uid]
  )
  const snapshot = useCallback(
    () => (hostId && id ? getLiveItem(liveItemKey({ hostId, id }, uid)) : null),
    [hostId, id, uid]
  )
  return useSyncExternalStore(subscribe, snapshot)
}

/** A chip's preview: the open Items tab's last read shows until the live read lands. */
export function useBotItemChipPreview(bot: BotRef | null, uid: string): BotItem | null {
  const live = useBotItemLiveRead(bot, uid)
  return live ?? (bot ? botItemLastRead(bot, uid) : null)
}
