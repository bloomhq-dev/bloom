import { describe, expect, it } from 'vitest'
import type { NativeChatTranscriptSlot } from '../../conversation/slots/native-chat-transcript-slots'
import {
  nativeChatBase,
  nativeChatCount,
  nativeChatIsFresh,
  nativeChatLine,
  nativeChatLineAt,
  nativeChatThings,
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

describe('the rows of a chat', () => {
  const before = [slot(1, 'Hi', { role: 'user' }), slot(2, 'Hello')]

  it('tells what came after a place, and older pages are not new', () => {
    const base = nativeChatBase(before, 'j')
    const rows = [slot(-1, 'Old'), ...before, slot(3, 'New'), slot(4, 'Newer')]
    const fresh = nativeChatThings(rows).filter(nativeChatIsFresh(rows, base))
    expect(fresh.map(({ key }) => key)).toEqual(['m3', 'm4'])
  })

  it('finds the line again when older pages came over it', () => {
    const rows = [...before, slot(3, 'New'), slot(4, 'Newer')]
    const line = nativeChatLineAt(rows, 'j', 2, 0)
    const paged = [slot(-1, 'Old'), slot(0, 'Older'), ...rows]
    expect(nativeChatLine(paged, line, 'j')?.marker).toEqual({ key: 'm3', place: 'above-row' })
    expect(nativeChatLine(paged, line, 'after a rewind')).toBeNull()
  })

  it('draws the line in an answer after the blocks that were seen', () => {
    const rows = [...before, slot(3, 'One\n\nTwo\n\nThree')]
    expect(nativeChatLine(rows, nativeChatLineAt(rows, 'j', 2, 1), 'j')).toMatchObject({
      marker: { key: 'm3', place: 'in-text' },
      cut: { messageId: 'm3', blocks: 1 }
    })
  })

  it('counts messages and cards, not the steps of a card or the person’s own words', () => {
    const rows = [
      step(3),
      step(4),
      slot(5, 'Between steps', { turnCardRow: cardRow }),
      step(6),
      slot(7, 'Sent from the phone', { role: 'user' }),
      slot(8, 'Done', { turnDiff: { files: [], added: 1, removed: 0, truncated: false } })
    ]
    // The card, what was said in it, the answer and its changed files.
    expect(nativeChatCount(rows)).toBe(4)
  })

  it('reads a place from storage, also one of Bloom before this, but not of another journal', () => {
    const base = nativeChatBase(before, 'j')
    expect(readNativeChatSeen(JSON.parse(JSON.stringify({ base, open: [] })), 'j')).toEqual({
      base,
      open: []
    })
    expect(readNativeChatSeen(base, 'j')).toEqual({ base, open: [] })
    expect(readNativeChatSeen({ base, open: [] }, 'after a rewind')).toBeNull()
    expect(readNativeChatSeen({ journal: 'j', position: 'no' }, 'j')).toBeNull()
  })
})
