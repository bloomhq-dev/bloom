// Asks a provider, without paying, whether this computer could work with an account now.
import { isPlainRecord } from '#shared/validation/plain-record'
import {
  managedAccount,
  type ManagedInferenceProvider
} from '#shared/inference-providers/inference-providers'
import type {
  ProviderAccountState,
  ProviderHealth,
  ProviderLimit
} from '#shared/inference-providers/provider-accounts'
import {
  readFetchResponseJsonWithinLimit,
  readFetchResponseTextWithinLimit
} from '#shared/network/fetch-response-body'
import { getMainHttpClient } from '../../network/http-client'
import { MIN_REFETCH_MS } from '../../rate-limits/service/service-claude-freshness'
import { keptAccounts, readProviderKey } from '../provider-key-store'
import { refusalKind } from '../relay/provider-refusal'
import { keepLimits, keptLimits } from './kept-limits'

const FRESH_MS = 60_000
const MAX_BYTES = 4 * 1024 * 1024
/** Long enough for a slow line, short enough to hold up a page. */
const TIMEOUT_MS = 8_000

type Get = (url: string, key: string) => Promise<Response>
type Found = { health: ProviderHealth; limits: ProviderAccountState['limits'] }

const record = (value: unknown): Record<string, unknown> => (isPlainRecord(value) ? value : {})
const number = (value: unknown): number | null => {
  const read = typeof value === 'string' && value.trim() ? Number(value) : value
  return typeof read === 'number' && Number.isFinite(read) ? read : null
}
const time = (value: unknown): number | null => {
  const read = typeof value === 'string' ? Date.parse(value) : Number.NaN
  return Number.isFinite(read) ? read : null
}
const dollars = (left: unknown, of: unknown, resetsAt: unknown): ProviderLimit[] => {
  const amount = number(left)
  return amount === null
    ? []
    : [{ left: Math.max(0, amount), of: number(of), unit: 'usd', resetsAt: time(resetsAt) }]
}

type Check = {
  /** Answers only to a good key. */
  key: string
  /** Lists the models, to this key where the provider asks for one. */
  models: string
  limits?: (answer: Record<string, unknown>) => ProviderLimit[]
  /** A good key may still be refused here, so a refusal says nothing. */
  keyMayBeRefused?: true
}

const CHECKS: Readonly<Record<string, Check>> = {
  relace: {
    key: 'https://models.relace.ai/v1/usage',
    models: 'https://models.relace.ai/v1/models',
    limits: ({ credits }) => dollars(record(credits).remaining_usd, null, null)
  },
  'vercel-token-pass': {
    key: 'https://ai-gateway.vercel.sh/v1/credits',
    models: 'https://ai-gateway.vercel.sh/v1/models',
    limits: ({ token_pass: pass }) => dollars(record(pass).remaining, null, record(pass).resets_at),
    keyMayBeRefused: true
  },
  routerplus: {
    key: 'https://api.routerplus.com/v1/key',
    models: 'https://api.routerplus.com/v1/models',
    limits: (answer) => {
      const key = isPlainRecord(answer.data) ? answer.data : answer
      return dollars(key.limit_remaining, key.limit, null)
    }
  },
  'fireworks-nexus': {
    key: 'https://api.fireworks.ai/verifyApiKey',
    models: 'https://api.fireworks.ai/v1/serverless/models?use_cases=coding'
  }
}

const get: Get = (url, key) =>
  getMainHttpClient().fetch(url, {
    headers: { authorization: `Bearer ${key}`, accept: 'application/json' },
    redirect: 'error',
    signal: AbortSignal.timeout(TIMEOUT_MS)
  })

/** The id as a whole piece of text, whatever shape the list has. */
const lists = (text: string, provider: ManagedInferenceProvider): boolean =>
  provider.managed.models.every(
    ({ id }) => text.includes(`"${id}"`) || text.includes(`/models/${id}"`)
  )

async function look(provider: ManagedInferenceProvider, key: string, ask: Get): Promise<Found> {
  const check = CHECKS[provider.id]
  const say = (answer: ProviderHealth['answer'], limits: ProviderLimit[] = []): Found => {
    const at = Date.now()
    return { health: { at, answer }, limits: limits.length > 0 ? { at, limits } : null }
  }
  try {
    const keyed = await ask(check.key, key)
    let limits: ProviderLimit[] = []
    if (keyed.ok) {
      const answer = check.limits
        ? await readFetchResponseJsonWithinLimit<unknown>(keyed, MAX_BYTES).catch(() => null)
        : await keyed.body?.cancel().then(() => null)
      limits = check.limits?.(record(answer)) ?? []
    } else {
      const text = await readFetchResponseTextWithinLimit(keyed, MAX_BYTES).catch(() => '')
      const kind = refusalKind(keyed.status, text)
      if (kind === 'used-up') {
        return say('no-credit')
      }
      if (kind === 'key' && !(check.keyMayBeRefused && keyed.status === 403)) {
        return say('key-refused')
      }
      if (kind === 'busy') {
        return say('busy')
      }
      if (kind === 'other') {
        return say('unreachable')
      }
    }
    const listed = await ask(check.models, key)
    const text = await readFetchResponseTextWithinLimit(listed, MAX_BYTES).catch(() => '')
    if (listed.ok && text && !lists(text, provider)) {
      return say('model-missing', limits)
    }
    const empty = limits.some(({ unit, left }) => unit === 'usd' && left === 0)
    return say(empty ? 'no-credit' : keyed.ok && listed.ok ? 'good' : 'reachable', limits)
  } catch {
    return say('unreachable')
  }
}

const known = new Map<string, { key: string; found: Promise<Found>; at: number }>()

/** What was found last, without asking. */
export async function lastCheck(accountId: string): Promise<Found | null> {
  return (await known.get(accountId)?.found) ?? null
}

/** What the provider last said is left, also before a restart, with the time it said so. */
export const lastLimits = async (accountId: string): Promise<Found['limits']> =>
  (await lastCheck(accountId))?.limits ?? keptLimits(accountId)

/** A provider out of reach leaves what it said before; any other answer takes its place. */
async function keepFound(accountId: string, key: string, { health, limits }: Found) {
  const isPassing = health.answer === 'unreachable' || health.answer === 'busy'
  const isOfKey = (await readProviderKey(accountId).catch(() => null)) === key
  if (isOfKey && (limits || !isPassing)) {
    await keepLimits(accountId, limits)
  }
}

/** Remembered for a minute, so a start or a page does not ask again and again. */
export async function checkAccount(accountId: string, ask: Get = get): Promise<Found | null> {
  const account = managedAccount(accountId)
  const key = account ? await readProviderKey(accountId).catch(() => null) : null
  if (!account || !key) {
    known.delete(accountId)
    return null
  }
  const earlier = known.get(accountId)
  if (earlier && earlier.key === key && Date.now() - earlier.at < FRESH_MS) {
    return earlier.found
  }
  const found = look(account.provider, key, ask).then(async (said) => {
    await keepFound(accountId, key, said).catch((error: unknown) =>
      console.warn('[inference-providers] could not keep what is left', error)
    )
    return said
  })
  known.set(accountId, { key, found, at: Date.now() })
  return found
}

/** For a page in view: each account at most as often as the limits of the other agents. */
export async function checkDueAccounts(ask: Get = get): Promise<void> {
  const now = Date.now()
  await Promise.all(
    (await keptAccounts())
      .filter(
        ({ accountId, key }) =>
          key === 'saved' && now - (known.get(accountId)?.at ?? 0) >= MIN_REFETCH_MS
      )
      .map(({ accountId }) => checkAccount(accountId, ask))
  )
}

const BEFORE_START_MS = 3_000

/** Before work starts: only a plain no from the provider holds it back, never a slow line. */
export async function checkBeforeStart(
  accountId: string
): Promise<'key-refused' | 'no-credit' | 'model-missing' | null> {
  let timer: NodeJS.Timeout | undefined
  const found = await Promise.race([
    checkAccount(accountId),
    new Promise<null>((resolve) => {
      timer = setTimeout(() => resolve(null), BEFORE_START_MS)
    })
  ])
  clearTimeout(timer)
  const answer = found?.health.answer
  return answer === 'key-refused' || answer === 'no-credit' || answer === 'model-missing'
    ? answer
    : null
}
