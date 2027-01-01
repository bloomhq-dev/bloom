// What the dial reads of workers, on the orchestration reader's thread. Kept free of runtime code.
import type { OrchestrationDbConnection } from '../runtime/orchestration/db/orchestration-db'
import type { RemoteDispatchRow } from '../runtime/orchestration/db/remote-owned/remote-dispatch-records'

const MAX_CLIMB = 64

export type CareClimbStep = { sessionId: string | null; dispatchId: string | null }

const text = (value: unknown): string | null => (typeof value === 'string' ? value : null)

/** From a chat up to the one its work began in. Each step has the Dispatch its chat works on; the
 *  last has none, and is not there when nobody is known to have started the work. */
export function readCareClimb(
  { db }: OrchestrationDbConnection,
  from: CareClimbStep
): CareClimbStep[] {
  // The newest Dispatch given to this chat.
  const ofChat = db.prepare(
    'SELECT id FROM dispatch_contexts WHERE assignee_orca_session_id = ? ORDER BY rowid DESC LIMIT 1'
  )
  const starter = db.prepare(
    `SELECT creator_orca_session_id AS sessionId, creator_dispatch_id AS dispatchId
     FROM dispatch_contexts WHERE id = ?`
  )
  const steps: CareClimbStep[] = []
  let { sessionId, dispatchId } = from
  while ((sessionId || dispatchId) && steps.length < MAX_CLIMB) {
    dispatchId ??= sessionId && text(ofChat.get(sessionId)?.id)
    steps.push({ sessionId, dispatchId })
    if (!dispatchId) {
      break
    }
    const row = starter.get(dispatchId)
    sessionId = text(row?.sessionId)
    dispatchId = text(row?.dispatchId)
  }
  return steps
}

/** A start on a paired server; without a Dispatch it still waits for that server's answer. */
type PlacedOnServer = Pick<RemoteDispatchRow, 'task_id'> &
  (
    | { dispatch_id: null }
    | Pick<RemoteDispatchRow, 'dispatch_id' | 'status' | 'worker_state' | 'task_settled_here'>
  )

/** The workers of these chats that may be at work, helpers included: here the open ones, on paired
 *  servers all that were placed there. */
export function readOpenWorkersUnder(
  { db }: OrchestrationDbConnection,
  { sessionIds, exceptTaskId }: { sessionIds: readonly string[]; exceptTaskId: string | null }
): { here: string[]; onServers: PlacedOnServer[] } {
  const chats = JSON.stringify(sessionIds)
  const except = exceptTaskId ?? ''
  const here = db
    .prepare(
      `WITH RECURSIVE above(id, at) AS (
         SELECT id, id FROM dispatch_contexts WHERE status IN ('pending', 'dispatched') AND task_id <> ?2
         UNION
         SELECT above.id, d.creator_dispatch_id FROM above JOIN dispatch_contexts d ON d.id = above.at
         WHERE d.creator_dispatch_id IS NOT NULL
       )
       SELECT DISTINCT above.id AS id FROM above JOIN dispatch_contexts d ON d.id = above.at
       WHERE d.creator_orca_session_id IN (SELECT value FROM json_each(?1))`
    )
    .all(chats, except)
  // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: the query names exactly these columns.
  const onServers = db
    .prepare(
      `SELECT p.task_id, r.dispatch_id, r.status, r.worker_state, r.task_settled_here
       FROM remote_placements p
       JOIN remote_run_links l ON l.conversation_id = p.conversation_id AND l.state <> 'closed'
       LEFT JOIN remote_dispatches r ON r.dispatch_id = p.dispatch_id
       WHERE p.task_id <> ?2 AND p.never_sent_at IS NULL
         AND (p.dispatch_id IS NULL OR r.dispatch_id IS NOT NULL)
         AND p.creator_orca_session_id IN (SELECT value FROM json_each(?1))`
    )
    .all(chats, except) as PlacedOnServer[]
  return { here: here.flatMap((row) => text(row.id) ?? []), onServers }
}
