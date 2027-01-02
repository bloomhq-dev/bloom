import { afterEach, beforeEach, expect, it } from 'vitest'
import { testOrcaSessionId } from '../../../../shared/agent-session/identity/orca-session-address-test-fixture'
import type { OrchestrationWorkerServer } from '../federation/environment-transport'
import { OrchestrationDb } from '../db/orchestration-db'
import { readServerOwnedWorkerRows } from '../../../bots/work/bot-work-server-owned-worker-rows'
import { recordRemoteDispatchState } from '../db/remote-owned/remote-dispatch-records'
import {
  adoptRemoteAttempt,
  recordRemoteStart,
  reserveRemotePlacement
} from '../db/remote-owned/remote-placements'
import { openRemoteRunLink, type RemoteRunLinkRow } from '../db/remote-owned/remote-run-links'
import { acknowledgeWorkerDock, readWorkerDock } from './worker-dock-read'

const SERVER: OrchestrationWorkerServer = {
  environmentId: 'env_server',
  name: 'north-1',
  peerFingerprint: 'fp_server',
  homePeerFingerprint: 'fp_home',
  pairingRevision: 1
}
const CHAT = '11111111-1111-4111-8111-111111111111'
const OTHER = '22222222-2222-4222-8222-222222222222'
const TASK = 'task_0123456789ab'
const DISPATCH = 'ctx_0123456789ab'
const party = (session: string): string => `orca_session_id:${session}`

let db: OrchestrationDb
let link: RemoteRunLinkRow
const read = (session: string) =>
  readWorkerDock(db, { party: party(session), direction: 'around', currentOnly: true })

beforeEach(() => {
  db = new OrchestrationDb(':memory:')
  const runId = db.runs.createRun({
    objective: 'o',
    coordinatorHandle: 'term_coord',
    coordinatorPaneKey: null
  }).id
  link = openRemoteRunLink(db, runId, SERVER)
  reserveRemotePlacement(db, {
    link,
    taskId: TASK,
    requestKey: 'start-key',
    create: { spec: 'work', taskTitle: 'Step 2 on both servers' },
    creator: { kind: 'session', orcaSessionId: testOrcaSessionId(CHAT) }
  })
  recordRemoteStart(db, {
    conversationId: link.conversation_id,
    taskId: TASK,
    requestKey: 'start-key',
    dispatchId: DISPATCH,
    worktreeId: 'repo::/work/step-2'
  })
})
afterEach(() => db.close())

it('lists a worker on a paired server for the chat that started it, and for no other', () => {
  recordRemoteDispatchState(db, DISPATCH, {
    status: 'dispatched',
    worker_state: 'ready',
    last_failure: null,
    agent: 'claude'
  })
  expect(read(CHAT).rows).toMatchObject([
    {
      dispatchId: DISPATCH,
      title: 'Step 2 on both servers',
      agent: 'claude',
      state: 'running',
      hostEnvironmentId: 'env_server',
      hostName: 'north-1',
      runsOn: { environmentId: 'env_server', name: 'north-1' }
    }
  ])
  expect(read(OTHER).identities).toEqual([])
})

it('keeps a busy one and its name when only the server has the Task of a later message', () => {
  const later = 'ctx_ba9876543210'
  recordRemoteDispatchState(db, DISPATCH, {
    status: 'completed',
    worker_state: 'succeeded',
    last_failure: null,
    agent: 'claude'
  })
  adoptRemoteAttempt(db, link, {
    taskId: 'task_ba9876543210',
    dispatchId: later,
    worktreeId: 'repo::/work/step-2',
    earlierDispatchId: DISPATCH
  })
  const title = 'Step 2 on both servers'
  expect(read(CHAT).rows).toMatchObject([{ dispatchId: later, title }])
  expect(readServerOwnedWorkerRows(db, [later])).toMatchObject([
    { dispatch_id: later, task_title: title, status: 'pending' }
  ])
})

it('lets go of a finished one, and of a failed one once it is cleared', () => {
  const settle = (worker_state: string, status: string): void =>
    void recordRemoteDispatchState(db, DISPATCH, {
      status,
      worker_state,
      last_failure: 'It broke',
      agent: null
    })
  settle('succeeded', 'completed')
  expect(read(CHAT).identities).toEqual([])
  settle('failed', 'failed')
  const [failed] = read(CHAT).identities
  expect(failed).toMatchObject({ state: 'failed', hostEnvironmentId: 'env_server' })
  acknowledgeWorkerDock(db, {
    party: party(CHAT),
    settlements: [{ dispatchId: DISPATCH, settlement: failed?.settlement ?? '' }],
    acknowledged: true
  })
  expect(read(CHAT).identities).toEqual([])
})

it('tells the list of its chat of each change', () => {
  const before = db.workerDockSources.version(CHAT)
  recordRemoteDispatchState(db, DISPATCH, {
    status: 'dispatched',
    worker_state: 'ready',
    last_failure: null,
    agent: null
  })
  expect(db.workerDockSources.version(CHAT)).toBeGreaterThan(before)
  expect(read(CHAT).revision).toBeGreaterThan(before)
})
