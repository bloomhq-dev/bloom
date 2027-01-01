import { useSyncExternalStore } from 'react'
import type { ComputerVitals } from '../../../../../../shared/diagnostics/computer-vitals'
import { isBusyForAWhile, withCpuMoment, type CpuMoment } from '../computers/computer-limits'
import { useResourceViewVisible } from '../use-resource-view-visible'

const POLL_MS = 3_000

export type ShownVitals = ComputerVitals & { isBusy: boolean }

let vitals: ShownVitals | null = null
/** Running totals made of the percentages, so this computer follows the same rule as a server. */
let cpuMoments: CpuMoment[] = []
let timer: number | null = null
const listeners = new Set<() => void>()

function noteCpu(cpuPercent: number | null): boolean {
  if (cpuPercent !== null) {
    const at = Date.now()
    const last = cpuMoments.at(-1)
    // A hidden window reads nothing; that time is not counted.
    const passed = last && at - last.at < 4 * POLL_MS ? at - last.at : 0
    cpuMoments = withCpuMoment(passed > 0 ? cpuMoments : [], {
      at,
      cpuBusyMs: passed > 0 && last ? last.cpuBusyMs + (passed * cpuPercent) / 100 : 0,
      cpuTotalMs: passed > 0 && last ? last.cpuTotalMs + passed : 0
    })
  }
  return isBusyForAWhile(cpuMoments)
}

async function poll(): Promise<void> {
  const next = await window.api.memory.readComputerVitals().catch(() => null)
  if (listeners.size === 0) {
    return
  }
  vitals = next && { ...next, isBusy: noteCpu(next.cpuPercent) }
  listeners.forEach((listener) => listener())
}

/** One poll for every reader in this window; it stops with the last of them. */
function subscribe(listener: () => void): () => void {
  listeners.add(listener)
  if (timer === null) {
    void poll()
    timer = window.setInterval(() => void poll(), POLL_MS)
  }
  return () => {
    listeners.delete(listener)
    if (listeners.size === 0 && timer !== null) {
      window.clearInterval(timer)
      timer = null
    }
  }
}

const subscribeNothing = (): (() => void) => () => {}
const readVitals = (): ShownVitals | null => vitals

/** This computer's numbers, never those of a connected machine; a hidden window reads nothing. */
export function useComputerVitals(): ShownVitals | null {
  const visible = useResourceViewVisible()
  return useSyncExternalStore(visible ? subscribe : subscribeNothing, readVitals)
}
