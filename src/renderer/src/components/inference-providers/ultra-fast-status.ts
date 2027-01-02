// What each Nexus account's Ultra-fast drop ends at, read from this computer's main process.
import { useEffect, useSyncExternalStore } from 'react'
import { useNow } from '@/lib/window-activity/use-now'
import { managedAccount } from '#shared/inference-providers/inference-providers'
import { splitOpenCodeModel } from '#shared/agent-usage/rate-limits/routerplus-model-usage'
import type { RuntimeClientTarget } from '#shared/remote-runtime/host-catalog/runtime-client-target'
import { callRuntimeRpc } from '@/runtime/rpc/calls/runtime-rpc-call'

type Snapshot = Readonly<Record<string, number | null>>

let snapshot: Snapshot = {}
let loadedAt = 0
let loading: Promise<void> | null = null
const listeners = new Set<() => void>()

const LOCAL: RuntimeClientTarget = { kind: 'local' }
const REFRESH_MS = 30_000

function emit(): void {
  for (const listener of listeners) {
    listener()
  }
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener)
  return () => void listeners.delete(listener)
}

export function refreshUltraFastStatus(): Promise<void> {
  if (loading) {
    return loading
  }
  let request: Promise<void>
  request = callRuntimeRpc(LOCAL, 'inferenceProviders.status', null, { timeoutMs: 5_000 })
    .then((reply) => {
      if (!('accounts' in reply)) {
        return
      }
      const next: Record<string, number | null> = {}
      for (const account of reply.accounts) {
        next[account.accountId] = account.ultraFastUntil ?? null
      }
      snapshot = next
      loadedAt = Date.now()
      emit()
    })
    .catch(() => undefined)
    .finally(() => {
      if (loading === request) {
        loading = null
      }
    })
  loading = request
  return request
}

/** The account of a model string, when it is one whose provider has Ultra-fast. */
export function ultraFastAccountOf(model: string | null | undefined): string | null {
  const split = model ? splitOpenCodeModel(model.trim()) : null
  if (!split) {
    return null
  }
  const account = managedAccount(split.providerId)
  return account?.provider.managed.ultraFast ? account.accountId : null
}

export function useUltraFastUntil(accountId: string | null | undefined): number | null {
  const until = useSyncExternalStore(subscribe, () =>
    accountId ? (snapshot[accountId] ?? null) : null
  )
  const now = useNow(REFRESH_MS)
  useEffect(() => {
    if (Date.now() - loadedAt >= REFRESH_MS) {
      void refreshUltraFastStatus()
    }
  }, [now])
  return until !== null && until > now ? until : null
}

export function useUltraFastUntilForModel(model: string | null | undefined): number | null {
  return useUltraFastUntil(ultraFastAccountOf(model))
}
