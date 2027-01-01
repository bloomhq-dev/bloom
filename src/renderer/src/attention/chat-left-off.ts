import { createListenerSet } from '#shared/collections/listener-set'
import { isPlainRecord } from '#shared/validation/plain-record'

// Where the person left each chat, on this device: kept in this app's own storage, never sent to a server.
// It also says whether a chat still has something unseen, so the list's unread sign and the line in the chat agree.

/** `seen` is the chat's own way to say what was on screen; only the view that wrote it reads it. */
export type ChatLeftOff<Seen = unknown> = {
  at: number
  seen: Seen
  /** Their place, when they had scrolled up; without it they followed the end. */
  place?: { messageId: string; offset: number; sequence?: number }
}

const PREFIX = 'bloom.chatLeftOff.v1:'
/** Enough for months of chats; the longest ago goes first. */
const KEPT_CHATS = 400

type Entry = {
  mark: ChatLeftOff
  /** The new part was looked at; the line may still stand for a moment. */
  looked: boolean
}

const entries = new Map<string, Entry | null>()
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
      entries.delete(chat)
      changes.notify()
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

function entryOf(chat: string): Entry | null {
  prepare()
  let entry = entries.get(chat)
  if (entry === undefined) {
    let mark: ChatLeftOff | null = null
    try {
      mark = parse(localStorage.getItem(PREFIX + chat))
    } catch {}
    entry = mark && { mark, looked: false }
    entries.set(chat, entry)
  }
  return entry
}

function change(chat: string, entry: Entry | null): void {
  const before = entryOf(chat)
  if (before?.mark === entry?.mark && before?.looked === entry?.looked) {
    return
  }
  entries.set(chat, entry)
  changes.notify()
}

export const subscribeChatLeftOff = changes.subscribe

/** From memory after the first look, so a render never waits on storage. */
export function readChatLeftOff(chat: string): ChatLeftOff | null {
  return entryOf(chat)?.mark ?? null
}

/** What is on screen now, for a start after Bloom closed or stopped without a word. */
export function keepChatSeen(chat: string, mark: ChatLeftOff): void {
  prepare()
  try {
    localStorage.setItem(PREFIX + chat, JSON.stringify(mark))
  } catch {}
}

export function leaveChat(chat: string, mark: ChatLeftOff): void {
  keepChatSeen(chat, mark)
  change(chat, { mark, looked: false })
}

/** The person saw everything new, so the chat is read; its line goes a moment later. */
export function lookedAtChat(chat: string): void {
  const entry = entryOf(chat)
  if (entry) {
    change(chat, { ...entry, looked: true })
  }
}

export function endChatLeftOff(chat: string): void {
  change(chat, null)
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
  const entry = entryOf(chat)
  return entry !== null && !entry.looked
}

/** The same, with nobody in front of it: news in it is news, though its tab shows. */
export function chatIsLeft(chat: string): boolean {
  return chatHasUnseen(chat) && !reading.has(chat)
}

export const roomLeftOffKey = (roomId: string): string => `room:${roomId}`
