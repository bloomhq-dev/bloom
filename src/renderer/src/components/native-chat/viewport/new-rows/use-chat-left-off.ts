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
import { readWindowActive } from '@/lib/window-activity/use-window-active'
import { subscribeToNothing } from '#shared/collections/subscribe-to-nothing'
import {
  createChatPlaceKeeper,
  type ChatPin,
  type ChatPlaceNews,
  type ChatPlaceView
} from './chat-place-keeper'

/** At the end this long, the chat was looked at; passing it is not that. */
const LOOKS_MS = 500
/** A moving pointer says it is there no more often than this. */
const TOUCHES_EVERY_MS = 250
/** Older pages read to get back to the line: some thousands of rows. */
const MAX_PAGES_BACK = 25

export type ChatLeftOffMark = {
  entry: ChatMark | null
  /** Something is not seen yet. */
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

export type ChatLeftOffSurface<Base> = Omit<
  ChatPlaceView<Base>,
  'height' | 'onReadThrough' | 'onNews'
> & {
  chat: string | null
  isVisible: boolean
  /** Another place is still being gone back to. Asked when needed: in a render its answer would be remembered. */
  isRestoring?: () => boolean
  scrollRef: React.RefObject<HTMLElement | null>
  contentRef: React.RefObject<HTMLElement | null>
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
const PRESSED = 'a, button, summary, label, [role="button"], [role="option"], [role="menuitem"]'
const MODIFIERS = new Set(['Alt', 'Control', 'Meta', 'Shift', 'CapsLock', 'Fn'])

/** They do something here. A pointer that moves or a click beside everything may only be somebody coming back. */
function isAct(event: Event): boolean {
  if (event instanceof KeyboardEvent) {
    return !MODIFIERS.has(event.key)
  }
  if (event.type !== 'pointerdown') {
    return event.type !== 'pointermove'
  }
  return (
    event.target instanceof Element &&
    event.target.closest(PRESSED) !== null &&
    event.target.closest('[data-left-off-pin]') === null
  )
}

const samePin = (a: ChatPin | null, b: ChatPin | null): boolean =>
  a === b ||
  (a !== null &&
    b !== null &&
    a.kind === b.kind &&
    a.at === b.at &&
    a.count === b.count &&
    a.more === b.more)

/** Keeps the person's place in a chat; called after its scroller. */
export function useChatLeftOffReader<Base>(
  left: ChatLeftOffMark,
  surface: ChatLeftOffSurface<Base>
): {
  pin: ChatPin | null
  /** What they did not see from the view's top on. */
  below: number
  /** Older rows are read to get back to it. */
  going: boolean
  goToMark: () => void
  closeMark: () => void
  noteReaderScroll: () => void
} {
  const { chat, isVisible, ready, atEnd, scrollRef, contentRef } = surface
  const { entry, watching, unhold } = left
  const [news, setNews] = useState<(ChatPlaceNews & { chat: string }) | null>(null)
  const keeper = useMemo(() => (chat === null ? null : createChatPlaceKeeper<Base>(chat)), [chat])
  const latest = useRef({ left, surface })
  useLayoutEffect(() => {
    latest.current = { left, surface }
    keeper?.show({
      ...surface,
      ready: ready && isVisible && surface.isRestoring?.() !== true,
      height: () => scrollRef.current?.clientHeight ?? 0,
      onReadThrough: () => {
        const element = scrollRef.current
        // At the line they may still be reading, with more below.
        if (element && element.scrollHeight - element.clientHeight - element.scrollTop < 1) {
          unhold()
        }
      },
      onNews: (next) =>
        setNews((before) =>
          chat === null ||
          (before?.chat === chat && before.below === next.below && samePin(before.pin, next.pin))
            ? before
            : { ...next, chat }
        )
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
    let told = { at: 0, act: false }
    let drags = false
    const touched = (event: Event): void => {
      // A pointer on its way to another app passes over a chat behind it.
      const passes = event.type === 'pointermove' && readWindowActive() === false
      if (!event.isTrusted || passes || !reallyMoved(event, pointer)) {
        return
      }
      drags = event.type === 'pointerdown' && event.target === scroller
      const now = Date.now()
      const act = isAct(event)
      if (now - told.at < TOUCHES_EVERY_MS && (told.act || !act)) {
        return
      }
      told = { at: now, act }
      if (act) {
        keeper.act()
      } else {
        keeper.touch()
      }
    }
    const pressed = (event: PointerEvent): void => {
      const inChat =
        event.target instanceof Element && event.target.closest('[data-native-chat-root]') !== null
      if (event.isTrusted && !inChat) {
        keeper.pressedElsewhere()
      }
    }
    const scrolled = (): void => {
      // While the scroll bar is dragged the browser tells of no pointer.
      if (drags && Date.now() - told.at >= TOUCHES_EVERY_MS) {
        told = { at: Date.now(), act: true }
        keeper.act()
      } else {
        keeper.scrolled()
      }
    }
    for (const name of TOUCHES) {
      root.addEventListener(name, touched, { passive: true, capture: true })
    }
    window.addEventListener('pointerdown', pressed, { passive: true, capture: true })
    scroller.addEventListener('scroll', scrolled, { passive: true })
    const content = contentRef.current
    const stop = content ? observeElementResize(content, keeper.scrolled) : () => {}
    return () => {
      for (const name of TOUCHES) {
        root.removeEventListener(name, touched, { capture: true })
      }
      window.removeEventListener('pointerdown', pressed, { capture: true })
      scroller.removeEventListener('scroll', scrolled)
      stop()
    }
  }, [contentRef, isVisible, keeper, scrollRef])

  useEffect(() => {
    return chat !== null && watching ? readChat(chat) : undefined
  }, [chat, watching])
  useEffect(() => (watching ? () => keeper?.away() : undefined), [keeper, watching])
  const unseen = entry !== null && !entry.looked
  useEffect(() => {
    if (chat === null || !unseen || !watching || !atEnd || !ready) {
      return
    }
    const timer = setTimeout(() => lookedAtChat(chat), LOOKS_MS)
    return () => clearTimeout(timer)
  }, [atEnd, chat, ready, unseen, watching])

  // The way back: older pages first, when the line is in one of them.
  const [going, setGoing] = useState<{ chat: string; pages: number; drawn: boolean } | null>(null)
  const busy = useRef(false)
  useEffect(() => {
    if (going === null) {
      return
    }
    if (going.chat !== chat || !keeper) {
      setGoing(null)
      return
    }
    if (busy.current) {
      return
    }
    const { surface: at, left: now } = latest.current
    if (going.drawn) {
      setGoing(null)
      now.hold()
      at.goToLine()
      keeper.went()
      return
    }
    if (keeper.aim() === 'ready' || !at.loadEarlier || going.pages >= MAX_PAGES_BACK) {
      // Once more, with the line in the text.
      setGoing({ ...going, drawn: true })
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

  const shown = news?.chat === chat ? news : null
  return {
    pin: shown?.pin ?? null,
    below: shown?.below ?? 0,
    going: going !== null,
    goToMark: useCallback(() => {
      if (chat !== null) {
        setGoing((current) => current ?? { chat, pages: 0, drawn: false })
      }
    }, [chat]),
    closeMark: useCallback(() => {
      setGoing(null)
      keeper?.close()
    }, [keeper]),
    noteReaderScroll: useCallback(() => {
      const { left: now, surface: at } = latest.current
      setGoing(null)
      keeper?.act()
      if (now.unhold()) {
        at.letGo()
      }
    }, [keeper])
  }
}
