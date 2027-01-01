import { useCallback, useEffect, useRef, useSyncExternalStore } from 'react'
import {
  careChoice,
  type CareAgent,
  type CareChoice,
  type CareStep
} from '#shared/care-dial/care-dial'
import { isRefusedByHost } from '#shared/older-versions/hosts-before'
import { rememberChosenModel } from '@/lib/agent-session/options/native-chat-session-option-settings-write'
import { callRuntimeRpc } from '@/runtime/rpc/calls/runtime-rpc-call'

export type CareDialOf =
  | { kind: 'chat'; sessionId: string }
  | { kind: 'bot'; botId: string }
  | { kind: 'agent'; agent: CareAgent }

export type CareDialControl = {
  /** What was chosen; show it only while it holds (`careChoiceHolds`). */
  choice: CareChoice | null
  /** Null: the person chose the model themselves. `model`: the listed one a chat now runs for the step,
   *  remembered with its level for the chats after it. */
  choose: (agent: CareAgent, step: CareStep | null, model?: string) => void
}

/** Answers kept for the next visit, so a chat does not show another name for a moment. */
const known = new Map<string, CareChoice | null>()
const MAX_KNOWN = 200
const listeners = new Set<() => void>()

function subscribe(listener: () => void): () => void {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

function remember(key: string, choice: CareChoice | null): void {
  known.delete(key)
  known.set(key, choice)
  const [oldest] = known.keys()
  if (known.size > MAX_KNOWN && oldest !== undefined) {
    known.delete(oldest)
  }
  listeners.forEach((listener) => listener())
}

/** The dial of a chat, a bot or an agent's new chats; null until read, and on a host without it. */
export function useCareDial(
  of: CareDialOf | null,
  environmentId: string | null,
  /** What runs now: when it changes, another window may have turned the dial. */
  setup: string
): CareDialControl | null {
  const key = of && JSON.stringify([environmentId, of])
  const turns = useRef(0)
  const choice = useSyncExternalStore(subscribe, () => (key === null ? undefined : known.get(key)))

  useEffect(() => {
    if (key === null) {
      return
    }
    let ended = false
    const turn = turns.current
    callRuntimeRpc(...request(key, 'careDial.get'), { background: true })
      .then((answer) => {
        if (!ended && turn === turns.current) {
          remember(key, answer.choice)
        }
      })
      .catch((error: unknown) => {
        if (!isRefusedByHost(error)) {
          console.warn('[care-dial] could not read the step', error)
        }
      })
    return () => {
      ended = true
    }
  }, [key, setup])

  const choose = useCallback(
    (agent: CareAgent, step: CareStep | null, model?: string): void => {
      if (key === null) {
        return
      }
      const before = known.get(key) ?? null
      const turn = (turns.current += 1)
      remember(key, step && careChoice(agent, step))
      const [host, , { of: place }] = request(key, 'careDial.get')
      if (step && model && place.kind === 'chat') {
        // Together: picks sent one by one can arrive the wrong way round, and then the level is lost.
        const { effort } = careChoice(agent, step)
        rememberChosenModel(host, agent, { model, effort }, place.sessionId)
      }
      callRuntimeRpc(host, 'careDial.set', { of: place, agent, step }).catch((error: unknown) => {
        console.warn('[care-dial] could not keep the step', error)
        if (turn === turns.current) {
          remember(key, before)
        }
      })
    },
    [key]
  )
  return choice === undefined ? null : { choice, choose }
}

function request(key: string, method: 'careDial.get') {
  // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: the key is this pair, written by the hook above.
  const [environmentId, of] = JSON.parse(key) as [string | null, CareDialOf]
  return [
    environmentId === null
      ? ({ kind: 'local' } as const)
      : ({ kind: 'environment', environmentId } as const),
    method,
    { of }
  ] as const
}
