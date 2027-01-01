// The busy workers of a bot, as its card and its lines in the sidebar name them.
import type { ExecutionHostId } from '../../execution-host/execution-host'

export type BusyWorker = {
  key: string
  /** Absent where a workspace is at work and no agent says so. */
  paneKey: string | undefined
  worktreeId: string
  /** The computer it runs on. */
  hostId: ExecutionHostId
  /** The bot itself at work, in one of its own chats. */
  isOwn: boolean
  title: string
  agent: string | undefined
  /** The id its agent names, as it came. */
  model: string | undefined
  /** When the job began, as far as is known. */
  since: number | undefined
  /** When it last said or did something. */
  heardAt: number | undefined
}

/** A build or a long test is over by then. */
export const QUIET_AFTER_MS = 20 * 60_000
/** In a card, before "3 more". */
export const BUSY_WORKERS_SHOWN = 6

/** Since when nothing was heard of it; null while that is not long. */
export function quietSince(heardAt: number | undefined, now: number): number | null {
  return heardAt !== undefined && now - heardAt >= QUIET_AFTER_MS ? heardAt : null
}

/** The bot's own chats first, then the newest job. Each keeps its place while it works. */
export function orderBusyWorkers<T extends Pick<BusyWorker, 'isOwn' | 'since' | 'key'>>(
  workers: readonly T[]
): T[] {
  return workers.toSorted(
    (a, b) =>
      Number(b.isOwn) - Number(a.isOwn) ||
      (b.since ?? 0) - (a.since ?? 0) ||
      (a.key < b.key ? -1 : a.key > b.key ? 1 : 0)
  )
}

export type SameAgents<T> = { agent: string | undefined; model: string | undefined; workers: T[] }

/** Workers by agent and model, in the order they came: each pair once. */
export function byAgentAndModel<T extends { agent: string | undefined; model: string | undefined }>(
  workers: readonly T[]
): SameAgents<T>[] {
  const groups = new Map<string, SameAgents<T>>()
  for (const worker of workers) {
    const key = JSON.stringify([worker.agent ?? null, worker.model ?? null])
    const group = groups.get(key)
    if (group) {
      group.workers.push(worker)
    } else {
      groups.set(key, { agent: worker.agent, model: worker.model, workers: [worker] })
    }
  }
  return [...groups.values()]
}

/** One figure for workers of the same agent; null when it is not told of each of them. */
export function sumOfAll(tokens: readonly (number | null | undefined)[]): number | null {
  return tokens.reduce<number | null>(
    (sum, each) => (sum === null || each == null ? null : sum + each),
    tokens.length > 0 ? 0 : null
  )
}
