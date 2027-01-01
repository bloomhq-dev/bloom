import { expect, it, vi } from 'vitest'
import { chatPaneKey } from '#shared/agent-session/view/chat-pane-address'
import { RunningTokens, type RunningTokensDeps } from './running-tokens'

const LEAF = '11111111-1111-4111-8111-111111111111'
const CHAT = chatPaneKey('chat-1')
const TERMINAL = `tab-1:${LEAF}`
type Row = ReturnType<RunningTokensDeps['rows']>[number]

const row = (paneKey: string, agentType: Row['agentType'], receivedAt = 1): Row => ({
  paneKey,
  agentType,
  state: 'working',
  receivedAt,
  providerSession: { key: 'session_id', id: 'native-1' }
})
const turn = (startedAt: number, tokens: number | null) => ({
  sessionId: 'chat-1',
  turnItemId: `t${startedAt}`,
  userItemId: null,
  startedAt,
  endedAt: null,
  billing: null,
  usd: null,
  tokens,
  jobId: 'j',
  parentJobId: null
})
function tokensOf(rows: Row[], given: Partial<RunningTokensDeps>) {
  return new RunningTokens({
    rows: () => rows,
    turnsOf: () => [],
    countChat: async () => {},
    openCodeIds: () => null,
    readTerminal: async () => null,
    readOpenCode: async () => null,
    ...given
  })
}

it('sums a job from its start, and a chat without one by its last turn', () => {
  const turns = [turn(10_000, 5), turn(100_000, 20), turn(200_000, 30)]
  const running = tokensOf([], { turnsOf: () => turns as never })
  expect(running.soFar([{ paneKey: CHAT, since: 100_000 }, { paneKey: CHAT }])).toEqual([50, 30])
})

it('says nothing rather than too little', () => {
  const at = (turns: unknown[]) =>
    tokensOf([], { turnsOf: () => turns as never }).soFar([{ paneKey: CHAT, since: 0 }])[0]
  expect(at([turn(1, null), turn(2, 30)])).toBeNull()
  expect(at([turn(1, 30), turn(2, null)])).toBe(30)
  expect(at([])).toBeNull()
  expect(at([turn(1, 0)])).toBeNull()
})

it('sees what a quiet agent used, and never counts twice at a time', async () => {
  const readTerminal = vi.fn(async () => [
    { at: 1_000, tokens: 7 },
    { at: 90_000, tokens: 8 }
  ])
  const running = tokensOf([row(TERMINAL, 'claude')], { readTerminal })
  await Promise.all([running.count(), running.count()])
  expect(readTerminal).toHaveBeenCalledTimes(1)
  expect(running.soFar([{ paneKey: TERMINAL, since: 90_000 }])).toEqual([8])
  // No new status came, and yet it may have used more.
  await running.count()
  expect(readTerminal).toHaveBeenCalledTimes(2)
})

it('asks the database of OpenCode again only after something happened', async () => {
  const rows = [row(TERMINAL, 'opencode')]
  const readOpenCode = vi.fn(async () => [{ at: 1_000, tokens: 7 }])
  const running = tokensOf(rows, { readOpenCode })
  await running.count()
  await running.count()
  expect(readOpenCode).toHaveBeenCalledTimes(1)
  rows[0] = row(TERMINAL, 'opencode', 2)
  await running.count()
  expect(readOpenCode).toHaveBeenCalledTimes(2)
  expect(running.soFar([{ paneKey: TERMINAL }])).toEqual([7])
})

it('tells no tokens of OpenCode while the person has not switched that reading on', async () => {
  const running = tokensOf([row(TERMINAL, 'opencode')], {})
  await running.count()
  expect(running.soFar([{ paneKey: TERMINAL, since: 0 }])).toEqual([null])
})
