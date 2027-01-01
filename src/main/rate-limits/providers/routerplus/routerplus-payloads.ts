import { z } from 'zod'
import type {
  RateLimitBucket,
  RouterPlusRateLimit
} from '#shared/agent-usage/rate-limits/rate-limit-types'
import { lazyZodSchema } from '#shared/schema/lazy-zod-schema'

const DAY_MINUTES = 1_440
const WEEK_MINUTES = 10_080
const MAX_WINDOWS = 32

const Amount = lazyZodSchema(() => z.number().finite().nullish().catch(null))
const Count = lazyZodSchema(() => z.number().finite().positive().nullish().catch(null))

const WindowsSchema = lazyZodSchema(() =>
  z.object({
    accounts: z.array(
      z.object({
        label: z.string().max(400).nullish().catch(null),
        windows: z.array(z.unknown()).max(MAX_WINDOWS)
      })
    )
  })
)
const WindowSchema = lazyZodSchema(() =>
  z.object({
    id: z.string().max(100),
    kind: z.string().max(40).nullish().catch(null),
    label: z.string().max(200).nullish().catch(null),
    usedPercent: z.number().finite(),
    resetsAt: z.string().max(64).nullish().catch(null)
  })
)
const MoneySchema = lazyZodSchema(() => z.object({ balance_usd: Amount, spent_usd: Amount }))
const KeySchema = lazyZodSchema(() =>
  z.object({ data: z.object({ label: z.string().max(400).nullish().catch(null), usage: Amount }) })
)
const RateSchema = lazyZodSchema(() =>
  z.object({
    limits: z.array(z.object({ rpm: Count, tpm: Count, concurrency: Count })).max(MAX_WINDOWS)
  })
)

const LIMIT_NAMES: Record<string, string> = {
  'pass-first-day': 'First 24 hours',
  'key-limit': 'Key limit',
  'key-monthly-cap': 'Monthly cap of this key',
  'org-monthly-cap': 'Monthly cap'
}

/** Keeps enough of a key's name to tell two apart. A name that looks like the key itself is dropped. */
export function maskRouterPlusKeyName(label: string | null | undefined): string | null {
  const name = (/^RouterPlus \((.*)\)$/.exec(label?.trim() ?? '')?.[1] ?? label)?.trim()
  if (!name || name === 'RouterPlus' || /tm_|sk-/i.test(name)) {
    return null
  }
  const letters = [...name]
  return letters.length > 6
    ? `${letters.slice(0, 2).join('')}•••${letters.slice(-2).join('')}`
    : `${letters[0]}•••`
}

/** RouterPlus counts its caps per calendar month in UTC; the Pass renews on its own day. */
function monthMinutes(resetsAt: number | null): number {
  if (resetsAt === null) {
    return 0
  }
  const end = new Date(resetsAt)
  const start = new Date(resetsAt)
  start.setUTCDate(1)
  start.setUTCMonth(start.getUTCMonth() - 1)
  const lastDay = new Date(
    Date.UTC(start.getUTCFullYear(), start.getUTCMonth() + 1, 0)
  ).getUTCDate()
  start.setUTCDate(Math.min(end.getUTCDate(), lastDay))
  return Math.round((end.getTime() - start.getTime()) / 60_000)
}

function windowMinutes(id: string, kind: string | null | undefined, resetsAt: number | null) {
  if (id === 'pass' || kind === 'monthly') {
    return monthMinutes(resetsAt)
  }
  if (id === 'pass-first-day' || kind === 'daily') {
    return DAY_MINUTES
  }
  return kind === 'weekly' ? WEEK_MINUTES : 0
}

export type RouterPlusLimits = {
  label: string | null
  planName: string | null
  limits: RateLimitBucket[]
}

/** The limits of one key; null when the answer is not one we know. */
export function parseRouterPlusLimits(payload: unknown): RouterPlusLimits | null {
  const parsed = WindowsSchema.safeParse(payload)
  if (!parsed.success) {
    return null
  }
  const account = parsed.data.accounts[0]
  let planName: string | null = null
  const limits: RateLimitBucket[] = []
  for (const raw of account?.windows ?? []) {
    const window = WindowSchema.safeParse(raw).data
    // The credit itself is shown as the balance, in dollars.
    if (!window || window.id === 'credit') {
      continue
    }
    const [, title, left] =
      /^(.*?)(?:, \$([\d,]+(?:\.\d+)?) left)?$/.exec(window.label?.trim() ?? '') ?? []
    const resetMs = window.resetsAt ? Date.parse(window.resetsAt) : Number.NaN
    const resetsAt = Number.isFinite(resetMs) ? resetMs : null
    if (window.id === 'pass') {
      planName = title || 'Pass'
    }
    limits.push({
      id: window.id,
      name:
        window.id === 'pass' ? title || 'Pass' : (LIMIT_NAMES[window.id] ?? (title || window.id)),
      usedPercent: Math.min(100, Math.max(0, window.usedPercent)),
      windowMinutes: windowMinutes(window.id, window.kind, resetsAt),
      resetsAt,
      resetDescription: null,
      amountLeft: left ? { currencyCode: 'USD', amount: Number(left.replaceAll(',', '')) } : null
    })
  }
  return { label: account?.label ?? null, planName, limits }
}

/** Null where RouterPlus keeps a number back, which it does for keys tied to one workspace. */
export function parseRouterPlusMoney(payload: unknown): {
  balanceUsd: number | null
  spentUsd: number | null
} {
  const money = MoneySchema.safeParse(payload).data
  return { balanceUsd: money?.balance_usd ?? null, spentUsd: money?.spent_usd ?? null }
}

export function parseRouterPlusKey(payload: unknown): {
  label: string | null
  keySpentUsd: number | null
} {
  const key = KeySchema.safeParse(payload).data?.data
  return { label: key?.label ?? null, keySpentUsd: key?.usage ?? null }
}

/** Several limits hold at once, so the lowest of each is the one a request meets. */
export function parseRouterPlusRateLimit(payload: unknown): RouterPlusRateLimit | null {
  const limits = RateSchema.safeParse(payload).data?.limits ?? []
  const lowest = (field: 'rpm' | 'tpm' | 'concurrency'): number | null => {
    const values = limits.flatMap((limit) => limit[field] ?? [])
    return values.length > 0 ? Math.min(...values) : null
  }
  const rateLimit = {
    requestsPerMinute: lowest('rpm'),
    tokensPerMinute: lowest('tpm'),
    concurrentRequests: lowest('concurrency')
  }
  return Object.values(rateLimit).some((value) => value !== null) ? rateLimit : null
}
