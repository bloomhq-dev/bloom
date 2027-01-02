import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useAppStoreKey } from '@/store/use-app-store-keys'
import { keptChatPlace, roomLeftOffKey, type ChatLeftOff } from '@/attention/chat-left-off'
import { nativeChatMarksNewMessages } from '#shared/native-chat/settings/native-chat-appearance-settings'
import type { BotGroupRoomRow } from '#shared/bots/groups/bot-group-room-order'
import {
  boxInView,
  leftOffBlocksBefore,
  leftOffLineOffset
} from '../../native-chat/viewport/new-rows/left-off-line-element'
import { LINE_PX } from '../../native-chat/viewport/new-rows/chat-seen'
import {
  useChatLeftOffMark,
  useChatLeftOffReader
} from '../../native-chat/viewport/new-rows/use-chat-left-off'
import type { ChatThing } from '../../native-chat/viewport/new-rows/chat-place-keeper'
import type { useBotTranscriptFollow } from '../chats/use-bot-transcript-follow'
import type { BotGroupSession } from './BotGroupSessionReader'
import {
  botGroupBase,
  botGroupIsFresh,
  botGroupLine,
  botGroupReaches,
  botGroupThings,
  readBotGroupSeen,
  type BotGroupBase,
  type BotGroupCut,
  type BotGroupLineAt
} from './bot-group-news'

/** The line in a room: what it stands over, and since when; 0 over what was never seen. */
export type BotGroupLeftOffLine = {
  key: string
  row: number
  cut?: BotGroupCut
  at: number
  /** Nothing is unseen: the line is only a memory. */
  done: boolean
}

const turnIn = (scroller: HTMLElement | null, operationId: string): Element | null =>
  scroller?.querySelector(`[data-group-turn="${CSS.escape(operationId)}"]`) ?? null

/** A post or a question is drawn in its row, an answer in a part of it. */
const elementOf = (scroller: HTMLElement | null, { key, row }: ChatThing): Element | null =>
  turnIn(scroller, key) ??
  scroller?.querySelector(`[data-bot-group-window] > [data-index="${row}"]`) ??
  null

function lineAt(scroller: HTMLElement | null, thing: ChatThing, from: number): BotGroupLineAt {
  const turn = from < LINE_PX ? null : turnIn(scroller, thing.key)
  if (turn) {
    // The answer they were in, or the one that ends right over their place.
    const edge = turn.getBoundingClientRect().top + from + LINE_PX / 2
    for (const answer of [
      ...turn.querySelectorAll<HTMLElement>('[data-native-chat-find-entry]')
    ].toReversed()) {
      const messageId = answer.dataset.nativeChatFindEntry
      if (!messageId || answer.getBoundingClientRect().top > edge) {
        continue
      }
      const blocks =
        answer.getBoundingClientRect().bottom > edge
          ? leftOffBlocksBefore(scroller, messageId, turn, from)
          : answer.childElementCount - 1
      if (blocks > 0) {
        return { key: thing.key, cut: { messageId, blocks } }
      }
    }
  }
  return { key: thing.key }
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
  const things = useMemo(
    () => botGroupThings(messages, (sessionId) => sessions.get(sessionId)?.groupTurnItems),
    [messages, sessions]
  )
  const found = useMemo(() => botGroupLine(things, stored), [stored, things])
  const { holds } = state
  const hasLine = found !== null
  return {
    state,
    chat,
    isVisible,
    hasEarlier,
    things,
    found,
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
    found,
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
  const reader = useChatLeftOffReader<BotGroupBase>(state, {
    chat,
    isVisible,
    scrollRef,
    contentRef: follow.contentRef,
    ready: isCurrent && (isEmpty || isPlaced),
    atEnd: !follow.showJump,
    readSeen: readBotGroupSeen,
    things: () => things,
    base: () => botGroupBase(things),
    isFresh: (base) => botGroupIsFresh(things, base),
    reaches: (base) => botGroupReaches(things, base, hasEarlier),
    isLoaded: (order) => !hasEarlier || things.some((thing) => thing.order <= order),
    rows: shownRows ?? { first: 0, last: 0 },
    box: (thing) => boxInView(scrollRef.current, elementOf(scrollRef.current, thing)),
    lineAt: (thing, from) => lineAt(scrollRef.current, thing, from),
    count: (unseen) => unseen.length,
    place: () => placeRef.current?.(),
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
  const line = useMemo(() => (found ? { ...found, at, done: !waits } : null), [found, at, waits])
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
      newBelow: reader.below,
      onJump: () => {
        noteReaderScroll()
        follow.jumpToLatest()
      }
    },
    pin: {
      pin: reader.pin,
      going: reader.going,
      onGo: reader.goToMark,
      onClose: reader.closeMark
    }
  }
}
