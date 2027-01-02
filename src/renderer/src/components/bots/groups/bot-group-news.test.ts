import { describe, expect, it } from 'vitest'
import type { BotGroupRoomRow } from '#shared/bots/groups/bot-group-room-order'
import {
  botGroupBase,
  botGroupIsFresh,
  botGroupLine,
  botGroupReaches,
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

const fresh = (rows: BotGroupRoomRow[], base: string[]) =>
  things(rows)
    .filter(botGroupIsFresh(things(rows), base))
    .map(({ key, own }) => (own ? `own ${key}` : key))

describe('what came in a room', () => {
  it('finds an answer that lands between older lines', () => {
    const base = botGroupBase(things([row(1, 'owner', [turn('a', 'yes')]), row(2, 'owner')]))
    const now = [
      row(1, 'owner', [turn('a', 'yes'), turn('b', 'also yes')]),
      row(2, 'owner'),
      row(3, 'bot', [turn('c', 'more')])
    ]
    expect(fresh(now, base)).toEqual(['b', 'c'])
  })

  it('takes the line along when an answer moved to a line of its own below', () => {
    const now = [
      row(1, 'owner'),
      row(2, 'owner'),
      row(2, 'bot', [turn('a', 'late')], { id: 'reply:a', detached: true })
    ]
    expect(botGroupLine(things(now), { key: 'a' })).toMatchObject({ key: 'a', row: 2 })
    expect(botGroupLine(things(now), { key: 'gone' })).toBeNull()
  })

  it('does not take a quiet turn or older pages for news, and knows the person’s own post', () => {
    const shown = [row(5, 'owner', [turn('a', 'yes')])]
    const now = [
      row(3, 'bot', [turn('old', 'long ago')]),
      ...shown,
      row(6, 'bot', [turn('q', null)]),
      row(7, 'owner')
    ]
    const found = fresh(now, botGroupBase(things(shown)))
    expect(found).toContain('own r7')
    expect(found).not.toContain('old')
  })

  it('asks for older pages until something known is there', () => {
    const base = botGroupBase(things([row(1, 'owner')]))
    const later = things([row(40, 'bot', [turn('z', 'new')])])
    expect(botGroupReaches(later, base, true)).toBe(false)
    expect(botGroupReaches(later, base, false)).toBe(true)
    expect(botGroupReaches([...things([row(1, 'owner')]), ...later], base, true)).toBe(true)
  })

  it('reads what Bloom kept before this, and nothing broken', () => {
    expect(
      readBotGroupSeen({
        things: [
          ['a', 'done'],
          ['b', '3:40']
        ],
        heights: { b: 90 }
      })
    ).toMatchObject({ base: ['a', 'b'], open: [{ key: 'b', size: '3:40', spans: [[0, 90]] }] })
    expect(readBotGroupSeen({ things: 'no' })).toBeNull()
  })
})
