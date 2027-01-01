import {
  USAGE_READINGS_RETENTION_SEC,
  buildUsageReadingSeriesKey,
  LOCAL_USAGE_READINGS_HOST_ID,
  resolveUsageReadingAccountKey,
  type UsageReadingPoint
} from '#shared/agent-usage/rate-limits/usage-readings-types'
import type { ProviderRateLimits } from '#shared/agent-usage/rate-limits/rate-limit-types'
import { clampUsedPercent } from '#shared/agent-usage/display/usage-percentage-display'
import type { JobCostLimit, JobCostProvider } from '#shared/job-costs/job-cost'
import type { RateLimitService } from '../rate-limits/service/rate-limit-service'
import type { JobCostLedger } from './job-cost-ledger'
import {
  learnedUsdPerPercent,
  LIMITS,
  measuredUsdPerPercent,
  meterSince,
  type PercentWorth
} from '#shared/job-costs/job-limit-share'
import {
  isRunning,
  MONEY,
  providerOfBilling,
  type JobRows,
  type LimitRate
} from './job-cost-totals'

type Limits = Pick<RateLimitService, 'usageReading' | 'getUsageReadings'>

const limitOf = (reading: ProviderRateLimits): JobCostLimit | null =>
  LIMITS.find((limit) => reading[limit]) ?? null

/** How this computer's sign-in for an agent pays now; null when nothing says. */
export function billingNow(limits: Limits | null, provider: JobCostProvider): string | null {
  const reading = limits?.usageReading(provider)
  if (!reading) {
    return null
  }
  if (reading.usageMetadata?.apiKeyBilling) {
    return MONEY
  }
  return limitOf(reading) || reading.status === 'ok'
    ? `${provider}|${resolveUsageReadingAccountKey(reading)}`
    : null
}

function currentPoint(
  reading: ProviderRateLimits | null,
  limit: JobCostLimit
): UsageReadingPoint | null {
  const window = reading?.status === 'ok' ? reading[limit] : null
  return reading && window
    ? [
        Math.floor(reading.updatedAt / 1000),
        clampUsedPercent(window.usedPercent),
        window.resetsAt === null ? null : Math.floor(window.resetsAt / 1000)
      ]
    : null
}

/** What a percent is worth for each sign-in these jobs used; kept once the job is over. */
export async function readLimitRates(
  limits: Limits | null,
  ledger: JobCostLedger,
  jobs: ReadonlyMap<string, JobRows>,
  now: number
): Promise<LimitRate> {
  const rates = new Map<string, PercentWorth>()
  const key = (jobId: string, billing: string) => `${jobId}\0${billing}`
  const snapshot = await limits?.getUsageReadings(LOCAL_USAGE_READINGS_HOST_ID)
  // Nothing was counted before the ledger, so a climb from then would make a percent look cheap.
  const since = Math.max(now - USAGE_READINGS_RETENTION_SEC * 1000, ledger.begunAt(now))
  for (const [jobId, rows] of jobs) {
    const parts = [...rows.turns, ...rows.dispatches]
    const billings = new Set(parts.flatMap(({ billing }) => (billing ? [billing] : [])))
    const span = {
      from: Math.min(...parts.map((part) => part.startedAt)),
      to: Math.max(...parts.map((part) => part.endedAt ?? now))
    }
    for (const billing of billings) {
      const provider = providerOfBilling(billing)
      const kept = provider ? ledger.rate(jobId, billing) : null
      if (kept) {
        rates.set(key(jobId, billing), kept)
        continue
      }
      if (!provider || !limits || !snapshot) {
        continue
      }
      // With another sign-in chosen now, nothing says which limit this one has.
      const reading =
        billingNow(limits, provider) === billing ? limits.usageReading(provider) : null
      const limit = reading && limitOf(reading)
      if (!limit) {
        continue
      }
      const [, account = ''] = billing.split('|')
      const series =
        snapshot.series[
          buildUsageReadingSeriesKey(LOCAL_USAGE_READINGS_HOST_ID, provider, account, limit)
        ]
      const points = meterSince(series?.points ?? [], since)
      const spent = ledger.spentOn(billing, since)
      const learned = learnedUsdPerPercent(points, spent, limit)
      const usdPerPercent =
        learned ?? measuredUsdPerPercent(points, spent, span, currentPoint(reading, limit))
      if (usdPerPercent === null) {
        continue
      }
      const worth = { limit, usdPerPercent, rough: learned === null }
      rates.set(key(jobId, billing), worth)
      if (!isRunning(rows)) {
        ledger.keepRate(jobId, billing, worth)
      }
    }
  }
  return (jobId, billing) => rates.get(key(jobId, billing)) ?? null
}
