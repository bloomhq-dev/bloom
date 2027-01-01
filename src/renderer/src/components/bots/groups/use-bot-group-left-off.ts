import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { useAppStoreKey } from '@/store/use-app-store-keys'
import { roomLeftOffKey, type ChatLeftOff } from '@/attention/chat-left-off'
import { nativeChatMarksNewMessages } from '#shared/native-chat/settings/native-chat-appearance-settings'
import type { BotGroupRoomRow } from '#shared/bots/groups/bot-group-room-order'
import {
  leftOffBlocksIn,
  leftOffLineOffset
} from '../../native-chat/viewport/new-rows/left-off-line-element'
import {
  useChatLeftOffMark,
  useChatLeftOffReader
} from '../../native-chat/viewport/new-rows/use-chat-left-off'
import type { useBotTranscriptFollow } from '../chats/use-bot-transcript-follow'
import type { BotGroupSession } from './BotGroupSessionReader'
import {
  botGroupNews,
  botGroupReaches,
  botGroupSeen,
  botGroupThings,
  readBotGroupSeen,
  type BotGroupCut,
  type BotGroupNews,
  type BotGroupSeen
} from './bot-group-news'

/** The line in a room: what it stands over, and since when. */
export type BotGroupLeftOffLine = {
  key: string
  row: number
  cut?: BotGroupCut
  at: number
  leaving: boolean
}

/** How much of a member's growing answer stands complete. */
function cutIn(scroller: HTMLElement | null, operationId: string): BotGroupCut | null {
  const turn = scroller?.querySelector(`[data-group-turn="${CSS.escape(operationId)}"]`)
  const answers = turn?.querySelectorAll<HTMLElement>('[data-native-chat-find-entry]') ?? []
  const last = [...answers].at(-1)
  const messageId = last?.dataset.nativeChatFindEntry
  return messageId && scroller ? { messageId, blocks: leftOffBlocksIn(scroller, messageId) } : null
}

/** Where the reader left this room, and what came since. */
export function useBotGroupLeftOff({
  roomId,
  messages,
  sessions,
  hasEarlier,
  isVisible,
  stopLoading
}: {
  roomId: string
  messages: readonly BotGroupRoomRow[]
  sessions: ReadonlyMap<string, BotGroupSession>
  hasEarlier: boolean
  isVisible: boolean
  /** Ends a search through older pages: the reader scrolls. */
  stopLoading: () => void
}) {
  const scrollRef = useRef<HTMLDivElement>(null)
  const noteScroll = useRef(stopLoading)
  const enabled = useAppStoreKey('settings', (settings) => nativeChatMarksNewMessages(settings))
  const chat = enabled ? roomLeftOffKey(roomId) : null
  const state = useChatLeftOffMark(chat, isVisible)
  const stored = state.mark?.seen
  const seen = useMemo(() => readBotGroupSeen(stored), [stored])
  const things = useMemo(
    () => botGroupThings(messages, (sessionId) => sessions.get(sessionId)?.groupTurnItems),
    [messages, sessions]
  )
  const reaches = botGroupReaches(things, seen, hasEarlier)
  const news = useMemo(
    () => (reaches ? botGroupNews(things, seen, messages.length) : null),
    [messages.length, reaches, seen, things]
  )
  const { holds } = state
  const hasLine = news !== null
  return {
    state,
    chat,
    things,
    news,
    reaches,
    /** Hears each scroll of the reader. */
    onScrolled: useCallback((listener: () => void) => {
      noteScroll.current = listener
    }, []),
    stopLoading,
    /** For the scroller. */
    scroll: {
      scrollRef,
      onReaderScroll: useCallback(() => noteScroll.current(), []),
      holdLine: useCallback(
        () => (hasLine && holds() ? leftOffLineOffset(scrollRef.current) : null),
        [hasLine, holds]
      )
    }
  }
}

type ShownRows = { first: number; last: number }
type Place = ChatLeftOff['place']

/** What the message list draws and tells of the reader's place. */
export type BotGroupListPlace = {
  line: BotGroupLeftOffLine | null
  onShownRows: (first: number | undefined, last: number | undefined) => void
  /** Where they were when Bloom last closed, for the first look after a start. */
  keptPlace: () => Place
  placeRef: React.RefObject<(() => Place) | null>
  /** A kept place was gone back to, or there was none. */
  onPlaced: () => void
}

/** Keeps the reader's place in the room; called after its scroller. */
export function useBotGroupLeftOffReader(
  {
    state,
    chat,
    things,
    news,
    reaches,
    onScrolled,
    stopLoading,
    scroll: { scrollRef }
  }: ReturnType<typeof useBotGroupLeftOff>,
  {
    isCurrent,
    isEmpty,
    follow,
    loadEarlier
  }: {
    /** The room was read since its server answers. */
    isCurrent: boolean
    isEmpty: boolean
    follow: Pick<
      ReturnType<typeof useBotTranscriptFollow>,
      'showJump' | 'standAtLine' | 'leaveEnd' | 'repinIfFollowing' | 'jumpToLatest'
    >
    /** Null without older pages. */
    loadEarlier: (() => Promise<boolean> | undefined) | null
  }
) {
  const [shownRows, setShownRows] = useState<ShownRows | null>(null)
  const [isPlaced, setPlaced] = useState(false)
  const placeRef = useRef<(() => Place) | null>(null)
  const { mark, unseen, here } = state
  const atEnd = !follow.showJump
  const seenAll = (): BotGroupSeen => botGroupSeen(things, (key) => cutIn(scrollRef.current, key))
  // The last thing that was wholly in view while the end was not; by key, because older pages move the rows.
  const soFar = useRef<string | null>(null)
  const lastRow = shownRows ? shownRows.last - 1 : -1
  const firstNew = news?.key
  useLayoutEffect(() => {
    if (!here || atEnd) {
      soFar.current = null
      return
    }
    const indexOf = (key: string | null | undefined): number =>
      things.findIndex((thing) => thing.key === key)
    const before =
      soFar.current !== null
        ? indexOf(soFar.current)
        : unseen
          ? indexOf(firstNew) - 1
          : things.length - 1
    const inView = things.findLastIndex(({ row }) => row <= lastRow)
    soFar.current = things[Math.max(before, inView, 0)]?.key ?? null
  }, [atEnd, firstNew, here, lastRow, unseen, things])
  const reader = useChatLeftOffReader<BotGroupSeen>(state, {
    chat,
    hasNews: news !== null,
    ready: isCurrent && (isEmpty || isPlaced),
    reaches,
    loadEarlier: loadEarlier
      ? async () => {
          follow.leaveEnd()
          return (await loadEarlier()) === true
        }
      : null,
    atEnd,
    seenAll,
    seenSoFar: () =>
      soFar.current === null
        ? seenAll()
        : botGroupSeen(things, undefined, things.findIndex(({ key }) => key === soFar.current) + 1),
    place: () => placeRef.current?.(),
    stand: follow.standAtLine,
    letGo: follow.leaveEnd,
    follow: follow.repinIfFollowing
  })
  const { noteReaderScroll, dismiss } = reader
  useEffect(() => {
    onScrolled(() => {
      stopLoading()
      noteReaderScroll()
    })
  }, [noteReaderScroll, onScrolled, stopLoading])
  const at = mark?.at ?? 0
  const line = useMemo(
    () => news && { key: news.key, row: news.row, cut: news.cut, at, leaving: reader.leaving },
    [news, at, reader.leaving]
  )
  const list: BotGroupListPlace = {
    line,
    placeRef,
    onShownRows: useCallback(
      // Only another first or last row draws again.
      (first, last) =>
        setShownRows((before) =>
          first === undefined || last === undefined
            ? null
            : before?.first === first && before.last === last
              ? before
              : { first, last }
        ),
      []
    ),
    keptPlace: () => mark?.place,
    onPlaced: () => setPlaced(true)
  }
  return {
    dismiss,
    list,
    jump: {
      showJump: follow.showJump,
      newBelow: unseen ? leftFrom(news, shownRows?.first ?? 0) : 0,
      onJump: () => {
        noteReaderScroll()
        follow.jumpToLatest()
      }
    },
    overlay: { at: line?.at ?? null, here, came: news?.left[0] ?? 0, scrollRef }
  }
}

const leftFrom = (news: BotGroupNews | null, row: number): number =>
  news?.left[Math.min(row, news.left.length - 1)] ?? 0
