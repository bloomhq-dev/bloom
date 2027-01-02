import { useEffect, useState } from 'react'
import type { NextAccount } from '#shared/agent-accounts/next-account'
import type { RuntimeClientTarget } from '#shared/remote-runtime/host-catalog/runtime-client-target'
import { callRuntimeRpc } from '@/runtime/rpc/calls/runtime-rpc-call'
import { getProviderAccountsOwnerKey } from '@/runtime/provider-accounts/observations/runtime-provider-accounts-client'

/** A changed order or pause is on its way to the main process first, so it is asked again after that. */
const ASK_AFTER_MS = [250, 2500]

/** Which account the main process would go on with; null while it did not say, or is too old to. */
export function useNextAccount({
  provider,
  owner,
  enabled,
  revision
}: {
  provider: 'claude' | 'codex'
  owner: RuntimeClientTarget
  enabled: boolean
  /** Changes with everything the decision looks at. */
  revision: string
}): NextAccount | null {
  const ownerKey = getProviderAccountsOwnerKey(owner)
  const environmentId = owner.kind === 'environment' ? owner.environmentId : null
  const key = `${ownerKey}|${provider}`
  const [answer, setAnswer] = useState<{ key: string; next: NextAccount | null } | null>(null)
  useEffect(() => {
    if (!enabled) {
      return
    }
    let current = true
    const ask = async (): Promise<void> => {
      const target: RuntimeClientTarget = environmentId
        ? { kind: 'environment', environmentId }
        : { kind: 'local' }
      const next = await callRuntimeRpc(
        target,
        'accounts.next',
        { provider },
        { background: true }
      ).catch(() => null)
      if (current) {
        setAnswer({ key, next })
      }
    }
    const timers = ASK_AFTER_MS.map((delay) => setTimeout(() => void ask(), delay))
    return () => {
      current = false
      timers.forEach(clearTimeout)
    }
  }, [enabled, environmentId, key, provider, revision])
  return enabled && answer?.key === key ? answer.next : null
}
