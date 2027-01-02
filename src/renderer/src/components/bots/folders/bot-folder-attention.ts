import { useLayoutEffect, useMemo } from 'react'
import {
  useAppStateView,
  useAppViewExternalStore,
  type AppStateView
} from '@/store/retained-views/app-state-view'
import { useShallow } from '@/store/shallow'
import { askSet, subscribeBotAttention } from '@/lib/bot-catalog-attention'
import { botRefKey } from '@/lib/bot-hosts'
import {
  readLiveBotHostIds,
  readBotPairedServerAsk,
  readBotItemsNeedingOwner,
  subscribeToBotChanges
} from '@/lib/bot-catalog-snapshot'
import { chatPaneKey } from '../../../../../shared/agent-session/view/chat-pane-address'
import type { BotGroup } from '../../../../../shared/bots/groups/bot-group'
import type { Bot } from '../../../../../shared/bot-types'
import { useWindowOwnershipSnapshot } from '@/lib/workspace/ownership/window-ownership-client'
import {
  movedRoomFeed,
  readBotRoomStatus,
  subscribeRoomFeed
} from '../home-chat/bot-feed-home-status'
import {
  botAttentionCount,
  readPublishedBotNeedsYou,
  subscribeBotNeedsYou
} from '../needs-you/bot-needs-you-published'
import type { WindowOwnershipSnapshot } from '../../../../../shared/window-ownership/window-claims'
import { botSidebarEntryKey } from '../hosts/bot-sidebar-entry-keys'
import type { BotSidebarSelectionEntry as Entry } from '../sidebar/ordering/use-bot-sidebar-selection'

type Room = { group: BotGroup; threadId?: string; members: BotGroup['members'] }
/** Waiting panes for each bot, by `botRefKey`; a bot with none is left out. */
export type BotAskPanes = ReadonlyMap<string, readonly (string | null)[]>
export type FolderReview = { bots: Bot[]; permissions: BotAskPanes; rooms: Room[] }

function folderAttention(
  owners: (Bot | BotGroup)[],
  view: AppStateView,
  ownership: WindowOwnershipSnapshot,
  /** Groups whose rooms are counted elsewhere, on top of those among the owners. */
  countedGroups: readonly BotGroup[]
) {
  const bots = new Map<string, Bot>()
  const rooms: Room[] = []
  for (const owner of owners) {
    if ('paused' in owner) {
      if (!owner.paused) {
        bots.set(botRefKey(owner), owner)
      }
    } else {
      rooms.push({ group: owner, members: owner.members })
      for (const thread of owner.threads ?? []) {
        rooms.push({ group: owner, threadId: thread.id, members: thread.members })
      }
    }
  }

  /** The rooms each bot is a member of. An open room's panel counts a question there for its bot too. */
  const seatsOf = new Map<string, Room[]>()
  for (const group of new Set([...rooms.map((room) => room.group), ...countedGroups])) {
    for (const { members } of [group, ...(group.threads ?? [])]) {
      for (const member of members) {
        const key = botRefKey({ id: member.botId, hostId: group.hostId })
        if (bots.has(key)) {
          seatsOf.set(key, [...(seatsOf.get(key) ?? []), { group, members: [member] }])
        }
      }
    }
  }

  const counts = new Map<Bot | Room, number>()
  let total = 0
  let notify: (() => void) | undefined
  let permissions: BotAskPanes = new Map()
  function update(item: Bot | Room, count: number) {
    const before = counts.get(item) ?? 0
    if (before !== count) {
      counts.set(item, count)
      total += count - before
      notify?.()
    }
  }

  function botCount(key: string, bot: Bot, asks: BotAskPanes): number {
    const published = readPublishedBotNeedsYou(key)
    const inRooms = published
      ? (seatsOf.get(key) ?? []).reduce((sum, seat) => sum + roomCount(seat), 0)
      : 0
    return botAttentionCount(
      published && Math.max(0, published - inRooms),
      readBotItemsNeedingOwner(bot),
      readBotPairedServerAsk(bot),
      asks.get(key)?.length ?? 0
    )
  }

  function roomCount({ group, members }: Room): number {
    const status = readBotRoomStatus(
      group,
      members,
      view.getState().agentStatusByPaneKey,
      ownership
    )
    return Number(status === 'permission')
  }

  function refreshBot(key: string) {
    const bot = bots.get(key)
    if (bot) {
      update(bot, botCount(key, bot, permissions))
    }
  }

  function syncPermissions(next: BotAskPanes) {
    const previous = permissions
    permissions = next
    if (!notify) {
      return
    }
    for (const key of bots.keys()) {
      if (previous.get(key)?.length !== next.get(key)?.length) {
        refreshBot(key)
      }
    }
  }

  function subscribe(listener: () => void) {
    const stops: (() => void)[] = []
    if (bots.size) {
      stops.push(subscribeBotAttention(refreshBot), subscribeBotNeedsYou(refreshBot))
      bots.forEach((_, key) => refreshBot(key))
    }
    const follow = ({ group, members }: Room, refresh: () => void) => {
      const feed = movedRoomFeed(group, ownership)
      if (feed) {
        stops.push(subscribeRoomFeed(feed, members, refresh))
      } else {
        for (const { sessionId } of members) {
          stops.push(
            view.getState().agentStatusByPaneKey.subscribe(chatPaneKey(sessionId), refresh)
          )
        }
      }
    }
    seatsOf.forEach((seats, key) => seats.forEach((seat) => follow(seat, () => refreshBot(key))))
    for (const room of rooms) {
      const refresh = () => update(room, roomCount(room))
      follow(room, refresh)
      refresh()
    }
    notify = listener
    return () => {
      notify = undefined
      stops.forEach((stop) => stop())
    }
  }

  return {
    subscribe,
    /** Counted directly until subscribed, so a row's first paint already has its badge. */
    read: (asks: BotAskPanes) =>
      notify
        ? total
        : [...bots].reduce((sum, [key, bot]) => sum + botCount(key, bot, asks), 0) +
          rooms.reduce((sum, room) => sum + roomCount(room), 0),
    /** The same count per owner that has one, by its row's key, as text that stays equal. */
    readEach: (asks: BotAskPanes): string => {
      const each = new Map<string, number>()
      const add = (owner: Bot | BotGroup, count: number) => {
        if (count > 0) {
          const key = botSidebarEntryKey(owner)
          each.set(key, (each.get(key) ?? 0) + count)
        }
      }
      bots.forEach((bot, key) =>
        add(bot, notify ? (counts.get(bot) ?? 0) : botCount(key, bot, asks))
      )
      rooms.forEach((room) => add(room.group, notify ? (counts.get(room) ?? 0) : roomCount(room)))
      return JSON.stringify([...each])
    },
    syncPermissions,
    waiting: (): FolderReview => ({
      bots: Array.from(bots.values()).filter((bot) => counts.get(bot)),
      permissions,
      rooms: rooms.filter((room) => counts.get(room))
    })
  }
}

const NO_GROUPS: readonly BotGroup[] = []
function useAttention(
  members: readonly Entry[],
  indexed: boolean,
  countedGroups = NO_GROUPS,
  rooms = NO_GROUPS
) {
  const view = useAppStateView()
  const hosts = useAppViewExternalStore(subscribeToBotChanges, readLiveBotHostIds)
  const live = useMemo(
    () =>
      [...members.map((e) => (e.kind === 'bot' ? e.bot : e.group)), ...rooms].filter(({ hostId }) =>
        indexed ? askSet(hosts).has(hostId) : hosts.includes(hostId)
      ),
    [members, rooms, hosts, indexed]
  )
  const owners = useShallow((items: (Bot | BotGroup)[]) => items)(live)
  const counted = useShallow((items: readonly BotGroup[]) => items)(countedGroups)
  const ownership = useWindowOwnershipSnapshot()
  return useMemo(
    () => folderAttention(owners, view, ownership, counted),
    [owners, view, ownership, counted]
  )
}

/** `indexed`: for the Pinned union, which can span many bots and hosts. */
export function useFolderAttention(
  members: readonly Entry[],
  permissions: BotAskPanes,
  indexed = false
) {
  const attention = useAttention(members, indexed)
  const count = useAppViewExternalStore(attention.subscribe, () => attention.read(permissions))
  useLayoutEffect(() => attention.syncPermissions(permissions), [attention, permissions])
  return { count, waiting: attention.waiting }
}

/** How many wait on the owner in each of these rows, by its key; a row with none is left out. */
export function useAttentionByRow(
  members: readonly Entry[],
  permissions: BotAskPanes,
  countedGroups: readonly BotGroup[],
  /** More rooms to count, each under its own id. */
  rooms?: readonly BotGroup[]
): ReadonlyMap<string, number> {
  const attention = useAttention(members, false, countedGroups, rooms)
  const each = useAppViewExternalStore(attention.subscribe, () => attention.readEach(permissions))
  useLayoutEffect(() => attention.syncPermissions(permissions), [attention, permissions])
  return useMemo(() => new Map<string, number>(JSON.parse(each)), [each])
}
