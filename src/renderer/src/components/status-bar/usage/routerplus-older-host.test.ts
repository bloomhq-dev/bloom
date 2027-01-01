import { describe, expect, it } from 'vitest'
import type {
  RateLimitState,
  RouterPlusModelUsage
} from '#shared/agent-usage/rate-limits/rate-limit-types'
import { createEmptyRateLimitState } from '#shared/agent-usage/rate-limits/rate-limit-state-factory'
import { resolveOwnerUsageRateLimits } from './owner-usage-rate-limits'

const usage: RouterPlusModelUsage = {
  state: 'ok',
  days: 30,
  readAt: 1000,
  models: [
    {
      providerId: 'routerplus',
      model: 'maker/some-model',
      requests: 1,
      inputTokens: 1,
      cachedInputTokens: 0,
      outputTokens: 1,
      reasoningTokens: 0,
      totalTokens: 2
    }
  ]
}
const here: RateLimitState = createEmptyRateLimitState({
  routerPlusConfigured: true,
  routerPlus: {
    provider: 'routerplus',
    session: null,
    weekly: null,
    buckets: [
      { name: 'Pass', usedPercent: 77, windowMinutes: 0, resetsAt: null, resetDescription: null }
    ],
    updatedAt: 1,
    error: null,
    status: 'ok'
  }
})
function olderHost(): RateLimitState {
  const { routerPlus: _, routerPlusConfigured: __, ...published } = createEmptyRateLimitState()
  // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: an older host's answer, short of the new keys.
  return published as RateLimitState
}
const resolve = (
  local: RateLimitState,
  rateLimits: RateLimitState,
  routerPlusUsage: RouterPlusModelUsage | null
) =>
  resolveOwnerUsageRateLimits(local, {
    kind: 'remote',
    ownerLabel: 'server',
    rateLimits,
    routerPlusUsage
  }).routerPlus

// Guards whose numbers are on show: those of this computer must not pass for a server's.
describe('RouterPlus on a host that cannot ask it', () => {
  it("shows the host's own tokens and never this computer's limits", () => {
    const row = resolve(here, olderHost(), usage)
    expect(row?.usageMetadata?.ownerNotSetUp).toEqual({
      kind: 'host-too-old',
      ownerLabel: 'server'
    })
    expect(row?.routerPlus).toEqual({ accounts: [], usage })
    expect(row?.buckets ?? []).toEqual([])
  })

  it('stays away where nobody uses RouterPlus', () => {
    const empty = createEmptyRateLimitState()
    expect(resolve(empty, olderHost(), { state: 'tracking-off' })?.status).toBe('unavailable')
    expect(resolve(empty, olderHost(), null)?.usageMetadata?.ownerNotSetUp).toBeUndefined()
  })

  it('leaves a host that can ask alone', () => {
    expect(resolve(here, createEmptyRateLimitState(), usage)).toBeNull()
  })
})
