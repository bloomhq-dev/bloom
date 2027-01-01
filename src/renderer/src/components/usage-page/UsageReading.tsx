import { useEffect, useState } from 'react'
import { toast } from 'sonner'
import { appStoreActions } from '@/store/actions'
import { useAppStoreKey } from '@/store/use-app-store-keys'
import { SettingsGroup } from '../settings/section-layout/SettingsGroup'
import { SettingsSwitchRow } from '../settings/form-controls/SettingsFormControls'
import { isFirstRead, type UsageComputer } from './usage-page-model'
import { dayWords, type UsageWording } from './usage-words'

/** One switch for every agent, on the computers shown. */
export function UsageReadingSwitch({
  computers,
  setReading,
  first,
  words
}: {
  computers: readonly UsageComputer[]
  setReading: (ids: readonly string[], on: boolean) => Promise<void>
  /** Nothing is read yet, so what it does is told in full. */
  first: boolean
  words: UsageWording
}): React.JSX.Element | null {
  const { t } = words
  const [wanted, setWanted] = useState<boolean | null>(null)
  const ready = computers.filter(({ answer }) => answer?.agentsOn)
  if (ready.length === 0) {
    return null
  }
  const off = ready.filter(({ answer }) => answer?.agentsOn?.length === 0)
  const on = wanted ?? ready.every(({ answer }) => (answer?.agentsOn?.length ?? 0) > 0)
  const change = async (next: boolean): Promise<void> => {
    setWanted(next)
    try {
      await setReading(
        ready.map(({ id }) => id),
        next
      )
    } catch {
      toast.error(t('usagePage.reading.failed', 'This could not be changed. Try again.'))
    } finally {
      setWanted(null)
    }
  }
  return (
    <SettingsGroup
      title={first ? t('usagePage.reading.title', 'See what used your limits') : undefined}
    >
      <SettingsSwitchRow
        label={t('usagePage.reading.label', 'Keep track of tokens')}
        description={
          first
            ? t(
                'usagePage.reading.descriptionFirst',
                'Bloom then reads the logs Claude, Codex, OpenCode and Muse keep on a computer: when, which model, which folder and how many tokens. It keeps those numbers, never what was said, and they stay on that computer. What they did before counts too.'
              )
            : t(
                'usagePage.reading.description',
                'From the logs Claude, Codex, OpenCode and Muse keep on a computer: when, which model, which folder and how many tokens. Never what was said. The numbers stay on that computer.'
              )
        }
        note={
          off.length > 0 && off.length < ready.length
            ? t('usagePage.reading.offOn', 'Now off on {{names}}.', {
                names: new Intl.ListFormat(words.locale).format(off.map(({ name }) => name))
              })
            : undefined
        }
        checked={on}
        onChange={(next) => void change(next)}
        disabled={wanted !== null}
      />
    </SettingsGroup>
  )
}

/** How far the first read is; the page already shows what was read. */
export function UsageReadingProgress({
  computers,
  words
}: {
  computers: readonly UsageComputer[]
  words: UsageWording
}): React.JSX.Element | null {
  const { t, locale } = words
  const busy = computers.flatMap(({ id, name, answer }) =>
    // New work of a day is read in a moment; only a long read is worth a card.
    answer?.fill && isFirstRead(answer) ? [{ id, name, fill: answer.fill }] : []
  )
  if (busy.length === 0) {
    return null
  }
  return (
    <SettingsGroup bodyClassName="py-4">
      <div className="space-y-3">
        <div className="text-[13px]">
          <p className="font-semibold">
            {t('usagePage.progress.title', 'Reading what your agents did before')}
          </p>
          <p className="text-muted-foreground">
            {t(
              'usagePage.progress.text',
              'The newest days come first. You can go on working, or close this page.'
            )}
          </p>
        </div>
        {busy.map(({ id, name, fill }) => {
          const percent = fill.totalBytes > 0 ? (fill.doneBytes / fill.totalBytes) * 100 : 0
          return (
            <div key={id} className="space-y-1.5 text-xs text-muted-foreground tabular-nums">
              <div className="flex justify-between gap-3">
                <span className="min-w-0 truncate">
                  {[
                    computers.length > 1 ? name : null,
                    fill.sinceDay &&
                      t('usagePage.progress.since', 'read back to {{date}}', {
                        date: dayWords(new Date(`${fill.sinceDay}T00:00:00`).getTime(), locale)
                      })
                  ]
                    .filter(Boolean)
                    .join(' · ')}
                </span>
                <span>{Math.floor(percent)}%</span>
              </div>
              <div
                role="progressbar"
                aria-valuenow={Math.floor(percent)}
                aria-valuemin={0}
                aria-valuemax={100}
                aria-label={t('usagePage.progress.title', 'Reading what your agents did before')}
                className="h-1.5 rounded-full bg-foreground/12"
              >
                <div className="h-full rounded-full bg-primary" style={{ width: `${percent}%` }} />
              </div>
            </div>
          )
        })}
      </div>
    </SettingsGroup>
  )
}

/** Agents started, hours worked and pull requests of this computer, in one quiet line. */
export function UsageTotals({ words }: { words: UsageWording }): React.JSX.Element | null {
  const { t, locale } = words
  const summary = useAppStoreKey('statsSummary')
  useEffect(() => {
    appStoreActions.setStatsHost({ kind: 'local' })
    void appStoreActions.fetchStatsSummary()
  }, [])
  if (!summary || (summary.totalAgentsSpawned === 0 && summary.totalPRsCreated === 0)) {
    return null
  }
  return (
    <p className="px-1 text-xs text-muted-foreground tabular-nums">
      {t(
        'usagePage.totals.line',
        'On this computer since {{date}}: {{agents}} agents started, {{hours}} hours of work, {{requests}} pull requests made.',
        {
          date: dayWords(summary.firstEventAt ?? words.now, locale, {
            day: 'numeric',
            month: 'long',
            year: 'numeric'
          }),
          agents: summary.totalAgentsSpawned.toLocaleString(locale),
          hours: Math.round(summary.totalAgentTimeMs / 3_600_000).toLocaleString(locale),
          requests: summary.totalPRsCreated.toLocaleString(locale)
        }
      )}
    </p>
  )
}
