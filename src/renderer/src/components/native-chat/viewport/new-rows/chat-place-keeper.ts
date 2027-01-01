import {
  closeChatMark,
  keepChatPlace,
  keptChatPlace,
  markChatPlace,
  readChatMark,
  readThroughChat,
  type ChatLeftOff
} from '@/attention/chat-left-off'

/** At the end this long, what came was read; a view still settling is not that. */
export const READ_THROUGH_MS = 500
/** Text that streams in asks at most this often whether their place is still in view. */
const LOOKS_EVERY_MS = 150
/** What is on screen is kept this often, for a start after Bloom stopped without a word. */
const KEEPS_MS = 10_000

export type PlaceInView = 'above' | 'inside' | 'below'

/** The chat as it stands on screen now. */
export type ChatPlaceView<Seen> = {
  /** It shows, with the newest rows, and no other place is being gone back to. */
  ready: boolean
  atEnd: boolean
  /** What an earlier visit kept, when it still says something about these rows. */
  readSeen: (stored: unknown) => Seen | null
  /** All of it was on screen; worked out only when asked. */
  seenAll: () => () => Seen
  /** `seen`, and the rows that are wholly in view now. */
  seenOn: (seen: Seen) => Seen
  /** `seen`, and the rows that went out of view above: what still stands in view may be half read. */
  seenAbove: (seen: Seen) => Seen
  /** Where the first thing after `seen` stands; null when nothing came. */
  firstNew: (seen: Seen) => PlaceInView | null
  /** Where the line stands that is drawn for the mark. */
  line: () => PlaceInView
  scroller: () => { top: number; height: number } | null
  place: () => ChatLeftOff['place'] | null
  /** They read on to the end, so the view may follow it again. */
  onReadThrough: () => void
  onPin: (shown: boolean) => void
}

/**
 * One chat's place: where the person was when they last did something in it. It moves with each touch while what came
 * since is still in view. Once that left the top of the view it stands still, as a mark with a pin, until they read on
 * from it to the end, or close it.
 */
export function createChatPlaceKeeper<Seen>(chat: string) {
  let view: ChatPlaceView<Seen> | null = null
  let place: { at: number; seen: () => Seen } | null = null
  /** Reading on from the mark: how far they came. Null while the mark waits. */
  let progress: Seen | null = null
  let lastTop = 0
  let lookTimer: ReturnType<typeof setTimeout> | undefined
  let endTimer: ReturnType<typeof setTimeout> | undefined
  let keepTimer: ReturnType<typeof setTimeout> | undefined

  const waiting = (): ChatLeftOff | null => {
    const entry = readChatMark(chat)
    return entry && !entry.done ? entry.mark : null
  }
  const once = (seen: () => Seen): (() => Seen) => {
    let known: { seen: Seen } | undefined
    return () => (known ??= { seen: seen() }).seen
  }
  const here = (now: ChatPlaceView<Seen>): (() => Seen) => once(now.seenAll())
  const keep = (): void => {
    clearTimeout(keepTimer)
    keepTimer = undefined
    const mark = waiting()
    if (!view || (!mark && !place)) {
      return
    }
    const scrolled = view.atEnd ? null : view.place()
    keepChatPlace(chat, {
      at: mark?.at ?? place?.at ?? Date.now(),
      seen: progress ?? mark?.seen ?? place?.seen(),
      ...(scrolled ? { place: scrolled } : {})
    })
  }
  const keepSoon = (): void => {
    keepTimer ??= setTimeout(keep, KEEPS_MS)
  }
  const mark = (at: number, seen: Seen): void => {
    progress = null
    markChatPlace(chat, { at, seen })
  }
  const finish = (): void => {
    endTimer = undefined
    if (view?.ready && view.atEnd && progress !== null && waiting()) {
      progress = null
      place = { at: Date.now(), seen: here(view) }
      readThroughChat(chat)
      view.onReadThrough()
      view.onPin(false)
      keep()
    }
  }
  const watchEnd = (): void => {
    if (view?.atEnd && progress !== null) {
      endTimer ??= setTimeout(finish, READ_THROUGH_MS)
    } else {
      clearTimeout(endTimer)
      endTimer = undefined
    }
  }
  /** More than a screen at once since the last look: what lies between was not read. */
  const jumped = (): boolean => {
    const now = view?.scroller()
    if (!now) {
      return false
    }
    const step = Math.abs(now.top - lastTop)
    lastTop = now.top
    return step > now.height
  }
  /** Has their place left the view? */
  const look = (): void => {
    clearTimeout(lookTimer)
    lookTimer = undefined
    if (!view?.ready) {
      return
    }
    const at = waiting()
    if (!at) {
      if (!place) {
        const before = keptChatPlace(chat)
        const seen = before && view.readSeen(before.seen)
        place =
          before && seen !== null
            ? { at: before.at, seen: () => seen }
            : { at: Date.now(), seen: here(view) }
      }
      const seen = place.seen()
      const stands = view.firstNew(seen)
      // Scrolled up, what comes stands below at once; the button to the end counts it.
      if (stands === 'above' || (stands === 'below' && !view.atEnd)) {
        mark(place.at, seen)
        view.onPin(stands === 'above')
      }
      return
    }
    const line = view.line()
    // Asked here too: on a slow screen the scroll event comes after the time at the end is over.
    const leapt = jumped()
    if (line === 'inside') {
      progress ??= at.seen as Seen
    } else if (leapt && progress !== null) {
      // What they did not pass waits for them still.
      mark(progress === at.seen ? at.at : Date.now(), progress)
      view.onPin(view.line() === 'above')
      watchEnd()
      return
    }
    view.onPin(progress === null && line === 'above')
    watchEnd()
  }
  const lookSoon = (): void => {
    lookTimer ??= setTimeout(look, LOOKS_EVERY_MS)
  }
  return {
    show(now: ChatPlaceView<Seen>): void {
      view = now
      lookSoon()
    },
    /** They did something in this chat. */
    touch(): void {
      if (lookTimer !== undefined) {
        look()
      }
      if (!view?.ready || waiting()) {
        return
      }
      const on = place && !view.atEnd ? view.seenOn(place.seen()) : null
      place = { at: Date.now(), seen: on === null ? here(view) : () => on }
      keepSoon()
    },
    scrolled(): void {
      if (!view?.ready || !view.scroller()) {
        return
      }
      if (!waiting()) {
        jumped()
        lookSoon()
        return
      }
      look()
      if (progress !== null) {
        progress = view.seenAbove(progress)
        keepSoon()
      }
    },
    /** They go to the line, and read on from there. */
    go(): void {
      progress ??= (waiting()?.seen as Seen | undefined) ?? null
      view?.onPin(false)
    },
    close(): void {
      progress = null
      if (view) {
        place = { at: Date.now(), seen: here(view) }
        view.onPin(false)
      }
      closeChatMark(chat)
      keep()
    },
    /** The chat goes out of sight, or Bloom closes: what was touched last is what counts. */
    leave(): void {
      if (lookTimer !== undefined) {
        look()
      }
      keep()
      clearTimeout(endTimer)
      endTimer = undefined
    }
  }
}

export type ChatPlaceKeeper<Seen> = ReturnType<typeof createChatPlaceKeeper<Seen>>
