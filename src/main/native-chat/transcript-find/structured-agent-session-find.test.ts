import { expect, it } from 'vitest'
import type {
  AgentJournalItemBody,
  AgentJournalMessageItem
} from '#shared/agent-session/journal/agent-session-journal-types'
import type { NativeChatFindInput } from '#shared/native-chat/find/native-chat-session-find'
import { FindParams } from '#shared/rpc-contract/structured-agent-session/structured-agent-session-params'
import { findTextMatchRanges } from '#shared/text-search/text-match-ranges'
import { findInStructuredAgentSession } from './structured-agent-session-find'
import { findJournal } from './structured-agent-session-find.test-fixture'

it('keeps host occurrences aligned with text ranges when clients use different I folding', async () => {
  const journal = findJournal()
  try {
    const text = '🤖 ıx ix'
    journal.say(1, 'assistant', text)
    const firstHit = async (foldSearchVariants: true | 'turkish-i') => {
      const { sessionId, ...request } = FindParams.parse({
        sessionId: 'shared-find',
        query: 'ix',
        foldSearchVariants,
        index: 0
      })
      const { match, totalMatches } = await findInStructuredAgentSession(
        journal.reads,
        sessionId,
        request
      )
      const ranges = findTextMatchRanges(text, request.query, request)
      return { totalMatches, first: match && ranges[match.occurrence] }
    }
    expect(await firstHit(true)).toEqual({ totalMatches: 1, first: { start: 6, end: 8 } })
    expect(await firstHit('turkish-i')).toEqual({ totalMatches: 2, first: { start: 3, end: 5 } })
  } finally {
    journal.db.close()
  }
})

const resolved = {
  state: 'resolved' as const,
  selectedOptionId: null,
  resolvedBy: 'desktop-renderer',
  resolvedAt: 1
}

function userMessage(fields: Partial<AgentJournalMessageItem>, text = 'Find the lighthouse') {
  return { kind: 'message' as const, role: 'user' as const, blocks: textBlocks(text), ...fields }
}
const textBlocks = (text: string) => [{ type: 'text' as const, text }]

const OWN_ROWS: [name: string, body: AgentJournalItemBody][] = [
  ['typed in the app', userMessage({ typedBy: { by: 'host' } })],
  ['from before Bloom kept who typed', userMessage({})],
  ['from the phone', userMessage({ typedBy: { by: 'device', deviceId: 'phone' } })],
  [
    'from another computer of the same account',
    userMessage({
      typedBy: { by: 'device', deviceId: 'd', account: 'Me', accountId: 'me', own: true }
    })
  ],
  [
    'the goal of a take-over',
    userMessage(
      { origin: 'took-over', tookOver: { workspace: 'lamp', goal: 'Paint the lighthouse' } },
      'Bloom hands over'
    )
  ],
  [
    'an answer to a question',
    {
      kind: 'question',
      question: 'Which building?',
      options: [],
      questions: [{ id: 'q', question: 'Which building?', options: [], multiSelect: false }],
      resolution: {
        ...resolved,
        answers: [{ questionId: 'q', optionIds: [], other: 'The lighthouse' }]
      }
    }
  ],
  [
    'words with a refusal',
    {
      kind: 'approval',
      title: 'Run',
      detail: null,
      options: [],
      resolution: { ...resolved, feedback: 'Not the lighthouse' }
    }
  ],
  [
    'a comment on an item',
    {
      kind: 'bot-item-note',
      noteId: 'n1',
      by: 'owner',
      entries: [
        {
          uid: 'i',
          number: 1,
          title: 'Coast',
          status: 'planned',
          event: 'commented',
          text: 'Use the **lighthouse** photo'
        }
      ]
    }
  ]
]

const OTHER_ROWS: [name: string, body: AgentJournalItemBody][] = [
  [
    'the agent',
    { kind: 'message', role: 'assistant', blocks: textBlocks('The lighthouse is done') }
  ],
  [
    'mail from a worker',
    userMessage({
      from: {
        kind: 'agent',
        senders: [
          {
            party: { address: 'a', terminalHandle: null, orcaSessionId: null },
            name: 'Worker'
          }
        ],
        orchestration: null
      }
    })
  ],
  ['an agent through the CLI', userMessage({ typedBy: { by: 'agent' } })],
  ['a connector', userMessage({ origin: 'connector' })],
  ['an automation', userMessage({ memorySource: 'Automation Lamps' })],
  ['Bloom after a restart', userMessage({ origin: 'restart-continuation' })],
  ['Bloom to a new bot', userMessage({ origin: 'bot-created' })],
  [
    'another person',
    userMessage({
      typedBy: { by: 'device', deviceId: 'd', account: 'Other', accountId: 'other', own: false }
    })
  ],
  [
    "a bot's comment on an item",
    {
      kind: 'bot-item-note',
      noteId: 'n2',
      by: 'bot',
      entries: [
        {
          uid: 'i',
          number: 1,
          title: 'Coast',
          status: 'planned',
          event: 'commented',
          text: 'lighthouse'
        }
      ]
    }
  ],
  [
    'a coordinator answering for the person',
    {
      kind: 'approval',
      title: 'Run',
      detail: null,
      options: [],
      resolution: {
        ...resolved,
        resolvedBy: 'trusted-local:orchestration:approval:coordinator:x',
        feedback: 'No lighthouse'
      }
    }
  ]
]

it('finds only what the viewer wrote, of every kind of row, when asked for their own', async () => {
  const journal = findJournal()
  try {
    const rows = [...OWN_ROWS, ...OTHER_ROWS]
    rows.forEach(([, body], at) => journal.add(at + 1, body))
    const input = { query: 'lighthouse', range: { from: 0, to: 99 }, answers: true as const }
    const names = async (mine?: { accountId?: string }) => {
      const { covered, totalMatches } = await findInStructuredAgentSession(
        journal.reads,
        'who-wrote-what',
        mine ? { ...input, mine } : input
      )
      const found = covered.filter(({ count }) => count > 0)
      expect(totalMatches).toBe(found.length)
      return found.map(({ itemId }) => rows[Number(itemId.slice(1)) - 1][0])
    }
    const own = OWN_ROWS.map(([name]) => name)
    expect(await names({ accountId: 'me' })).toEqual(own)
    // The same chat on the other person's own computer.
    const theirs = await names({ accountId: 'other' })
    expect(theirs).toContain('another person')
    expect(theirs).not.toContain('from another computer of the same account')
    // Switching back counts everything again, and nothing of the viewer's goes missing in it.
    const all = await names()
    expect(all).toEqual(expect.arrayContaining([...own, 'the agent', 'mail from a worker']))
  } finally {
    journal.db.close()
  }
})

it("leaves out Orca's headings and another person's part of queued messages sent together", async () => {
  const journal = findJournal()
  try {
    journal.add(
      1,
      userMessage(
        {},
        'Queued 1\n\nA queued lamp\n\n---\n\nQueued 2 (from Other)\n\nTheir lamp\n\n---\n\nQueued 3\n\nlast lamp'
      )
    )
    const count = async (query: string, mine?: object) =>
      (
        await findInStructuredAgentSession(journal.reads, 'queued-batch', {
          query,
          ...(mine ? { mine } : {})
        })
      ).totalMatches
    expect([await count('queued'), await count('queued', {})]).toEqual([4, 1])
    expect([await count('lamp'), await count('lamp', {})]).toEqual([3, 2])
  } finally {
    journal.db.close()
  }
})

it('goes to the own match nearest the place, and says when there is none', async () => {
  const journal = findJournal()
  try {
    journal.say(1, 'user', 'lamp one')
    journal.say(2, 'assistant', 'lamp')
    journal.say(3, 'user', 'lamp two')
    journal.say(4, 'assistant', 'lamp and bulb')
    journal.say(5, 'assistant', 'lamp')
    journal.say(6, 'assistant', 'lamp')
    journal.say(7, 'user', 'lamp three')
    const search = (input: Partial<NativeChatFindInput>) =>
      findInStructuredAgentSession(journal.reads, 'nearest', {
        query: 'lamp',
        mine: {},
        nearest: true,
        ...input
      })
    const at = async (anchor: number) => (await search({ anchor })).match
    expect(await at(4)).toMatchObject({ itemId: 'm3', index: 1 })
    expect(await at(6)).toMatchObject({ itemId: 'm7', index: 2 })
    expect(await at(50)).toMatchObject({ itemId: 'm7' })
    expect(await search({ query: 'bulb' })).toMatchObject({ totalMatches: 0, match: null })
    expect((await search({ query: 'bulb', mine: undefined })).totalMatches).toBe(1)
  } finally {
    journal.db.close()
  }
})
