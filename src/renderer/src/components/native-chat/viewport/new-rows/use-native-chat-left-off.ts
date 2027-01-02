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
import type { ChatPin, ChatThing } from './chat-place-keeper'
import { boxInView, leftOffBlocksBefore, leftOffLineOffset } from './left-off-line-element'
import { LINE_PX } from './chat-seen'
import {
  nativeChatBase,
  nativeChatCount,
  nativeChatIsFresh,
  nativeChatLine,
  nativeChatLineAt,
  nativeChatThings,
  readNativeChatSeen,
  type NativeChatBase,
  type NativeChatLine,
  type NativeChatNewRowsMarkerPlacement
} from './native-chat-news'
import { useChatLeftOffMark, useChatLeftOffReader, type ChatLeftOffMark } from './use-chat-left-off'

export type NativeChatNewRowsMarkerState = NativeChatNewRowsMarkerPlacement & {
  /** When they were there last; 0 over what was never seen. */
  at: number
  /** Nothing is unseen: the line is only a memory. */
  done?: boolean
}

type NativeChatLeftOff = {
  state: ChatLeftOffMark
  chat: string | null
  journal: string
  /** All rows in drawn order, the waiting ones last, and how many of them wait. */
  rows: readonly NativeChatTranscriptSlot[]
  waiting: number
  line: NativeChatLine | null
  /** The slot drawing the line, or -1. */
  index: number
  holdLine: () => number | null
  isLoaded: (sequence: number) => boolean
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
  const rows = useMemo(
    () => (waitingSlots.length ? [...slots, ...waitingSlots] : slots),
    [slots, waitingSlots]
  )
  const oldest = journalItems?.[0]?.sequence
  const { hasMore } = session
  const isLoaded = (sequence: number): boolean =>
    !hasMore || (oldest !== undefined && oldest <= sequence)
  const line = useMemo(
    () => (isLive ? nativeChatLine(rows, stored, journal) : null),
    [isLive, journal, rows, stored]
  )
  const index =
    line && isLoaded(line.before.sequence) ? nativeChatSlotIndexOf(slots, line.marker.key) : -1
  const hasLine = index !== -1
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
    line,
    index,
    holdLine: useCallback(
      () => (hasLine && holds() ? leftOffLineOffset(scrollRef.current) : null),
      [hasLine, holds, scrollRef]
    ),
    isLoaded,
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
    line,
    index,
    isLoaded,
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
  /** Messages and cards from the view's top on that were not seen. */
  below: number
  pin: ChatPin | null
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
  const slotOf = ({ row }: ChatThing) => rows[row]
  const reader = useChatLeftOffReader<NativeChatBase>(state, {
    chat,
    isVisible,
    scrollRef,
    contentRef,
    ready: isLive && session.readCurrent === true && session.readPhase === 'ready',
    isRestoring,
    atEnd: !showJump,
    readSeen: (kept) => readNativeChatSeen(kept, journal),
    things: () => nativeChatThings(rows),
    base: () => nativeChatBase(rows, journal),
    isFresh: (base) => nativeChatIsFresh(rows, base),
    reaches: ({ position }) => isLoaded(position.sequence),
    isLoaded,
    // The waiting rows stand under the others, all drawn.
    rows: { first: firstShown ?? 0, last: waiting ? rows.length : (lastShown ?? 0) },
    box: ({ row }) => boxInView(scrollRef.current, rowElement(row)),
    lineAt: (thing, from) => {
      const row = from < LINE_PX ? null : rowElement(thing.row)
      const slot = slotOf(thing)
      const blocks =
        row && slot?.kind === 'message'
          ? leftOffBlocksBefore(contentRef.current, slot.message.id, row, from)
          : 0
      return nativeChatLineAt(rows, journal, thing.row, blocks)
    },
    count: (things) => nativeChatCount(things.flatMap((thing) => slotOf(thing) ?? [])),
    place: readPlace,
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
  const placement = index === -1 ? undefined : line?.marker
  const at = entry?.mark.at ?? 0
  const marker = useMemo(
    () => placement && { ...placement, at, done: !waits },
    [placement, at, waits]
  )
  return { ...reader, marker }
}
