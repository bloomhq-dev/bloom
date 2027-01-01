// Bloom's own day-book of tokens. Each request an agent made is one row under a key made of what the
// agent itself wrote, so reading a log again, a copied, resumed or moved chat never adds one. What is
// in it stays when the agent deletes its logs. Only figures, ids, model names and folders, never words.
import { createHash } from 'node:crypto'
import { mkdirSync } from 'node:fs'
import { dirname } from 'node:path'
import {
  SEVERAL_ITEMS,
  USAGE_BOOK_AGENTS,
  bookTotal,
  type UsageBookAgent,
  type UsageBookLimitPeriod,
  type UsageBookTokens
} from '#shared/usage-book/usage-book'
import { hardenSqliteDatabaseFiles } from '../sqlite/harden-database-files'
import { migrateSqliteSchema, type SqliteMigration } from '../sqlite/sqlite-schema-write-floor'
import SyncDatabase from '../sqlite/sync-database'
import { formatLocalDay } from '../usage/reporting/range-query/usage-calendar-range'

const TOKEN_COLUMNS = 'input, output, cache_read, cache_write, reasoning'
const TOKEN_SUMS =
  'SUM(t.input), SUM(t.output), SUM(t.cache_read), SUM(t.cache_write), SUM(t.reasoning)'

const MIGRATIONS: readonly SqliteMigration[] = [
  {
    raisesWriteFloor: true,
    sql: `
  CREATE TABLE names (id INTEGER PRIMARY KEY, text TEXT NOT NULL UNIQUE);
  -- A folder work was done in, and the project it belongs to now.
  CREATE TABLE places (
    id INTEGER PRIMARY KEY,
    cwd TEXT NOT NULL UNIQUE,
    project_key TEXT NOT NULL,
    project TEXT NOT NULL
  );
  CREATE TABLE requests (
    key BLOB PRIMARY KEY,
    agent INTEGER NOT NULL,
    at INTEGER NOT NULL,
    day TEXT NOT NULL,
    -- When the log it came from was made: of two copies the first one names the chat.
    born INTEGER NOT NULL,
    session INTEGER NOT NULL,
    model INTEGER,
    place INTEGER,
    bot INTEGER,
    item INTEGER,
    input INTEGER NOT NULL,
    output INTEGER NOT NULL,
    cache_read INTEGER NOT NULL,
    cache_write INTEGER NOT NULL,
    reasoning INTEGER NOT NULL,
    weight REAL
  ) WITHOUT ROWID;
  CREATE INDEX requests_session ON requests(session, at);
  CREATE INDEX requests_day ON requests(agent, day);
  CREATE INDEX requests_at ON requests(agent, at);
  -- Sums of the table above, so a long period opens at once; made again from it at any time.
  CREATE TABLE days (
    day TEXT NOT NULL,
    agent INTEGER NOT NULL,
    model INTEGER,
    place INTEGER,
    bot INTEGER,
    item INTEGER,
    requests INTEGER NOT NULL,
    input INTEGER NOT NULL,
    output INTEGER NOT NULL,
    cache_read INTEGER NOT NULL,
    cache_write INTEGER NOT NULL,
    reasoning INTEGER NOT NULL,
    weight REAL
  );
  CREATE INDEX days_day ON days(agent, day);
  -- How far each log was read. Written in one step with what was read from it.
  CREATE TABLE logs (
    path TEXT PRIMARY KEY,
    agent INTEGER NOT NULL,
    stamp TEXT NOT NULL,
    resume TEXT
  ) WITHOUT ROWID;
  -- Whose work a chat was, and from when to when it was about an item.
  CREATE TABLE owners (
    session INTEGER NOT NULL,
    from_at INTEGER NOT NULL,
    to_at INTEGER NOT NULL,
    bot INTEGER,
    item INTEGER,
    PRIMARY KEY (session, from_at, to_at)
  ) WITHOUT ROWID;
  CREATE TABLE limit_periods (
    provider TEXT NOT NULL,
    account TEXT NOT NULL,
    limit_name TEXT NOT NULL,
    resets_at INTEGER NOT NULL,
    used_percent REAL NOT NULL,
    PRIMARY KEY (provider, account, limit_name, resets_at)
  ) WITHOUT ROWID;
  CREATE TABLE facts (name TEXT PRIMARY KEY, value TEXT NOT NULL) WITHOUT ROWID;`
  }
]

export type BookRequest = UsageBookTokens & {
  /** What makes this request itself, the same in every copy. */
  key: string
  at: number
  session: string
  model: string | null
  cwd: string | null
  weight: number | null
}

type BookLog = { path: string; stamp: string; resume: unknown }

/** A chat's owner, and the stretches in which it worked on an item. */
export type BookOwner = {
  agent: UsageBookAgent
  session: string
  botId: string | null
  /** Null when it is not known now: what the book has stays. */
  items: { from: number; to: number; uids: readonly string[] }[] | null
}

/** A clock set wrong writes times that have not come; those count as now. */
const CLOCK_SLACK_MS = 5 * 60_000
const EARLIEST_AT = Date.UTC(2023, 0, 1)
const SAME_RESET_MS = 60_000
const ALWAYS = Number.MAX_SAFE_INTEGER

const numberOrNull = (value: unknown): number | null => (typeof value === 'number' ? value : null)
const agentNumber = (agent: UsageBookAgent): number => USAGE_BOOK_AGENTS.indexOf(agent)
/** Two agents can give a chat the same id. */
const sessionName = (agent: UsageBookAgent, session: string): string => `${agent}:${session}`

function keyOf(agent: UsageBookAgent, key: string): Uint8Array {
  return createHash('sha256').update(`${agent}\0${key}`).digest().subarray(0, 16)
}

type KnownRequest = UsageBookTokens & {
  at: number
  born: number
  day: string
  weight: number | null
}

export class UsageBook {
  private readonly nameIds = new Map<string, number>()
  private readonly placeIds = new Map<string, number>()
  private readonly changedDays = new Set<string>()
  private readonly changedSessions = new Set<number>()

  private constructor(
    private readonly db: SyncDatabase,
    readonly writable: boolean
  ) {}

  static open(path: string): UsageBook {
    if (path !== ':memory:') {
      mkdirSync(dirname(path), { recursive: true })
    }
    const db = new SyncDatabase(path, { timeout: 5000 })
    try {
      db.exec('PRAGMA journal_mode = WAL; PRAGMA synchronous = NORMAL;')
      const access = migrateSqliteSchema(db, MIGRATIONS)
      if (path !== ':memory:') {
        hardenSqliteDatabaseFiles(path)
      }
      return new UsageBook(db, access !== 'read-only')
    } catch (error) {
      db.close()
      throw error
    }
  }

  close(): void {
    this.db.close()
  }

  /** Everything `work` writes is there, or nothing is: requests, how far their log was read, and sums. */
  write(work: () => void): void {
    if (!this.writable) {
      return
    }
    this.db.exec('BEGIN IMMEDIATE')
    try {
      work()
      this.nameOwners()
      this.sumChangedDays()
      this.db.exec('COMMIT')
    } catch (error) {
      if (this.db.isTransaction) {
        this.db.exec('ROLLBACK')
      }
      // Ids made in the undone step are not in the file.
      this.nameIds.clear()
      this.placeIds.clear()
      throw error
    } finally {
      this.changedDays.clear()
      this.changedSessions.clear()
    }
  }

  fact(name: string): string | null {
    const row = this.db.prepare('SELECT value FROM facts WHERE name = ?').get(name)
    return row ? String(row.value) : null
  }

  setFact(name: string, value: string | null): void {
    if (value === null) {
      this.db.prepare('DELETE FROM facts WHERE name = ?').run(name)
    } else {
      this.db.prepare('INSERT OR REPLACE INTO facts (name, value) VALUES (?, ?)').run(name, value)
    }
  }

  logs(agent: UsageBookAgent): Map<string, { stamp: string; resume: unknown }> {
    return new Map(
      this.db
        .prepare('SELECT path, stamp, resume FROM logs WHERE agent = ?')
        .all(agentNumber(agent))
        .map((row) => [String(row.path), { stamp: String(row.stamp), resume: parsed(row.resume) }])
    )
  }

  resumeOf(path: string): unknown {
    return parsed(this.db.prepare('SELECT resume FROM logs WHERE path = ?').get(path)?.resume)
  }

  /** Only how far it was read goes; what was in it stays. */
  forgetLog(path: string): void {
    this.db.prepare('DELETE FROM logs WHERE path = ?').run(path)
  }

  putRequests(
    agent: UsageBookAgent,
    requests: readonly BookRequest[],
    born: number,
    now: number
  ): void {
    for (const request of requests) {
      this.putRequest(agent, request, born, now)
    }
  }

  /** In the same step as what was read from it. */
  putLog(agent: UsageBookAgent, log: BookLog): void {
    this.db
      .prepare('INSERT OR REPLACE INTO logs (path, agent, stamp, resume) VALUES (?, ?, ?, ?)')
      .run(
        log.path,
        agentNumber(agent),
        log.stamp,
        log.resume === null ? null : JSON.stringify(log.resume)
      )
  }

  /**
   * For an agent that changes what it wrote: this chat is now exactly these requests. A copy with
   * less in it, such as an old backup or a chat with turns taken back, changes nothing: used is used.
   */
  replaceSession(
    agent: UsageBookAgent,
    session: string,
    requests: readonly BookRequest[],
    born: number,
    now: number
  ): void {
    const id = this.nameId(sessionName(agent, session))
    const known = this.db
      .prepare(
        'SELECT SUM(input + output + cache_read + cache_write) AS total FROM requests WHERE session = ?'
      )
      .get(id)
    if (
      requests.reduce((sum, request) => sum + bookTotal(request), 0) < Number(known?.total ?? 0)
    ) {
      return
    }
    for (const { day } of this.db
      .prepare('SELECT DISTINCT day FROM requests WHERE session = ?')
      .all(id)) {
      this.changedDays.add(`${agentNumber(agent)}|${String(day)}`)
    }
    this.db.prepare('DELETE FROM requests WHERE session = ?').run(id)
    for (const request of requests) {
      this.putRequest(agent, request, born, now)
    }
  }

  private putRequest(agent: UsageBookAgent, request: BookRequest, born: number, now: number): void {
    const key = keyOf(agent, request.key)
    const latest = now + CLOCK_SLACK_MS
    const at =
      request.at > latest ? now : request.at >= EARLIEST_AT ? request.at : Math.min(born, now)
    const row = this.db
      .prepare(`SELECT at, born, day, ${TOKEN_COLUMNS}, weight FROM requests WHERE key = ?`)
      .get(key)
    const known: KnownRequest | null = row
      ? {
          at: Number(row.at),
          born: Number(row.born),
          day: String(row.day),
          input: Number(row.input),
          output: Number(row.output),
          cacheRead: Number(row.cache_read),
          cacheWrite: Number(row.cache_write),
          reasoning: Number(row.reasoning),
          weight: typeof row.weight === 'number' ? row.weight : null
        }
      : null
    // A later line of the same request can be fuller, never a second one.
    const grown = known === null || tokensGrew(known, request)
    const first = known === null || at < known.at || (at === known.at && born < known.born)
    if (!grown && !first) {
      return
    }
    if (known) {
      this.changedDays.add(`${agentNumber(agent)}|${known.day}`)
    }
    const session = this.nameId(sessionName(agent, request.session))
    const day = first ? formatLocalDay(new Date(at)) : known!.day
    this.changedDays.add(`${agentNumber(agent)}|${day}`)
    this.changedSessions.add(session)
    const tokens = known ? largestTokens(known, request) : request
    const figures = [
      tokens.input,
      tokens.output,
      tokens.cacheRead,
      tokens.cacheWrite,
      tokens.reasoning,
      grown ? request.weight : known!.weight
    ]
    if (!first) {
      this.db
        .prepare(
          `UPDATE requests SET input = ?, output = ?, cache_read = ?, cache_write = ?,
            reasoning = ?, weight = ? WHERE key = ?`
        )
        .run(...figures, key)
      return
    }
    this.db
      .prepare(
        `INSERT OR REPLACE INTO requests (key, agent, at, day, born, session, model, place,
          ${TOKEN_COLUMNS}, weight) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        key,
        agentNumber(agent),
        at,
        day,
        born,
        session,
        request.model === null ? null : this.nameId(request.model),
        request.cwd === null ? null : this.placeId(request.cwd),
        ...figures
      )
  }

  private nameId(text: string): number {
    const known = this.nameIds.get(text)
    if (known !== undefined) {
      return known
    }
    this.db.prepare('INSERT OR IGNORE INTO names (text) VALUES (?)').run(text)
    const id = Number(this.db.prepare('SELECT id FROM names WHERE text = ?').get(text)?.id)
    this.nameIds.set(text, id)
    return id
  }

  /** Until `nameProjects` runs, a folder is its own project. */
  private placeId(cwd: string): number {
    const known = this.placeIds.get(cwd)
    if (known !== undefined) {
      return known
    }
    this.db
      .prepare('INSERT OR IGNORE INTO places (cwd, project_key, project) VALUES (?, ?, ?)')
      .run(cwd, `folder:${cwd}`, cwd)
    const id = Number(this.db.prepare('SELECT id FROM places WHERE cwd = ?').get(cwd)?.id)
    this.placeIds.set(cwd, id)
    return id
  }

  /** Projects can be added, renamed or removed later; the work in their folders follows. */
  nameProjects(projectOf: (cwd: string) => { key: string; name: string }): void {
    const put = this.db.prepare('UPDATE places SET project_key = ?, project = ? WHERE id = ?')
    for (const row of this.db.prepare('SELECT * FROM places').all()) {
      const project = projectOf(String(row.cwd))
      if (project.key !== row.project_key || project.name !== row.project) {
        put.run(project.key, project.name, Number(row.id))
      }
    }
  }

  addBotNames(names: Record<string, string>): void {
    const known = this.fact('botNames')
    const all = JSON.stringify({ ...(known ? JSON.parse(known) : {}), ...names })
    if (all !== known) {
      this.setFact('botNames', all)
    }
  }

  putOwner({ agent, session, botId, items }: BookOwner): void {
    const id = this.nameId(sessionName(agent, session))
    const before = this.db
      .prepare('SELECT bot FROM owners WHERE session = ? AND bot IS NOT NULL LIMIT 1')
      .get(id)?.bot
    // A bot that is gone is no longer named, but its work stays its own.
    const bot = botId === null ? (typeof before === 'number' ? before : null) : this.nameId(botId)
    const stretches =
      items === null
        ? this.db
            .prepare(
              'SELECT from_at, to_at, item FROM owners WHERE session = ? AND item IS NOT NULL'
            )
            .all(id)
            .map((row) => [Number(row.from_at), Number(row.to_at), bot, Number(row.item)] as const)
        : itemStretches(items).map(
            ({ from, to, uid }) => [from, to, bot, this.nameId(uid)] as const
          )
    const rows = [[0, ALWAYS, bot, null] as const, ...stretches]
    const known = this.db
      .prepare('SELECT from_at, to_at, bot, item FROM owners WHERE session = ? ORDER BY 1, 2')
      .all(id)
      .map((row) => JSON.stringify([row.from_at, row.to_at, row.bot, row.item]))
    const next = rows.map((row) => JSON.stringify(row)).sort()
    if (known.sort().join() === next.join()) {
      return
    }
    this.db.prepare('DELETE FROM owners WHERE session = ?').run(id)
    const put = this.db.prepare(
      'INSERT OR REPLACE INTO owners (session, from_at, to_at, bot, item) VALUES (?, ?, ?, ?, ?)'
    )
    rows.forEach((row) => put.run(id, ...row))
    this.changedSessions.add(id)
  }

  private nameOwners(): void {
    const owners = this.db.prepare(
      'SELECT from_at, to_at, bot, item FROM owners WHERE session = ? ORDER BY item IS NOT NULL'
    )
    for (const session of this.changedSessions) {
      // A helper's own log can leave out its folder; its chat names it.
      this.db
        .prepare(
          `UPDATE requests SET place = (SELECT place FROM requests
            WHERE session = ? AND place IS NOT NULL ORDER BY at LIMIT 1)
           WHERE session = ? AND place IS NULL`
        )
        .run(session, session)
      const rows = owners.all(session)
      if (rows.length === 0) {
        continue
      }
      for (const row of this.db
        .prepare('SELECT DISTINCT agent, day FROM requests WHERE session = ?')
        .all(session)) {
        this.changedDays.add(`${Number(row.agent)}|${String(row.day)}`)
      }
      for (const row of rows) {
        this.db
          .prepare(
            'UPDATE requests SET bot = ?, item = ? WHERE session = ? AND at >= ? AND at <= ?'
          )
          .run(
            numberOrNull(row.bot),
            numberOrNull(row.item),
            session,
            Number(row.from_at),
            Number(row.to_at)
          )
      }
    }
  }

  private sumChangedDays(): void {
    for (const changed of this.changedDays) {
      const [agent, day] = changed.split('|')
      this.db.prepare('DELETE FROM days WHERE agent = ? AND day = ?').run(Number(agent), day)
      this.db
        .prepare(`${INSERT_DAYS} WHERE t.agent = ? AND t.day = ? ${GROUP_DAYS}`)
        .run(Number(agent), day)
    }
  }

  /** In another time zone the same moment can be another day. Nothing is read again for it. */
  moveToTimeZone(timeZone: string): void {
    if (this.fact('timeZone') === timeZone) {
      return
    }
    const move = this.db.prepare('UPDATE requests SET day = ? WHERE key = ?')
    for (const row of this.db.prepare('SELECT key, at, day FROM requests').all()) {
      const day = formatLocalDay(new Date(Number(row.at)))
      if (day !== row.day && row.key instanceof Uint8Array) {
        move.run(day, row.key)
      }
    }
    this.db.exec(`DELETE FROM days; ${INSERT_DAYS} ${GROUP_DAYS};`)
    this.setFact('timeZone', timeZone)
  }

  /** A period's reset time can shift by seconds between readings; it stays one period. */
  putLimitPeriod(period: UsageBookLimitPeriod): void {
    const known = this.db
      .prepare(
        `SELECT resets_at, used_percent FROM limit_periods WHERE provider = ? AND account = ?
          AND limit_name = ? AND ABS(resets_at - ?) < ?`
      )
      .get(period.provider, period.account, period.limit, period.resetsAt, SAME_RESET_MS)
    if (known && Number(known.used_percent) >= period.usedPercent) {
      return
    }
    this.db
      .prepare(
        `INSERT OR REPLACE INTO limit_periods
          (provider, account, limit_name, resets_at, used_percent) VALUES (?, ?, ?, ?, ?)`
      )
      .run(
        period.provider,
        period.account,
        period.limit,
        known ? Number(known.resets_at) : period.resetsAt,
        period.usedPercent
      )
  }
}

const INSERT_DAYS = `INSERT INTO days (day, agent, model, place, bot, item, requests, ${TOKEN_COLUMNS}, weight)
  SELECT t.day, t.agent, t.model, t.place, t.bot, t.item, COUNT(*), ${TOKEN_SUMS}, SUM(t.weight)
  FROM requests t`
const GROUP_DAYS = 'GROUP BY t.day, t.agent, t.model, t.place, t.bot, t.item'

const parsed = (json: unknown): unknown => (typeof json === 'string' ? JSON.parse(json) : null)

const TOKEN_KINDS = ['input', 'output', 'cacheRead', 'cacheWrite', 'reasoning'] as const

const tokensGrew = (known: UsageBookTokens, next: UsageBookTokens): boolean =>
  TOKEN_KINDS.some((kind) => next[kind] > known[kind])

function largestTokens(a: UsageBookTokens, b: UsageBookTokens): UsageBookTokens {
  return {
    input: Math.max(a.input, b.input),
    output: Math.max(a.output, b.output),
    cacheRead: Math.max(a.cacheRead, b.cacheRead),
    cacheWrite: Math.max(a.cacheWrite, b.cacheWrite),
    reasoning: Math.max(a.reasoning, b.reasoning)
  }
}

function itemStretches(
  items: NonNullable<BookOwner['items']>
): { from: number; to: number; uid: string }[] {
  return items.flatMap(({ from, to, uids }) => {
    const [only] = uids
    return only === undefined ? [] : [{ from, to, uid: uids.length > 1 ? SEVERAL_ITEMS : only }]
  })
}
