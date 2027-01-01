import { runProcess } from '@orca/process-host'

const KIB = 1024
const VM_STAT_TIMEOUT_MS = 1_000
const VM_STAT_MAX_BUFFER = 64 * 1024

type SystemMemoryInfo = Partial<
  Record<'total' | 'free' | 'available' | 'fileBacked' | 'purgeable', number>
>

/**
 * "Memory in use" means one thing in Bloom: what Activity Monitor calls "Memory Used". Kept files and
 * purgeable pages are given back the moment something needs them, so they are not in use.
 */
export function availableMemoryKB(
  platform: NodeJS.Platform,
  info: SystemMemoryInfo
): number | undefined {
  if (platform === 'darwin') {
    return info.free === undefined || info.fileBacked === undefined
      ? undefined
      : info.free + info.fileBacked + (info.purgeable ?? 0)
  }
  return platform === 'linux' ? (info.available ?? info.free) : info.free
}

/** The same three counters as Electron reads, for a server that runs without Electron. */
export function parseVmStatAvailable(stdout: string): number | null {
  const pageSize = Number(/page size of (\d+) bytes/.exec(stdout)?.[1])
  const pages = (name: string): number =>
    Number(new RegExp(`^${name}:\\s+(\\d+)\\.?$`, 'm').exec(stdout)?.[1])
  const available = pages('Pages free') + pages('File-backed pages') + pages('Pages purgeable')
  return pageSize > 0 && Number.isFinite(available) ? available * pageSize : null
}

/** Null when `vm_stat` did not answer. */
export async function readMacAvailableMemory(): Promise<number | null> {
  try {
    const { code, stdout } = await runProcess({
      program: '/usr/bin/vm_stat',
      args: [],
      env: { ...process.env, LC_ALL: 'C', LANG: 'C' },
      maxOutputBytes: VM_STAT_MAX_BUFFER,
      timeoutMs: VM_STAT_TIMEOUT_MS
    })
    return code === 0 ? parseVmStatAvailable(stdout) : null
  } catch {
    return null
  }
}

/** Needs Electron; null without it. */
export function readElectronMemoryInUse(): { usedBytes: number; totalBytes: number } | null {
  try {
    const info: SystemMemoryInfo = process.getSystemMemoryInfo()
    const available = availableMemoryKB(process.platform, info)
    if (!info.total || available === undefined) {
      return null
    }
    const totalBytes = info.total * KIB
    return { totalBytes, usedBytes: Math.max(0, totalBytes - available * KIB) }
  } catch {
    return null
  }
}
