import os from 'node:os'
import type { ComputerVitals } from '../../shared/diagnostics/computer-vitals'
import { readDiskRoom } from './disk-room'
import { readElectronMemoryInUse } from './memory-in-use'

const SHARED_SAMPLE_MS = 2_000
const CPU_BASELINE_MAX_AGE_MS = 10_000
const CPU_FIRST_SPAN_MS = 500

type CpuTimes = { busy: number; total: number; at: number }

let cpuBaseline: CpuTimes | null = null
let sample: { at: number; value: Promise<ComputerVitals> } | null = null

/** Reads platform counters only; no process is started. Windows that ask together share one sample. */
export function readComputerVitals(dataPath: string): Promise<ComputerVitals> {
  const now = performance.now()
  if (!sample || now - sample.at >= SHARED_SAMPLE_MS) {
    sample = { at: now, value: takeSample(dataPath) }
  }
  return sample.value
}

async function takeSample(dataPath: string): Promise<ComputerVitals> {
  const [cpuPercent, disk] = await Promise.all([readCpuPercent(), readDiskRoom(dataPath)])
  return { cpuPercent, memory: readElectronMemoryInUse(), disk }
}

function readCpuTimes(): CpuTimes {
  let busy = 0
  let total = 0
  for (const { times } of os.cpus()) {
    const active = times.user + times.nice + times.sys + times.irq
    busy += active
    total += active + times.idle
  }
  return { busy, total, at: performance.now() }
}

async function readCpuPercent(): Promise<number | null> {
  let from = cpuBaseline
  // Why: after a pause the old counters would average over the whole time the window was hidden.
  if (!from || performance.now() - from.at > CPU_BASELINE_MAX_AGE_MS) {
    from = readCpuTimes()
    await new Promise((resolve) => setTimeout(resolve, CPU_FIRST_SPAN_MS))
  }
  const to = readCpuTimes()
  cpuBaseline = to
  const total = to.total - from.total
  return total > 0 ? Math.min(100, Math.max(0, ((to.busy - from.busy) / total) * 100)) : null
}
