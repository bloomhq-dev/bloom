import type { DiskRoom } from './computer-vitals'

/** One machine's load. CPU times are running totals across all cores, so a reader compares two replies
 *  and the machine keeps no state between them. */
export type HostLoad = {
  cpuBusyMs: number
  cpuTotalMs: number
  usedMemory: number
  totalMemory: number
  /** The disk with the server's home folder. Null: it could not be read. Absent: a server from before it was told. */
  disk?: DiskRoom | null
}

/** Whole-machine CPU use between two replies, 0-100; null when they can't be compared. */
export function cpuPercentBetween(
  previous: Pick<HostLoad, 'cpuBusyMs' | 'cpuTotalMs'>,
  next: Pick<HostLoad, 'cpuBusyMs' | 'cpuTotalMs'>
): number | null {
  const total = next.cpuTotalMs - previous.cpuTotalMs
  const busy = next.cpuBusyMs - previous.cpuBusyMs
  // Totals only fall when the machine restarted.
  return total > 0 && busy >= 0 ? Math.min(100, (busy / total) * 100) : null
}
