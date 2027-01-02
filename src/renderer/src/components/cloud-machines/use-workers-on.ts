// Where the workers of one chat or one bot run; kept by this computer.
import { useEffect, useRef, useState } from 'react'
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
  // Counts the choices: an answer from before the last one is old.
  const choices = useRef(0)
  useEffect(() => {
    if (key === null) {
      return
    }
    let ended = false
    const asked = choices.current
    callRuntimeRpc(
      { kind: 'local' },
      'cloudMachines.workersOn',
      { of: JSON.parse(key) },
      { background: true }
    )
      .then((choice) => !ended && asked === choices.current && setHeld({ key, choice }))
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
      // At once: a quick next click on "Only the next job" goes on from this choice.
      const mine = ++choices.current
      setHeld({ key, choice: { on, nextOnly } })
      try {
        await callRuntimeRpc({ kind: 'local' }, 'cloudMachines.setWorkersOn', {
          of: JSON.parse(key),
          on,
          nextOnly
        })
      } catch (error) {
        if (mine === choices.current) {
          setHeld(held)
        }
        throw error
      }
    }
  }
}
