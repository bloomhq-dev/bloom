import type { RouterPlusModelUsage } from '#shared/agent-usage/rate-limits/rate-limit-types'
import {
  ROUTERPLUS_USAGE_RANGE,
  routerPlusModelUsage
} from '#shared/agent-usage/rate-limits/routerplus-model-usage'
import { invokeHostUsageAnalytics } from '../../../usage/host-usage-analytics'
import { isOpenCodeUsageTracked } from '../api-spend'

// A scan reads OpenCode's whole database, so an ordinary poll asks for one at most this often.
const RESCAN_AFTER_MS = 60 * 60 * 1000

/** Tokens per RouterPlus model as OpenCode recorded them on this host. Off while tracking is off. */
export async function readRouterPlusModelUsage(
  providerIds: readonly string[],
  force: boolean
): Promise<RouterPlusModelUsage> {
  if (!(await isOpenCodeUsageTracked())) {
    return { state: 'tracking-off' }
  }
  const read = async (): Promise<RouterPlusModelUsage> =>
    routerPlusModelUsage(
      await invokeHostUsageAnalytics({
        method: 'openCodeUsage:getSnapshot',
        params: { scope: 'all', range: ROUTERPLUS_USAGE_RANGE, limit: 0 }
      }),
      providerIds
    )
  const saved = await read()
  const isFresh = saved.state === 'ok' && Date.now() - saved.readAt < RESCAN_AFTER_MS
  if (saved.state === 'tracking-off' || (isFresh && !force)) {
    return saved
  }
  await invokeHostUsageAnalytics({ method: 'openCodeUsage:refresh', params: {} })
  return read()
}
