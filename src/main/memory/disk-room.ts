import { statfs } from 'node:fs/promises'
import type { DiskRoom } from '#shared/diagnostics/computer-vitals'

const READ_INTERVAL_MS = 60_000
const WAIT_MS = 500

type Reading = { at: number; room: DiskRoom | null; pending: Promise<void> | null }

const readings = new Map<string, Reading>()

/** The disk that holds `folder`, asked at most once a minute; null when it could not be read. */
export async function readDiskRoom(folder: string): Promise<DiskRoom | null> {
  let reading = readings.get(folder)
  if (!reading) {
    reading = { at: Number.NEGATIVE_INFINITY, room: null, pending: null }
    readings.set(folder, reading)
  }
  const current = reading
  if (!current.pending && performance.now() - current.at >= READ_INTERVAL_MS) {
    current.at = performance.now()
    current.pending = statfs(folder)
      .then(
        (stats) => {
          current.room = {
            freeBytes: stats.bavail * stats.bsize,
            totalBytes: stats.blocks * stats.bsize
          }
        },
        () => {
          current.room = null
        }
      )
      .finally(() => {
        current.pending = null
      })
  }
  if (current.pending) {
    // Why: a hung volume must not hold back CPU and memory; its reading joins a later sample.
    await Promise.race([current.pending, new Promise((resolve) => setTimeout(resolve, WAIT_MS))])
  }
  return current.room
}
