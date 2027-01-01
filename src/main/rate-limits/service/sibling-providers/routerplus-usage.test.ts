import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { RouterPlusAccount } from '#shared/agent-usage/rate-limits/rate-limit-types'
import { createEmptyRateLimitState } from '#shared/agent-usage/rate-limits/rate-limit-state-factory'
import type { RouterPlusKeySource } from '../../providers/routerplus/routerplus-opencode-accounts'
import { withFetchingStatus } from '../service-result-policy'
import { RouterPlusUsage } from './routerplus-usage'

const sources = vi.hoisted(() => ({ current: [] as RouterPlusKeySource[] }))
const httpFetch = vi.hoisted(() => vi.fn<(url: string, init: RequestInit) => Promise<Response>>())
const modelUsage = vi.hoisted(() => vi.fn())
vi.mock('../../../network/http-client', () => ({ getMainHttpClient: () => ({ fetch: httpFetch }) }))
vi.mock('../../providers/routerplus/routerplus-opencode-accounts', () => ({
  readRouterPlusKeySources: async () => sources.current
}))
vi.mock('./routerplus-model-usage-reader', () => ({ readRouterPlusModelUsage: modelUsage }))

const source = (providerId: string): RouterPlusKeySource => ({
  providerId,
  model: null,
  apiKey: `tm_vk_${providerId}`
})
/** Answers per key: a number is the used % of its Pass, else the response itself. */
function answer(byKey: Record<string, number | Response>): void {
  httpFetch.mockImplementation(async (url, init) => {
    const providerId = new Headers(init.headers).get('authorization')?.slice('Bearer tm_vk_'.length)
    const own = byKey[providerId ?? '']
    if (own instanceof Response) {
      return own.clone()
    }
    return Response.json(
      url.endsWith('/t3code')
        ? { accounts: [{ windows: [{ id: 'pass', label: 'Pass', usedPercent: own }] }] }
        : { balance_usd: own }
    )
  })
}

function createUsage() {
  let state = createEmptyRateLimitState()
  const usage = new RouterPlusUsage({
    currentState: () => state,
    updateState: (next) => {
      state = { ...state, ...next }
    },
    isProviderUsageEnabled: () => true,
    providerUsageAbortSignal: () => new AbortController().signal,
    trackActiveFailureStreak: () => undefined,
    withFetchingStatus
  })
  return {
    run: (force = false) => usage.runCycle(new AbortController().signal, { force }),
    reading: () => state.routerPlus,
    accounts: (): RouterPlusAccount[] => state.routerPlus?.routerPlus?.accounts ?? []
  }
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'], now: Date.UTC(2026, 0, 1) })
  modelUsage.mockResolvedValue({ state: 'tracking-off' })
})
afterEach(() => {
  vi.useRealTimers()
  httpFetch.mockReset()
})

// Guards whose numbers are on show: a key that fails must never show those of another key.
describe('RouterPlusUsage', () => {
  it('keeps several accounts apart and adds nothing up', async () => {
    sources.current = [source('work'), source('home')]
    answer({ work: 10, home: 30 })
    const view = createUsage()
    await view.run()
    expect(view.accounts().map((a) => [a.providerId, a.balanceUsd])).toEqual([
      ['work', 10],
      ['home', 30]
    ])
    expect(view.reading()).toMatchObject({
      status: 'ok',
      buckets: [{ usedPercent: 10 }],
      prepaidBalance: { entries: [{ total: 10 }] }
    })
  })

  it('keeps earlier numbers with their time while RouterPlus is away, then lets them go', async () => {
    sources.current = [source('work')]
    answer({ work: 10 })
    const view = createUsage()
    await view.run()
    const readAt = Date.now()
    answer({ work: new Response(null, { status: 503 }) })
    vi.setSystemTime(readAt + 20 * 60_000)
    await view.run()
    expect(view.reading()).toMatchObject({
      status: 'error',
      updatedAt: readAt,
      buckets: [{ usedPercent: 10 }]
    })
    vi.setSystemTime(readAt + 40 * 60_000)
    await view.run()
    expect(view.reading()).toMatchObject({ status: 'error', buckets: [], prepaidBalance: null })
  })

  it('drops the numbers of a refused or replaced key at once', async () => {
    sources.current = [source('work')]
    answer({ work: 10, other: new Response(null, { status: 503 }) })
    const view = createUsage()
    await view.run()
    sources.current = [{ ...source('other'), providerId: 'work' }]
    await view.run()
    expect(view.accounts()[0]).toMatchObject({ failureKind: 'server', limits: [] })
    sources.current = [source('work')]
    answer({ work: new Response(null, { status: 401 }) })
    await view.run()
    expect(view.accounts()[0]).toMatchObject({ failureKind: 'stale-token', limits: [] })
  })

  it('leaves a key alone as long as RouterPlus asks, but not the other keys', async () => {
    sources.current = [source('work'), source('home')]
    const slowDown = new Response(null, { status: 429, headers: { 'retry-after': '3600' } })
    answer({ work: slowDown, home: 30 })
    const view = createUsage()
    await view.run()
    httpFetch.mockClear()
    await view.run()
    const asked = httpFetch.mock.calls.map(([, init]) =>
      new Headers(init.headers).get('authorization')
    )
    expect(new Set(asked)).toEqual(new Set(['Bearer tm_vk_home']))
    await view.run(true)
    expect(httpFetch.mock.calls.length).toBeGreaterThan(asked.length * 2 - 1)
  })

  it('is not there without RouterPlus in OpenCode', async () => {
    sources.current = []
    const view = createUsage()
    await view.run()
    expect(view.reading()).toMatchObject({ status: 'unavailable', routerPlus: null })
    expect(httpFetch).not.toHaveBeenCalled()
  })
})
