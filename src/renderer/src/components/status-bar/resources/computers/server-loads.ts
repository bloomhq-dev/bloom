import { useEffect, useSyncExternalStore } from 'react'
import { callRuntimeRpc } from '@/runtime/rpc/calls/runtime-rpc-call'
import { isRuntimeScopeForbiddenError } from '@/runtime/rpc/calls/runtime-rpc-result'
import { createListenerSet } from '#shared/collections/listener-set'
import type { DiskRoom } from '#shared/diagnostics/computer-vitals'
import { cpuPercentBetween } from '#shared/diagnostics/host-load'
import { LOCAL_EXECUTION_HOST_ID } from '#shared/execution-host/execution-host'
import { HOSTS_BEFORE, isMethodMissing } from '#shared/older-versions/hosts-before'
import { isBusyForAWhile, withCpuMoment } from './computer-limits'
import { isPairJudged, isSameComputer, judgePair, type LoadMoment } from './same-computer'

const POLL_MS = 5_000
// CPU needs two readings, so the second comes early, but after the server's 1 s reuse of the first.
const SECOND_READ_MS = 1_500
const TIMEOUT_MS = 5_000
// A teammate's computer always refuses; one held by an organization sign-in stops refusing after it.
const REFUSED_RETRY_MS = 60_000
/** Two readings further apart say nothing of now. */
const CPU_SPAN_MS = 15_000
/** What was read shortly before the list opened again still stands until the next answer. */
const STILL_GOOD_MS = 30_000

export type ServerLoad = {
  state: 'read' | 'not-answering' | 'too-old' | 'refused'
  cpuPercent: number | null
  isBusy: boolean
  memory: { usedBytes: number; totalBytes: number } | null
  /** Undefined from a server that does not tell it. */
  disk: DiskRoom | null | undefined
  at: number
}

type Reader = { users: number; stop: () => void }

const readers = new Map<string, Reader>()
const momentsById = new Map<string, LoadMoment[]>()
const changes = createListenerSet()
let loads: ReadonlyMap<string, ServerLoad> = new Map()

function publish(id: string, load: Omit<ServerLoad, 'at'>): void {
  loads = new Map(loads).set(id, { ...load, at: Date.now() })
  changes.notify()
}

const unread = (state: ServerLoad['state']): Omit<ServerLoad, 'at'> => ({
  state,
  cpuPercent: null,
  isBusy: false,
  memory: null,
  disk: undefined
})

function compareWithOthers(id: string, moments: readonly LoadMoment[]): void {
  for (const other of readers.keys()) {
    if (other === id || isPairJudged(id, other)) {
      continue
    }
    const isSame = isSameComputer(moments, momentsById.get(other) ?? [])
    if (isSame !== null) {
      judgePair(id, other, isSame)
    }
  }
}

/** One early third reading, so two lines for one computer become one at once. */
const isStillToCompare = (id: string): boolean =>
  [...readers.keys()].some((other) => other !== id && !isPairJudged(id, other))

/** Asks one server until stopped; the next read is planned only after the last one settled. */
function startReader(id: string): () => void {
  let stopped = false
  let timer: number | undefined
  let misses = 0
  let reads = 0
  const read = async (): Promise<void> => {
    let nextInMs = POLL_MS
    const sentAt = Date.now()
    try {
      const load = await callRuntimeRpc(
        id === LOCAL_EXECUTION_HOST_ID
          ? { kind: 'local' }
          : { kind: 'environment', environmentId: id },
        'diagnostics.hostLoad',
        undefined,
        {
          timeoutMs: TIMEOUT_MS,
          // Only connected servers are asked, and an older one answers method_not_found.
          skipCompatibilityCheck: true,
          // A list left open is no use of an idle WSL host.
          background: true
        }
      )
      if (stopped) {
        return
      }
      misses = 0
      const before = momentsById.get(id)?.at(-1)
      const moment: LoadMoment = { ...load, sentAt, at: Date.now() }
      const moments = withCpuMoment(momentsById.get(id) ?? [], moment)
      momentsById.set(id, moments)
      const isRecent = before !== undefined && moment.at - before.at <= CPU_SPAN_MS
      const shown = loads.get(id)?.cpuPercent ?? null
      publish(id, {
        state: 'read',
        cpuPercent: (isRecent ? cpuPercentBetween(before, moment) : null) ?? shown,
        isBusy: isBusyForAWhile(moments),
        memory: { usedBytes: load.usedMemory, totalBytes: load.totalMemory },
        disk: load.disk
      })
      compareWithOthers(id, moments)
      reads += 1
      if (!isRecent || (reads === 2 && isStillToCompare(id))) {
        nextInMs = SECOND_READ_MS
      }
    } catch (error) {
      if (stopped) {
        return
      }
      if (isMethodMissing(error, HOSTS_BEFORE.v1_4_328)) {
        // Not asked again until the list reopens or the server reconnects.
        publish(id, unread('too-old'))
        return
      }
      if (isRuntimeScopeForbiddenError(error)) {
        publish(id, unread('refused'))
        nextInMs = REFUSED_RETRY_MS
      } else {
        misses += 1
        // One slow answer keeps the shown reading.
        if (misses > 1 || loads.get(id)?.state !== 'read') {
          publish(id, unread('not-answering'))
        }
      }
    }
    timer = window.setTimeout(() => void read(), nextInMs)
  }
  const known = loads.get(id)
  if (known && Date.now() - known.at > STILL_GOOD_MS) {
    loads = new Map([...loads].filter(([other]) => other !== id))
  }
  void read()
  return () => {
    stopped = true
    window.clearTimeout(timer)
  }
}

function hold(id: string): () => void {
  const reader = readers.get(id) ?? { users: 0, stop: startReader(id) }
  reader.users += 1
  readers.set(id, reader)
  return () => {
    reader.users -= 1
    // Later in this turn another list may hold it again; then it goes on without a new first read.
    queueMicrotask(() => {
      if (reader.users === 0 && readers.get(id) === reader) {
        readers.delete(id)
        reader.stop()
      }
    })
  }
}

const readLoads = (): ReadonlyMap<string, ServerLoad> => loads

/** What the servers say of their computers, as far as they were asked. */
export function useServerLoads(): ReadonlyMap<string, ServerLoad> {
  return useSyncExternalStore(changes.subscribe, readLoads)
}

/** Only these are asked, and only while this is mounted. */
export function useAskServers(ids: readonly string[]): void {
  const key = ids.join('\n')
  useEffect(() => {
    const releases = key.split('\n').filter(Boolean).map(hold)
    return () => releases.forEach((release) => release())
  }, [key])
}
