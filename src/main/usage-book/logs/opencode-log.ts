import { createHash } from 'node:crypto'
import { getProcessedDatabaseInfo } from '../../opencode-usage/opencode-database-discovery'
import { parseOpenCodeUsageRow } from '../../opencode-usage/opencode-usage-row-parsing'
import { selectUsageRows } from '../../opencode-usage/opencode-usage-row-queries'
import { columnExists, tableExists } from '../../sqlite/sqlite-schema-probes'
import SyncDatabase from '../../sqlite/sync-database'
import type { BookRequest } from '../usage-book-file'
import type { AgentLog } from './agent-log'

/** What a database held of each chat when it was read, so only changed chats are written again. */
type OpenCodeResume = { chats: Record<string, string> }

export type OpenCodeReading = {
  chats: { session: string; requests: BookRequest[] }[]
  resume: OpenCodeResume
}

export async function changedOpenCodeDatabases(
  paths: readonly string[],
  read: ReadonlyMap<string, { stamp: string }>
): Promise<AgentLog[]> {
  const logs: AgentLog[] = []
  for (const path of paths) {
    const info = await getProcessedDatabaseInfo(path)
    const stamp = [info.mtimeMs, info.size, info.walMtimeMs, info.walSize].join(':')
    if (read.get(path)?.stamp !== stamp) {
      logs.push({
        agent: 'opencode',
        path,
        stamp,
        bytes: info.size + (info.walSize ?? 0),
        changedAt: Math.max(info.mtimeMs, info.walMtimeMs ?? 0),
        born: Math.floor(info.mtimeMs)
      })
    }
  }
  return logs
}

/** Helpers run as chats of their own under the chat that started them. */
function leadChats(db: SyncDatabase): (session: string) => string {
  const parents = new Map<string, string>()
  for (const table of ['session', 'session_v2']) {
    if (tableExists(db, table) && columnExists(db, table, 'parent_id')) {
      for (const row of db
        .prepare(`SELECT id, parent_id FROM ${table} WHERE parent_id IS NOT NULL`)
        .all()) {
        parents.set(String(row.id), String(row.parent_id))
      }
    }
  }
  return (session) => {
    let lead = session
    for (let depth = 0; depth < 16; depth++) {
      const parent = parents.get(lead)
      if (parent === undefined) {
        break
      }
      lead = parent
    }
    return lead
  }
}

/** RouterPlus and every other provider set up in OpenCode write here, under their own model names. */
export function readOpenCodeDatabase(path: string, resume: unknown): OpenCodeReading {
  // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: only this function writes it.
  const known = (resume as OpenCodeResume | null)?.chats ?? {}
  const db = new SyncDatabase(path, { readonly: true, fileMustExist: true })
  try {
    db.pragma('query_only = ON')
    const leadOf = leadChats(db)
    const bySession = new Map<string, BookRequest[]>()
    for (const row of selectUsageRows(db)) {
      const event = parseOpenCodeUsageRow(row)
      if (!event || event.totalTokens <= 0) {
        continue
      }
      const session = leadOf(event.sessionId)
      const cacheWrite = event.cacheWriteInputTokens ?? 0
      const figures = {
        input: event.inputTokens - event.cachedInputTokens,
        output: event.outputTokens + event.reasoningOutputTokens,
        cacheRead: event.cachedInputTokens - cacheWrite,
        cacheWrite,
        reasoning: event.reasoningOutputTokens
      }
      const requests = bySession.get(session) ?? []
      bySession.set(session, requests)
      requests.push({
        // A backup and a fork hold the same message under other ids, never at another moment.
        key: JSON.stringify([event.timestamp, event.model, ...Object.values(figures)]),
        at: Date.parse(event.timestamp),
        session,
        model: event.model,
        cwd: event.cwd,
        weight: null,
        ...figures
      })
    }
    const chats: Record<string, string> = {}
    const changed: OpenCodeReading['chats'] = []
    for (const [session, requests] of bySession) {
      const hash = createHash('sha256')
      requests.forEach(({ key, cwd }) => hash.update(`${key}\0${cwd}\n`))
      const digest = hash.digest('base64url').slice(0, 16)
      chats[session] = digest
      if (known[session] !== digest) {
        changed.push({ session, requests })
      }
    }
    return { chats: changed, resume: { chats } }
  } finally {
    db.close()
  }
}
