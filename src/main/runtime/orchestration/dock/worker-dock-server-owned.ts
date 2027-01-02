// The workers a chat started on a paired server (worker-start --on), from this Orca's own record of
// them: the one the bot list and the items read, so all three list the same ones, also while the
// server is out of reach and after a restart.
import { z } from 'zod'
import {
  WORKER_DOCK_FAILURE_LIMIT,
  WORKER_DOCK_FAILURE_MS,
  type WorkerDockEntry,
  type WorkerDockSnapshot
} from '../../../../shared/orchestration/dock/worker-dock'
import { buildOrchestrationTaskDisplayMetadata } from '../../../../shared/orchestration/orchestration-task-display'
import { lazyZodSchema } from '../../../../shared/schema/lazy-zod-schema'
import {
  REMOTE_DISPATCH_LINK_COLUMNS,
  REMOTE_DISPATCH_LINK_JOINS
} from '../db/dispatch-context/dispatch-links-by-id'
import type { OrchestrationDb } from '../db/orchestration-db'
import { epoch } from './worker-dock-row-values'

type Identity = WorkerDockSnapshot['identities'][number]

/** Names one failure, so clearing it hides that one and not a later one. */
export const SERVER_OWNED_SETTLEMENT = `'failed:' || rd.updated_at`

const SERVER_OWNED_SQL = `SELECT * FROM (
  SELECT ${REMOTE_DISPATCH_LINK_COLUMNS}, rd.rowid AS place, rd.worker_state, rd.stop_owed,
    rd.progress_note, rd.progress_updated_at, rl.server_name, t.spec, t.task_title, t.display_name,
    ${SERVER_OWNED_SETTLEMENT} AS settlement,
    (SELECT own.status FROM tasks own WHERE own.id = rd.task_id) IS 'completed'
      OR EXISTS (SELECT 1 FROM remote_dispatches later
        WHERE later.task_id = rd.task_id AND later.rowid > rd.rowid)
      OR EXISTS (SELECT 1 FROM dispatch_contexts later WHERE later.task_id = rd.task_id)
      OR EXISTS (SELECT 1 FROM worker_dock_acknowledgments a
        WHERE a.source = rd.creator_orca_session_id AND a.dispatch_id = rd.dispatch_id
          AND a.settlement = ${SERVER_OWNED_SETTLEMENT}) AS over
  FROM remote_dispatches rd ${REMOTE_DISPATCH_LINK_JOINS}
  WHERE rd.creator_orca_session_id = ?)
  WHERE status IN ('pending', 'dispatched')
    OR (status IN ('failed', 'circuit_broken') AND NOT over
      AND COALESCE(last_failure, '') NOT IN ('stopped', 'abandoned'))
  ORDER BY place DESC`

const ServerOwnedRow = lazyZodSchema(() =>
  z.object({
    id: z.string(),
    status: z.string(),
    last_failure: z.string().nullable(),
    at: z.string(),
    created_at: z.string(),
    worker_state: z.string().nullable(),
    stop_owed: z.number(),
    progress_note: z.string().nullable(),
    progress_updated_at: z.string().nullable(),
    server_environment_id: z.string(),
    server_agent: z.string().nullable(),
    server_name: z.string().nullable(),
    spec: z.string().nullable(),
    task_title: z.string().nullable(),
    display_name: z.string().nullable(),
    settlement: z.string()
  })
)
type ServerOwnedRow = z.infer<typeof ServerOwnedRow>

const isLive = ({ status }: ServerOwnedRow): boolean =>
  status === 'pending' || status === 'dispatched'

function stateOf(row: ServerOwnedRow): WorkerDockEntry['state'] {
  if (!isLive(row)) {
    return 'failed'
  }
  if (row.stop_owed === 1 || row.worker_state === 'stopping') {
    return 'stopping'
  }
  // Whether its agent works or rests, only its server knows; a client that follows it says so.
  return row.status === 'pending' || row.worker_state === 'starting' ? 'starting' : 'running'
}

const runsOnOf = (row: ServerOwnedRow) => ({
  environmentId: row.server_environment_id,
  ...(row.server_name ? { name: row.server_name } : {})
})

function identityOf(source: string, row: ServerOwnedRow): Identity {
  return {
    id: JSON.stringify([row.server_environment_id, source, 'worker', row.id]),
    dispatchId: row.id,
    state: stateOf(row),
    changedAt: epoch(row.at),
    ownerActionsAvailable: true,
    settlement: isLive(row) ? null : row.settlement,
    hasModel: false,
    hostEnvironmentId: row.server_environment_id,
    runsOn: runsOnOf(row)
  }
}

function entryOf(source: string, row: ServerOwnedRow): WorkerDockEntry {
  const identity = identityOf(source, row)
  const { taskTitle, displayName } = buildOrchestrationTaskDisplayMetadata({
    spec: row.spec ?? '',
    taskTitle: row.task_title,
    displayName: row.display_name
  })
  const isOpen = isLive(row)
  return {
    kind: 'worker',
    id: identity.id,
    dispatchId: row.id,
    source,
    name: displayName || row.server_agent || 'Worker',
    title: taskTitle || displayName || row.id,
    ...(row.server_agent ? { agent: row.server_agent } : {}),
    model: null,
    state: identity.state,
    changedAt: identity.changedAt,
    startedAt: epoch(row.created_at),
    reason: isOpen || row.last_failure === 'server_unlinked' ? null : row.last_failure,
    ...(isOpen && row.progress_note
      ? {
          progressNote: row.progress_note,
          progressUpdatedAt: epoch(row.progress_updated_at) ?? undefined
        }
      : {}),
    settlement: identity.settlement,
    resultId: null,
    stoppable: isOpen,
    ownerActionsAvailable: true,
    hostEnvironmentId: row.server_environment_id,
    ...(row.server_name ? { hostName: row.server_name } : {}),
    runsOn: runsOnOf(row)
  }
}

export type ServerOwnedDockWorkers = {
  identities: Identity[]
  entries: ReadonlyMap<string, WorkerDockEntry>
  /** When the first failure among them ages out. */
  nextExpiry: number | undefined
}

/** The source's open ones and its recent failures, as its own workers are listed. */
export function readServerOwnedDockWorkers(
  db: OrchestrationDb,
  source: string,
  now: number
): ServerOwnedDockWorkers {
  let failures = 0
  let nextExpiry: number | undefined
  const rows = db.db
    .prepare(SERVER_OWNED_SQL)
    .all(source)
    .map((row) => ServerOwnedRow.parse(row))
    .filter((row) => {
      if (isLive(row)) {
        return true
      }
      const expires = (epoch(row.at) ?? 0) + WORKER_DOCK_FAILURE_MS
      if (expires <= now || failures >= WORKER_DOCK_FAILURE_LIMIT) {
        return false
      }
      failures++
      nextExpiry = Math.min(nextExpiry ?? expires, expires)
      return true
    })
  const entries = rows.map((row) => entryOf(source, row))
  return {
    identities: rows.map((row) => identityOf(source, row)),
    entries: new Map(entries.map((entry) => [entry.id, entry])),
    nextExpiry
  }
}

/** The chat whose list has this worker; null when no paired server runs it for one. */
export function serverOwnedDockSource(db: OrchestrationDb, dispatchId: string): string | null {
  const row = db.db
    .prepare(
      'SELECT creator_orca_session_id AS source FROM remote_dispatches WHERE dispatch_id = ?'
    )
    .get(dispatchId)
  return typeof row?.source === 'string' ? row.source : null
}
