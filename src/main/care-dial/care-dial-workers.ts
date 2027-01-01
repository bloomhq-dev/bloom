import { jobDispatch } from '../job-costs/job-dispatch-reads'
import type { OrchestrationDb } from '../runtime/orchestration/db/orchestration-db'

const text = (value: unknown): string | null => (typeof value === 'string' ? value : null)

/** The newest Dispatch given to this chat; null for a chat nobody started as a worker. */
export function dispatchOfChat(db: OrchestrationDb, sessionId: string): string | null {
  const row = db.db
    .prepare(
      'SELECT id FROM dispatch_contexts WHERE assignee_orca_session_id = ? ORDER BY rowid DESC LIMIT 1'
    )
    .get(sessionId)
  return text(row?.id)
}

export function starterOfDispatch(
  db: OrchestrationDb,
  dispatchId: string
): { sessionId: string | null; dispatchId: string | null } {
  const row = db.dispatches.getDispatchContextById(dispatchId)
  return {
    sessionId: row?.creator_orca_session_id ?? null,
    dispatchId: row?.creator_dispatch_id ?? null
  }
}

/** Every worker still at work for these chats, with its helpers, also on a paired server. A start
 *  that waits for a server's answer counts, so starts sent together cannot pass the limit. */
export function openWorkersUnder(
  db: OrchestrationDb,
  sessionIds: readonly string[],
  exceptTaskId: string | undefined
): string[] {
  const chats = JSON.stringify(sessionIds)
  const except = exceptTaskId ?? ''
  const here = db.db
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
  const onServers = db.db
    .prepare(
      `SELECT p.task_id AS id, p.dispatch_id AS worker FROM remote_placements p
       JOIN remote_run_links l ON l.conversation_id = p.conversation_id AND l.state <> 'closed'
       WHERE p.task_id <> ?2 AND p.never_sent_at IS NULL
         AND p.creator_orca_session_id IN (SELECT value FROM json_each(?1))`
    )
    .all(chats, except)
    .filter(({ worker }) => text(worker) === null || jobDispatch(db, String(worker))?.open)
  return [
    ...here.flatMap((row) => text(row.id) ?? []),
    ...onServers.flatMap((row) => text(row.worker) ?? text(row.id) ?? [])
  ]
}
