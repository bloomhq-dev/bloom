import { createListenerSet } from '#shared/collections/listener-set'
import { isPlainRecord } from '#shared/validation/plain-record'

// Where the person was in each chat, on this device: kept in this app's own storage, never sent to a server.
// It also says whether a chat still has something unseen, so the list's unread sign and the pin in the chat agree.

/** `seen` is the chat's own way to say what was on screen; only the view that wrote it reads it. */
export type ChatLeftOff<Seen = unknown> = {
  at: number
  seen: Seen
  /** New things pushed their place out of view, and they did nothing since. */
  isOut?: boolean
  /** Their place, when they had scrolled up; without it they followed the end. */
  place?: { messageId: string; offset: number; sequence?: number }
}

const PREFIX = 'bloom.chatLeftOff.v1:'
/** Enough for months of chats; the longest ago goes first. */
const KEPT_CHATS = 400

/** The line in the chat: over what came since a time, or without a time over what was never seen. */
export type ChatLine = { at: number; seen: unknown; key: string; from: number }

export type ChatMark = {
  readonly mark: ChatLine
  /** The end was looked at since, so the chat itself is read. */
  readonly looked: boolean
  /** Nothing is unseen; only the line in the text still stands. */
  readonly done: boolean
}

const marks = new Map<string, ChatMark>()
const kept = new Map<string, ChatLeftOff | null>()
const reading = new Map<string, number>()
const changes = createListenerSet()
let prepared = false

function parse(raw: string | null): ChatLeftOff | null {
  try {
    const mark: unknown = raw === null ? null : JSON.parse(raw)
    return isPlainRecord(mark) && typeof mark.at === 'number' && mark.seen !== undefined
      ? // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: the shape is checked above; a view checks its own `seen`.
        (mark as ChatLeftOff)
      : null
  } catch {
    return null
  }
}

/** Once per window: drops the oldest chats, and hears what another window of this app keeps. */
function prepare(): void {
  if (prepared || typeof window === 'undefined') {
    return
  }
  prepared = true
  window.addEventListener('storage', ({ key }) => {
    const chat = key?.startsWith(PREFIX) ? key.slice(PREFIX.length) : null
    if (chat !== null && !reading.has(chat)) {
      kept.delete(chat)
    }
  })
  try {
    const keys = Array.from({ length: localStorage.length }, (_, at) => localStorage.key(at) ?? '')
      .filter((key) => key.startsWith(PREFIX))
      .map((key) => ({ key, at: parse(localStorage.getItem(key))?.at ?? 0 }))
    for (const { key } of keys.sort((a, b) => b.at - a.at).slice(KEPT_CHATS)) {
      localStorage.removeItem(key)
    }
  } catch {}
}

/** The last place written down for this chat, also by an earlier run of the app. */
export function keptChatPlace(chat: string): ChatLeftOff | null {
  prepare()
  let place = kept.get(chat)
  if (place === undefined) {
    place = null
    try {
      place = parse(localStorage.getItem(PREFIX + chat))
    } catch {}
    kept.set(chat, place)
  }
  return place
}

/** For every view of this chat in this window; `keepChatPlace` writes it down. */
export function holdChatPlace(chat: string, place: ChatLeftOff): void {
  prepare()
  kept.set(chat, place)
}

export function keepChatPlace(chat: string, place: ChatLeftOff): void {
  prepare()
  kept.set(chat, place)
  try {
    localStorage.setItem(PREFIX + chat, JSON.stringify(place))
  } catch {}
}

export const subscribeChatLeftOff = changes.subscribe

export const readChatMark = (chat: string): ChatMark | null => marks.get(chat) ?? null

function change(chat: string, next: Partial<ChatMark>): void {
  const before = marks.get(chat)
  if (before) {
    marks.set(chat, { ...before, ...next })
    changes.notify()
  }
}

export function markChatPlace(chat: string, mark: ChatLine): void {
  // A line without a time is drawn for who looks for it: no news.
  marks.set(chat, { mark, looked: mark.at === 0, done: false })
  changes.notify()
}

const toldNews = new Map<string, string>()

/** Something came where it is not in view, while an older line still stands. */
export function newsInChat(chat: string, key: string): void {
  if (toldNews.get(chat) !== key) {
    toldNews.set(chat, key)
    change(chat, { looked: false })
  }
}

export function lookedAtChat(chat: string): void {
  if (marks.get(chat)?.looked === false) {
    change(chat, { looked: true })
  }
}

/** They saw all there is. */
export function readThroughChat(chat: string): void {
  change(chat, { looked: true, done: true })
}

export function closeChatMark(chat: string): void {
  if (marks.delete(chat)) {
    changes.notify()
  }
}

/** A view of this chat has a present reader, until the returned call. */
export function readChat(chat: string): () => void {
  reading.set(chat, (reading.get(chat) ?? 0) + 1)
  changes.notify()
  return () => {
    const left = (reading.get(chat) ?? 1) - 1
    if (left > 0) {
      reading.set(chat, left)
    } else {
      reading.delete(chat)
    }
    changes.notify()
  }
}

/** Something may have come that was not looked at yet, so being on screen does not read the chat. */
export function chatHasUnseen(chat: string): boolean {
  return marks.get(chat)?.looked === false
}

/** The same, with nobody in front of it: news in it is news, though its tab shows. */
export function chatIsLeft(chat: string): boolean {
  return chatHasUnseen(chat) && !reading.has(chat)
}

export const roomLeftOffKey = (roomId: string): string => `room:${roomId}`
