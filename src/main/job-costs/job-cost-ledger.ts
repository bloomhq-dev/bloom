// One row per chat turn and one per Dispatch, as figures: ids, times and dollars, never words or
// names. The turn is the primary key, so a turn counted again replaces its figure and never adds one.
import { mkdirSync } from 'node:fs'
import { dirname } from 'node:path'
import type { RemoteWorkerCost } from '#shared/job-costs/job-cost'
import { hardenSqliteDatabaseFiles } from '../sqlite/harden-database-files'
import { migrateSqliteSchema, type SqliteMigration } from '../sqlite/sqlite-schema-write-floor'
import SyncDatabase from '../sqlite/sync-database'
import type { JobOwnership } from './job-turn-ownership'
import { LIMITS, type PercentWorth, type SpentAt } from '#shared/job-costs/job-limit-share'

const MIGRATIONS: readonly SqliteMigration[] = [
  {
    raisesWriteFloor: true,
    sql: `
  CREATE TABLE turns (
    session_id TEXT NOT NULL,
    turn_item_id TEXT NOT NULL,
    job_id TEXT NOT NULL,
    dispatch_id TEXT,
    user_item_id TEXT,
    started_at INTEGER NOT NULL,
    ended_at INTEGER,
    -- 'claude|account' for a sign-in with a plan, 'money' for pay per use, NULL when unknown.
    billing TEXT,
    usd REAL,
    tokens INTEGER,
    PRIMARY KEY (session_id, turn_item_id)
  ) WITHOUT ROWID;
  CREATE INDEX turns_job ON turns(job_id);
  CREATE INDEX turns_spent ON turns(billing, ended_at) WHERE usd > 0;
  CREATE TABLE dispatches (
    dispatch_id TEXT PRIMARY KEY,
    job_id TEXT NOT NULL,
    -- The first Dispatch of this worker, through second tries and follow-ups.
    worker_id TEXT NOT NULL,
    parent_id TEXT,
    session_id TEXT,
    retry INTEGER NOT NULL,
    place TEXT,
    started_at INTEGER NOT NULL,
    ended_at INTEGER,
    billing TEXT,
    usd REAL,
    tokens INTEGER,
    -- What a paired computer answered, as figures.
    remote TEXT
  ) WITHOUT ROWID;
  CREATE INDEX dispatches_job ON dispatches(job_id);
  CREATE INDEX dispatches_worker ON dispatches(worker_id);
  CREATE INDEX dispatches_parent ON dispatches(parent_id);
  CREATE TABLE turn_items (
    item_uid TEXT NOT NULL,
    session_id TEXT NOT NULL,
    turn_item_id TEXT NOT NULL,
    PRIMARY KEY (item_uid, session_id, turn_item_id)
  ) WITHOUT ROWID;
  CREATE INDEX turn_items_turn ON turn_items(session_id, turn_item_id);
  -- Dollars per percent of the limit a finished job is shown with, so its share stays put.
  CREATE TABLE job_rates (
    job_id TEXT NOT NULL,
    billing TEXT NOT NULL,
    limit_window TEXT NOT NULL,
    usd_per_percent REAL NOT NULL,
    rough INTEGER NOT NULL,
    PRIMARY KEY (job_id, billing)
  ) WITHOUT ROWID;
  CREATE TABLE ledger_begun (at INTEGER NOT NULL);`
  }
]

/** Another computer's worker here has no first turn in a chat, so its Dispatch begins its job. */
const BEGINS_JOB =
  "(job_id = session_id || ':' || turn_item_id OR job_id = 'dispatch:' || dispatch_id)"

export type LedgerTurn = JobOwnership & {
  sessionId: string
  turnItemId: string
  userItemId: string | null
  startedAt: number
  endedAt: number | null
  billing: string | null
  usd: number | null
  tokens: number | null
}

export type WorkedTurn = {
  sessionId: string
  /** The chat whose message began the job this turn is part of. */
  rootSessionId: string | null
  startedAt: number
  endedAt: number | null
  /** What it was started for, else what it changed, else what its job was about. */
  itemUids: readonly string[]
}

export type LedgerDispatch = {
  dispatchId: string
  jobId: string
  workerId: string
  parentId: string | null
  sessionId: string | null
  retry: boolean
  place: string | null
  startedAt: number
  endedAt: number | null
  billing: string | null
  usd: number | null
  tokens: number | null
  remote: RemoteWorkerCost | null
}

type Row = Record<string, unknown>

const textOf = (value: unknown) => (typeof value === 'string' ? value : null)
const numberOf = (value: unknown) => (typeof value === 'number' ? value : null)

function turnOf(row: Row): LedgerTurn {
  return {
    sessionId: String(row.session_id),
    turnItemId: String(row.turn_item_id),
    jobId: String(row.job_id),
    dispatchId: textOf(row.dispatch_id),
    userItemId: textOf(row.user_item_id),
    startedAt: Number(row.started_at),
    endedAt: numberOf(row.ended_at),
    billing: textOf(row.billing),
    usd: numberOf(row.usd),
    tokens: numberOf(row.tokens)
  }
}

function remoteOf(value: unknown): RemoteWorkerCost | null {
  // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: only `putDispatch` writes this column, from a parsed RemoteWorkerCost.
  return typeof value === 'string' ? (JSON.parse(value) as RemoteWorkerCost) : null
}

function dispatchOf(row: Row): LedgerDispatch {
  return {
    dispatchId: String(row.dispatch_id),
    jobId: String(row.job_id),
    workerId: String(row.worker_id),
    parentId: textOf(row.parent_id),
    sessionId: textOf(row.session_id),
    retry: row.retry === 1,
    place: textOf(row.place),
    startedAt: Number(row.started_at),
    endedAt: numberOf(row.ended_at),
    billing: textOf(row.billing),
    usd: numberOf(row.usd),
    tokens: numberOf(row.tokens),
    remote: remoteOf(row.remote)
  }
}

export class JobCostLedger {
  private constructor(
    private readonly db: SyncDatabase,
    readonly writable: boolean
  ) {}

  static open(path: string): JobCostLedger {
    if (path !== ':memory:') {
      mkdirSync(dirname(path), { recursive: true })
    }
    const db = new SyncDatabase(path, { timeout: 5000 })
    try {
      db.exec('PRAGMA journal_mode = WAL; PRAGMA synchronous = NORMAL; PRAGMA secure_delete = ON;')
      const access = migrateSqliteSchema(db, MIGRATIONS)
      if (path !== ':memory:') {
        hardenSqliteDatabaseFiles(path)
      }
      return new JobCostLedger(db, access !== 'read-only')
    } catch (error) {
      db.close()
      throw error
    }
  }

  /** When this file began: earlier turns stay uncounted, since nobody noted their sign-in. */
  begunAt(now: number): number {
    const row = this.db.prepare('SELECT at FROM ledger_begun').get()
    if (row) {
      return Number(row.at)
    }
    this.write(() => {
      this.db.prepare('INSERT INTO ledger_begun (at) VALUES (?)').run(now)
    })
    return now
  }

  close(): void {
    this.db.close()
  }

  private write(work: () => void): void {
    if (!this.writable) {
      return
    }
    this.db.exec('BEGIN IMMEDIATE')
    try {
      work()
      this.db.exec('COMMIT')
    } catch (error) {
      this.db.exec('ROLLBACK')
      throw error
    }
  }

  /** A turn's job never changes once written; its end and figure do. */
  putTurns(turns: readonly LedgerTurn[]): void {
    this.write(() => {
      const put = this.db.prepare(`INSERT INTO turns (session_id, turn_item_id, job_id, dispatch_id,
          user_item_id, started_at, ended_at, billing, usd, tokens)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(session_id, turn_item_id) DO UPDATE SET user_item_id = excluded.user_item_id,
          started_at = excluded.started_at, ended_at = excluded.ended_at,
          billing = excluded.billing, usd = excluded.usd, tokens = excluded.tokens`)
      const forgetRates = this.db.prepare('DELETE FROM job_rates WHERE job_id = ?')
      for (const turn of turns) {
        const known = this.turn(turn.sessionId, turn.turnItemId)
        if (known?.usd !== turn.usd || known?.endedAt !== turn.endedAt) {
          forgetRates.run(known?.jobId ?? turn.jobId)
        }
        put.run(
          turn.sessionId,
          turn.turnItemId,
          turn.jobId,
          turn.dispatchId,
          turn.userItemId,
          turn.startedAt,
          turn.endedAt,
          turn.billing,
          turn.usd,
          turn.tokens
        )
      }
    })
  }

  putDispatch(dispatch: LedgerDispatch): void {
    this.write(() => {
      this.db
        .prepare(`INSERT INTO dispatches (dispatch_id, job_id, worker_id, parent_id, session_id,
            retry, place, started_at, ended_at, billing, usd, tokens, remote)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
          ON CONFLICT(dispatch_id) DO UPDATE SET session_id = excluded.session_id,
            place = excluded.place, started_at = excluded.started_at, ended_at = excluded.ended_at,
            billing = excluded.billing, usd = excluded.usd,
            tokens = excluded.tokens, remote = excluded.remote`)
        .run(
          dispatch.dispatchId,
          dispatch.jobId,
          dispatch.workerId,
          dispatch.parentId,
          dispatch.sessionId,
          dispatch.retry ? 1 : 0,
          dispatch.place,
          dispatch.startedAt,
          dispatch.endedAt,
          dispatch.billing,
          dispatch.usd,
          dispatch.tokens,
          dispatch.remote && JSON.stringify(dispatch.remote)
        )
    })
  }

  turn(sessionId: string, turnItemId: string): LedgerTurn | null {
    const row = this.db
      .prepare('SELECT * FROM turns WHERE session_id = ? AND turn_item_id = ?')
      .get(sessionId, turnItemId)
    return row ? turnOf(row) : null
  }

  turnsOfSession(sessionId: string): LedgerTurn[] {
    return this.db
      .prepare('SELECT * FROM turns WHERE session_id = ? ORDER BY started_at')
      .all(sessionId)
      .map(turnOf)
  }

  turnsOfJob(jobId: string): LedgerTurn[] {
    return this.db
      .prepare('SELECT * FROM turns WHERE job_id = ? ORDER BY started_at')
      .all(jobId)
      .map(turnOf)
  }

  dispatch(dispatchId: string): LedgerDispatch | null {
    const row = this.db.prepare('SELECT * FROM dispatches WHERE dispatch_id = ?').get(dispatchId)
    return row ? dispatchOf(row) : null
  }

  dispatchesOfJob(jobId: string): LedgerDispatch[] {
    return this.db
      .prepare('SELECT * FROM dispatches WHERE job_id = ? ORDER BY started_at, dispatch_id')
      .all(jobId)
      .map(dispatchOf)
  }

  openDispatches(): LedgerDispatch[] {
    return this.db.prepare('SELECT * FROM dispatches WHERE ended_at IS NULL').all().map(dispatchOf)
  }

  /** The jobs begun in these chats, oldest first. */
  jobsBegunIn(sessionIds: readonly string[]): string[] {
    return this.db
      .prepare(`SELECT job_id FROM turns WHERE session_id IN (SELECT value FROM json_each(?))
        AND ${BEGINS_JOB} ORDER BY started_at`)
      .all(JSON.stringify(sessionIds))
      .map((row) => String(row.job_id))
  }

  /** What each turn on this sign-in used, for learning what a percent is worth. */
  spentOn(billing: string, since: number): SpentAt[] {
    return this.db
      .prepare(`SELECT ended_at, usd FROM turns
        WHERE billing = ? AND ended_at >= ? AND usd > 0
        UNION ALL SELECT ended_at, usd FROM dispatches
        WHERE billing = ? AND ended_at >= ? AND usd > 0`)
      .all(billing, since, billing, since)
      .map((row) => ({ at: Number(row.ended_at), usd: Number(row.usd) }))
  }

  rate(jobId: string, billing: string): PercentWorth | null {
    const row = this.db
      .prepare('SELECT * FROM job_rates WHERE job_id = ? AND billing = ?')
      .get(jobId, billing)
    const limit = LIMITS.find((each) => each === row?.limit_window)
    return row && limit
      ? { limit, usdPerPercent: Number(row.usd_per_percent), rough: row.rough === 1 }
      : null
  }

  keepRate(jobId: string, billing: string, { limit, usdPerPercent, rough }: PercentWorth): void {
    this.write(() => {
      this.db
        .prepare(`INSERT OR REPLACE INTO job_rates
          (job_id, billing, limit_window, usd_per_percent, rough) VALUES (?, ?, ?, ?, ?)`)
        .run(jobId, billing, limit, usdPerPercent, rough ? 1 : 0)
    })
  }

  putTurnItems(sessionId: string, turnItemId: string, uids: readonly string[]): void {
    if (uids.length === 0) {
      return
    }
    this.write(() => {
      const put = this.db.prepare(
        'INSERT OR IGNORE INTO turn_items (item_uid, session_id, turn_item_id) VALUES (?, ?, ?)'
      )
      uids.forEach((uid) => put.run(uid, sessionId, turnItemId))
    })
  }

  jobsTouching(itemUid: string): string[] {
    return this.db
      .prepare(`SELECT DISTINCT t.job_id FROM turn_items i JOIN turns t
        ON t.session_id = i.session_id AND t.turn_item_id = i.turn_item_id WHERE i.item_uid = ?`)
      .all(itemUid)
      .map((row) => String(row.job_id))
  }

  itemsTouchedBy(jobId: string): string[] {
    return this.db
      .prepare(`SELECT DISTINCT i.item_uid FROM turns t JOIN turn_items i
        ON i.session_id = t.session_id AND i.turn_item_id = t.turn_item_id WHERE t.job_id = ?`)
      .all(jobId)
      .map((row) => String(row.item_uid))
  }

  /** Turns of every chat that worked since, whole chats at a time, each with what it was about. */
  workOfChatsSince(since: number): (Pick<
    LedgerTurn,
    'sessionId' | 'dispatchId' | 'jobId' | 'startedAt' | 'endedAt'
  > & {
    rootSessionId: string | null
    itemUids: string[]
    jobItemUids: string[]
  })[] {
    const uids = (value: unknown): string[] =>
      typeof value === 'string' && value !== '' ? value.split(',') : []
    return this.db
      .prepare(`WITH about(session_id, turn_item_id, uids) AS (
          SELECT session_id, turn_item_id, group_concat(item_uid) FROM turn_items GROUP BY 1, 2),
        job_about(job_id, uids) AS (
          SELECT t.job_id, group_concat(DISTINCT i.item_uid) FROM turn_items i JOIN turns t
          ON t.session_id = i.session_id AND t.turn_item_id = i.turn_item_id GROUP BY 1),
        roots(job_id, session_id) AS (
          SELECT job_id, session_id FROM turns WHERE job_id = session_id || ':' || turn_item_id)
        SELECT t.session_id, t.dispatch_id, t.job_id, t.started_at, t.ended_at,
          roots.session_id AS root, about.uids AS uids, job_about.uids AS job_uids
        FROM turns t LEFT JOIN roots ON roots.job_id = t.job_id
        LEFT JOIN about ON about.session_id = t.session_id AND about.turn_item_id = t.turn_item_id
        LEFT JOIN job_about ON job_about.job_id = t.job_id
        WHERE t.session_id IN (SELECT session_id FROM turns WHERE started_at >= ? OR ended_at >= ?)
        ORDER BY t.session_id, t.started_at`)
      .all(since, since)
      .map((row) => ({
        sessionId: String(row.session_id),
        dispatchId: textOf(row.dispatch_id),
        jobId: String(row.job_id),
        startedAt: Number(row.started_at),
        endedAt: numberOf(row.ended_at),
        rootSessionId: textOf(row.root),
        itemUids: uids(row.uids),
        jobItemUids: uids(row.job_uids)
      }))
  }

  /** These workers through every try and follow-up, and all the workers they started. */
  workersUnder(dispatchIds: readonly string[]): LedgerDispatch[] {
    return this.db
      .prepare(`WITH RECURSIVE under(id) AS (
          SELECT value FROM json_each(?)
          UNION SELECT d.dispatch_id FROM dispatches d JOIN under ON d.worker_id = under.id
          UNION SELECT d.dispatch_id FROM dispatches d JOIN under ON d.parent_id = under.id
        ) SELECT * FROM dispatches WHERE dispatch_id IN (SELECT id FROM under)
        ORDER BY started_at, dispatch_id`)
      .all(JSON.stringify(dispatchIds))
      .map(dispatchOf)
  }

  /** A chat's jobs go with it, whole. Its part in a job begun elsewhere belongs to that chat. */
  forgetChats(sessionIds: readonly string[]): void {
    const jobs = JSON.stringify(this.jobsBegunIn(sessionIds))
    this.write(() => {
      this.db
        .prepare(`DELETE FROM turn_items WHERE (session_id, turn_item_id) IN (
          SELECT session_id, turn_item_id FROM turns
          WHERE job_id IN (SELECT value FROM json_each(?)))`)
        .run(jobs)
      for (const table of ['turns', 'dispatches', 'job_rates']) {
        this.db
          .prepare(`DELETE FROM ${table} WHERE job_id IN (SELECT value FROM json_each(?))`)
          .run(jobs)
      }
    })
  }

  sessionsBeginningJobs(): string[] {
    return this.db
      .prepare(`SELECT DISTINCT session_id FROM turns
        WHERE ${BEGINS_JOB}`)
      .all()
      .map((row) => String(row.session_id))
  }
}
