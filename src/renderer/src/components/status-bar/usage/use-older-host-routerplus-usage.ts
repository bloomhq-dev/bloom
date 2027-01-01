import { useCallback, useEffect, useState } from 'react'
import type { RouterPlusModelUsage } from '#shared/agent-usage/rate-limits/rate-limit-types'
import {
  ROUTERPLUS_USAGE_RANGE,
  routerPlusModelUsage
} from '#shared/agent-usage/rate-limits/routerplus-model-usage'
import { callRuntimeRpc } from '@/runtime/rpc/calls/runtime-rpc-call'

const KEEP_MS = 15 * 60_000
const RESCAN_TIMEOUT_MS = 30_000

type Saved = { at: number; usage: RouterPlusModelUsage }
const savedByHost = new Map<string, Saved>()

async function readHost(environmentId: string, rescan: boolean): Promise<RouterPlusModelUsage> {
  const target = { kind: 'environment', environmentId } as const
  const ask = (method: string, params: unknown, timeoutMs?: number): Promise<unknown> =>
    callRuntimeRpc<unknown>(target, 'usage.call', { method, params }, { timeoutMs })
  const read = async (): Promise<RouterPlusModelUsage> =>
    routerPlusModelUsage(
      await ask('openCodeUsage:getSnapshot', {
        scope: 'all',
        range: ROUTERPLUS_USAGE_RANGE,
        limit: 1
      }),
      null
    )
  const first = await read()
  if (!rescan || first.state === 'tracking-off') {
    return first
  }
  // A slow scan goes on there; the numbers it replaces still stand.
  const scanned = await ask('openCodeUsage:refresh', {}, RESCAN_TIMEOUT_MS).then(
    () => true,
    () => false
  )
  return scanned ? read() : first
}

/**
 * RouterPlus tokens OpenCode counted on a host whose version has no RouterPlus row of its own.
 * Uses what that host already answers about OpenCode, never another way in.
 */
export function useOlderHostRouterPlusUsage(environmentId: string | null): {
  usage: RouterPlusModelUsage | null
  refresh: () => Promise<void>
} {
  const [, setRevision] = useState(0)
  const load = useCallback(
    async (rescan: boolean) => {
      if (!environmentId) {
        return
      }
      const earlier = savedByHost.get(environmentId)
      const usage = await readHost(environmentId, rescan).catch(
        (): RouterPlusModelUsage => earlier?.usage ?? { state: 'not-read' }
      )
      savedByHost.set(environmentId, { at: Date.now(), usage })
      setRevision((revision) => revision + 1)
    },
    [environmentId]
  )
  useEffect(() => {
    if (!environmentId) {
      return
    }
    const loadWhenOld = (): void => {
      const saved = savedByHost.get(environmentId)
      if (!saved || Date.now() - saved.at >= KEEP_MS) {
        void load(false)
      }
    }
    loadWhenOld()
    const timer = setInterval(loadWhenOld, KEEP_MS)
    return () => clearInterval(timer)
  }, [environmentId, load])
  const refresh = useCallback(() => load(true), [load])
  return { usage: environmentId ? (savedByHost.get(environmentId)?.usage ?? null) : null, refresh }
}
