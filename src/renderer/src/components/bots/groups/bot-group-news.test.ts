import { describe, expect, it } from 'vitest'
import type { BotGroupRoomRow } from '#shared/bots/groups/bot-group-room-order'
import {
  botGroupNews,
  botGroupReaches,
  botGroupSeen,
  botGroupThings,
  readBotGroupSeen
} from './bot-group-news'

type Turn = BotGroupRoomRow['turns'][number]

const turn = (operationId: string, reply?: string | null): Turn => ({
  operationId,
  botId: 'b',
  botName: 'Bot',
  avatar: null,
  agent: 'claude',
  sessionId: `s-${operationId}`,
  ...(reply === undefined ? {} : { reply, outcome: 'success' })
})

const row = (
  sequence: number,
  author: 'owner' | 'bot',
  turns: Turn[] = [],
  extra: Partial<BotGroupRoomRow> = {}
): BotGroupRoomRow => ({
  id: `r${sequence}`,
  groupId: 'g',
  sequence,
  createdAt: sequence,
  text: 'x',
  author: author === 'owner' ? { kind: 'owner' } : { kind: 'bot', id: 'b', name: 'Bot' },
  turns,
  ...extra
})

const things = (rows: BotGroupRoomRow[]) => botGroupThings(rows, () => undefined)

describe('what came in a room', () => {
  it('finds an answer inside a row that was on screen', () => {
    const left = botGroupSeen(things([row(1, 'owner', [turn('a', 'yes'), turn('b')])]))
    const now = [
      row(1, 'owner', [turn('a', 'yes'), turn('b', 'also yes')]),
      row(2, 'bot', [turn('c', 'more')])
    ]
    expect(botGroupNews(things(now), left, now.length)).toMatchObject({
      key: 'b',
      row: 0,
      left: [2, 1]
    })
  })

  it('still knows its place when an answer moved to a line of its own below', () => {
    const left = botGroupSeen(things([row(1, 'owner', [turn('a')]), row(2, 'owner')]))
    const now = [
      row(1, 'owner'),
      row(2, 'owner'),
      row(2, 'bot', [turn('a', 'late')], { id: 'reply:a', detached: true })
    ]
    expect(botGroupNews(things(now), left, now.length)).toMatchObject({ key: 'a', row: 2 })
  })

  it('does not count the person’s own post, a quiet turn, or older pages', () => {
    const shown = [row(5, 'owner', [turn('a', 'yes')])]
    const left = botGroupSeen(things(shown))
    const now = [
      row(3, 'bot', [turn('old', 'long ago')]),
      ...shown,
      row(6, 'bot', [turn('q', null)]),
      row(7, 'owner')
    ]
    expect(botGroupNews(things(now), left, now.length)).toBeNull()
  })

  it('asks for older pages until something known is there', () => {
    const left = botGroupSeen(things([row(1, 'owner')]))
    const later = things([row(40, 'bot', [turn('z', 'new')])])
    expect(botGroupReaches(later, left, true)).toBe(false)
    expect(botGroupReaches(later, left, false)).toBe(true)
    expect(botGroupReaches([...things([row(1, 'owner')]), ...later], left, true)).toBe(true)
  })

  it('takes the cut of a growing answer through storage, and nothing broken', () => {
    const drawn = new Map([['a', { cut: { messageId: 'm', blocks: 2 }, height: 90 }]])
    const left = botGroupSeen(things([row(1, 'owner', [turn('a')])]), drawn)
    const read = readBotGroupSeen(JSON.parse(JSON.stringify(left)))
    const now = [row(1, 'owner', [turn('a', 'done')])]
    expect(botGroupNews(things(now), read, 1)).toMatchObject({
      cut: { messageId: 'm', blocks: 2 },
      height: 90
    })
    expect(readBotGroupSeen({ things: 'no' })).toBeNull()
  })
})
