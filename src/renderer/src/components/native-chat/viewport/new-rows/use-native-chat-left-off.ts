import { useCallback, useMemo, useState } from 'react'
import { useAppStoreKey } from '@/store/use-app-store-keys'
import { keptChatPlace } from '@/attention/chat-left-off'
import { nativeChatMarksNewMessages } from '#shared/native-chat/settings/native-chat-appearance-settings'
import type { AgentJournalRenderItem } from '#shared/agent-session/journal/agent-session-journal-types'
import type { NativeChatOlderPageResult } from '@/runtime/native-chat/session-read/native-chat-pagination'
import type { NativeChatLiveSession } from '../../session/terminal/read/native-chat-live-session-contract'
import { nativeChatSlotIndexOf } from '../../conversation/slots/native-chat-transcript-slot-selection'
import type { NativeChatTranscriptSlot } from '../../conversation/slots/native-chat-transcript-slots'
import type { NativeChatReadingPosition } from '../navigation/use-native-chat-reading-position'
import type { PlaceInView } from './chat-place-keeper'
import {
  leftOffBlock,
  leftOffBlocksIn,
  leftOffLineOffset,
  leftOffLinePlace,
  placeInView
} from './left-off-line-element'
import {
  nativeChatNews,
  nativeChatSeenAll,
  nativeChatSeenTo,
  nativeChatWritingRow,
  readNativeChatSeen,
  type NativeChatNews,
  type NativeChatNewRowsMarkerPlacement,
  type NativeChatSeen
} from './native-chat-news'
import { useChatLeftOffMark, useChatLeftOffReader, type ChatLeftOffMark } from './use-chat-left-off'

export type NativeChatNewRowsMarkerState = NativeChatNewRowsMarkerPlacement & {
  /** When they were there last. */
  at: number
  /** All that came was read: the line is only a memory. */
  done?: boolean
}

type NativeChatLeftOff = {
  state: ChatLeftOffMark
  chat: string | null
  journal: string
  /** All rows in drawn order, the waiting ones last, and how many of them wait. */
  rows: readonly NativeChatTranscriptSlot[]
  waiting: number
  news: NativeChatNews | null
  /** The slot drawing the line, or -1. */
  index: number
  holdLine: () => number | null
  reachesTo: (seen: NativeChatSeen) => boolean
  isLive: boolean
  isVisible: boolean
  scrollRef: React.RefObject<HTMLDivElement | null>
  /** For the navigation, which goes back to a kept place. */
  navigation: {
    keptPlace: () => NativeChatReadingPosition | undefined
    onPlaceSettled: () => void
  }
}

/** The place this chat is marked at, and what came since. */
export function useNativeChatLeftOff({
  session,
  journalItems,
  slots,
  waitingSlots,
  isMain,
  isVisible,
  scrollRef
}: {
  session: Pick<
    NativeChatLiveSession,
    'sessionId' | 'journalEpoch' | 'returnToLive' | 'hasMore' | 'hostReachable'
  >
  journalItems: readonly AgentJournalRenderItem[] | undefined
  slots: readonly NativeChatTranscriptSlot[]
  /** Rows held behind the running turn: seen and missed like any other, drawn outside `slots`. */
  waitingSlots: readonly NativeChatTranscriptSlot[]
  /** The conversation itself, not a subagent's sheet over it. */
  isMain: boolean
  isVisible: boolean
  scrollRef: React.RefObject<HTMLDivElement | null>
}): NativeChatLeftOff {
  const enabled = useAppStoreKey('settings', (settings) => nativeChatMarksNewMessages(settings))
  const journal = session.journalEpoch ?? ''
  // Only a host's journal gives rows a place that holds after a restart and on another computer.
  const chat = enabled && isMain && journal && journalItems ? session.sessionId : null
  // In an older window the newest rows are out of sight like behind another tab.
  const isLive = session.returnToLive === undefined
  const state = useChatLeftOffMark(chat, isVisible && isLive && session.hostReachable !== false)
  const { holds } = state
  const stored = state.entry?.mark.seen
  const seen = useMemo(() => readNativeChatSeen(stored, journal), [stored, journal])
  const rows = useMemo(
    () => (waitingSlots.length ? [...slots, ...waitingSlots] : slots),
    [slots, waitingSlots]
  )
  const oldest = journalItems?.[0]?.sequence
  const { hasMore } = session
  const reachesTo = ({ position }: NativeChatSeen): boolean =>
    !hasMore || (oldest !== undefined && oldest <= position.sequence)
  const news = isLive ? nativeChatNews(rows, seen) : null
  // Until the rows go back that far, the first loaded one only looks like the first new one.
  const hasLine = news !== null && seen !== null && reachesTo(seen)
  const [, settled] = useState(0)
  return {
    navigation: {
      keptPlace: () => (chat === null ? undefined : keptChatPlace(chat)?.place),
      // Draws once more then: only now is it known how far down they were.
      onPlaceSettled: useCallback(() => settled((count) => count + 1), [])
    },
    state,
    chat,
    journal,
    rows,
    waiting: waitingSlots.length,
    news,
    index: hasLine ? nativeChatSlotIndexOf(slots, news.marker.key) : -1,
    holdLine: useCallback(
      () => (hasLine && holds() ? leftOffLineOffset(scrollRef.current) : null),
      [hasLine, holds, scrollRef]
    ),
    reachesTo,
    isLive,
    isVisible,
    scrollRef
  }
}

/** Keeps the person's place as they come and go; called after the scroller and the navigation it uses. */
export function useNativeChatLeftOffReader(
  {
    state,
    chat,
    journal,
    rows,
    waiting,
    news,
    index,
    reachesTo,
    isLive,
    isVisible,
    scrollRef
  }: NativeChatLeftOff,
  {
    session,
    firstShown,
    lastShown,
    showJump,
    goToLine,
    letGo,
    contentRef,
    isRestoring,
    readPlace,
    loadEarlier,
    holdHistory
  }: {
    session: Pick<NativeChatLiveSession, 'readPhase' | 'readCurrent' | 'hasMore'>
    /** The rows in view now, by index. */
    firstShown: number | undefined
    lastShown: number | undefined
    /** There is more below than the reader sees. */
    showJump: boolean
    goToLine: () => void
    letGo: () => void
    contentRef: React.RefObject<HTMLElement | null>
    isRestoring: () => boolean
    readPlace: () => NativeChatReadingPosition | null
    loadEarlier: () => Promise<NativeChatOlderPageResult>
    holdHistory: () => void
  }
): {
  marker: NativeChatNewRowsMarkerState | undefined
  /** New messages and cards from the view's top on. */
  newBelow: number
  /** All that came; `more` when it began before the loaded rows. */
  came: { count: number; more: boolean }
  pinShown: boolean
  going: boolean
  goToMark: () => void
  closeMark: () => void
  noteReaderScroll: () => void
} {
  const { entry, waits } = state
  const inText = rows.length - waiting
  const rowElement = (at: number): Element | null =>
    scrollRef.current?.querySelector(
      at < inText
        ? `[data-native-chat-window] > [data-index="${at}"]`
        : `[data-native-chat-waiting-index="${at - inText}"]`
    ) ?? null
  const firstNew = (seen: NativeChatSeen): PlaceInView | null => {
    const found = nativeChatNews(rows, seen)
    if (!found) {
      return null
    }
    if (!reachesTo(seen)) {
      return 'above'
    }
    const { first, cut } = found
    const block = cut && leftOffBlock(contentRef.current, cut.messageId, cut.blocks)
    return (
      (block
        ? placeInView(scrollRef.current, block)
        : placeInView(scrollRef.current, rowElement(first.index), first.height)) ??
      // Not drawn: far over the view, or far under it.
      (first.index < (firstShown ?? 0) ? 'above' : 'below')
    )
  }
  const lastWhole = lastShown === undefined ? undefined : rows[lastShown - 1]
  const reader = useChatLeftOffReader<NativeChatSeen>(state, {
    chat,
    isVisible,
    scrollRef,
    contentRef,
    ready:
      isLive && session.readCurrent === true && session.readPhase === 'ready' && !isRestoring(),
    atEnd: !showJump,
    readSeen: (stored) => readNativeChatSeen(stored, journal),
    seenAll: () => {
      // The page tells this now only; the rest is worked out when it is asked for.
      const at = nativeChatWritingRow(rows)
      const row = rows[at]
      const drawn = {
        height: rowElement(at)?.getBoundingClientRect().height,
        blocks: row?.kind === 'message' ? leftOffBlocksIn(contentRef.current, row.message.id) : 0
      }
      return () => nativeChatSeenAll(rows, journal, drawn)
    },
    seenOn: (seen) => nativeChatSeenTo(seen, lastWhole),
    seenAbove: (seen) => nativeChatSeenTo(seen, firstShown ? rows[firstShown - 1] : undefined),
    firstNew,
    line: () => leftOffLinePlace(scrollRef.current),
    place: readPlace,
    reaches: index !== -1,
    loadEarlier: session.hasMore
      ? async () => {
          holdHistory()
          const result = await loadEarlier()
          return result === 'applied' || result === 'superseded'
        }
      : null,
    goToLine: () => {
      // Rows trimmed from a chat that follows would take the line with them.
      holdHistory()
      goToLine()
    },
    letGo
  })
  const placement = index === -1 ? undefined : news?.marker
  const at = entry?.mark.at ?? 0
  const marker = useMemo(
    () => placement && { ...placement, at, done: !waits },
    [placement, at, waits]
  )
  return {
    ...reader,
    marker,
    newBelow: waits ? (news?.left[Math.min(firstShown ?? 0, news.left.length - 1)] ?? 0) : 0,
    came: { count: news?.left[0] ?? 0, more: index === -1 }
  }
}
