import { existsSync } from 'node:fs'
import {
  USAGE_BOOK_AGENTS,
  type UsageBookPeriod,
  type UsageBookRow,
  type UsageBookView
} from '#shared/usage-book/usage-book'
import { tableExists } from '../sqlite/sqlite-schema-probes'
import type { SqliteRow } from '../sqlite/sqlite-statement'
import SyncDatabase from '../sqlite/sync-database'
import { formatLocalDay, shiftDay } from '../usage/reporting/range-query/usage-calendar-range'

const HOUR_MS = 3_600_000
const LEARN_DAYS = 14
const LIMIT_DAYS = 120

const EMPTY: UsageBookView = {
  agentsOn: null,
  rows: [],
  hours: [],
  pastLimits: [],
  fill: null,
  readAt: null,
  sinceDay: null,
  failed: null,
  botNames: {}
}

const text = (value: unknown): string | null => (typeof value === 'string' ? value : null)

function bookRow(row: SqliteRow): UsageBookRow | null {
  const agent = USAGE_BOOK_AGENTS[Number(row.agent)]
  return agent
    ? {
        agent,
        day: String(row.day),
        model: text(row.model),
        projectKey: text(row.project_key),
        project: text(row.project),
        botId: text(row.bot),
        itemUid: text(row.item),
        requests: Number(row.requests),
        input: Number(row.input),
        output: Number(row.output),
        cacheRead: Number(row.cache_read),
        cacheWrite: Number(row.cache_write),
        reasoning: Number(row.reasoning),
        weight: typeof row.weight === 'number' ? row.weight : null
      }
    : null
}

const NAMED = `
  LEFT JOIN names model ON model.id = t.model LEFT JOIN places place ON place.id = t.place
  LEFT JOIN names bot ON bot.id = t.bot LEFT JOIN names item ON item.id = t.item`
const COLUMNS = `t.agent, t.day, model.text AS model, place.project_key, MAX(place.project) AS project,
  bot.text AS bot, item.text AS item, SUM(t.input) AS input, SUM(t.output) AS output,
  SUM(t.cache_read) AS cache_read, SUM(t.cache_write) AS cache_write,
  SUM(t.reasoning) AS reasoning, SUM(t.weight) AS weight`
const GROUPS = 'GROUP BY t.agent, t.day, t.model, place.project_key, t.bot, t.item'

function readRows(db: SyncDatabase, period: UsageBookPeriod, now: number): UsageBookRow[] {
  const rows =
    period.kind === 'days'
      ? db
          .prepare(
            `SELECT ${COLUMNS}, SUM(t.requests) AS requests FROM days t ${NAMED}
             WHERE t.day >= ? ${GROUPS}`
          )
          .all(shiftDay(formatLocalDay(new Date(now)), 1 - period.days))
      : USAGE_BOOK_AGENTS.flatMap((agent, index) =>
          db
            .prepare(
              `SELECT ${COLUMNS}, COUNT(*) AS requests FROM requests t ${NAMED}
               WHERE t.agent = ? AND t.at >= ? ${GROUPS}`
            )
            .all(index, period.since[agent] ?? period.otherwise)
        )
  return rows.map(bookRow).filter((row) => row !== null)
}

/** Agent by agent, as only then the index leads to these two weeks instead of through every year. */
function readHours(db: SyncDatabase, since: number): UsageBookView['hours'] {
  const hours = db.prepare(
    `SELECT at / ${HOUR_MS} AS hour, SUM(weight) AS weight FROM requests
     WHERE agent = ? AND at >= ? AND weight IS NOT NULL GROUP BY at / ${HOUR_MS}`
  )
  return USAGE_BOOK_AGENTS.flatMap((agent, index) =>
    hours
      .all(index, since)
      .map((row) => ({ agent, hour: Number(row.hour), weight: Number(row.weight) }))
  )
}

/** Answers from what is in the book now; filling goes on beside it. */
export function readUsageBook(
  path: string,
  period: UsageBookPeriod,
  now = Date.now()
): UsageBookView {
  if (!existsSync(path)) {
    return EMPTY
  }
  const db = new SyncDatabase(path, { readonly: true, timeout: 5000 })
  try {
    if (!tableExists(db, 'facts')) {
      return EMPTY
    }
    const facts = new Map(
      db
        .prepare('SELECT name, value FROM facts')
        .all()
        .map((row) => [String(row.name), String(row.value)])
    )
    const fill = facts.get('fill')
    const readAt = facts.get('readAt')
    return {
      agentsOn: USAGE_BOOK_AGENTS.filter((agent) => facts.get('agentsOn')?.includes(`"${agent}"`)),
      rows: readRows(db, period, now),
      hours: readHours(db, now - LEARN_DAYS * 24 * HOUR_MS),
      pastLimits: db
        .prepare('SELECT * FROM limit_periods WHERE resets_at >= ? ORDER BY resets_at')
        .all(now - LIMIT_DAYS * 24 * HOUR_MS)
        .map((row) => ({
          provider: String(row.provider),
          account: String(row.account),
          limit: String(row.limit_name),
          resetsAt: Number(row.resets_at),
          usedPercent: Number(row.used_percent)
        })),
      // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: written by the filler from the same type.
      fill: fill ? (JSON.parse(fill) as UsageBookView['fill']) : null,
      readAt: readAt ? Number(readAt) : null,
      sinceDay: text(db.prepare('SELECT MIN(day) AS day FROM days').get()?.day),
      failed: facts.get('failed') ?? null,
      botNames: JSON.parse(facts.get('botNames') ?? '{}')
    }
  } finally {
    db.close()
  }
}
