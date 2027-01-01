import type { PlanCredit } from '../rate-limits/rate-limit-types'
import { formatCurrencyAmount } from './currency-format'

export type PlanCreditAmounts = {
  left: string | null
  used: string | null
  total: string | null
}

/** A plan credit's dollars as text; each is null when the provider's answer does not give it. */
export function planCreditAmounts(credit: PlanCredit, locale: string): PlanCreditAmounts {
  const { remaining, total, currencyCode } = credit
  const format = (amount: number): string => formatCurrencyAmount(amount, currencyCode, locale)
  return {
    left: remaining === null ? null : format(remaining),
    used: remaining === null || total === null ? null : format(total - remaining),
    total: total === null ? null : format(total)
  }
}
