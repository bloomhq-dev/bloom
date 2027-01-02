// Which computer each chat's worker chip names now, so the place line beside it does not repeat it.
import { useEffect, useSyncExternalStore } from 'react'
import {
  LOCAL_EXECUTION_HOST_ID,
  parseExecutionHostId
} from '#shared/execution-host/execution-host'
import type { WorkersOn } from '#shared/cloud-machines/cloud-machines'

const said = new Map<string, WorkersOn[]>()
const listeners = new Set<() => void>()
const changed = (): void => listeners.forEach((listener) => listener())

const subscribe = (listener: () => void): (() => void) => {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

/** A computer's key in the list, as the choice of where workers run names it. */
function asChoice(key: string): WorkersOn {
  if (key === LOCAL_EXECUTION_HOST_ID) {
    return 'here'
  }
  const host = parseExecutionHostId(key)
  if (host?.kind === 'runtime') {
    return `server:${host.environmentId}`
  }
  // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: else `cloud:<provider>`; an SSH key matches no choice.
  return key.replace(/^cloud:/, '') as WorkersOn
}

export function useSayWorkerComputer(sessionId: string | undefined, key: string | undefined): void {
  useEffect(() => {
    if (!sessionId || !key) {
      return
    }
    const choice = asChoice(key)
    said.set(sessionId, [...(said.get(sessionId) ?? []), choice])
    changed()
    return () => {
      const left = [...(said.get(sessionId) ?? [])]
      left.splice(left.indexOf(choice), 1)
      if (left.length > 0) {
        said.set(sessionId, left)
      } else {
        said.delete(sessionId)
      }
      changed()
    }
  }, [sessionId, key])
}

export function useSaidWorkerComputer(sessionId: string): WorkersOn | undefined {
  return useSyncExternalStore(subscribe, () => said.get(sessionId)?.at(-1))
}
