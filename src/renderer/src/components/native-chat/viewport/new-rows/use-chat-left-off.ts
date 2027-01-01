import {
  useCallback,
  useEffect,
  useEffectEvent,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore
} from 'react'
import {
  chatHasUnseen,
  endChatLeftOff,
  keepChatSeen,
  leaveChat,
  lookedAtChat,
  readChat,
  readChatLeftOff,
  subscribeChatLeftOff,
  type ChatLeftOff
} from '@/attention/chat-left-off'
import { useReaderPresence } from '@/lib/window-activity/reader-presence'
import { subscribeToNothing } from '#shared/collections/subscribe-to-nothing'

/** Back at the end, the line stays this long, so it is noticed before it goes. */
export const LEFT_OFF_LINGERS_MS = 4000
/** At the end this long, the new part was seen; passing it, or a view still settling, is not that. */
const LOOKS_MS = 500
/** As long as its way out takes (`LEFT_OFF_LEAVES_CLASS`). */
export const LEFT_OFF_LEAVES_MS = 260
/** What is on screen is kept this often, for a start after Bloom stopped without a word. */
const KEEPS_SEEN_MS = 10_000
/** Older pages read by itself to get back to the line: some thousands of rows. */
const MAX_PAGES_BACK = 25

export type ChatLeftOffMark = {
  mark: ChatLeftOff | null
  /** What came was not looked at yet. */
  unseen: boolean
  /** The person is at this chat: it shows, and they work in Bloom. */
  watching: boolean
  /** Also settled: what came meanwhile was placed, so from here on the chat is theirs. */
  here: boolean
  absences: number
  /** `pinned`: the view stays at the line until they scroll, whatever changes its height above. */
  settle: (pinned: boolean) => void
  /** Lets go of the line; true when it was held for a present reader. */
  unpin: () => boolean
  /** The view waits at the line instead of following the end. Read by the scroller, so never stale. */
  holds: () => boolean
}

/** Whether the person is at this chat, and where they left it. `chat` is null where nothing is kept. */
export function useChatLeftOffMark(chat: string | null, shown: boolean): ChatLeftOffMark {
  const { present, absences } = useReaderPresence(chat !== null && shown)
  const mark = useSyncExternalStore(chat === null ? subscribeToNothing : subscribeChatLeftOff, () =>
    chat === null ? null : readChatLeftOff(chat)
  )
  const unseen = useSyncExternalStore(
    chat === null ? subscribeToNothing : subscribeChatLeftOff,
    () => chat !== null && chatHasUnseen(chat)
  )
  const watching = chat !== null && shown && present
  // One visit: another chat, a hidden pane or an absence starts the next one.
  const visit = watching ? `${absences}:${chat}` : null
  const [settled, setSettled] = useState<string | null>(null)
  const here = visit !== null && settled === visit
  // A pane hidden and shown again, or a server that was out of reach, is a new visit too.
  const [wasWatching, setWasWatching] = useState(watching)
  if (wasWatching !== watching) {
    setWasWatching(watching)
    setSettled(null)
  }
  const holding = useRef(false)
  const pinned = useRef(false)
  // Before the scroller's own layout effects, which ask for it.
  useLayoutEffect(() => {
    holding.current = chat !== null && (!here || pinned.current)
  }, [chat, here])
  return {
    mark,
    unseen,
    watching,
    here,
    absences,
    settle: useCallback(
      (pin: boolean) => {
        holding.current = pinned.current = pin
        setSettled(visit)
      },
      [visit]
    ),
    unpin: useCallback(() => {
      const held = pinned.current
      if (held) {
        holding.current = pinned.current = false
      }
      return held
    }, []),
    holds: useCallback(() => holding.current, [])
  }
}

export type ChatLeftOffSurface<Seen> = {
  chat: string | null
  /** New rows stand below what was seen. */
  hasNews: boolean
  /** The rows are the newest the server has, and a kept place was gone back to. */
  ready: boolean
  /** The loaded rows go back to what was seen; else `loadEarlier` reads on. */
  reaches: boolean
  loadEarlier: (() => Promise<boolean>) | null
  atEnd: boolean
  seenAll: () => Seen
  /** As far as the reader came by scrolling on from the line. */
  seenSoFar: () => Seen
  place: () => ChatLeftOff['place'] | null
  /** Takes the view to the line; false when all that came fits, so it can follow again. */
  stand: () => boolean
  /** The reader scrolls on from the line. */
  letGo: () => void
  /** Follows on, once nothing holds the view at the line. */
  follow: () => void
}

/** Writes down where the person leaves, and lets the line go once they have seen what came. */
export function useChatLeftOffReader<Seen>(
  left: ChatLeftOffMark,
  surface: ChatLeftOffSurface<Seen>
): {
  /** The line is on its way out. */
  leaving: boolean
  noteReaderScroll: () => void
  /** The person answered, so nothing here is news to them. */
  dismiss: () => void
} {
  const { chat } = surface
  const { mark, watching, here, absences, settle } = left
  const latest = useRef({ left, surface })
  useLayoutEffect(() => {
    latest.current = { left, surface }
  })
  /** They moved on from the line, or reached the end: leaving again then marks a new place. */
  const moved = useRef(false)
  const leave = useEffectEvent(() => {
    const { left: was, surface: at } = latest.current
    if (at.chat === null || !was.here || (was.mark && at.hasNews && !moved.current)) {
      return
    }
    const place = at.atEnd ? null : at.place()
    leaveChat(at.chat, {
      at: Date.now(),
      seen: at.atEnd ? at.seenAll() : at.seenSoFar(),
      ...(place ? { place } : {})
    })
  })
  // Layout: on a switch the rows and the scroll are still those of the chat that is left.
  useLayoutEffect(() => {
    if (chat === null || !watching) {
      return
    }
    moved.current = false
    const stopReading = readChat(chat)
    window.addEventListener('pagehide', leave)
    return () => {
      window.removeEventListener('pagehide', leave)
      leave()
      stopReading()
    }
  }, [chat, watching, absences])

  const [, retry] = useState(0)
  const paging = useRef<{ chat: string | null; pages: number; busy: boolean; ended: boolean }>({
    chat: null,
    pages: 0,
    busy: false,
    ended: false
  })
  // Once the newest rows are here, and after the effects that go back to a kept place.
  useEffect(() => {
    if (chat === null || !watching || here || !surface.ready) {
      return
    }
    if (paging.current.chat !== chat) {
      paging.current = { chat, pages: 0, busy: false, ended: false }
    }
    const read = paging.current
    if (mark && !surface.reaches && surface.loadEarlier && !read.ended) {
      if (!read.busy) {
        read.busy = true
        read.pages += 1
        void surface
          .loadEarlier()
          .catch(() => false)
          .then((more) => {
            read.busy = false
            read.ended = !more || read.pages >= MAX_PAGES_BACK
            retry((count) => count + 1)
          })
      }
      return
    }
    if (mark && !surface.hasNews) {
      endChatLeftOff(chat)
    }
    settle(mark !== null && surface.hasNews && surface.stand())
    surface.follow()
  })

  const reading = here && mark !== null
  const seenAll = reading && surface.hasNews && surface.atEnd
  const [leaving, setLeaving] = useState(false)
  useEffect(() => {
    if (chat === null || !seenAll) {
      return
    }
    const timers = [
      setTimeout(() => {
        moved.current = true
        lookedAtChat(chat)
      }, LOOKS_MS),
      setTimeout(() => setLeaving(true), LEFT_OFF_LINGERS_MS),
      setTimeout(() => endChatLeftOff(chat), LEFT_OFF_LINGERS_MS + LEFT_OFF_LEAVES_MS)
    ]
    return () => {
      timers.forEach(clearTimeout)
      setLeaving(false)
    }
  }, [chat, seenAll])
  // Rows that came and went, such as a withdrawn one, leave nothing to mark.
  useEffect(() => {
    if (chat !== null && reading && !surface.hasNews) {
      endChatLeftOff(chat)
    }
  }, [chat, reading, surface.hasNews])

  const kept = useRef('')
  const keep = useEffectEvent(() => {
    const at = latest.current.surface
    if (at.chat === null || !at.atEnd) {
      return
    }
    const seen = at.seenAll()
    const now = `${at.chat}${JSON.stringify(seen)}`
    if (kept.current !== now) {
      kept.current = now
      keepChatSeen(at.chat, { at: Date.now(), seen })
    }
  })
  const watchesEnd = here && mark === null && surface.atEnd
  const keepSoon = useRef<(() => void) | null>(null)
  useEffect(() => {
    if (!watchesEnd) {
      return
    }
    kept.current = ''
    keep()
    let timer: ReturnType<typeof setTimeout> | undefined
    keepSoon.current = () => {
      if (timer === undefined) {
        timer = setTimeout(() => {
          timer = undefined
          keep()
        }, KEEPS_SEEN_MS)
      }
    }
    return () => {
      keepSoon.current = null
      clearTimeout(timer)
    }
  }, [watchesEnd, chat])
  // Only what draws something new is kept, so a quiet chat writes nothing.
  useEffect(() => keepSoon.current?.())
  const noteReaderScroll = useCallback(() => {
    const { left: now, surface: at } = latest.current
    if (now.here) {
      moved.current = true
      if (now.unpin()) {
        at.letGo()
      }
    }
  }, [])
  const dismiss = useCallback(() => {
    const { surface: at, left: was } = latest.current
    if (at.chat !== null) {
      endChatLeftOff(at.chat)
      if (was.watching) {
        was.settle(false)
      }
    }
  }, [])
  return useMemo(
    () => ({ leaving, noteReaderScroll, dismiss }),
    [dismiss, leaving, noteReaderScroll]
  )
}
