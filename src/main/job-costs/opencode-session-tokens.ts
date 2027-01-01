import { listOpenCodeDatabases } from '../opencode-usage/opencode-database-discovery'
import { selectSessionTokens } from '../opencode-usage/opencode-usage-row-queries'
import SyncDatabase from '../sqlite/sync-database'

/** RouterPlus and every other company set up in OpenCode too; null for chats no database here holds. */
export async function readOpenCodeSessionTokens(
  sessionIds: readonly string[]
): Promise<{ at: number; tokens: number }[] | null> {
  for (const path of await listOpenCodeDatabases()) {
    const db = new SyncDatabase(path, { readonly: true, fileMustExist: true })
    try {
      db.pragma('query_only = ON')
      const spent = selectSessionTokens(db, sessionIds)
      if (spent.length > 0) {
        return spent
      }
    } finally {
      db.close()
    }
  }
  return null
}
