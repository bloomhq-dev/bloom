import type { PlanCredit } from '../rate-limits/rate-limit-types'
import { validResetAt } from '../rate-limits/rate-limit-reset-format'

type UsageWindow = {
  usedPercent: number
  resetsAt: number | null
  resetDescription: string | null
  amountLeft?: { amount: number } | null
}

type UsageReading = {
  session: UsageWindow | null
  weekly: UsageWindow | null
  fableWeekly?: UsageWindow | null
  modelWeeklies?: readonly UsageWindow[] | null
  monthly?: UsageWindow | null
  buckets?: readonly UsageWindow[]
  planCredit?: PlanCredit | null
}

function windowAfterReset<W extends UsageWindow | null | undefined>(window: W, now: number): W {
  const resetAt = validResetAt(window?.resetsAt)
  if (
    !window ||
    resetAt === null ||
    resetAt > now ||
    (window.usedPercent === 0 && window.resetDescription === null)
  ) {
    return window
  }
  return {
    ...window,
    usedPercent: 0,
    resetDescription: null,
    // The new amount is not known until the next reading.
    ...(window.amountLeft ? { amountLeft: null } : {})
  }
}

function planCreditAfterReset(
  credit: PlanCredit | null | undefined,
  now: number
): PlanCredit | null | undefined {
  const resetAt = validResetAt(credit?.resetsAt)
  return credit && resetAt !== null && resetAt <= now && credit.remaining !== credit.total
    ? { ...credit, remaining: credit.total }
    : credit
}

/** Shows each reset limit at 0% until its next reading. Drawing only: 0% is assumed, so refresh,
 *  sign-in, reset actions and account switching keep the raw reading. */
export function usageAfterReset<T extends UsageReading>(reading: T, now: number): T {
  const session = windowAfterReset(reading.session, now)
  const weekly = windowAfterReset(reading.weekly, now)
  const fableWeekly = windowAfterReset(reading.fableWeekly, now)
  const monthly = windowAfterReset(reading.monthly, now)
  const buckets = reading.buckets?.map((bucket) => windowAfterReset(bucket, now))
  const modelWeeklies = reading.modelWeeklies?.map((window) => windowAfterReset(window, now))
  const modelsChanged = modelWeeklies?.some(
    (window, index) => window !== reading.modelWeeklies?.[index]
  )
  const planCredit = planCreditAfterReset(reading.planCredit, now)
  const bucketsChanged = buckets?.some((bucket, index) => bucket !== reading.buckets?.[index])
  if (
    session === reading.session &&
    weekly === reading.weekly &&
    fableWeekly === reading.fableWeekly &&
    monthly === reading.monthly &&
    planCredit === reading.planCredit &&
    !modelsChanged &&
    !bucketsChanged
  ) {
    return reading
  }
  return {
    ...reading,
    session,
    weekly,
    ...(fableWeekly ? { fableWeekly } : {}),
    ...(modelsChanged ? { modelWeeklies } : {}),
    ...(monthly ? { monthly } : {}),
    ...(planCredit ? { planCredit } : {}),
    ...(bucketsChanged ? { buckets } : {})
  }
}
