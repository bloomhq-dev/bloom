import type { ModelRateLimit, RateLimitWindow } from './rate-limit-types'

type ModelLimits = {
  fableWeekly?: RateLimitWindow | null
  modelWeeklies?: readonly ModelRateLimit[] | null
}

/** Claude's limits of one model each: they hold up that model, never the others. */
export const modelLimitsOf = (limits: ModelLimits): RateLimitWindow[] =>
  [limits.fableWeekly, ...(limits.modelWeeklies ?? [])].filter((window) => window != null)
