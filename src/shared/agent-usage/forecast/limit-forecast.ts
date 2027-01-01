// Where a limit stands at its reset if its use goes on at the pace so far.
import { clampUsedPercent } from '../display/usage-percentage-display'
import type { RateLimitWindow } from '../rate-limits/rate-limit-types'

/** Before this part of the time has passed, a single busy hour would decide the whole forecast. */
const MIN_PASSED = 0.1
/** Meters count whole percents, so a smaller use says nothing about a pace. */
const MIN_USED_PERCENT = 3
/** Used up only this shortly before the reset is within the rounding of the meter. */
const AT_RESET_SHARE = 0.03

export type LimitForecast =
  | { kind: 'used-up'; at: number }
  /** Full at about the moment it resets. */
  | { kind: 'just-lasts' }
  | { kind: 'lasts'; percentAtReset: number }

/** Null while there is too little to go on, and for a limit that is used up or was reset. */
export function forecastLimit(
  { usedPercent, windowMinutes, resetsAt }: RateLimitWindow,
  now: number
): LimitForecast | null {
  const length = windowMinutes * 60_000
  if (resetsAt === null || !(length > 0) || resetsAt <= now || resetsAt - now > length) {
    return null
  }
  const used = clampUsedPercent(usedPercent)
  const passed = now - (resetsAt - length)
  if (used >= 100 || passed < length * MIN_PASSED) {
    return null
  }
  if (used < MIN_USED_PERCENT) {
    return { kind: 'lasts', percentAtReset: Math.round((used / passed) * length) }
  }
  const at = now + ((100 - used) / used) * passed
  if (at > resetsAt + length * AT_RESET_SHARE) {
    return { kind: 'lasts', percentAtReset: Math.min(99, Math.round((used * length) / passed)) }
  }
  return at >= resetsAt - length * AT_RESET_SHARE ? { kind: 'just-lasts' } : { kind: 'used-up', at }
}
