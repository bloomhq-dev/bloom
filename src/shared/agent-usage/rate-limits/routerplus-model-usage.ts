import { z } from 'zod'
import { lazyZodSchema } from '../../schema/lazy-zod-schema'
import { managedAccount } from '../../inference-providers/inference-providers'
import type { RouterPlusModelUsage } from './rate-limit-types'

/** The range asked of OpenCode's usage; `days` in the reading counts the same days. */
export const ROUTERPLUS_USAGE_RANGE = '30d'
const ROUTERPLUS_USAGE_DAYS = 30

const Tokens = lazyZodSchema(() => z.number().finite().nonnegative())
const SnapshotSchema = lazyZodSchema(() =>
  z.object({
    scanState: z.object({
      enabled: z.boolean(),
      lastScanCompletedAt: z.number().finite().nullable()
    }),
    modelBreakdown: z.array(
      z.object({
        key: z.string().max(400),
        events: Tokens,
        inputTokens: Tokens,
        cachedInputTokens: Tokens,
        outputTokens: Tokens,
        reasoningOutputTokens: Tokens,
        totalTokens: Tokens
      })
    )
  })
)

/** The name OpenCode's setup guide of RouterPlus gives the provider, for hosts that cannot name theirs. */
export function isRouterPlusSetup(providerId: string): boolean {
  // An account Bloom keeps has its own key and its own limits.
  return providerId.toLowerCase().startsWith('routerplus') && !managedAccount(providerId)
}

export function splitOpenCodeModel(key: string): { providerId: string; model: string } | null {
  const slash = key.indexOf('/')
  return slash > 0 ? { providerId: key.slice(0, slash), model: key.slice(slash + 1) } : null
}

/** Its money stands on a row of its own, so it never counts as OpenCode's as well. */
export function hasOwnUsageRow(model: string | null, routerPlusIds: readonly string[]): boolean {
  const providerId = model === null ? null : splitOpenCodeModel(model)?.providerId
  return (
    !!providerId &&
    (managedAccount(providerId) !== null ||
      isRouterPlusSetup(providerId) ||
      routerPlusIds.includes(providerId))
  )
}

/**
 * RouterPlus's part of an OpenCode usage snapshot. Other providers, OpenCode Go and OpenCode's free
 * models among them, are left out. Cost is left out too: OpenCode writes $0 where it knows no price.
 */
export function routerPlusModelUsage(
  snapshot: unknown,
  providerIds: readonly string[] | null
): RouterPlusModelUsage {
  const parsed = SnapshotSchema.safeParse(snapshot).data
  if (!parsed) {
    return { state: 'not-read' }
  }
  if (!parsed.scanState.enabled) {
    return { state: 'tracking-off' }
  }
  if (parsed.scanState.lastScanCompletedAt === null) {
    return { state: 'not-read' }
  }
  return {
    state: 'ok',
    days: ROUTERPLUS_USAGE_DAYS,
    readAt: parsed.scanState.lastScanCompletedAt,
    models: parsed.modelBreakdown.flatMap((row) => {
      const split = splitOpenCodeModel(row.key)
      const isRouterPlus =
        split && (providerIds?.includes(split.providerId) ?? isRouterPlusSetup(split.providerId))
      return split && isRouterPlus
        ? {
            ...split,
            requests: row.events,
            inputTokens: Math.max(0, row.inputTokens - row.cachedInputTokens),
            cachedInputTokens: row.cachedInputTokens,
            outputTokens: row.outputTokens,
            reasoningTokens: row.reasoningOutputTokens,
            totalTokens: row.totalTokens
          }
        : []
    })
  }
}
