import type { BotGroupLiveReader } from '#shared/bots/groups/bot-group-journal'
// What came in a room since the person was there last. A late answer can land between older lines and a turn can move
// to its answer's line, so a room is remembered by the things last on screen, not by a position.

import {
  botGroupTurnHasSavedEnd,
  readBotGroupDisplayTurn,
  type BotGroupTurn
} from '#shared/bots/groups/bot-group'
import { isOwnLine, type BotGroupRoomRow } from '#shared/bots/groups/bot-group-room-order'
import { isPlainRecord } from '#shared/validation/plain-record'
import type { ChatThing } from '../../native-chat/viewport/new-rows/chat-place-keeper'
import {
  readChatSeen,
  type ChatSeen,
  type OpenThing
} from '../../native-chat/viewport/new-rows/chat-seen'

/** Enough to find the place again when lines above it moved; older things count as seen. */
const KEPT_THINGS = 60

/** One post, answer or card of a room. */
export type BotGroupThing = ChatThing

/** The things there were. */
export type BotGroupBase = string[]

/** Where the line stands: over a thing, or in its answer after so many blocks. */
export type BotGroupLineAt = { key: string; cut?: BotGroupCut }
export type BotGroupCut = { messageId: string; blocks: number }

const DONE = 'done'

function drawsNothing(row: BotGroupRoomRow, turn: BotGroupTurn): boolean {
  return (
    isOwnLine(row) && turn.reply === null && turn.outcome === 'success' && turn.answer === undefined
  )
}

export function botGroupThings(
  rows: readonly BotGroupRoomRow[],
  reader: (sessionId: string) => BotGroupLiveReader | undefined
): BotGroupThing[] {
  return rows.flatMap((row, index) => {
    const owner = row.author.kind === 'owner'
    const line = !owner && row.turns.length === 1
    const things: BotGroupThing[] =
      row.detached || line
        ? []
        : [
            {
              key: row.id,
              row: index,
              order: row.sequence,
              size: () => DONE,
              running: false,
              own: owner && row.memorySource === undefined
            }
          ]
    for (const saved of row.turns) {
      const { turn, journalItems } = readBotGroupDisplayTurn(saved, reader(saved.sessionId))
      if (drawsNothing(row, turn)) {
        continue
      }
      const running = !botGroupTurnHasSavedEnd(turn) && !turn.revoked && turn.error === undefined
      const size = (): string => {
        const last = running ? journalItems.at(-1) : undefined
        return running
          ? `${journalItems.length}:${last ? JSON.stringify(last.body).length : 0}`
          : DONE
      }
      things.push({
        key: turn.operationId,
        row: index,
        order: row.sequence,
        size,
        running,
        own: false
      })
    }
    for (const ask of row.remoteAsks ?? []) {
      things.push({
        key: ask.requestId,
        row: index,
        order: row.sequence,
        size: () => (ask.reply ? DONE : ''),
        running: !ask.reply,
        own: false
      })
    }
    return things
  })
}

export const botGroupBase = (things: readonly BotGroupThing[]): BotGroupBase =>
  things.slice(-KEPT_THINGS).map(({ key }) => key)

const isBase = (value: unknown): value is BotGroupBase =>
  Array.isArray(value) && value.every((key) => typeof key === 'string')

export function readBotGroupSeen(value: unknown): ChatSeen<BotGroupBase> | null {
  const seen = readChatSeen(value, (base) => (isBase(base) ? base : null))
  if (seen || !isPlainRecord(value) || !Array.isArray(value.things)) {
    return seen
  }
  // Bloom before this kept the things with how far they were, and the height of what was being written.
  const things = value.things.filter(
    (thing): thing is [string, string] =>
      Array.isArray(thing) && typeof thing[0] === 'string' && typeof thing[1] === 'string'
  )
  const heights = isPlainRecord(value.heights) ? value.heights : {}
  return {
    base: things.map(([key]) => key),
    open: things.flatMap(([key, size]): OpenThing[] => {
      const height = heights[key]
      return size !== DONE && typeof height === 'number'
        ? [{ key, order: 0, size, height, spans: [[0, height]], stood: height }]
        : []
    })
  }
}

/** Whether the loaded page goes back to something that was there. */
export function botGroupReaches(
  things: readonly BotGroupThing[],
  base: BotGroupBase,
  hasEarlier: boolean
): boolean {
  if (!hasEarlier || base.length === 0) {
    return true
  }
  const known = new Set(base)
  return things.some(({ key }) => known.has(key))
}

/** What came after `base`. Before the oldest thing in it, everything was there. */
export function botGroupIsFresh(
  things: readonly BotGroupThing[],
  base: BotGroupBase
): (thing: BotGroupThing) => boolean {
  const known = new Set(base)
  const from = things.findIndex(({ key }) => known.has(key))
  const fresh = new Set(
    things
      .slice(Math.max(0, from))
      .filter(({ key }) => !known.has(key))
      .map(({ key }) => key)
  )
  return ({ key }) => fresh.has(key)
}

/** Finds the line again; an answer that moved to a line of its own takes it along. */
export function botGroupLine(
  things: readonly BotGroupThing[],
  value: unknown
): (BotGroupLineAt & { row: number }) | null {
  if (!isPlainRecord(value)) {
    return null
  }
  const thing = things.find(({ key }) => key === value.key)
  // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: only a room's reader makes one, in this window.
  return thing ? { ...(value as BotGroupLineAt), row: thing.row } : null
}
