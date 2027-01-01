import type { PlanCredit } from '../../../../../shared/agent-usage/rate-limits/rate-limit-types'
import { planCreditAmounts } from '../../../../../shared/agent-usage/display/plan-credit-format'
import { useIntlLocale, useTranslate } from '@/i18n/use-translate'
import { formatResetsInCaption } from './usage-reset-caption'

function useSpentOfTotal({ used, total }: { used: string | null; total: string | null }) {
  const t = useTranslate()
  return used === null || total === null
    ? null
    : t('auto.components.status.bar.planCredit.usedOfTotal', '{{used}} of {{total}} used', {
        used,
        total
      })
}

/** Dollars left in the plan; the reset shows only when no month bar carries it. */
export function PlanCreditDetails({
  credit,
  now,
  textClass = 'text-foreground',
  mutedClass = 'text-muted-foreground'
}: {
  credit: PlanCredit
  now: number
  textClass?: string
  mutedClass?: string
}): React.JSX.Element {
  const t = useTranslate()
  const intlLocale = useIntlLocale()
  const amounts = planCreditAmounts(credit, intlLocale)
  const spent = useSpentOfTotal(amounts)
  const reset =
    credit.total === null ? formatResetsInCaption(credit.resetsAt, now, intlLocale, t) : null
  return (
    <div data-plan-credit className="space-y-0.5">
      <div className="flex items-baseline justify-between gap-2">
        <span className={`font-semibold ${textClass}`}>
          {t('auto.components.status.bar.planCredit.title', 'Credit left')}
        </span>
        <span className={`shrink-0 font-semibold tabular-nums ${textClass}`}>
          {amounts.left ?? '—'}
        </span>
      </div>
      {amounts.left === null ? (
        <div className={mutedClass}>
          {credit.resetsAt !== null && credit.resetsAt <= now
            ? t(
                'auto.components.status.bar.planCredit.afterReset',
                'Reset. Waiting for the new balance'
              )
            : t(
                'auto.components.status.bar.planCredit.unreadable',
                'The balance cannot be read right now'
              )}
        </div>
      ) : spent || reset ? (
        <div className={`tabular-nums ${mutedClass}`}>{spent ?? reset}</div>
      ) : null}
    </div>
  )
}

export function PlanCreditRosterSummary({
  credit,
  now
}: {
  credit: PlanCredit
  now: number
}): React.JSX.Element {
  const t = useTranslate()
  const intlLocale = useIntlLocale()
  const amounts = planCreditAmounts(credit, intlLocale)
  const spent = useSpentOfTotal(amounts)
  const context =
    spent ??
    (credit.total === null ? formatResetsInCaption(credit.resetsAt, now, intlLocale, t) : null)
  return (
    <div className="flex flex-wrap items-center gap-x-1.5 text-[11px] tabular-nums">
      <span className="font-medium text-foreground">
        {t('auto.components.status.bar.planCredit.left', '{{amount}} left', {
          amount: amounts.left ?? '—'
        })}
      </span>
      {context ? <span className="text-muted-foreground">{`· ${context}`}</span> : null}
    </div>
  )
}
