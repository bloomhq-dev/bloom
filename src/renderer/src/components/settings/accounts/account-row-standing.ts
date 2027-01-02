import type { ProviderRateLimits } from '#shared/agent-usage/rate-limits/rate-limit-types'

/** What the list knows of a saved account beyond the account itself. */
export type AccountRowStanding = {
  /** It is also the computer's own login, which then has no row. */
  joined?: {
    /** That login is what runs now. */
    inUse: boolean
    reading: ProviderRateLimits | null
  }
  /** Automatic switching goes here next. */
  next?: boolean
  /** Another row has the same name. */
  factsDiffer?: boolean
}
