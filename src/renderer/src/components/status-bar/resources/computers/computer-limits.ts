import { cpuPercentBetween, type HostLoad } from '#shared/diagnostics/host-load'

/**
 * When a number gets amber and a word. Below these a computer is fine and its bars stay neutral.
 * Memory and disk: 90% in use. CPU: 90% on average over the last minute or longer, because a build
 * that takes every core for some seconds is no news.
 */
export const FULL_PERCENT = 90
const BUSY_PERCENT = 90
const BUSY_FOR_MS = 60_000
/** Longer ago says nothing of now. */
const KEPT_FOR_MS = 10 * 60_000

export type CpuMoment = Pick<HostLoad, 'cpuBusyMs' | 'cpuTotalMs'> & { at: number }

/** `moments` with `next`, without what is too old to count. */
export function withCpuMoment<T extends CpuMoment>(moments: readonly T[], next: T): T[] {
  return [...moments.filter(({ at }) => next.at - at <= KEPT_FOR_MS), next]
}

/** Running totals make this true right when the list opens, if a reading of some minutes ago is known. */
export function isBusyForAWhile(moments: readonly CpuMoment[]): boolean {
  const last = moments.at(-1)
  const before = last && moments.findLast(({ at }) => last.at - at >= BUSY_FOR_MS)
  const percent = before ? cpuPercentBetween(before, last) : null
  return percent !== null && percent >= BUSY_PERCENT
}

/** 0 to 100; null without a total. */
export function percentOf(used: number, total: number): number | null {
  return total > 0 ? Math.round(Math.min(1, Math.max(0, used / total)) * 100) : null
}
