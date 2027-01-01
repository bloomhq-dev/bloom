// What is left at Claude and Codex, said before many agents start: that runs out sooner than machines.
import { useNowSnapshot } from '@/lib/window-activity/use-now'
import { readingLimits } from '@/components/status-bar/usage/limits/usage-limits'
import { useSystemHourCycle } from '@/i18n/use-system-hour-cycle'
import { useIntlLocale, useTranslate } from '@/i18n/use-translate'
import { useAppStoreKey } from '@/store/use-app-store-keys'

const AGENTS = [
  ['claude', 'Claude'],
  ['codex', 'Codex']
] as const

export function LimitsLeft(): React.JSX.Element | null {
  const t = useTranslate()
  const locale = useIntlLocale()
  const hourCycle = useSystemHourCycle()
  const now = useNowSnapshot(60_000, (time) => time)
  const readings = useAppStoreKey('rateLimits')
  const lines = AGENTS.flatMap(([id, name]) => {
    const reading = readings[id]
    const limits = reading ? readingLimits(reading, { now, locale, hourCycle }, t).limits : []
    const [tightest] = limits
      .filter(({ usedPercent }) => usedPercent !== null)
      .toSorted((a, b) => (b.usedPercent ?? 0) - (a.usedPercent ?? 0))
    return tightest
      ? [
          {
            id,
            high: tightest.high,
            words: t('cloudMachines.limitLeft', '{{name}}: {{used}}% of {{limit}} used', {
              name,
              used: Math.round(tightest.usedPercent ?? 0),
              limit: tightest.label
            }),
            forecast: tightest.forecast?.words
          }
        ]
      : []
  })
  if (lines.length === 0) {
    return null
  }
  return (
    <div className="border-t border-border px-3 py-2 text-xs text-muted-foreground">
      <p>
        {t(
          'cloudMachines.limitsShared',
          'Every agent there uses your own Claude or Codex limits. Ten use them ten times as fast.'
        )}
      </p>
      {lines.map(({ id, high, words, forecast }) => (
        <p key={id} className={high ? 'text-status-warning-text' : undefined}>
          {[words, forecast].filter(Boolean).join(', ')}
        </p>
      ))}
    </div>
  )
}
