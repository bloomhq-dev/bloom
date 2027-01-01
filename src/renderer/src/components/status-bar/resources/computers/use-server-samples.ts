import { useState } from 'react'
import { useAppStoreKeyWhen } from '@/store/use-app-store-keys'
import { useRuntimeHostResources } from '../../host-connections/use-runtime-host-resources'
import { useResourceMemorySnapshot } from '../use-resource-memory-snapshot'
import type { Computer, ComputerServer } from './use-computers'
import type { ServerSample } from './uses-most'

// Half as often as the list of everything reads, which also shows each process.
const POLL_MS = 4_000
/** A reading of just before the line opened may stand in for its first own one. */
const STILL_GOOD_MS = 4_000

type Reading = { sample: ServerSample | null; isSettled: boolean }
const NOTHING: Reading = { sample: null, isSettled: true }

function useServerSample(server: ComputerServer | undefined, active: boolean): Reading {
  const reads = active && server?.contact === 'on'
  const isHere = reads && server.environmentId === null
  const [openedAt] = useState(() => Date.now())
  useResourceMemorySnapshot(isHere, POLL_MS)
  const here = useAppStoreKeyWhen(isHere, 'memorySnapshot', (snapshot) => snapshot, null)
  const hereFailed = useAppStoreKeyWhen(
    isHere,
    'memorySnapshotError',
    (error) => error !== null,
    false
  )
  const there = useRuntimeHostResources(reads, reads ? server.environmentId : null, POLL_MS).result
  if (!reads) {
    return NOTHING
  }
  const snapshot = isHere
    ? here && here.collectedAt > openedAt - STILL_GOOD_MS
      ? here
      : null
    : there?.status === 'sampled'
      ? there.snapshot
      : null
  return {
    sample: snapshot && { hostId: server.hostId, label: server.label, snapshot },
    isSettled: snapshot !== null || (isHere ? hereFailed : there !== null)
  }
}

/** What each server of the open computer says of its own processes. More than three on one is not seen. */
export function useServerSamples(
  { servers }: Computer,
  active: boolean
): { samples: readonly ServerSample[]; isSettled: boolean } {
  const readings = [
    useServerSample(servers[0], active),
    useServerSample(servers[1], active),
    useServerSample(servers[2], active)
  ]
  return {
    samples: readings.flatMap(({ sample }) => sample ?? []),
    isSettled: readings.every(({ isSettled }) => isSettled)
  }
}
