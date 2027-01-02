import { useCallback, useEffect, useMemo, useSyncExternalStore } from 'react'
import { isRefusedByHost } from '#shared/older-versions/hosts-before'
import type { ChatContextAnswer } from '#shared/rpc-contract/chat-context/chat-context-rpc-results'
import type { CONTEXT_SIZES } from '#shared/team/context-sizes'
import { callRuntimeRpc } from '@/runtime/rpc/calls/runtime-rpc-call'

export type ContextPick = (typeof CONTEXT_SIZES)[number] | null | 'team'

export type ChatContextControl = {
  answer: ChatContextAnswer
  /** `team` lets go of the chat's own size. */
  choose: (model: string, size: ContextPick) => void
  /** Whether its agent runs changes while nobody looks. */
  refresh: () => void
}

/** Kept for the next visit, so a button does not show another size for a moment. */
const known = new Map<string, ChatContextAnswer>()
const MAX_KNOWN = 200
const listeners = new Set<() => void>()
/** An answer older than the last choice is not shown. */
let turns = 0

function subscribe(listener: () => void): () => void {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

function remember(key: string, answer: ChatContextAnswer): void {
  known.delete(key)
  known.set(key, answer)
  const [oldest] = known.keys()
  if (known.size > MAX_KNOWN && oldest !== undefined) {
    known.delete(oldest)
  }
  listeners.forEach((listener) => listener())
}

const targetOf = (environmentId: string | null) =>
  environmentId === null
    ? ({ kind: 'local' } as const)
    : ({ kind: 'environment', environmentId } as const)

function read(key: string, environmentId: string | null, sessionId: string): void {
  const turn = turns
  callRuntimeRpc(targetOf(environmentId), 'chatContext.get', { sessionId }, { background: true })
    .then((answer) => {
      if (turn === turns) {
        remember(key, answer)
      }
    })
    .catch((error: unknown) => {
      if (!isRefusedByHost(error)) {
        console.warn('[chat-context] could not read the context of a chat', error)
      }
    })
}

function withSize(before: ChatContextAnswer, model: string, size: ContextPick): ChatContextAnswer {
  const { [model]: _before, ...others } = before.chat
  return { ...before, chat: size === 'team' ? others : { ...others, [model]: size } }
}

/** How much context a chat works with; null until read, and on a host from before this. */
export function useChatContext(
  sessionId: string | undefined,
  environmentId: string | null
): ChatContextControl | null {
  const key = sessionId === undefined ? null : JSON.stringify([environmentId, sessionId])
  const answer = useSyncExternalStore(subscribe, () => (key === null ? undefined : known.get(key)))
  const refresh = useCallback(() => {
    if (key !== null && sessionId !== undefined) {
      read(key, environmentId, sessionId)
    }
  }, [key, environmentId, sessionId])
  useEffect(refresh, [refresh])
  const choose = useCallback(
    (model: string, size: ContextPick): void => {
      const before = key === null ? undefined : known.get(key)
      if (key === null || sessionId === undefined || !before) {
        return
      }
      const turn = (turns += 1)
      remember(key, withSize(before, model, size))
      callRuntimeRpc(targetOf(environmentId), 'chatContext.set', { sessionId, model, size })
        .then((saved) => turn === turns && remember(key, saved))
        .catch((error: unknown) => {
          console.warn('[chat-context] could not keep the context of a chat', error)
          if (turn === turns) {
            remember(key, before)
          }
        })
    },
    [key, environmentId, sessionId]
  )
  return useMemo(() => (answer ? { answer, choose, refresh } : null), [answer, choose, refresh])
}
