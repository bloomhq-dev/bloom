import { stat } from 'node:fs/promises'
import type { UsageBookAgent } from '#shared/usage-book/usage-book'
import { isDefinitiveAbsence } from '#shared/errors/definitive-filesystem-absence'
import type { BookRequest } from '../usage-book-file'

/** What reading one log gave: its requests, and where to go on when it has grown. */
export type AgentLogReading = { requests: BookRequest[]; resume: unknown }

export type AgentLog = {
  agent: UsageBookAgent
  path: string
  /** Changes when the log does. */
  stamp: string
  /** Bytes not read yet, as far as a stat can tell. */
  bytes: number
  changedAt: number
  born: number
}

type ReadSoFar = ReadonlyMap<string, { stamp: string; resume: unknown }>

function parsedBytesOf(resume: unknown): number {
  const checkpoint =
    typeof resume === 'object' && resume !== null && 'checkpoint' in resume
      ? resume.checkpoint
      : null
  return typeof checkpoint === 'object' &&
    checkpoint !== null &&
    'parsedBytes' in checkpoint &&
    typeof checkpoint.parsedBytes === 'number'
    ? checkpoint.parsedBytes
    : 0
}

const STAT_BATCH = 32

/** Those of `paths` that changed since they were read. A log that went away meanwhile is left out. */
export async function changedLogs(
  agent: UsageBookAgent,
  paths: readonly string[],
  read: ReadSoFar
): Promise<AgentLog[]> {
  const logs: AgentLog[] = []
  for (let start = 0; start < paths.length; start += STAT_BATCH) {
    const batch = paths.slice(start, start + STAT_BATCH)
    const stats = await Promise.all(
      batch.map((path) =>
        stat(path).catch((error: unknown) => {
          if (isDefinitiveAbsence(error)) {
            return null
          }
          throw error
        })
      )
    )
    stats.forEach((found, index) => {
      const path = batch[index]
      if (!found?.isFile() || path === undefined) {
        return
      }
      const stamp = `${found.mtimeMs}:${found.size}`
      const known = read.get(path)
      if (known?.stamp === stamp) {
        return
      }
      const parsed = parsedBytesOf(known?.resume)
      logs.push({
        agent,
        path,
        stamp,
        bytes: found.size >= parsed ? found.size - parsed : found.size,
        changedAt: found.mtimeMs,
        born: Math.floor(found.birthtimeMs || found.mtimeMs)
      })
    })
  }
  return logs
}
