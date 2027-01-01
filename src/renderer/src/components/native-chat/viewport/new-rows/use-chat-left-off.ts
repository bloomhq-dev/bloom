import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore
} from 'react'
import {
  lookedAtChat,
  readChat,
  readChatMark,
  subscribeChatLeftOff,
  type ChatMark
} from '@/attention/chat-left-off'
import { useReaderPresence } from '@/lib/window-activity/reader-presence'
import { observeElementResize } from '@/lib/dom/shared-resize-observer'
import { subscribeToNothing } from '#shared/collections/subscribe-to-nothing'
import { createChatPlaceKeeper, type ChatPlaceView } from './chat-place-keeper'

/** At the end this long, the chat was looked at; passing it is not that. */
const LOOKS_MS = 500
/** A moving pointer says it is there no more often than this. */
const TOUCHES_EVERY_MS = 250
/** Older pages read to get back to the line: some thousands of rows. */
const MAX_PAGES_BACK = 25

export type ChatLeftOffMark = {
  entry: ChatMark | null
  /** What came is not read through yet. */
  waits: boolean
  /** The person is at this chat: it shows, and they work in Bloom. */
  watching: boolean
  /** The view stays at the line, whatever changes its height above. Read by the scroller, so never stale. */
  holds: () => boolean
  hold: () => void
  /** True when it was held. */
  unhold: () => boolean
}

/** The place this chat is marked at. `chat` is null where nothing is kept. */
export function useChatLeftOffMark(chat: string | null, shown: boolean): ChatLeftOffMark {
  const { present } = useReaderPresence(chat !== null && shown)
  const entry = useSyncExternalStore(
    chat === null ? subscribeToNothing : subscribeChatLeftOff,
    () => (chat === null ? null : readChatMark(chat))
  )
  const held = useRef<string | null>(null)
  return {
    entry,
    waits: entry !== null && !entry.done,
    watching: chat !== null && shown && present,
    holds: useCallback(() => chat !== null && held.current === chat, [chat]),
    hold: useCallback(() => {
      held.current = chat
    }, [chat]),
    unhold: useCallback(() => {
      const was = held.current !== null
      held.current = null
      return was
    }, [])
  }
}

export type ChatLeftOffSurface<Seen> = Omit<
  ChatPlaceView<Seen>,
  'scroller' | 'onReadThrough' | 'onPin'
> & {
  chat: string | null
  isVisible: boolean
  /** Another place is still being gone back to. Asked when needed: in a render its answer would be remembered. */
  isRestoring?: () => boolean
  scrollRef: React.RefObject<HTMLElement | null>
  contentRef: React.RefObject<HTMLElement | null>
  /** The loaded rows go back to the mark; else `loadEarlier` reads on. */
  reaches: boolean
  loadEarlier: (() => Promise<boolean>) | null
  /** Takes the view to the line, or as far as it goes. */
  goToLine: () => void
  /** The reader scrolls on from the line. */
  letGo: () => void
}

/** The pointer stands still while the text under it moves, and the browser may tell of that too. */
function reallyMoved(event: Event, last: { x: number; y: number }): boolean {
  if (!(event instanceof PointerEvent) || event.type !== 'pointermove') {
    return true
  }
  const moved = event.screenX !== last.x || event.screenY !== last.y
  last.x = event.screenX
  last.y = event.screenY
  return moved
}

const TOUCHES = ['pointermove', 'pointerdown', 'wheel', 'touchmove', 'keydown'] as const

/** Keeps the person's place in a chat; called after its scroller. */
export function useChatLeftOffReader<Seen>(
  left: ChatLeftOffMark,
  surface: ChatLeftOffSurface<Seen>
): {
  /** Their place is above the view, with new things under it. */
  pinShown: boolean
  /** Older rows are read to get back to it. */
  going: boolean
  goToMark: () => void
  closeMark: () => void
  noteReaderScroll: () => void
} {
  const { chat, isVisible, ready, atEnd, scrollRef, contentRef } = surface
  const { entry, waits, watching, unhold } = left
  const [pinned, setPinned] = useState<string | null>(null)
  const keeper = useMemo(() => (chat === null ? null : createChatPlaceKeeper<Seen>(chat)), [chat])
  const latest = useRef({ left, surface })
  useLayoutEffect(() => {
    latest.current = { left, surface }
    keeper?.show({
      ...surface,
      ready: ready && isVisible && surface.isRestoring?.() !== true,
      scroller: () => {
        const element = scrollRef.current
        return element?.clientHeight
          ? { top: element.scrollTop, height: element.clientHeight }
          : null
      },
      onReadThrough: unhold,
      onPin: (shown) => setPinned(shown ? chat : null)
    })
  })
  // Layout: on a switch the rows and the scroll are still those of the chat that is left.
  useLayoutEffect(() => {
    if (!keeper || !isVisible) {
      return
    }
    window.addEventListener('pagehide', keeper.leave)
    return () => {
      window.removeEventListener('pagehide', keeper.leave)
      keeper.leave()
    }
  }, [isVisible, keeper])
  useEffect(() => {
    const scroller = scrollRef.current
    if (!keeper || !isVisible || !scroller) {
      return
    }
    // The whole chat, with its message box: who types in it is there.
    const root = scroller.closest('[data-native-chat-root]') ?? scroller
    const pointer = { x: Number.NaN, y: Number.NaN }
    let told = 0
    const touched = (event: Event): void => {
      const now = Date.now()
      if (event.isTrusted && reallyMoved(event, pointer) && now - told >= TOUCHES_EVERY_MS) {
        told = now
        keeper.touch()
      }
    }
    for (const name of TOUCHES) {
      root.addEventListener(name, touched, { passive: true, capture: true })
    }
    scroller.addEventListener('scroll', keeper.scrolled, { passive: true })
    const content = contentRef.current
    const stop = content ? observeElementResize(content, keeper.scrolled) : () => {}
    return () => {
      for (const name of TOUCHES) {
        root.removeEventListener(name, touched, { capture: true })
      }
      scroller.removeEventListener('scroll', keeper.scrolled)
      stop()
    }
  }, [contentRef, isVisible, keeper, scrollRef])

  useEffect(() => {
    return chat !== null && watching ? readChat(chat) : undefined
  }, [chat, watching])
  const unseen = entry !== null && !entry.looked
  useEffect(() => {
    if (chat === null || !unseen || !watching || !atEnd || !ready) {
      return
    }
    const timer = setTimeout(() => lookedAtChat(chat), LOOKS_MS)
    return () => clearTimeout(timer)
  }, [atEnd, chat, ready, unseen, watching])

  // The way back to a mark that is older than the loaded rows.
  const [going, setGoing] = useState<{ chat: string; pages: number } | null>(null)
  const busy = useRef(false)
  useEffect(() => {
    if (going === null) {
      return
    }
    const { surface: at, left: now } = latest.current
    if (going.chat !== chat || !now.waits) {
      setGoing(null)
      return
    }
    if (busy.current) {
      return
    }
    if (at.reaches || !at.loadEarlier || going.pages >= MAX_PAGES_BACK) {
      setGoing(null)
      now.hold()
      keeper?.go()
      at.goToLine()
      return
    }
    busy.current = true
    void at
      .loadEarlier()
      .catch(() => false)
      .then((more) => {
        busy.current = false
        setGoing(
          (current) => current && { ...current, pages: more ? current.pages + 1 : MAX_PAGES_BACK }
        )
      })
  }, [chat, going, keeper])

  return {
    pinShown: waits && pinned === chat,
    going: going !== null,
    goToMark: useCallback(() => {
      if (chat !== null) {
        setGoing((current) => current ?? { chat, pages: 0 })
      }
    }, [chat]),
    closeMark: useCallback(() => {
      setGoing(null)
      keeper?.close()
    }, [keeper]),
    noteReaderScroll: useCallback(() => {
      const { left: now, surface: at } = latest.current
      setGoing(null)
      keeper?.touch()
      if (now.unhold()) {
        at.letGo()
      }
    }, [keeper])
  }
}
