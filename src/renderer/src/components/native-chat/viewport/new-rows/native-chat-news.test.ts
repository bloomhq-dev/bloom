import { describe, expect, it } from 'vitest'
import type { NativeChatTranscriptSlot } from '../../conversation/slots/native-chat-transcript-slots'
import {
  nativeChatNews,
  nativeChatSeenAll,
  nativeChatSeenTo,
  readNativeChatSeen
} from './native-chat-news'

type Extra = Partial<Extract<NativeChatTranscriptSlot, { kind: 'message' }>>

function slot(
  sequence: number,
  text: string,
  { role = 'assistant', ...extra }: Extra & { role?: 'user' | 'assistant' } = {}
): NativeChatTranscriptSlot {
  return {
    kind: 'message',
    message: {
      id: `m${sequence}`,
      role,
      blocks: [{ type: 'text', text }],
      timestamp: sequence,
      source: 'transcript',
      journalPosition: { sequence, index: 0 }
    },
    turnKey: 't',
    activeTurnIsWorking: false,
    trailingRun: false,
    receipt: undefined,
    status: undefined,
    folded: false,
    drawsMessage: true,
    turnFolds: false,
    turnDiff: undefined,
    estimatedHeight: 20,
    ...extra
  }
}

const cardRow: Extra['turnCardRow'] = {
  first: false,
  last: false,
  clock: { messageAt: null, hours: [] }
}

const step = (sequence: number): NativeChatTranscriptSlot => {
  const made = slot(sequence, '', { turnCardRow: cardRow })
  return made.kind === 'message'
    ? {
        ...made,
        message: {
          ...made.message,
          blocks: [{ type: 'tool-call', name: 'Bash', input: {} }]
        }
      }
    : made
}

describe('what came since the reader left', () => {
  const before = [slot(1, 'Hi', { role: 'user' }), slot(2, 'Hello')]

  it('starts at the first row after the place, and older pages do not move it', () => {
    const seen = nativeChatSeenAll(before, 'j')
    expect(nativeChatNews(before, seen)).toBeNull()
    const after = [...before, slot(3, 'New'), slot(4, 'Newer')]
    expect(nativeChatNews(after, seen)?.marker).toEqual({ key: 'm3', place: 'above-row' })
    const paged = [slot(-1, 'Old'), slot(0, 'Older'), ...after]
    expect(nativeChatNews(paged, seen)?.marker.key).toBe('m3')
  })

  it('counts messages and cards, not the steps of a card or the person’s own words', () => {
    const seen = nativeChatSeenAll(before, 'j')
    const rows = [
      ...before,
      step(3),
      step(4),
      slot(5, 'Between steps', { turnCardRow: cardRow }),
      step(6),
      slot(7, 'Sent from the phone', { role: 'user' }),
      slot(8, 'Done', { turnDiff: { files: [], added: 1, removed: 0, truncated: false } })
    ]
    // The card, what was said in it, the answer and its changed files.
    expect(nativeChatNews(rows, seen)?.left).toEqual([4, 4, 4, 4, 4, 3, 2, 2])
  })

  it('cuts a growing answer after the blocks that stood complete', () => {
    const writing = [...before, slot(3, 'One\n\nTw', { activeTurnIsWorking: true })]
    const seen = nativeChatSeenAll(writing, 'j', { blocks: 1, height: 40 })
    expect(nativeChatNews(writing, seen)).toBeNull()
    const grown = [...before, slot(3, 'One\n\nTwo\n\nThree')]
    expect(nativeChatNews(grown, seen)).toMatchObject({
      marker: { key: 'm3', place: 'in-text' },
      cut: { messageId: 'm3', blocks: 1 },
      first: { index: 2, height: 40 }
    })
    // Without a whole block on screen, all of the answer is new.
    expect(nativeChatNews(grown, nativeChatSeenAll(writing, 'j'))?.marker).toEqual({
      key: 'm3',
      place: 'above-row'
    })
  })

  it('moves on only as far as the reader came', () => {
    const seen = nativeChatSeenAll(before, 'j')
    const after = [...before, slot(3, 'a'), slot(4, 'b')]
    expect(nativeChatNews(after, nativeChatSeenTo(seen, after[2]))?.marker.key).toBe('m4')
    expect(nativeChatSeenTo(seen, after[0])).toBe(seen)
  })

  it('reads what was stored, but not for another journal or from broken storage', () => {
    const seen = nativeChatSeenAll([...before, slot(3, 'x', { activeTurnIsWorking: true })], 'j', {
      blocks: 2,
      height: 40
    })
    expect(readNativeChatSeen(JSON.parse(JSON.stringify(seen)), 'j')).toEqual(seen)
    expect(readNativeChatSeen(seen, 'after a rewind')).toBeNull()
    expect(readNativeChatSeen({ journal: 'j', position: 'no' }, 'j')).toBeNull()
  })
})
