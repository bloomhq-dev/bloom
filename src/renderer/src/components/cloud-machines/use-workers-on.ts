// Where the workers of one chat or one bot run; kept by this computer.
import { useEffect, useState } from 'react'
import type { WorkersOn } from '#shared/cloud-machines/cloud-machines'
import type { RpcResultByMethod } from '#shared/rpc-contract/rpc-result-by-method'
import { callRuntimeRpc } from '@/runtime/rpc/calls/runtime-rpc-call'

export type WorkersOnOf = { botId: string } | { sessionId: string }
type Choice = RpcResultByMethod['cloudMachines.workersOn']

export function useWorkersOn(
  of: WorkersOnOf | null,
  /** Read again when this changes, such as on opening the list. */
  turn: unknown
): { choice: Choice | null; choose: (on: WorkersOn, nextOnly: boolean) => Promise<void> } {
  const key = of && JSON.stringify(of)
  const [held, setHeld] = useState<{ key: string; choice: Choice } | null>(null)
  useEffect(() => {
    if (key === null) {
      return
    }
    let ended = false
    callRuntimeRpc(
      { kind: 'local' },
      'cloudMachines.workersOn',
      { of: JSON.parse(key) },
      { background: true }
    )
      .then((choice) => !ended && setHeld({ key, choice }))
      .catch((error: unknown) => console.warn('[cloud-machines] could not read the place', error))
    return () => {
      ended = true
    }
  }, [key, turn])
  return {
    choice: held && held.key === key ? held.choice : null,
    choose: async (on, nextOnly) => {
      if (key === null) {
        return
      }
      await callRuntimeRpc({ kind: 'local' }, 'cloudMachines.setWorkersOn', {
        of: JSON.parse(key),
        on,
        nextOnly
      })
      setHeld({ key, choice: { on, nextOnly } })
    }
  }
}
