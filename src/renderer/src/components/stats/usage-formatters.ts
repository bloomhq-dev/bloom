import { getIntlLocale } from '@/i18n/i18n'
import { formatOneDecimal } from '@/i18n/ui-intl-formatters'

const TOKEN_UNITS_BELOW_BILLION = [
  { divisor: 1_000, suffix: 'k' },
  { divisor: 1_000_000, suffix: 'M' }
] as const

export function formatTokens(value: number, intlLocale: string = getIntlLocale()): string {
  if (value < 1_000) {
    return value.toLocaleString(intlLocale)
  }
  // Why: pick each unit from the printed value so 999,960 reads "1.0M", not "1000.0k".
  for (const { divisor, suffix } of TOKEN_UNITS_BELOW_BILLION) {
    const tenths = Math.round(value / (divisor / 10))
    if (tenths < 10_000) {
      return `${formatOneDecimal(tenths / 10, intlLocale)}${suffix}`
    }
  }
  const billionTenths = Math.round(value / 100_000_000)
  return `${formatOneDecimal(billionTenths / 10, intlLocale)}B`
}
