// A line that died in silence must be replaced at once, and a slow but living one never: replacing it would
// fail every request still on it.
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { overSilentLine } from './runtime-environment-silent-line'

const ANSWER = { id: '1', ok: true as const, result: 'page', _meta: { runtimeId: 'r' } }

function line() {
  const state = { bytes: 100, generation: 1, replaced: 0 }
  return {
    state,
    isReady: () => true,
    bytesReceived: () => state.bytes,
    socketGeneration: {
      peek: () => state.generation,
      isCurrent: (generation: number) => generation === state.generation
    },
    replaceSilentSocket: () => {
      state.replaced += 1
      state.generation += 1
    }
  }
}

const read = (method: string) => ({ method, params: {}, timeoutMs: 15_000 })
const never = new Promise<typeof ANSWER>(() => {})

beforeEach(() => void vi.useFakeTimers())
afterEach(() => void vi.useRealTimers())

it('answers a chat read over a new connection and replaces the dead line once', async () => {
  const dead = line()
  const ask = vi.fn(async () => ANSWER)
  const answers = ['agentSession.history', 'bots.activity', 'bots.tools.list'].map((method) =>
    // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: the parts of a connection this reads.
    overSilentLine(dead as never, read(method), never, async () => never, ask)
  )
  await vi.advanceTimersByTimeAsync(2_000)
  await expect(answers[0]).resolves.toEqual(ANSWER)
  expect(dead.state.replaced).toBe(1)
})

it.each([
  ['the old line answers the question put to it', true, async () => ANSWER],
  [
    'the host does not answer on a new connection either',
    false,
    () => Promise.reject(new Error('x'))
  ]
])('keeps the line when %s', async (_, hears, ask) => {
  const slow = line()
  const sent = Promise.withResolvers<typeof ANSWER>()
  const ping = async (): Promise<void> => {
    if (hears) {
      slow.state.bytes += 1
    }
  }
  // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: the parts of a connection this reads.
  const answer = overSilentLine(slow as never, read('git.fetch'), sent.promise, ping, ask)
  await vi.advanceTimersByTimeAsync(10_000)
  expect(slow.state.replaced).toBe(0)
  sent.resolve(ANSWER)
  await expect(answer).resolves.toEqual(ANSWER)
})
