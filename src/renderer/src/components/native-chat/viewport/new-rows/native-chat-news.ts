// The rows of a chat as things a person sees, and the row the line stands over.

import { compareAgentJournalPositions } from '#shared/agent-session/journal/agent-session-journal-position'
import type { AgentJournalPosition } from '#shared/agent-session/journal/agent-session-journal-types'
import { isPlainRecord } from '#shared/validation/plain-record'
import { nativeChatRowRendersProse } from '#shared/native-chat/transcript/folding/native-chat-trailing-run'
import { nativeChatSlotKey } from '../../conversation/slots/native-chat-transcript-slot-selection'
import type { NativeChatTranscriptSlot } from '../../conversation/slots/native-chat-transcript-slots'
import type { ChatThing } from './chat-place-keeper'
import { readChatSeen, type ChatSeen } from './chat-seen'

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

/** Before every row the journal places. */
const BEFORE_EVERY_ROW: AgentJournalPosition = { sequence: -1, index: 0 }

/** What there was in a chat: the journal it was read in, and its newest row. A rewind starts another journal. */
export type NativeChatBase = { journal: string; position: AgentJournalPosition }

/** Where the line stands: over the first row after `before`, or in that row's text after so many blocks. */
export type NativeChatLineAt = {
  journal: string
  before: AgentJournalPosition
  text?: { key: string; messageId: string; blocks: number }
}

function isPosition(value: unknown): value is AgentJournalPosition {
  return (
    isPlainRecord(value) && typeof value.sequence === 'number' && typeof value.index === 'number'
  )
}

/** An older or other journal says nothing about this one. */
export function readNativeChatSeen(
  value: unknown,
  journal: string
): ChatSeen<NativeChatBase> | null {
  const readBase = (base: unknown): NativeChatBase | null =>
    isPlainRecord(base) && base.journal === journal && isPosition(base.position)
      ? { journal, position: base.position }
      : null
  // Bloom before this kept only how far they had read.
  return readChatSeen(value, readBase) ?? readChatSeen({ base: value, open: [] }, readBase)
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

/** The row an agent still writes in, by index, or -1. */
function writingRow(slots: readonly NativeChatTranscriptSlot[]): number {
  // Later user prompts or held sends do not stop the turn’s latest assistant row from growing.
  return slots.findLastIndex(
    (slot) =>
      slot.kind === 'message' &&
      slot.activeTurnIsWorking &&
      slot.message.role !== 'user' &&
      nativeChatSlotJournalPosition(slot) !== undefined
  )
}

const thingsOf = new WeakMap<readonly NativeChatTranscriptSlot[], readonly ChatThing[]>()

export function nativeChatThings(slots: readonly NativeChatTranscriptSlot[]): readonly ChatThing[] {
  const known = thingsOf.get(slots)
  if (known) {
    return known
  }
  const writing = writingRow(slots)
  const things = slots.flatMap((slot, row): ChatThing[] => {
    const position = nativeChatSlotJournalPosition(slot)
    let size: number | undefined
    return position
      ? [
          {
            key: nativeChatSlotKey(slot),
            row,
            order: position.sequence,
            own:
              slot.kind === 'message' &&
              slot.message.role === 'user' &&
              slot.message.from === undefined,
            running: row === writing,
            size: () => (size ??= rowSize(slot))
          }
        ]
      : []
  })
  thingsOf.set(slots, things)
  return things
}

export const nativeChatBase = (
  slots: readonly NativeChatTranscriptSlot[],
  journal: string
): NativeChatBase => ({ journal, position: newestRowPosition(slots) })

export const nativeChatIsFresh =
  (slots: readonly NativeChatTranscriptSlot[], { position }: NativeChatBase) =>
  ({ row }: ChatThing): boolean => {
    const slot = slots[row]
    const at = slot && nativeChatSlotJournalPosition(slot)
    return at !== undefined && compareAgentJournalPositions(at, position) > 0
  }

/** The line over this row, or in its text. */
export function nativeChatLineAt(
  slots: readonly NativeChatTranscriptSlot[],
  journal: string,
  row: number,
  blocks: number
): NativeChatLineAt {
  const slot = slots[row]
  const at = slot && nativeChatSlotJournalPosition(slot)
  return {
    journal,
    before: newestRowPosition(slots, at),
    ...(blocks > 0 && slot?.kind === 'message'
      ? { text: { key: nativeChatSlotKey(slot), messageId: slot.message.id, blocks } }
      : {})
  }
}

export type NativeChatNewRowsMarkerPlacement = {
  /** Key of the row the marker draws in. */
  key: string
  place: 'above-row' | 'above-turn-bar' | 'in-text'
}

export type NativeChatLine = {
  /** Without this in the loaded rows, the first of them only looks like the place. */
  before: AgentJournalPosition
  marker: NativeChatNewRowsMarkerPlacement
  /** With `in-text`: after how many blocks of which message. */
  cut?: { messageId: string; blocks: number }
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
export function nativeChatCount(slots: readonly NativeChatTranscriptSlot[]): number {
  const cards = new Set<string>()
  let count = 0
  for (const slot of slots) {
    if (slot.kind !== 'message') {
      continue
    }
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
  return count
}

/** Finds the line again: over its row, or over the turn bar above it when the two lines would otherwise touch. */
export function nativeChatLine(
  slots: readonly NativeChatTranscriptSlot[],
  value: unknown,
  journal: string
): NativeChatLine | null {
  if (!isPlainRecord(value) || value.journal !== journal || !isPosition(value.before)) {
    return null
  }
  // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: only `nativeChatLineAt` makes one, in this window.
  const { before, text } = value as NativeChatLineAt
  const cutRow = text && slots.find((slot) => nativeChatSlotKey(slot) === text.key)
  if (text && cutRow?.kind === 'message' && cutRow.message.id === text.messageId) {
    return {
      before,
      marker: { key: text.key, place: 'in-text' },
      cut: { messageId: text.messageId, blocks: text.blocks }
    }
  }
  const index = slots.findIndex((slot) => isNews(slot, before))
  const first = slots[index]
  if (!first) {
    return null
  }
  const above = slots[index - 1]
  return above?.kind === 'message' &&
    above.status &&
    !above.statusAbove &&
    !above.turnDiff &&
    !above.openedPullRequests
    ? { before, marker: { key: nativeChatSlotKey(above), place: 'above-turn-bar' } }
    : { before, marker: { key: nativeChatSlotKey(first), place: 'above-row' } }
}
