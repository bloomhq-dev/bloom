// What came since the reader left a chat: the first new row, and how many things stand below.

import { stageBesideStreamedText } from '#shared/agent-session/view/structured-agent-session-streamed-text-rows'
import { compareAgentJournalPositions } from '#shared/agent-session/journal/agent-session-journal-position'
import type { AgentJournalPosition } from '#shared/agent-session/journal/agent-session-journal-types'
import { isPlainRecord } from '#shared/validation/plain-record'
import { nativeChatRowRendersProse } from '#shared/native-chat/transcript/folding/native-chat-trailing-run'
import { nativeChatSlotKey } from '../../conversation/slots/native-chat-transcript-slot-selection'
import type { NativeChatTranscriptSlot } from '../../conversation/slots/native-chat-transcript-slots'

/** Use journal positions for conversation rows, including folded-turn bars; terminal-backed rows have none and remain unmarked. */
export function nativeChatSlotJournalPosition(
  slot: NativeChatTranscriptSlot
): AgentJournalPosition | undefined {
  if (slot.kind !== 'message' || !(slot.drawsMessage || slot.statusAbove)) {
    return undefined
  }
  // Item notes are as new as the newest note in them, folded ones included.
  let newest = slot.message.journalPosition
  for (const note of slot.itemNotes ?? slot.updates ?? []) {
    const at = note.botItemNote?.position ?? note.journalPosition
    if (at && (!newest || compareAgentJournalPositions(at, newest) > 0)) {
      newest = at
    }
  }
  return newest
}

/** Before every row the journal places: what the reader has read to when no row precedes. */
const BEFORE_EVERY_ROW: AgentJournalPosition = { sequence: -1, index: 0 }

/** The answer that was still being written, which was seen up to a point. */
export type NativeChatCutRow = {
  key: string
  size: number
  before: AgentJournalPosition
  /** How many pixels of the row were drawn. */
  height?: number
  /** Its message, and how many blocks of its text stood complete. */
  text?: { messageId: string; blocks: number }
}

/** Where a reader has read to, kept with the chat. */
export type NativeChatSeen = {
  /** The journal it was read in; a rewind starts another, in which positions mean something else. */
  journal: string
  /** The newest row there was, as a position: that row may have folded away by the return. */
  position: AgentJournalPosition
  cut?: NativeChatCutRow
}

function isPosition(value: unknown): value is AgentJournalPosition {
  return (
    isPlainRecord(value) && typeof value.sequence === 'number' && typeof value.index === 'number'
  )
}

/** Storage can hold anything, and an older or other journal says nothing about this one. */
export function readNativeChatSeen(value: unknown, journal: string): NativeChatSeen | null {
  if (!isPlainRecord(value) || value.journal !== journal || !isPosition(value.position)) {
    return null
  }
  const { position, cut } = value
  return isPlainRecord(cut) &&
    typeof cut.key === 'string' &&
    typeof cut.size === 'number' &&
    isPosition(cut.before)
    ? {
        journal,
        position,
        cut: {
          key: cut.key,
          size: cut.size,
          before: cut.before,
          ...(typeof cut.height === 'number' ? { height: cut.height } : {}),
          ...(isPlainRecord(cut.text) &&
          typeof cut.text.messageId === 'string' &&
          typeof cut.text.blocks === 'number'
            ? { text: { messageId: cut.text.messageId, blocks: cut.text.blocks } }
            : {})
        }
      }
    : { journal, position }
}

function rowSize(slot: NativeChatTranscriptSlot): number {
  return slot.kind === 'message'
    ? JSON.stringify((slot.workRun ?? [slot.message]).map((message) => message.blocks)).length
    : 0
}

function newestRowPosition(
  slots: readonly NativeChatTranscriptSlot[],
  limit?: AgentJournalPosition
): AgentJournalPosition {
  let newest = BEFORE_EVERY_ROW
  for (const slot of slots) {
    const at = nativeChatSlotJournalPosition(slot)
    if (
      at &&
      (!limit || compareAgentJournalPositions(at, limit) < 0) &&
      compareAgentJournalPositions(at, newest) > 0
    ) {
      newest = at
    }
  }
  return newest
}

/** What is drawn of the row that grows: its height, and the blocks of its answer that stand complete. */
export type NativeChatDrawnRow = { height?: number; blocks: number }

/** The row an agent still writes in, by index, or -1. */
export function nativeChatWritingRow(slots: readonly NativeChatTranscriptSlot[]): number {
  // Later user prompts or held sends do not stop the turn’s latest assistant row from growing.
  return slots.findLastIndex(
    (slot) =>
      slot.kind === 'message' &&
      slot.activeTurnIsWorking &&
      slot.message.role !== 'user' &&
      nativeChatSlotJournalPosition(slot) !== undefined
  )
}

/** All of `slots` was on screen. */
export function nativeChatSeenAll(
  slots: readonly NativeChatTranscriptSlot[],
  journal: string,
  drawn: NativeChatDrawnRow = { blocks: 0 }
): NativeChatSeen {
  const writer = slots[nativeChatWritingRow(slots)]
  const at = writer && nativeChatSlotJournalPosition(writer)
  const position = newestRowPosition(slots)
  if (!at || writer.kind !== 'message') {
    return { journal, position }
  }
  const { blocks, height } = drawn
  return {
    journal,
    position,
    cut: {
      key: nativeChatSlotKey(writer),
      size: rowSize(writer),
      before: newestRowPosition(slots, at),
      ...(height === undefined ? {} : { height }),
      ...(blocks > 0 ? { text: { messageId: writer.message.id, blocks } } : {})
    }
  }
}

/** Seen up to this row, and no less than before. */
export function nativeChatSeenTo(
  seen: NativeChatSeen,
  slot: NativeChatTranscriptSlot | undefined
): NativeChatSeen {
  const at = slot && nativeChatSlotJournalPosition(slot)
  return at && compareAgentJournalPositions(at, seen.position) > 0
    ? { journal: seen.journal, position: at }
    : seen
}

export type NativeChatNewRowsMarkerPlacement = {
  /** Key of the row the marker draws in. */
  key: string
  place: 'above-row' | 'above-turn-bar' | 'in-text'
}

export type NativeChatNews = {
  marker: NativeChatNewRowsMarkerPlacement
  /** With `in-text`: after how many blocks of which message. */
  cut?: { messageId: string; blocks: number }
  /** The first row with something new, and how much of it was seen. */
  first: { index: number; height: number }
  /** New messages and cards from each row on, by the row's index. */
  left: readonly number[]
}

function isNews(slot: NativeChatTranscriptSlot, after: AgentJournalPosition): boolean {
  const at = nativeChatSlotJournalPosition(slot)
  return (
    at !== undefined &&
    compareAgentJournalPositions(at, after) > 0 &&
    (slot.kind !== 'message' || slot.message.role !== 'user' || slot.message.from !== undefined)
  )
}

/** Each message is one thing, and so is a card, however many steps it lists. */
function countFrom(slots: readonly NativeChatTranscriptSlot[], first: number): number[] {
  const left: number[] = Array.from({ length: slots.length })
  const cards = new Set<string>()
  let count = 0
  for (let index = slots.length - 1; index >= 0; index -= 1) {
    const slot = slots[index]!
    if (index >= first && slot.kind === 'message') {
      const own = slot.message.role === 'user' && slot.message.from === undefined
      if (slot.turnCardRow) {
        // What the agent says between its steps stands in the card, yet it is a message.
        const card = slot.turnKey ?? ''
        if (nativeChatRowRendersProse(slot.message)) {
          count += 1
        } else if (!cards.has(card)) {
          cards.add(card)
          count += 1
        }
      } else if (slot.drawsMessage && !own) {
        count += 1
      }
      count += (slot.turnDiff ? 1 : 0) + (slot.openedPullRequests ? 1 : 0)
    }
    left[index] = count
  }
  return left
}

const newsOf = new WeakMap<
  readonly NativeChatTranscriptSlot[],
  WeakMap<NativeChatSeen, { news: NativeChatNews | null }>
>()

/** Place above the first new row, or its turn bar when the two lines would otherwise touch. */
export function nativeChatNews(
  all: readonly NativeChatTranscriptSlot[],
  seen: NativeChatSeen | null
): NativeChatNews | null {
  if (seen === null) {
    return null
  }
  const { position, cut } = seen
  // Only the cut answer's own growth is news that moves no row.
  const slots = cut ? all : stageBesideStreamedText(all)
  const known = newsOf.get(slots) ?? new WeakMap<NativeChatSeen, { news: NativeChatNews | null }>()
  const found = known.get(seen) ?? { news: findNews(slots, position, cut) }
  known.set(seen, found)
  newsOf.set(slots, known)
  return found.news
}

function findNews(
  slots: readonly NativeChatTranscriptSlot[],
  position: AgentJournalPosition,
  cut: NativeChatCutRow | undefined
): NativeChatNews | null {
  const written = cut ? slots.findIndex((slot) => nativeChatSlotKey(slot) === cut.key) : -1
  const row = slots[written]
  const grew = cut !== undefined && row !== undefined && rowSize(row) !== cut.size
  if (cut?.text && grew && row.kind === 'message' && row.message.id === cut.text.messageId) {
    return {
      marker: { key: cut.key, place: 'in-text' },
      cut: cut.text,
      first: { index: written, height: cut.height ?? 0 },
      left: countFrom(slots, written)
    }
  }
  const after = cut && (grew || row === undefined) ? cut.before : position
  const index = slots.findIndex((slot) => isNews(slot, after))
  const first = slots[index]
  if (!first) {
    return null
  }
  const before = slots[index - 1]
  const news = {
    first: { index, height: grew && index === written ? (cut?.height ?? 0) : 0 },
    left: countFrom(slots, index)
  }
  return before?.kind === 'message' &&
    before.status &&
    !before.statusAbove &&
    !before.turnDiff &&
    !before.openedPullRequests
    ? { marker: { key: nativeChatSlotKey(before), place: 'above-turn-bar' }, ...news }
    : { marker: { key: nativeChatSlotKey(first), place: 'above-row' }, ...news }
}
