import { useCallback, useEffect, useLayoutEffect, useMemo, useRef } from 'react'
import { botRefKey, callBotRpc, type BotRef } from '@/lib/bot-hosts'
import { useBotOthersWorkScope } from '@/lib/bot-own-work'
import type { Bot } from '#shared/bot-types'
import type { BotChatTreeChat } from '#shared/bots/chat-tree/bot-chat-tree'
import {
  botNeedChat,
  botScopedOwnWork,
  botWorkerChatMap,
  type BotGroupItemsScope
} from '#shared/bots/groups/bot-group-items-scope'
import {
  botItemGroupOf,
  botItemsByDispatch,
  type BotItemFilter
} from '#shared/bots/bot-item-groups'
import type { BotItem } from '#shared/bots/items/bot-items'
import { botAutomationCardRows, botNextRun } from '../automations/bot-automation-card'
import { botItemOwnerCheckError, type OwnerCheckResult } from '../items/bot-item-owner-check'
import type {
  BotItemsShownList,
  BotItemsShownReadState
} from '../items/list/use-bot-items-shown-list'
import type { StoppedForSignIn } from '../needs-you/BotNeedRow'
import { useBotActivity } from '../work/use-bot-activity'
import { useBotChatTree } from '../chat-tree/use-bot-chat-tree'
import type { BotHostReadState } from '../hosts/use-bot-host-read'
import { useBotNeedsYouItems } from '../hosts/use-bot-needs-you-items'
import { useBotNeedsYouCount, useBotNow, type BotNeedView } from '../needs-you/use-bot-now'
import {
  groupClosedReports,
  useGroupClosedPageLoad,
  type GroupClosedMemberRead,
  type GroupClosedPaging,
  type GroupClosedReports
} from './bot-group-closed-page-load'

export type ResolvedNeedChat = { chatId: string | null; chat: BotChatTreeChat | null }

const NO_NEEDS: readonly BotNeedView[] = []
const NO_NEED_CHATS: ReadonlyMap<string, ResolvedNeedChat> = new Map()
const NO_STOPPED: readonly StoppedForSignIn[] = []
const NO_ITEMS: readonly BotItem[] = []

/** A scoped member's list with the items that wait for the owner in its other chats, which the group's number counts. */
export function useMemberItemsWithNeeds<
  T extends Pick<BotItemsShownList, 'items' | 'shown' | 'staleDays'>
>(bot: Bot, chatIds: readonly string[] | null, list: T, now: number) {
  const { read, state, retry } = useBotNeedsYouItems(chatIds === null ? null : bot)
  const { items: own, shown: ownShown, staleDays } = list
  const elsewhere = useMemo(() => {
    const listed = new Set(own.map((item) => item.uid))
    const more = (read?.items ?? NO_ITEMS).filter(
      (item) => !listed.has(item.uid) && botItemGroupOf(item, staleDays, now) === 'needs_you'
    )
    return more.length > 0 ? more : NO_ITEMS
  }, [read, own, staleDays, now])
  const items = useMemo(() => (elsewhere.length ? [...own, ...elsewhere] : own), [own, elsewhere])
  const shown = useMemo(
    () => (elsewhere.length ? [...ownShown, ...elsewhere] : ownShown),
    [ownShown, elsewhere]
  )
  return {
    items,
    shown,
    needs: chatIds === null ? null : { ready: read !== null, state, retry }
  }
}

export function useScopedMemberNow(
  bot: Bot,
  memberKey: string,
  chatIds: readonly string[] | null,
  readItems: readonly BotItem[] | undefined,
  /** The read of its items that wait in every chat; null while the list itself has them. */
  needsRead: ReturnType<typeof useMemberItemsWithNeeds>['needs'],
  shownRead: BotItemsShownReadState,
  now: number
) {
  const botNow = useBotNow(bot)
  const botNeedsYou = useBotNeedsYouCount(bot, botNow)
  const activity = useBotActivity(bot)
  const others = useBotOthersWorkScope(bot)
  const chatTree = useBotChatTree(bot)
  const { chats, retry: chatRetry } = chatTree
  const scoped = Boolean(chatIds && chatIds.length > 0)
  const chatReady = !scoped || chatTree.state === 'ready'
  const chatFailed =
    scoped && (chatTree.state === 'failed' || (chatTree.refreshFailed && !chatTree.landed))
  const itemsState: BotHostReadState =
    chatIds !== null && chatIds.length === 0
      ? 'ready'
      : shownRead.refreshFailed && !shownRead.landed
        ? 'failed'
        : shownRead.state
  const itemsFailed = itemsState === 'failed'
  const needsReady = needsRead === null || needsRead.ready
  const needsFailed = needsRead?.state === 'failed'
  const state: BotHostReadState =
    itemsFailed || chatFailed || needsFailed
      ? 'failed'
      : !chatReady || !needsReady
        ? 'loading'
        : itemsState
  const { retry: itemsRetry } = shownRead
  const needsRetry = needsRead?.retry
  const retry = useCallback(() => {
    void (itemsFailed && itemsRetry())
    void (chatFailed && chatRetry())
    void (needsFailed && needsRetry?.())
  }, [itemsFailed, itemsRetry, chatFailed, chatRetry, needsFailed, needsRetry])
  const nextAt = botNextRun(botAutomationCardRows(bot, activity, now))?.nextAt ?? null
  const computed = useMemo(() => {
    const byDispatch = botItemsByDispatch(readItems ?? [])
    const workers = botWorkerChatMap(chats)
    const chatById = new Map(chats.map((c) => [c.chatId, c]))
    const lookup = {
      homeChatId: bot.chatSessionId ?? null,
      itemOf: (id: string) => byDispatch.get(id) ?? null,
      workerChatOf: (k: string) => workers.get(k)?.chatId ?? null
    }
    const matches = (c: string | null) => chatIds === null || (c !== null && chatIds.includes(c))
    const needChats = new Map<string, ResolvedNeedChat>()
    const needs: BotNeedView[] = []
    for (const n of botNow.needs) {
      const chatId = botNeedChat(n, lookup)
      const key = `${memberKey}:${n.key}`
      needs.push({ ...n, key })
      needChats.set(key, { chatId, chat: chatId ? (chatById.get(chatId) ?? null) : null })
    }
    const stoppedForSignIn =
      chatIds || botNow.stoppedForSignIn.length === 0
        ? NO_STOPPED
        : botNow.stoppedForSignIn.map((r) => ({
            ...r,
            key: `${memberKey}:${r.key}`,
            hostId: bot.hostId
          }))
    const own = botScopedOwnWork({
      ownNeeds: botNow.ownNeeds,
      activity,
      others,
      hostId: bot.hostId,
      lookup,
      matches
    })
    return {
      needs: needs.length === 0 ? NO_NEEDS : needs,
      needChats: needChats.size === 0 ? NO_NEED_CHATS : needChats,
      stoppedForSignIn,
      needsYou: botNeedsYou,
      working: chatIds === null ? botNow.working : own.working,
      countedNeeds: own.countedNeeds,
      countedWorking: own.countedWorking
    }
  }, [bot, memberKey, chatIds, readItems, botNow, botNeedsYou, activity, others, chats])
  const { needs, needChats, stoppedForSignIn } = computed
  const { needsYou, working, countedNeeds, countedWorking } = computed
  const counts = useMemo(
    () => ({ needsYou, working, countedNeeds, countedWorking }),
    [needsYou, working, countedNeeds, countedWorking]
  )
  return useMemo(
    () => ({
      needs,
      needChats,
      stoppedForSignIn,
      ...counts,
      nextAt,
      chatReady,
      needsReady,
      state,
      retry
    }),
    [needs, needChats, stoppedForSignIn, counts, nextAt, chatReady, needsReady, state, retry]
  )
}

export type GroupItemOwner = {
  uid: string
  botId: string
  hostId?: string
  listed?: boolean
  replaced?: string
}

// A list refresh and the detail's not_found can arrive in either order. Share their UID lookup.
export function useGroupItemOwnerCheck(
  uid: string | null,
  bot: Bot | null,
  missing: boolean,
  onMoved: (owner: GroupItemOwner) => void,
  /** Stable; decides a moved item's result, 'present' without it. */
  settleMoved?: (owner: BotRef) => Promise<OwnerCheckResult>
): (() => Promise<OwnerCheckResult>) | null {
  const hostId = bot?.hostId
  const botId = bot?.id
  const pending = useRef<Promise<OwnerCheckResult> | null>(null)
  useLayoutEffect(
    () => () => {
      pending.current = null
    },
    [uid, hostId, botId]
  )
  const check = useCallback((): Promise<OwnerCheckResult> => {
    if (!uid || !hostId || !botId) {
      return Promise.resolve('failed')
    }
    if (pending.current) {
      return pending.current
    }
    const request = callBotRpc<'bots.items.owner.show', { item: object }>(
      { hostId },
      'bots.items.owner.show',
      {
        item: uid,
        newest: true
      }
    )
      .then(({ item }): OwnerCheckResult | Promise<OwnerCheckResult> => {
        if (pending.current === request && item.owner.botId !== botId) {
          onMoved({
            uid,
            hostId,
            botId: item.owner.botId,
            replaced: botRefKey({ hostId, id: botId })
          })
          return settleMoved?.({ hostId, id: item.owner.botId }) ?? 'present'
        }
        return 'present'
      })
      .catch(botItemOwnerCheckError)
      .finally(() => {
        if (pending.current === request) {
          pending.current = null
        }
      })
    pending.current = request
    return request
  }, [botId, hostId, uid, onMoved, settleMoved])
  useEffect(() => {
    if (missing) {
      void check()
    }
  }, [missing, check])
  return uid && hostId ? check : null
}

export function useGroupPagedClosedItems<T extends GroupClosedMemberRead>(
  shownReads: readonly T[],
  memberScopes: ReadonlyMap<string, string>,
  filter: Pick<BotItemFilter, 'botIds' | 'needsYou'> & { view: BotGroupItemsScope },
  botByUid: ReadonlyMap<string, Bot>,
  memberClosed: (read: T) => { closed: BotItem[]; more: boolean; endAt: number | null }
): GroupClosedPaging & {
  botOfUid: (uid: string) => Bot | null
} {
  // Whose each paged item is, before its member's read reports it: pruned once incorporated into botByUid.
  const pagedOwners = useRef(new Map<string, Bot>())
  const filterKey = JSON.stringify([filter.view, filter.botIds?.toSorted(), filter.needsYou])
  const generation = useMemo(() => ({ filterKey }), [filterKey])
  const visible = useRef<{
    generation: typeof generation
    memberScopes: typeof memberScopes
    reports: GroupClosedReports<T>
  } | null>(null)
  const activeLoadsRef = useRef(new Set<() => void>())
  const paging = useGroupClosedPageLoad(
    shownReads,
    memberClosed,
    generation,
    visible,
    activeLoadsRef,
    pagedOwners
  )
  useLayoutEffect(() => {
    const previous = visible.current
    const reports = groupClosedReports(
      memberScopes,
      shownReads,
      filter.botIds,
      previous?.generation === generation ? previous.reports : undefined
    )
    visible.current = { generation, memberScopes, reports }
    for (const [uid, owner] of pagedOwners.current) {
      const key = botRefKey(owner)
      if (
        botByUid.has(uid) ||
        previous?.generation !== generation ||
        !memberScopes.has(key) ||
        memberScopes.get(key) !== previous.memberScopes.get(key)
      ) {
        pagedOwners.current.delete(uid)
      }
    }
    for (const reconcile of Array.from(activeLoadsRef.current)) {
      reconcile()
    }
  }, [botByUid, memberScopes, generation, shownReads, filter.botIds])
  useLayoutEffect(() => {
    const owners = pagedOwners.current
    const activeLoads = activeLoadsRef.current
    return () => {
      visible.current = null
      owners.clear()
      for (const reconcile of Array.from(activeLoads)) {
        reconcile()
      }
      activeLoads.clear()
    }
  }, [])
  return {
    ...paging,
    botOfUid: (uid) => {
      const listed = botByUid.get(uid)
      const paged = pagedOwners.current.get(uid)
      const current = visible.current
      if (listed || !paged || current?.generation !== generation) {
        return listed ?? null
      }
      const key = botRefKey(paged)
      return memberScopes.has(key) && current.memberScopes.get(key) === memberScopes.get(key)
        ? paged
        : null
    }
  }
}
