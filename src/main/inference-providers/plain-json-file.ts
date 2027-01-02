import { randomUUID } from 'node:crypto'
import { rm, writeFile } from 'node:fs/promises'
import { renameFileWithWindowsRetryAsync } from '#shared/file-write/windows-retry-file-operations'
import { ensureOrcaUserDir } from '../credentials/orca-user-directory'

/** In one step, so a crash leaves the old file or the new one. */
export async function writePlainJson(path: string, value: unknown): Promise<void> {
  await ensureOrcaUserDir()
  const fresh = `${path}.${randomUUID()}.tmp`
  try {
    await writeFile(fresh, `${JSON.stringify(value, null, 2)}\n`, { mode: 0o600 })
    await renameFileWithWindowsRetryAsync(fresh, path)
  } finally {
    await rm(fresh, { force: true }).catch(() => undefined)
  }
}
