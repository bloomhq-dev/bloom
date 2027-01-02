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

/** Enough to find the place again when lines above it moved; older things count as seen. */
const KEPT_THINGS = 60

/** One post, answer or card of a room. */
export type BotGroupThing = {
  key: string
  /** The row it stands in. */
  row: number
  /** How far it was: an answer that was still being written is new once this changed. */
  state: string
  running: boolean
  /** The person's own post, which is no news to them. */
  own: boolean
}

export type BotGroupCut = { messageId: string; blocks: number }

export type BotGroupSeen = {
  things: [key: string, state: string][]
  /** The answers that were being written, and how much of them was seen. */
  cuts?: Record<string, BotGroupCut>
  /** How many pixels of each of them were drawn. */
  heights?: Record<string, number>
}

/** What is drawn of an answer that is still being written. */
export type BotGroupDrawn = { cut: BotGroupCut | null; height: number }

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
              state: DONE,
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
      const last = running ? journalItems.at(-1) : undefined
      things.push({
        key: turn.operationId,
        row: index,
        state: running
          ? `${journalItems.length}:${last ? JSON.stringify(last.body).length : 0}`
          : DONE,
        running,
        own: false
      })
    }
    for (const ask of row.remoteAsks ?? []) {
      things.push({
        key: ask.requestId,
        row: index,
        state: ask.reply ? DONE : '',
        running: !ask.reply,
        own: false
      })
    }
    return things
  })
}

/** The first `count` things were on screen; all of them without it. */
export function botGroupSeen(
  things: readonly BotGroupThing[],
  drawn: ReadonlyMap<string, BotGroupDrawn> = new Map(),
  count = things.length
): BotGroupSeen {
  const seen = things.slice(Math.max(0, count - KEPT_THINGS), count)
  const written = seen.flatMap(({ key }) => {
    const part = drawn.get(key)
    return part ? [[key, part] as const] : []
  })
  const cuts = written.flatMap(([key, { cut }]) => (cut ? [[key, cut] as const] : []))
  return {
    things: seen.map(({ key, state }) => [key, state]),
    ...(cuts.length ? { cuts: Object.fromEntries(cuts) } : {}),
    ...(written.length
      ? { heights: Object.fromEntries(written.map(([key, { height }]) => [key, height])) }
      : {})
  }
}

export function readBotGroupSeen(value: unknown): BotGroupSeen | null {
  if (!isPlainRecord(value) || !Array.isArray(value.things)) {
    return null
  }
  const things = value.things.filter(
    (thing): thing is [string, string] =>
      Array.isArray(thing) && typeof thing[0] === 'string' && typeof thing[1] === 'string'
  )
  const cuts = isPlainRecord(value.cuts)
    ? Object.entries(value.cuts).flatMap(([key, cut]) =>
        isPlainRecord(cut) && typeof cut.messageId === 'string' && typeof cut.blocks === 'number'
          ? [[key, { messageId: cut.messageId, blocks: cut.blocks }] as const]
          : []
      )
    : []
  const heights = isPlainRecord(value.heights)
    ? Object.entries(value.heights).filter(
        (entry): entry is [string, number] => typeof entry[1] === 'number'
      )
    : []
  return { things, cuts: Object.fromEntries(cuts), heights: Object.fromEntries(heights) }
}

export type BotGroupNews = {
  /** The line stands over this thing, or in its answer. */
  key: string
  row: number
  cut?: BotGroupCut
  /** How much of it was drawn when it was seen. */
  height: number
  /** New things from each row on, by the row's index. */
  left: readonly number[]
}

/** Whether the loaded page goes back to something that was seen. */
export function botGroupReaches(
  things: readonly BotGroupThing[],
  seen: BotGroupSeen | null,
  hasEarlier: boolean
): boolean {
  if (seen === null || !hasEarlier || seen.things.length === 0) {
    return true
  }
  const known = new Set(seen.things.map(([key]) => key))
  return things.some(({ key }) => known.has(key))
}

export function botGroupNews(
  things: readonly BotGroupThing[],
  seen: BotGroupSeen | null,
  rows: number
): BotGroupNews | null {
  if (seen === null) {
    return null
  }
  const known = new Map(seen.things)
  const from = things.findIndex(({ key }) => known.has(key))
  // Before the oldest thing remembered, everything was seen.
  const fresh = things
    .slice(Math.max(0, from))
    .filter(({ key, state, own }) => !own && known.get(key) !== state)
  const first = fresh[0]
  if (!first) {
    return null
  }
  const left: number[] = Array.from({ length: rows }, () => 0)
  for (const { row } of fresh) {
    left[row] = (left[row] ?? 0) + 1
  }
  for (let row = rows - 2; row >= 0; row -= 1) {
    left[row] = (left[row] ?? 0) + (left[row + 1] ?? 0)
  }
  const cut = known.has(first.key) ? seen.cuts?.[first.key] : undefined
  const height = seen.heights?.[first.key] ?? 0
  return { key: first.key, row: first.row, height, left, ...(cut && cut.blocks > 0 ? { cut } : {}) }
}
