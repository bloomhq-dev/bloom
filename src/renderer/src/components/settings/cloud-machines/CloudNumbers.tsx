// What runs there and what it cost this month, each against its limit. Only numbers the provider told.
import { money } from '@/components/cloud-machines/cloud-words'
import { sideBySide } from '@/components/cloud-machines/WorkersOnList'
import { Progress } from '@/components/ui/progress'
import { useIntlLocale, useTranslate } from '@/i18n/use-translate'
import type { CloudProviderView } from '#shared/cloud-machines/cloud-machines'

export function CloudNumbers({
  provider,
  running
}: {
  provider: CloudProviderView
  running: number
}): React.JSX.Element {
  const t = useTranslate()
  const locale = useIntlLocale()
  const { spent, currency, limits } = provider
  const most = sideBySide(provider)
  return (
    <div data-settings-row="" className="grid grid-cols-2 divide-x divide-border">
      <Amount
        label={t('cloudMachines.settings.runningNow', 'Running now')}
        value={String(running)}
        of={String(most)}
        part={running / most}
      />
      <Amount
        label={t('cloudMachines.settings.thisMonth', 'This month')}
        value={
          spent === null
            ? t('cloudMachines.settings.notTold', 'Not known')
            : money(spent, currency, locale)
        }
        of={
          spent === null || limits.maxPerMonth === null
            ? null
            : money(limits.maxPerMonth, currency, locale, 0)
        }
        part={spent === null || limits.maxPerMonth === null ? null : spent / limits.maxPerMonth}
      />
    </div>
  )
}

function Amount({
  label,
  value,
  of,
  part
}: {
  label: string
  value: string
  of: string | null
  part: number | null
}): React.JSX.Element {
  const t = useTranslate()
  return (
    <div className="space-y-1 py-3.5 first:pr-5 last:pl-5">
      <p className="text-xs text-muted-foreground">{label}</p>
      <p className="text-xl font-semibold tabular-nums">
        {value}
        {of === null ? null : (
          <span className="ml-1.5 text-xs font-normal text-muted-foreground">
            {t('cloudMachines.settings.of', 'of {{most}}', { most: of })}
          </span>
        )}
      </p>
      {part === null ? null : (
        <Progress
          aria-label={label}
          value={Math.min(100, Math.max(0, part * 100))}
          track="quiet"
          className="h-1"
        />
      )}
    </div>
  )
}
