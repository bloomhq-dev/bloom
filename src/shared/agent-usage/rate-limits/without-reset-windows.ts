import { validResetAt } from './rate-limit-reset-format'

type ResettableUsageWindow = {
  resetsAt: number | null
}

type ResettableUsageLimits = {
  session: ResettableUsageWindow | null
  weekly: ResettableUsageWindow | null
  fableWeekly?: ResettableUsageWindow | null
  modelWeeklies?: readonly ResettableUsageWindow[] | null
  monthly?: ResettableUsageWindow | null
  buckets?: readonly ResettableUsageWindow[]
  planCredit?: ResettableUsageWindow | null
}

function isCurrentWindow(window: ResettableUsageWindow, now: number): boolean {
  const resetAt = validResetAt(window.resetsAt)
  return resetAt === null || resetAt > now
}

function currentWindow<W extends ResettableUsageWindow>(
  window: W | null | undefined,
  now: number
): W | null {
  return window && isCurrentWindow(window, now) ? window : null
}

// An elapsed window says nothing about usage since reset.
export function withoutResetWindows<T extends ResettableUsageLimits>(limits: T, now: number): T {
  const nextSession = currentWindow(limits.session, now)
  const nextWeekly = currentWindow(limits.weekly, now)
  const nextFableWeekly =
    limits.fableWeekly === undefined ? undefined : currentWindow(limits.fableWeekly, now)
  const nextMonthly = limits.monthly === undefined ? undefined : currentWindow(limits.monthly, now)

  const nextPlanCredit =
    limits.planCredit === undefined ? undefined : currentWindow(limits.planCredit, now)

  const nextModelWeeklies = limits.modelWeeklies?.some((window) => !isCurrentWindow(window, now))
    ? limits.modelWeeklies.filter((window) => isCurrentWindow(window, now))
    : limits.modelWeeklies

  const nextBuckets = limits.buckets?.some((bucket) => !isCurrentWindow(bucket, now))
    ? limits.buckets.filter((bucket) => isCurrentWindow(bucket, now))
    : limits.buckets

  if (
    nextSession === limits.session &&
    nextWeekly === limits.weekly &&
    nextFableWeekly === limits.fableWeekly &&
    nextModelWeeklies === limits.modelWeeklies &&
    nextMonthly === limits.monthly &&
    nextPlanCredit === limits.planCredit &&
    nextBuckets === limits.buckets
  ) {
    return limits
  }

  return {
    ...limits,
    session: nextSession,
    weekly: nextWeekly,
    ...(nextFableWeekly !== limits.fableWeekly ? { fableWeekly: nextFableWeekly } : {}),
    ...(nextModelWeeklies !== limits.modelWeeklies ? { modelWeeklies: nextModelWeeklies } : {}),
    ...(nextMonthly !== limits.monthly ? { monthly: nextMonthly } : {}),
    ...(nextPlanCredit !== limits.planCredit ? { planCredit: nextPlanCredit } : {}),
    ...(nextBuckets !== limits.buckets ? { buckets: nextBuckets } : {})
  }
}

/** Every reset withoutResetWindows acts on, so a clock can wake when one passes. */
export function usageResetTimes(limits: ResettableUsageLimits): (number | null | undefined)[] {
  return [
    limits.session,
    limits.weekly,
    limits.fableWeekly,
    ...(limits.modelWeeklies ?? []),
    limits.monthly,
    limits.planCredit,
    ...(limits.buckets ?? [])
  ].map((window) => window?.resetsAt)
}
