import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { testOrcaSessionId } from '#shared/agent-session/identity/orca-session-address-test-fixture'
import { setStructuredAgentSessionHost } from '../native-chat/agent-session-wire/host/structured-agent-session-registry'
import type { StructuredAgentSessionHost } from '../native-chat/agent-session-wire/host/structured-agent-session-host'
import type { OrchestrationDb } from '../runtime/orchestration/db/orchestration-db'
import { orchestrationReader } from '../runtime/orchestration/db/reader-worker/orchestration-reader-client'
import {
  closeOrchestrationReader,
  handleOrchestrationRead
} from '../runtime/orchestration/db/reader-worker/orchestration-reader-entry'
import type { OrchestrationReaderRequest } from '../runtime/orchestration/db/reader-worker/orchestration-reader-protocol'
import { createOrchestrationRpcHarness } from '../runtime/rpc/methods/orchestration/rpc-test-harness'
import { careDialOf, type CareDialRuntime } from './care-dial-runtime'
import { writeInRoom } from './write-in-room'

const profile = vi.hoisted(() => ({ dir: '' }))
vi.mock('../orca-profiles/profile-storage-paths', async (original) => ({
  ...(await original<object>()),
  getProfileUserDataPath: () => profile.dir
}))

const OLD = testOrcaSessionId('00000001')
const CHAT = testOrcaSessionId('00000002')
const LATER = testOrcaSessionId('00000003')
const OPUS = { model: 'claude-opus-5-6[1m]', effort: 'medium' }

const h = createOrchestrationRpcHarness()
let db: OrchestrationDb
let dial: CareDialRuntime
let chats: Record<string, { createdAt: number; options: Record<string, string> }>

beforeEach(() => {
  profile.dir = mkdtempSync(join(tmpdir(), 'care-dial-'))
  const path = join(profile.dir, 'orchestration.db')
  const setup = h.setup(true, null, path)
  // The thread boundary without the thread: the reader's own read-only connection.
  vi.spyOn(orchestrationReader(), 'read').mockImplementation(async (_connection, read, args) => {
    // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: `read` and `args` arrive as one correlated pair.
    const answer = handleOrchestrationRead({
      id: 1,
      path,
      read,
      args
    } as OrchestrationReaderRequest)
    if (!answer.ok) {
      throw new Error(answer.error)
    }
    // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: the reader answers `read` with its own value type.
    return answer.value as never
  })
  db = setup.db
  chats = {
    [OLD]: { createdAt: 1, options: OPUS },
    [CHAT]: { createdAt: 2, options: OPUS },
    [LATER]: { createdAt: Number.MAX_SAFE_INTEGER, options: OPUS }
  }
  const record = (sessionId: string) =>
    chats[sessionId] ? { sessionId, provider: 'claude', location: {}, ...chats[sessionId] } : null
  const store = {
    getConversation: record,
    listConversations: () => Object.keys(chats).map(record)
  }
  // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: only the record store is read.
  setStructuredAgentSessionHost({ deps: { store } } as unknown as StructuredAgentSessionHost)
  dial = careDialOf(setup.runtime)
})
afterEach(() => {
  vi.restoreAllMocks()
  closeOrchestrationReader()
  setStructuredAgentSessionHost(null)
  h.cleanup()
  rmSync(profile.dir, { recursive: true, force: true })
})

const startWorker = async (from: typeof CHAT) => {
  const care = await dial.inForce({ sessionId: from })
  return writeInRoom(
    care ? dial.holdRoom(care, undefined) : undefined,
    () =>
      db.workerStarts.createStartingWorkerDispatch({
        taskId: db.tasks.createTask({ spec: 'Look' }).id,
        startOptions: {},
        creator: { kind: 'session', orcaSessionId: from },
        maxDepth: 4,
        runtimeEpoch: 'now'
      }).dispatch.id
  )
}

it('leaves chats from before the dial as they were, and lets one go when its model changes', async () => {
  await dial.choose({ kind: 'chat', sessionId: CHAT }, 'claude', 'balanced')
  expect((await dial.inForce({ sessionId: CHAT }))?.step).toBe('balanced')
  expect((await dial.inForce({ sessionId: LATER }))?.step).toBe('balanced')
  expect(await dial.inForce({ sessionId: OLD })).toBeNull()
  chats[CHAT]!.options = { ...OPUS, effort: 'max' }
  expect(await dial.inForce({ sessionId: CHAT })).toBeNull()
})

it('refuses the worker past the limit of the step, and none in a chat with its own choice', async () => {
  await dial.choose({ kind: 'chat', sessionId: CHAT }, 'claude', 'balanced')
  const together = await Promise.allSettled([1, 2, 3, 4, 5].map(() => startWorker(CHAT)))
  expect(together.filter(({ status }) => status === 'fulfilled')).toHaveLength(3)
  await expect(startWorker(CHAT)).rejects.toThrow('No effects were applied')
  for (let worker = 0; worker < 5; worker++) {
    await startWorker(OLD)
  }
})
