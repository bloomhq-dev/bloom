import { useCallback, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { useAppStoreKey } from '@/store/use-app-store-keys'
import { nativeChatMarksNewMessages } from '#shared/native-chat/settings/native-chat-appearance-settings'
import type { AgentJournalRenderItem } from '#shared/agent-session/journal/agent-session-journal-types'
import type { NativeChatOlderPageResult } from '@/runtime/native-chat/session-read/native-chat-pagination'
import type { NativeChatLiveSession } from '../../session/terminal/read/native-chat-live-session-contract'
import { nativeChatSlotIndexOf } from '../../conversation/slots/native-chat-transcript-slot-selection'
import type { NativeChatTranscriptSlot } from '../../conversation/slots/native-chat-transcript-slots'
import type { NativeChatReadingPosition } from '../navigation/use-native-chat-reading-position'
import { leftOffBlocksIn, leftOffLineOffset } from './left-off-line-element'
import {
  nativeChatNews,
  nativeChatSeenAll,
  nativeChatSeenTo,
  readNativeChatSeen,
  type NativeChatNews,
  type NativeChatNewRowsMarkerPlacement,
  type NativeChatSeen
} from './native-chat-news'
import { useChatLeftOffMark, useChatLeftOffReader, type ChatLeftOffMark } from './use-chat-left-off'

export type NativeChatNewRowsMarkerState = NativeChatNewRowsMarkerPlacement & {
  /** When they left. */
  at: number
  /** On its way out. */
  leaving?: boolean
}

type NativeChatLeftOff = {
  state: ChatLeftOffMark
  chat: string | null
  journal: string
  seen: NativeChatSeen | null
  /** All rows in drawn order, the waiting ones last. */
  rows: readonly NativeChatTranscriptSlot[]
  news: NativeChatNews | null
  /** The slot drawing the line, or -1. */
  index: number
  holdLine: () => number | null
  reaches: boolean
  /** For the navigation, which goes back to a kept place. */
  navigation: {
    keptPlace: () => NativeChatReadingPosition | undefined
    onPlaceSettled: () => void
  }
}

/** Where the reader left this chat, and what came since. */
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
  // Out of reach, or in an older window, the newest rows are out of sight like behind another tab.
  const state = useChatLeftOffMark(
    chat,
    isVisible && session.returnToLive === undefined && session.hostReachable !== false
  )
  const { holds } = state
  const stored = state.mark?.seen
  const seen = useMemo(() => readNativeChatSeen(stored, journal), [stored, journal])
  const rows = useMemo(
    () => (waitingSlots.length ? [...slots, ...waitingSlots] : slots),
    [slots, waitingSlots]
  )
  const oldest = journalItems?.[0]?.sequence
  const reaches =
    seen === null || !session.hasMore || (oldest !== undefined && oldest <= seen.position.sequence)
  // Until the rows go back that far, the first loaded one only looks like the first new one.
  const news = reaches && session.returnToLive === undefined ? nativeChatNews(rows, seen) : null
  const hasLine = news !== null
  const [, settled] = useState(0)
  return {
    navigation: {
      keptPlace: () => state.mark?.place,
      // Draws once more then: only now is it known how far down they were.
      onPlaceSettled: useCallback(() => settled((count) => count + 1), [])
    },
    state,
    chat,
    journal,
    seen,
    rows,
    news,
    index: nativeChatSlotIndexOf(slots, news?.marker.key),
    holdLine: useCallback(
      () => (hasLine && holds() ? leftOffLineOffset(scrollRef.current) : null),
      [hasLine, holds, scrollRef]
    ),
    reaches
  }
}

/** Keeps the reader's place as they come and go; called after the scroller and the navigation it uses. */
export function useNativeChatLeftOffReader(
  { state, chat, journal, seen, rows, news, reaches }: NativeChatLeftOff,
  {
    session,
    firstShown,
    lastShown,
    showJump,
    standAtLine,
    letGo,
    follow,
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
    standAtLine: () => boolean
    letGo: () => void
    follow: () => void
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
  /** All that came. */
  came: number
  noteReaderScroll: () => void
  dismiss: () => void
} {
  const { mark, unseen, here } = state
  const atEnd = !showJump
  const seenAll = (): NativeChatSeen =>
    nativeChatSeenAll(rows, journal, (messageId) => leftOffBlocksIn(contentRef.current, messageId))
  // How far they came while the end was out of view; whole rows only, so what stands above the line was read.
  const soFar = useRef<(() => NativeChatSeen) | null>(null)
  const lastWhole = lastShown === undefined ? undefined : rows[lastShown - 1]
  useLayoutEffect(() => {
    if (!here) {
      soFar.current = null
      return
    }
    if (atEnd && !unseen) {
      // Worked out only when they scroll up: at the end it changes with every row.
      soFar.current = () => nativeChatSeenAll(rows, journal)
      return
    }
    const before = soFar.current?.() ?? seen ?? nativeChatSeenAll(rows, journal)
    const now = nativeChatSeenTo({ journal, position: before.position }, lastWhole)
    soFar.current = () => now
  }, [atEnd, here, journal, lastWhole, unseen, rows, seen])
  const reader = useChatLeftOffReader<NativeChatSeen>(state, {
    chat,
    hasNews: news !== null,
    ready: session.readCurrent === true && session.readPhase === 'ready' && !isRestoring(),
    reaches,
    loadEarlier: session.hasMore
      ? async () => {
          holdHistory()
          const result = await loadEarlier()
          return result === 'applied' || result === 'superseded'
        }
      : null,
    atEnd,
    seenAll,
    seenSoFar: () => soFar.current?.() ?? seenAll(),
    place: () => readPlace(),
    stand: () => {
      const stands = standAtLine()
      if (stands) {
        // Rows trimmed from a chat that follows would take the line with them.
        holdHistory()
      }
      return stands
    },
    letGo,
    follow
  })
  const placement = news?.marker
  const at = mark?.at ?? 0
  const marker = useMemo(
    () => placement && { ...placement, at, leaving: reader.leaving },
    [placement, at, reader.leaving]
  )
  return {
    marker,
    newBelow: !unseen ? 0 : (news?.left[Math.min(firstShown ?? 0, news.left.length - 1)] ?? 0),
    came: news?.left[0] ?? 0,
    noteReaderScroll: reader.noteReaderScroll,
    dismiss: reader.dismiss
  }
}
