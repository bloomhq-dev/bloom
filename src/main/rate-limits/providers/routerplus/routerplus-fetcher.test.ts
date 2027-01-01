import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { usageAfterReset } from '#shared/agent-usage/display/usage-after-reset'
import { fetchRouterPlusAccount, routerPlusRateLimits } from './routerplus-fetcher'
import {
  maskRouterPlusKeyName,
  parseRouterPlusLimits,
  parseRouterPlusRateLimit
} from './routerplus-payloads'

const httpFetch = vi.hoisted(() => vi.fn<(url: string, init: RequestInit) => Promise<Response>>())
vi.mock('../../../network/http-client', () => ({ getMainHttpClient: () => ({ fetch: httpFetch }) }))

// Made up; no key of anyone.
const KEY = 'tm_vk_madeUpSecret1234567890'
const SOURCE = { providerId: 'routerplus', model: 'maker/some-model', apiKey: KEY }

const LIMITS = {
  version: 1,
  accounts: [
    {
      id: 'acc_1',
      label: 'RouterPlus (laptop-key)',
      windows: [
        {
          id: 'pass',
          kind: 'monthly',
          label: 'Pass Plus, $1,198.50 left',
          usedPercent: 23,
          resetsAt: '2026-03-31T22:30:00-02:00'
        },
        { id: 'org-monthly-cap', kind: 'monthly', label: 'Monthly cap', usedPercent: 140 },
        { id: 'credit', kind: 'other', label: 'Credit, $4 left', usedPercent: 60 },
        { id: 'broken', usedPercent: 'x' }
      ]
    }
  ]
}
const ANSWERS: Record<string, unknown> = {
  '/v1/usage/t3code': LIMITS,
  '/v1/usage': { balance_usd: 4.1, spent_usd: 5.9, usage: [{ secret: 'words of a chat' }] },
  '/v1/key': { data: { label: 'laptop-key', usage: 1.25 } },
  '/v1/limits': {
    limits: [
      { scope: 'key', rpm: 120, tpm: 12_000_000, concurrency: null },
      { scope: 'org', rpm: 60, tpm: null, concurrency: 10 }
    ]
  }
}

function answerWith(overrides: Record<string, Response | Error> = {}): void {
  httpFetch.mockImplementation(async (url) => {
    const { pathname } = new URL(url)
    const own = overrides[pathname]
    if (own instanceof Error) {
      throw own
    }
    return own ?? Response.json(ANSWERS[pathname])
  })
}

const logged: unknown[] = []

beforeEach(() => {
  logged.length = 0
  for (const method of ['log', 'info', 'warn', 'error', 'debug'] as const) {
    vi.spyOn(console, method).mockImplementation((...args) => void logged.push(args))
  }
})
afterEach(() => {
  vi.restoreAllMocks()
  httpFetch.mockReset()
})

// Guards the wire answer: a wrong reading here shows someone money or room they do not have.
describe('RouterPlus answers', () => {
  it('reads limits, money left and a reset given in another time zone', () => {
    const reading = parseRouterPlusLimits(LIMITS)
    expect(reading?.planName).toBe('Pass Plus')
    expect(reading?.limits).toEqual([
      {
        id: 'pass',
        name: 'Pass Plus',
        usedPercent: 23,
        // From 1 March 00:30 UTC to 1 April 00:30 UTC.
        windowMinutes: 31 * 1440,
        resetsAt: Date.UTC(2026, 3, 1, 0, 30),
        resetDescription: null,
        amountLeft: { currencyCode: 'USD', amount: 1198.5 }
      },
      {
        id: 'org-monthly-cap',
        name: 'Monthly cap',
        usedPercent: 100,
        windowMinutes: 0,
        resetsAt: null,
        resetDescription: null,
        amountLeft: null
      }
    ])
    expect(parseRouterPlusLimits({ error: 'x' })).toBeNull()
  })

  it('drops the money left once the reset has passed', () => {
    const limits = parseRouterPlusLimits(LIMITS)?.limits ?? []
    const reset = Date.UTC(2026, 3, 1, 0, 30)
    const at = (now: number) =>
      usageAfterReset({ session: null, weekly: null, buckets: limits }, now).buckets?.[0]
    expect(at(reset - 1)).toMatchObject({ usedPercent: 23, amountLeft: { amount: 1198.5 } })
    expect(at(reset)).toMatchObject({ usedPercent: 0, amountLeft: null })
  })

  it('takes the lowest of several rate limits, and none when none is named', () => {
    expect(parseRouterPlusRateLimit(ANSWERS['/v1/limits'])).toEqual({
      requestsPerMinute: 60,
      tokensPerMinute: 12_000_000,
      concurrentRequests: 10
    })
    expect(parseRouterPlusRateLimit({ limits: [{ rpm: null }] })).toBeNull()
  })

  it('hides most of a key name, and all of one that holds a key', () => {
    expect(maskRouterPlusKeyName('RouterPlus (laptop-key)')).toBe('la•••ey')
    expect(maskRouterPlusKeyName('work')).toBe('w•••')
    expect(maskRouterPlusKeyName(`RouterPlus (${KEY})`)).toBeNull()
    expect(maskRouterPlusKeyName('RouterPlus')).toBeNull()
  })
})

describe('fetchRouterPlusAccount', () => {
  it('asks only the free reading addresses, with the key in the header alone', async () => {
    answerWith()
    const { account } = await fetchRouterPlusAccount(SOURCE)
    expect(account).toMatchObject({
      maskedName: 'la•••ey',
      balanceUsd: 4.1,
      spentUsd: 5.9,
      keySpentUsd: 1.25,
      failureKind: null
    })
    expect(httpFetch.mock.calls.map(([url]) => url).sort()).toEqual([
      'https://api.routerplus.com/v1/key',
      'https://api.routerplus.com/v1/limits?model=maker%2Fsome-model',
      'https://api.routerplus.com/v1/usage',
      'https://api.routerplus.com/v1/usage/t3code'
    ])
    for (const [, init] of httpFetch.mock.calls) {
      expect(init).toMatchObject({ method: 'GET', redirect: 'error' })
      expect(init.body).toBeUndefined()
    }
    const shown = JSON.stringify(routerPlusRateLimits([account], { state: 'tracking-off' }))
    expect(shown).not.toContain(KEY)
    expect(shown).not.toContain('laptop-key')
    expect(shown).not.toContain('words of a chat')
  })

  it.each([
    ['a refused key', new Response(`bad key ${KEY}`, { status: 401 }), 'stale-token'],
    ['a refused address', new Response(KEY, { status: 403 }), 'stale-token'],
    ['a server problem', new Response(KEY, { status: 503 }), 'server'],
    ['no connection', new Error(`connect failed for Bearer ${KEY}`), 'network'],
    ['a page instead of numbers', new Response(`<html>${KEY}`), 'parse'],
    ['numbers of another shape', Response.json({ key: KEY }), 'parse']
  ])('tells %s without repeating the key', async (_name, answer, failureKind) => {
    answerWith({ '/v1/usage/t3code': answer })
    const { account } = await fetchRouterPlusAccount(SOURCE)
    const reading = routerPlusRateLimits([account], { state: 'not-read' })
    expect(reading).toMatchObject({ status: 'error', usageMetadata: { failureKind } })
    expect(reading.buckets).toEqual([])
    expect(JSON.stringify([reading, logged])).not.toContain('tm_vk_')
    expect(httpFetch).toHaveBeenCalledTimes(1)
  })

  it('waits as long as RouterPlus asks', async () => {
    answerWith({
      '/v1/usage/t3code': new Response(null, { status: 429, headers: { 'retry-after': '120' } })
    })
    const before = Date.now()
    const { account, retryAtMs } = await fetchRouterPlusAccount(SOURCE)
    expect(account.failureKind).toBe('rate-limited')
    expect(retryAtMs).toBeGreaterThanOrEqual(before + 120_000)
  })

  it('leaves out only the number whose address fails', async () => {
    answerWith({
      '/v1/usage': Response.json({ balance_usd: null, spent_usd: null }),
      '/v1/limits': new Response(null, { status: 500 })
    })
    const { account } = await fetchRouterPlusAccount(SOURCE)
    expect(account).toMatchObject({
      balanceUsd: null,
      spentUsd: null,
      rateLimit: null,
      keySpentUsd: 1.25,
      failureKind: null
    })
    expect(routerPlusRateLimits([account], { state: 'not-read' }).prepaidBalance).toBeNull()
  })

  it('asks nothing without a key', async () => {
    const { account } = await fetchRouterPlusAccount({ ...SOURCE, apiKey: null })
    expect(account.failureKind).toBe('missing-credentials')
    expect(httpFetch).not.toHaveBeenCalled()
  })
})
