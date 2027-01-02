import {
  closeChatMark,
  holdChatPlace,
  keepChatPlace,
  keptChatPlace,
  markChatPlace,
  newsInChat,
  readChatMark,
  readThroughChat,
  type ChatLeftOff
} from '@/attention/chat-left-off'
import { READER_IDLE_MS } from '@/lib/window-activity/reader-presence'
import {
  addSpan,
  keptOpen,
  LINE_PX,
  resized,
  unseenFrom,
  type ChatSeen,
  type OpenThing,
  type SeenSpan
} from './chat-seen'

/** On screen this long, a thing was seen; what flies by in a jump was not. */
const SEES_MS = 500
/** The same while they do nothing: a flood of text is not read because they sit there. */
const READS_MS = 2000
/** Who goes on this soon was there all the time between: a full screen takes a minute to read. */
const STAYS_MS = READER_IDLE_MS
/** What they still look at after their last touch. */
const LOOKS_ON_MS = 1200
/** Text that streams in asks at most this often what is in view. */
const LOOKS_EVERY_MS = 150
/** What is on screen is kept this often, for a start after Bloom stopped without a word. */
const KEEPS_MS = 10_000
/** A little over the edge has not left. */
const EDGE_PX = 8
/** A height nobody measured. */
const MORE = Number.MAX_SAFE_INTEGER

/** One message, card or answer of a chat. */
export type ChatThing = {
  key: string
  /** The row it stands in, and its place among all of them, also of older pages. */
  row: number
  order: number
  /** The person's own, which is no news to them. */
  own: boolean
  /** It still grows. */
  running: boolean
  size: () => string | number
}

export type ChatPin = {
  /** `here`: where they were, with the time. `new`: they went on, and this they never saw. */
  kind: 'here' | 'new'
  at: number
  count: number
  /** It began before the loaded rows. */
  more: boolean
}

export type ChatPlaceNews = { pin: ChatPin | null; below: number }

/** The chat as it stands on screen now. */
export type ChatPlaceView<Base> = {
  /** It shows, with the newest rows, and no other place is being gone back to. */
  ready: boolean
  atEnd: boolean
  /** What an earlier visit kept, when it still says something about these rows. */
  readSeen: (stored: unknown) => ChatSeen<Base> | null
  /** In drawn order, and only asked for. */
  things: () => readonly ChatThing[]
  /** All of it, as it is now. */
  base: () => Base
  /** What came after `base`. */
  isFresh: (base: Base) => (thing: ChatThing) => boolean
  /** The loaded rows go back to `base`. */
  reaches: (base: Base) => boolean
  /** The loaded rows go back to this one. */
  isLoaded: (order: number) => boolean
  /** The rows in view. */
  rows: { first: number; last: number }
  /** Where a thing is drawn, from the top of the view. */
  box: (thing: ChatThing) => { top: number; height: number } | null
  /** How a line over this thing, or `from` pixels into it, is found again. */
  lineAt: (thing: ChatThing, from: number) => unknown
  count: (things: readonly ChatThing[]) => number
  height: () => number
  place: () => ChatLeftOff['place'] | null
  /** Nothing is unseen, so the view may follow the end again. */
  onReadThrough: () => void
  onNews: (news: ChatPlaceNews) => void
}

type Unseen = { thing: ChatThing; from: number; where: 'above' | 'inside' | 'below' }
type Spans = Map<string, SeenSpan>

/**
 * Two things of one chat, kept apart. Where the person is: it moves with everything they do there, and stands still
 * once new things push it out of view, until they do something again. And what they never saw: what was not on screen
 * for a moment while they were there.
 */
export function createChatPlaceKeeper<Base>(chat: string) {
  let view: ChatPlaceView<Base> | null = null
  let stored: ChatLeftOff | null = null
  let base: Base | null = null
  let open = new Map<string, OpenThing>()
  let lastTouch = Number.NEGATIVE_INFINITY
  /** What was in view lately, to tell what stayed. */
  let shots: { at: number; spans: Spans }[] = []
  /** On screen since the last touch; the next touch says whether anybody was there. */
  let unsure = new Map<string, SeenSpan[]>()
  let lookTimer: ReturnType<typeof setTimeout> | undefined
  let stayTimer: ReturnType<typeof setTimeout> | undefined
  let keepTimer: ReturnType<typeof setTimeout> | undefined

  const isOut = (): boolean => stored?.isOut === true

  const store = (next: { at: number; isOut: boolean }): void => {
    stored = { ...next, seen: { base, open: keptOpen([...open.values()]) } }
    holdChatPlace(chat, stored)
    keepTimer ??= setTimeout(keep, KEEPS_MS)
  }
  const keep = (): void => {
    clearTimeout(keepTimer)
    keepTimer = undefined
    if (stored) {
      const scrolled = view && !view.atEnd ? view.place() : null
      const { place: _place, ...rest } = stored
      stored = { ...rest, ...(scrolled ? { place: scrolled } : {}) }
      keepChatPlace(chat, stored)
    }
  }

  const isNear = (now: ChatPlaceView<Base>, { row }: ChatThing): boolean =>
    row >= now.rows.first - 1 && row <= now.rows.last + 1
  const lengthOf = (thing: ChatThing, known: OpenThing): number =>
    known.size === thing.size() ? known.height : MORE
  const isUnseen = (thing: ChatThing, known: OpenThing): boolean =>
    unseenFrom(known.spans, lengthOf(thing, known)) !== null

  /** Everything there is now was there at their last touch. */
  const takeIn = (now: ChatPlaceView<Base>, allSeen = false): void => {
    const fresh = base === null ? () => false : now.isFresh(base)
    const next = new Map<string, OpenThing>()
    const things = now.things()
    const there = new Set(things.map(({ key }) => key))
    if (!allSeen) {
      for (const thing of open.values()) {
        if (!there.has(thing.key) && !now.isLoaded(thing.order)) {
          next.set(thing.key, thing)
        }
      }
    }
    for (const thing of things) {
      const known = open.get(thing.key)
      if (thing.own || (!known && !thing.running && (allSeen || !fresh(thing)))) {
        continue
      }
      const height = isNear(now, thing) ? now.box(thing)?.height : undefined
      const all: SeenSpan[] = [[0, height ?? MORE]]
      // Out of sight its height is a guess, so what was measured last stays.
      const last = height === undefined ? known : undefined
      const entry: OpenThing = {
        key: thing.key,
        order: thing.order,
        size: last?.size ?? thing.size(),
        height: height ?? last?.height ?? 0,
        spans: allSeen ? all : known ? known.spans : fresh(thing) ? [] : all,
        ...(thing.running ? { stood: height ?? MORE } : {})
      }
      if (thing.running || (!allSeen && isUnseen(thing, entry))) {
        next.set(thing.key, entry)
      }
    }
    open = next
    base = now.base()
  }

  /** Takes over what another view of this chat did, or an earlier run of Bloom. */
  const sync = (now: ChatPlaceView<Base>): void => {
    const kept = keptChatPlace(chat)
    if (kept && kept === stored) {
      return
    }
    const seen = kept && now.readSeen(kept.seen)
    if (kept && seen) {
      stored = kept
      base = seen.base
      open = new Map(seen.open.map((thing) => [thing.key, thing]))
      return
    }
    base = null
    open = new Map()
    takeIn(now, true)
    store({ at: Date.now(), isOut: false })
  }

  /** What they did not see: all of it, and the part that came since their last touch. */
  const unseen = (now: ChatPlaceView<Base>): { all: Unseen[]; came: Unseen[] } => {
    const all: Unseen[] = []
    const came: Unseen[] = []
    const fresh = base === null ? () => false : now.isFresh(base)
    // Right after a jump the rows in view are still those of before; the first one tells where the view is.
    let passed = false
    for (const thing of now.things()) {
      const before = open.get(thing.key)
      const isNew = fresh(thing)
      if (thing.own || (!before && !isNew)) {
        continue
      }
      const box = isNear(now, thing) || all.length === 0 ? now.box(thing) : null
      if (box && box.height < 1) {
        continue
      }
      const known = before && box ? resized(before, thing.size(), box.height) : before
      if (known && known !== before) {
        open.set(thing.key, known)
      }
      const height = box?.height ?? (known ? lengthOf(thing, known) : LINE_PX)
      const spans = known?.spans ?? []
      const point = (from: number): Unseen => {
        const top = box ? box.top + from : 0
        return {
          thing,
          from,
          where: !box
            ? thing.row < now.rows.first && !passed
              ? 'above'
              : 'below'
            : top < -EDGE_PX
              ? 'above'
              : top < now.height()
                ? 'inside'
                : 'below'
        }
      }
      passed ||= box !== null && box.top + box.height > 0
      const from = unseenFrom(spans, height)
      if (from !== null) {
        all.push(point(from))
      }
      const since = isNew
        ? from
        : known?.stood === undefined
          ? null
          : unseenFrom(spans, height, known.stood)
      if (since !== null) {
        came.push(point(since))
      }
    }
    return { all, came }
  }

  const see = (key: string, spans: readonly SeenSpan[]): void => {
    const thing = view?.things().find((one) => one.key === key)
    const box = thing && view?.box(thing)
    if (!thing || !box) {
      return
    }
    const known = open.get(key)
    open.set(key, {
      key,
      order: thing.order,
      ...(known?.stood === undefined ? {} : { stood: known.stood }),
      size: thing.size(),
      height: box.height,
      spans: spans.reduce<SeenSpan[]>(addSpan, known?.spans ?? [])
    })
  }

  /** What is in view now, of what was not seen yet. */
  const shoot = (now: ChatPlaceView<Base>, at: number, all: readonly Unseen[]): void => {
    const spans: Spans = new Map()
    const height = now.height()
    for (const { thing } of all) {
      const box = isNear(now, thing) ? now.box(thing) : null
      if (box && box.top < height && box.top + box.height > 0) {
        spans.set(thing.key, [Math.max(0, -box.top), Math.min(box.height, height - box.top)])
      }
    }
    shots.push({ at, spans })
    const first = shots.findLastIndex((shot) => shot.at <= at - READS_MS)
    shots = shots.slice(Math.max(0, first))
  }
  /** What stood in view for a moment. */
  const stayed = (at: number, ms: number): Spans => {
    const [first, ...rest] = shots.slice(
      Math.max(
        0,
        shots.findLastIndex((shot) => shot.at <= at - ms)
      )
    )
    if (!first || first.at > at - ms) {
      return new Map()
    }
    const found: Spans = new Map()
    for (const [key, span] of first.spans) {
      const both = rest.reduce<SeenSpan | null>((sum, { spans }) => {
        const other = spans.get(key)
        return sum && other ? [Math.max(sum[0], other[0]), Math.min(sum[1], other[1])] : null
      }, span)
      if (both && both[1] > both[0]) {
        found.set(key, both)
      }
    }
    return found
  }

  /** Looks what is in view. True when they saw something more. */
  const note = (now: ChatPlaceView<Base>, all: readonly Unseen[]): boolean => {
    const at = Date.now()
    shoot(now, at, all)
    const since = at - lastTouch
    if (since > STAYS_MS) {
      return false
    }
    const spans = stayed(at, since <= LOOKS_ON_MS ? SEES_MS : READS_MS)
    for (const [key, span] of spans) {
      if (since <= LOOKS_ON_MS) {
        see(key, [span])
      } else {
        unsure.set(key, addSpan(unsure.get(key) ?? [], span))
      }
    }
    if (all.length > 0) {
      clearTimeout(stayTimer)
      stayTimer = since <= LOOKS_ON_MS ? setTimeout(look, SEES_MS + 20) : undefined
    }
    return spans.size > 0 && since <= LOOKS_ON_MS
  }

  const sameLine = (to: Unseen): boolean => {
    const mark = readChatMark(chat)?.mark
    return mark?.key === to.thing.key && Math.abs((mark.from ?? 0) - to.from) < LINE_PX
  }
  const draw = (now: ChatPlaceView<Base>, to: Unseen, at: number): void => {
    markChatPlace(chat, {
      at,
      seen: now.lineAt(to.thing, to.from),
      key: to.thing.key,
      from: to.from
    })
  }

  const look = (): void => {
    clearTimeout(lookTimer)
    lookTimer = undefined
    const now = view
    if (!now?.ready) {
      return
    }
    sync(now)
    let { all, came } = unseen(now)
    if (note(now, all)) {
      ;({ all, came } = unseen(now))
      if (stored) {
        store({ at: stored.at, isOut: isOut() })
      }
    }
    const isBack = base !== null && !now.reaches(base)
    const first = came[0]
    const mark = readChatMark(chat)
    if (!stored) {
      return
    }
    if (!isOut() && first && (isBack || first.where === 'above')) {
      store({ at: stored.at, isOut: true })
      draw(now, first, stored.at)
    } else if (isOut() && !first) {
      store({ at: stored.at, isOut: false })
    } else if (isOut() && first && !mark) {
      // After a start, or in another window.
      draw(now, first, stored.at)
    } else if (first?.where === 'below' && !now.atEnd) {
      // Scrolled up, what comes stands below; the button to the end counts it.
      if (!mark || mark.done) {
        draw(now, first, stored.at)
      } else {
        newsInChat(chat, came.at(-1)!.thing.key)
      }
    }
    const lost = [...open.values()].filter(
      ({ key, order }) => !now.isLoaded(order) && !all.some(({ thing }) => thing.key === key)
    ).length
    if (all.length === 0 && lost === 0 && !isBack && mark && !mark.done) {
      readThroughChat(chat)
      now.onReadThrough()
    }
    const count = (list: readonly Unseen[]): number => now.count(list.map(({ thing }) => thing))
    const above = count(all.filter(({ where }) => where === 'above')) + lost
    now.onNews({
      pin:
        isOut() && first && (isBack || first.where === 'above')
          ? { kind: 'here', at: stored.at, count: count(came), more: isBack }
          : above > 0
            ? { kind: 'new', at: 0, count: above, more: false }
            : null,
      below: count(all.filter(({ where }) => where !== 'above'))
    })
  }
  const lookSoon = (): void => {
    lookTimer ??= setTimeout(look, LOOKS_EVERY_MS)
  }

  const beHere = (isAct: boolean): void => {
    look()
    const now = view
    if (!now?.ready || !stored) {
      return
    }
    const at = Date.now()
    const stayedHere = at - lastTouch <= STAYS_MS
    const moves = isAct || !isOut()
    if (stayedHere && moves) {
      for (const [key, spans] of unsure) {
        see(key, spans)
      }
    }
    if (moves || !stayedHere) {
      unsure = new Map()
    }
    lastTouch = at
    note(now, unseen(now).all)
    if (moves) {
      takeIn(now)
      store({ at, isOut: false })
    }
    lookSoon()
  }

  const away = (): void => {
    lastTouch = Number.NEGATIVE_INFINITY
    unsure = new Map()
    shots = []
  }

  return {
    show(now: ChatPlaceView<Base>): void {
      view = now
      lookSoon()
    },
    /** The pointer moved over the chat. A place that is out of view waits for more than that. */
    touch: (): void => beHere(false),
    /** They scroll, write, or press something: this is where they are. */
    act: (): void => beHere(true),
    /** They press something elsewhere in Bloom, often to leave: until now they were here, when they were at all. */
    pressedElsewhere(): void {
      if (Date.now() - lastTouch <= STAYS_MS) {
        beHere(true)
      }
    },
    scrolled: lookSoon,
    /** Draws the line the pin leads to. `load` while it is in an older page. */
    aim(): 'load' | 'ready' {
      const now = view
      if (!now?.ready) {
        return 'ready'
      }
      sync(now)
      const { all, came } = unseen(now)
      if (isOut()) {
        if (base !== null && !now.reaches(base)) {
          return 'load'
        }
        if (came[0] && !sameLine(came[0])) {
          draw(now, came[0], stored?.at ?? 0)
        }
        return 'ready'
      }
      if ([...open.values()].some(({ order }) => !now.isLoaded(order))) {
        return 'load'
      }
      if (all[0] && !sameLine(all[0])) {
        draw(now, all[0], 0)
      }
      return 'ready'
    },
    /** They went to the line. */
    went(): void {
      shots = []
      // Who goes back did not see it.
      unsure = new Map()
      beHere(true)
      // The rows there are drawn in a moment; the pin goes now.
      view?.onNews({ pin: null, below: 0 })
    },
    /** All of it counts as seen. */
    close(): void {
      if (view?.ready) {
        sync(view)
        takeIn(view, true)
        store({ at: Date.now(), isOut: false })
        unsure = new Map()
      }
      closeChatMark(chat)
      keep()
      look()
    },
    /** Nobody is in front of it. */
    away(): void {
      if (lookTimer !== undefined) {
        look()
      }
      away()
    },
    /** The chat goes out of sight, or Bloom closes: what was touched last is what counts. */
    leave(): void {
      if (lookTimer !== undefined) {
        look()
      }
      clearTimeout(stayTimer)
      stayTimer = undefined
      away()
      keep()
    }
  }
}

export type ChatPlaceKeeper<Base> = ReturnType<typeof createChatPlaceKeeper<Base>>
