import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useAppStoreKey } from '@/store/use-app-store-keys'
import { keptChatPlace, roomLeftOffKey, type ChatLeftOff } from '@/attention/chat-left-off'
import { nativeChatMarksNewMessages } from '#shared/native-chat/settings/native-chat-appearance-settings'
import type { BotGroupRoomRow } from '#shared/bots/groups/bot-group-room-order'
import {
  leftOffBlock,
  leftOffBlocksIn,
  leftOffLineOffset,
  leftOffLinePlace,
  placeInView
} from '../../native-chat/viewport/new-rows/left-off-line-element'
import {
  useChatLeftOffMark,
  useChatLeftOffReader
} from '../../native-chat/viewport/new-rows/use-chat-left-off'
import type { PlaceInView } from '../../native-chat/viewport/new-rows/chat-place-keeper'
import type { useBotTranscriptFollow } from '../chats/use-bot-transcript-follow'
import type { BotGroupSession } from './BotGroupSessionReader'
import {
  botGroupNews,
  botGroupReaches,
  botGroupSeen,
  botGroupThings,
  readBotGroupSeen,
  type BotGroupCut,
  type BotGroupDrawn,
  type BotGroupSeen
} from './bot-group-news'

/** The line in a room: what it stands over, and since when. */
export type BotGroupLeftOffLine = {
  key: string
  row: number
  cut?: BotGroupCut
  at: number
  /** All that came was read: the line is only a memory. */
  done: boolean
}

const turnIn = (scroller: HTMLElement | null, operationId: string): Element | null =>
  scroller?.querySelector(`[data-group-turn="${CSS.escape(operationId)}"]`) ?? null

/** How much of a member's growing answer is drawn. */
function drawnIn(scroller: HTMLElement, turn: Element): BotGroupDrawn {
  const answers = turn.querySelectorAll<HTMLElement>('[data-native-chat-find-entry]')
  const messageId = [...answers].at(-1)?.dataset.nativeChatFindEntry
  return {
    cut: messageId ? { messageId, blocks: leftOffBlocksIn(scroller, messageId) } : null,
    height: turn.getBoundingClientRect().height
  }
}

/** The place this room is marked at, and what came since. */
export function useBotGroupLeftOff({
  roomId,
  messages,
  sessions,
  hasEarlier,
  isVisible,
  isOut,
  stopLoading
}: {
  roomId: string
  messages: readonly BotGroupRoomRow[]
  sessions: ReadonlyMap<string, BotGroupSession>
  hasEarlier: boolean
  isVisible: boolean
  /** Its server is out of reach. */
  isOut: boolean
  /** Ends a search through older pages: the reader scrolls. */
  stopLoading: () => void
}) {
  const scrollRef = useRef<HTMLDivElement>(null)
  const noteScroll = useRef(stopLoading)
  const enabled = useAppStoreKey('settings', (settings) => nativeChatMarksNewMessages(settings))
  const chat = enabled ? roomLeftOffKey(roomId) : null
  const state = useChatLeftOffMark(chat, isVisible && !isOut)
  const stored = state.entry?.mark.seen
  const seen = useMemo(() => readBotGroupSeen(stored), [stored])
  const things = useMemo(
    () => botGroupThings(messages, (sessionId) => sessions.get(sessionId)?.groupTurnItems),
    [messages, sessions]
  )
  const reaches = botGroupReaches(things, seen, hasEarlier)
  const news = useMemo(
    () => botGroupNews(things, seen, messages.length),
    [messages.length, seen, things]
  )
  const { holds } = state
  const hasLine = reaches && news !== null
  return {
    state,
    chat,
    isVisible,
    hasEarlier,
    things,
    rowCount: messages.length,
    news,
    hasLine,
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
      ),
      releaseLine: state.unhold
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

/** Keeps the person's place in the room; called after its scroller. */
export function useBotGroupLeftOffReader(
  {
    state,
    chat,
    isVisible,
    hasEarlier,
    things,
    rowCount,
    news,
    hasLine,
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
      'showJump' | 'goToLine' | 'leaveEnd' | 'jumpToLatest' | 'contentRef'
    >
    /** Null without older pages. */
    loadEarlier: (() => Promise<boolean> | undefined) | null
  }
) {
  const [shownRows, setShownRows] = useState<ShownRows | null>(null)
  const [isPlaced, setPlaced] = useState(false)
  const placeRef = useRef<(() => Place) | null>(null)
  const { entry, waits } = state
  const firstNew = (seen: BotGroupSeen): PlaceInView | null => {
    const found = botGroupNews(things, seen, rowCount)
    if (!found) {
      return null
    }
    if (!botGroupReaches(things, seen, hasEarlier)) {
      return 'above'
    }
    const scroller = scrollRef.current
    const block = found.cut && leftOffBlock(scroller, found.cut.messageId, found.cut.blocks)
    return (
      (block
        ? placeInView(scroller, block)
        : (placeInView(scroller, turnIn(scroller, found.key), found.height) ??
          placeInView(
            scroller,
            scroller?.querySelector(`[data-bot-group-window] > [data-index="${found.row}"]`)
          ))) ??
      // Not drawn: far over the view, or far under it.
      (found.row < (shownRows?.first ?? 0) ? 'above' : 'below')
    )
  }
  /** `seen`, and what stands in the rows before `row`. */
  const seenUpTo = (seen: BotGroupSeen, row = 0): BotGroupSeen => {
    const found = botGroupNews(things, seen, rowCount)
    const from = found ? things.findIndex(({ key }) => key === found.key) : things.length
    const last = things.findLastIndex((thing) => thing.row < row)
    return last >= from ? botGroupSeen(things, undefined, last + 1) : seen
  }
  const reader = useChatLeftOffReader<BotGroupSeen>(state, {
    chat,
    isVisible,
    scrollRef,
    contentRef: follow.contentRef,
    ready: isCurrent && (isEmpty || isPlaced),
    atEnd: !follow.showJump,
    readSeen: readBotGroupSeen,
    seenAll: () => {
      const drawn = new Map<string, BotGroupDrawn>()
      for (const { key, running } of things) {
        const turn = running ? turnIn(scrollRef.current, key) : null
        if (turn && scrollRef.current) {
          drawn.set(key, drawnIn(scrollRef.current, turn))
        }
      }
      return () => botGroupSeen(things, drawn)
    },
    seenOn: (seen) => seenUpTo(seen, shownRows?.last),
    seenAbove: (seen) => seenUpTo(seen, shownRows?.first),
    firstNew,
    line: () => leftOffLinePlace(scrollRef.current),
    place: () => placeRef.current?.(),
    reaches: hasLine,
    loadEarlier: loadEarlier
      ? async () => {
          follow.leaveEnd()
          return (await loadEarlier()) === true
        }
      : null,
    goToLine: follow.goToLine,
    letGo: follow.leaveEnd
  })
  const { noteReaderScroll } = reader
  useEffect(() => {
    onScrolled(() => {
      stopLoading()
      noteReaderScroll()
    })
  }, [noteReaderScroll, onScrolled, stopLoading])
  const at = entry?.mark.at ?? 0
  const line = useMemo(
    () =>
      news && hasLine ? { key: news.key, row: news.row, cut: news.cut, at, done: !waits } : null,
    [news, hasLine, at, waits]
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
    keptPlace: () => (chat === null ? undefined : keptChatPlace(chat)?.place),
    onPlaced: () => setPlaced(true)
  }
  return {
    list,
    jump: {
      showJump: follow.showJump,
      newBelow:
        waits && news ? (news.left[Math.min(shownRows?.first ?? 0, news.left.length - 1)] ?? 0) : 0,
      onJump: () => {
        noteReaderScroll()
        follow.jumpToLatest()
      }
    },
    pin: {
      at,
      shown: reader.pinShown,
      going: reader.going,
      came: { count: news?.left[0] ?? 0, more: !hasLine },
      onGo: reader.goToMark,
      onClose: reader.closeMark
    }
  }
}
