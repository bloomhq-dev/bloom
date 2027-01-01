import type {
  ProviderRateLimits,
  RouterPlusAccount,
  RouterPlusModelUsage,
  UsageRateLimitFailureKind
} from '#shared/agent-usage/rate-limits/rate-limit-types'
import { readFetchResponseJsonWithinLimit } from '#shared/network/fetch-response-body'
import { getMainHttpClient } from '../../../network/http-client'
import { parseUsageRetryAfterMs } from '../usage-retry-after'
import type { RouterPlusKeySource } from './routerplus-opencode-accounts'
import {
  maskRouterPlusKeyName,
  parseRouterPlusKey,
  parseRouterPlusLimits,
  parseRouterPlusMoney,
  parseRouterPlusRateLimit
} from './routerplus-payloads'

// Each of these only reads, and RouterPlus bills none of them.
const ROUTERPLUS_API = 'https://api.routerplus.com/v1'
const REQUEST_TIMEOUT_MS = 15_000
const MAX_RESPONSE_BYTES = 131_072

export type RouterPlusAccountRead = { account: RouterPlusAccount; retryAtMs: number | null }

type Answer =
  | { ok: true; payload: unknown }
  | { ok: false; kind: UsageRateLimitFailureKind; retryAtMs?: number }

// Fixed words only: an answer of RouterPlus may repeat part of a key.
const FAILURE_TEXT: Partial<Record<UsageRateLimitFailureKind, string>> = {
  'missing-credentials': 'OpenCode has no key for RouterPlus',
  'stale-token': 'RouterPlus refused the key',
  'rate-limited': 'RouterPlus asked to slow down',
  network: 'Could not reach RouterPlus',
  server: 'RouterPlus has a problem right now',
  parse: 'RouterPlus sent an unexpected answer'
}

async function ask(path: string, apiKey: string, signal?: AbortSignal): Promise<Answer> {
  const timeout = AbortSignal.timeout(REQUEST_TIMEOUT_MS)
  const requestSignal = signal ? AbortSignal.any([signal, timeout]) : timeout
  let response: Response
  try {
    response = await getMainHttpClient().fetch(`${ROUTERPLUS_API}${path}`, {
      method: 'GET',
      headers: { Authorization: `Bearer ${apiKey}`, Accept: 'application/json' },
      redirect: 'error',
      credentials: 'omit',
      signal: requestSignal
    })
  } catch {
    return { ok: false, kind: 'network' }
  }
  if (!response.ok) {
    await response.body?.cancel().catch(() => undefined)
    if (response.status === 429) {
      const waitMs = parseUsageRetryAfterMs(response.headers.get('retry-after'))
      return {
        ok: false,
        kind: 'rate-limited',
        ...(waitMs ? { retryAtMs: Date.now() + waitMs } : {})
      }
    }
    return {
      ok: false,
      kind: response.status === 401 || response.status === 403 ? 'stale-token' : 'server'
    }
  }
  try {
    return {
      ok: true,
      payload: await readFetchResponseJsonWithinLimit<unknown>(response, MAX_RESPONSE_BYTES)
    }
  } catch {
    return { ok: false, kind: requestSignal.aborted ? 'network' : 'parse' }
  }
}

export function failedRouterPlusAccount(
  providerId: string,
  failureKind: UsageRateLimitFailureKind
): RouterPlusAccount {
  return {
    providerId,
    maskedName: null,
    planName: null,
    limits: [],
    balanceUsd: null,
    spentUsd: null,
    keySpentUsd: null,
    rateLimit: null,
    updatedAt: Date.now(),
    failureKind
  }
}

export async function fetchRouterPlusAccount(
  { providerId, model, apiKey }: RouterPlusKeySource,
  signal?: AbortSignal
): Promise<RouterPlusAccountRead> {
  if (!apiKey) {
    return {
      account: failedRouterPlusAccount(providerId, 'missing-credentials'),
      retryAtMs: null
    }
  }
  const limits = await ask('/usage/t3code', apiKey, signal)
  const parsed = limits.ok ? parseRouterPlusLimits(limits.payload) : null
  if (!limits.ok || !parsed) {
    return {
      account: failedRouterPlusAccount(providerId, limits.ok ? 'parse' : limits.kind),
      retryAtMs: limits.ok ? null : (limits.retryAtMs ?? null)
    }
  }
  // The rest only adds to the limits: one that fails leaves its own number out.
  const rest = await Promise.all([
    ask('/usage', apiKey, signal),
    ask('/key', apiKey, signal),
    model ? ask(`/limits?model=${encodeURIComponent(model)}`, apiKey, signal) : null
  ])
  const [money, key, rate] = rest.map((answer) => (answer?.ok ? answer.payload : null))
  const { label, keySpentUsd } = parseRouterPlusKey(key)
  const holds = rest.flatMap((answer) => (answer && !answer.ok ? (answer.retryAtMs ?? []) : []))
  return {
    account: {
      providerId,
      maskedName: maskRouterPlusKeyName(parsed.label) ?? maskRouterPlusKeyName(label),
      planName: parsed.planName,
      limits: parsed.limits,
      ...parseRouterPlusMoney(money),
      keySpentUsd,
      rateLimit: parseRouterPlusRateLimit(rate),
      updatedAt: Date.now(),
      failureKind: null
    },
    retryAtMs: holds.length > 0 ? Math.max(...holds) : null
  }
}

/** The row's reading. Accounts stay apart: the first one gives the row its limits, nothing is added up. */
export function routerPlusRateLimits(
  accounts: RouterPlusAccount[],
  usage: RouterPlusModelUsage,
  retryAtMs: number | null = null
): ProviderRateLimits {
  const first = accounts[0]
  const failureKind = first ? first.failureKind : 'missing-credentials'
  return {
    provider: 'routerplus',
    session: null,
    weekly: null,
    buckets: first?.limits ?? [],
    prepaidBalance:
      first && first.balanceUsd !== null
        ? {
            available: true,
            entries: [{ currencyCode: 'USD', total: first.balanceUsd, granted: 0, toppedUp: 0 }]
          }
        : null,
    planType: first?.planName ?? null,
    updatedAt: first?.updatedAt ?? Date.now(),
    error: first && failureKind ? (FAILURE_TEXT[failureKind] ?? FAILURE_TEXT.server!) : null,
    status: !first ? 'unavailable' : failureKind ? 'error' : 'ok',
    usageMetadata: {
      source: 'web',
      credentialSource: 'opencode',
      ...(failureKind ? { failureKind } : { lastSuccessfulSource: 'web' as const }),
      ...(retryAtMs ? { retryAtMs } : {})
    },
    routerPlus: first ? { accounts, usage } : null
  }
}
