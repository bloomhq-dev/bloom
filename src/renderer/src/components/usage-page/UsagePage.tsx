import { useEffect, useState } from 'react'
import { useIntlLocale, useTranslate } from '@/i18n/use-translate'
import { useSystemHourCycle } from '@/i18n/use-system-hour-cycle'
import { useNow } from '@/lib/window-activity/use-now'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue
} from '@/components/ui/select'
import { appStoreActions } from '@/store/actions'
import type { UsagePagePeriod } from '#shared/usage-book/usage-page'
import { SettingsSegmentedControl } from '../settings/form-controls/SettingsSegmentedControl'
import { SettingsGroup } from '../settings/section-layout/SettingsGroup'
import { rowsOfBars, usageBars } from './usage-chart-data'
import { sumTokens, usageSubjects, type UsageComputer } from './usage-page-model'
import { usageTrend } from './usage-trend'
import {
  dayWords,
  percentWords,
  periodWords,
  subjectName,
  type UsageNames,
  type UsageWording
} from './usage-words'
import { UsageAnswer } from './UsageAnswer'
import { UsageBreakdown } from './UsageBreakdown'
import { UsageChart } from './UsageChart'
import { UsageLimitsCard } from './UsageLimitsCard'
import { UsageReadingProgress, UsageReadingSwitch, UsageTotals } from './UsageReading'
import { UsageAgentsTable, UsageTokenRow, UsageTokenTable } from './UsageTokens'
import { useUsagePage } from './use-usage-page'

const EVERY = 'every'
type View = 'chart' | 'table' | 'agents'

/** What could not be asked, so a number that is too low is never taken for the whole. */
function missingWords(computers: readonly UsageComputer[], { t, locale }: UsageWording): string[] {
  const names = (state: UsageComputer['state']): string | null => {
    const mine = computers.filter((computer) => computer.state === state).map(({ name }) => name)
    return mine.length > 0 ? new Intl.ListFormat(locale).format(mine) : null
  }
  const [older, away] = [names('older'), names('away')]
  return [
    older &&
      t('usagePage.missing.older', 'Not counted: {{names}}, which has an older version.', {
        names: older
      }),
    away && t('usagePage.missing.away', 'Out of reach now: {{names}}.', { names: away })
  ].filter((text) => text !== null)
}

export function UsagePage(): React.JSX.Element {
  const [period, setPeriod] = useState<UsagePagePeriod>('now')
  const { computers, setReading } = useUsagePage(period)
  useEffect(() => void appStoreActions.recordFeatureInteraction('usage-tracking'), [])
  return (
    <UsagePageView
      computers={computers}
      setReading={setReading}
      period={period}
      setPeriod={setPeriod}
    />
  )
}

export function UsagePageView({
  computers,
  setReading,
  period,
  setPeriod
}: {
  computers: readonly UsageComputer[]
  setReading: (ids: readonly string[], on: boolean) => Promise<void>
  period: UsagePagePeriod
  setPeriod: (period: UsagePagePeriod) => void
}): React.JSX.Element {
  const t = useTranslate()
  const words: UsageWording = {
    t,
    locale: useIntlLocale(),
    hourCycle: useSystemHourCycle(),
    now: useNow(60_000)
  }
  const [computerId, setComputerId] = useState(EVERY)
  const [picked, setPicked] = useState<string | null>(null)
  const [view, setView] = useState<View>('chart')
  const one = computers.find(({ id }) => id === computerId) ?? null
  const shownComputers = one ? [one] : computers

  // A percent is learned from every computer with the account, also while one is looked at.
  const all = usageSubjects(computers, period === 'now')
  const subjects = one
    ? all
        .filter((subject) => subject.computerIds.includes(one.id))
        .map((subject) => ({
          ...subject,
          rows: subject.rows.filter((row) => row.computerId === one.id)
        }))
    : all
  const subject = subjects.find(({ id }) => id === picked) ?? subjects[0] ?? null
  const answers = shownComputers.flatMap(({ answer }) => (answer ? [answer] : []))
  const names: UsageNames = {
    bots: Object.assign({}, ...computers.map(({ answer }) => answer?.names.bots)),
    items: Object.assign({}, ...computers.map(({ answer }) => answer?.names.items)),
    computers: Object.fromEntries(computers.map(({ id, name }) => [id, name]))
  }
  const waiting = shownComputers.some(({ state }) => state === 'reading')
  const nothingOn =
    answers.length > 0 &&
    answers.every(({ agentsOn }) => agentsOn !== null && agentsOn.length === 0)
  const reading = (
    <UsageReadingSwitch
      computers={shownComputers}
      setReading={setReading}
      first={nothingOn}
      words={words}
    />
  )
  const missing = missingWords(shownComputers, words)
  const note =
    missing.length > 0 ? (
      <p className="px-1 text-xs text-muted-foreground">{missing.join(' ')}</p>
    ) : null

  const picks = (
    <div className="flex flex-wrap items-center gap-2">
      <SettingsSegmentedControl
        size="sm"
        value={period}
        onChange={setPeriod}
        ariaLabel={t('usagePage.period.label', 'Time')}
        options={[
          { value: 'now', label: t('usagePage.period.nowChoice', 'This period') },
          { value: 'month', label: t('usagePage.period.monthChoice', '4 weeks') },
          { value: 'quarter', label: t('usagePage.period.quarterChoice', '3 months') }
        ]}
      />
      {computers.length > 1 ? (
        <Select value={one ? one.id : EVERY} onValueChange={setComputerId}>
          <SelectTrigger
            size="xs"
            className="max-w-56"
            aria-label={t('usagePage.by.computer', 'Computer')}
          >
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value={EVERY}>{t('usagePage.allComputers', 'All computers')}</SelectItem>
            {computers.map(({ id, name }) => (
              <SelectItem key={id} value={id}>
                {name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      ) : null}
    </div>
  )

  if (subject === null) {
    return (
      <div className="space-y-5">
        {computers.length > 1 ? picks : null}
        {waiting ? (
          <p className="text-[13px] text-muted-foreground">
            {t('usagePage.waiting', 'Looking at what your agents used…')}
          </p>
        ) : (
          <SettingsGroup bodyClassName="py-6">
            <div className="max-w-[60ch] space-y-1 text-[13px]">
              <p className="font-semibold">{t('usagePage.empty.title', 'Nothing used yet')}</p>
              <p className="text-muted-foreground">
                {t(
                  'usagePage.empty.text',
                  'Sign in to an agent and let it work. Then you see here how far each limit is, when it is used up at your pace, and what used it.'
                )}
              </p>
            </div>
          </SettingsGroup>
        )}
        <UsageReadingProgress computers={shownComputers} words={words} />
        {note}
        {reading}
        <UsageTotals words={words} />
      </div>
    )
  }

  const bars = usageBars(subject, subject.rows, period, words.now, one === null)
  // Weeks begin where the limit's do, so a few days before the first one are not in the chart.
  const shown = { ...subject, rows: rowsOfBars(subject.rows, bars) }
  const sinceDay =
    answers
      .map((answer) => answer.sinceDay)
      .filter((day) => day !== null)
      .toSorted()[0] ?? null
  const trend = usageTrend(subject, bars, period, sinceDay, words)
  const firstBar = bars[0]
  const since =
    period !== 'now' &&
    subject.agent &&
    sinceDay &&
    firstBar &&
    new Date(`${sinceDay}T00:00:00`).getTime() > firstBar.from
      ? t('usagePage.since', 'Bloom knows the tokens from {{date}}.', {
          date: dayWords(new Date(`${sinceDay}T00:00:00`).getTime(), words.locale)
        })
      : null
  const guessed = period === 'quarter' && bars.some((bar) => bar.percent !== null && !bar.read)
  const foot = [
    trend,
    since,
    guessed
      ? t(
          'usagePage.chart.guessed',
          'Weeks Bloom did not read the limit in are an estimate, and show as “about”.'
        )
      : null
  ].filter(Boolean)
  const ofLimit = subject.weightPerPercent !== null
  const views: readonly View[] = subject.agent ? ['chart', 'table', 'agents'] : ['chart']
  const shownView = views.includes(view) ? view : 'chart'
  const viewLabel: Record<View, string> = {
    chart: t('usagePage.view.chart', 'Chart'),
    table: t('usagePage.view.table', 'Table'),
    agents: t('usagePage.view.agents', 'All agents')
  }
  return (
    <div className="space-y-6">
      <UsageAnswer subjects={subjects} words={words} />
      {picks}
      <UsageReadingProgress computers={shownComputers} words={words} />
      {nothingOn ? reading : null}
      <UsageLimitsCard
        subjects={subjects}
        selectedId={subject.id}
        computerNames={names.computers}
        onSelect={setPicked}
        words={words}
      />
      <SettingsGroup
        title={
          shownView === 'agents'
            ? t('usagePage.chart.everyAgent', 'Tokens of every agent')
            : t('usagePage.chart.title', '{{name}}, {{period}}', {
                name: subjectName(subject, t),
                period: periodWords(subject, period, words)
              })
        }
        wrapAction
        action={
          views.length > 1 ? (
            <SettingsSegmentedControl
              size="sm"
              value={shownView}
              onChange={setView}
              ariaLabel={t('usagePage.view.label', 'Show as')}
              options={views.map((value) => ({ value, label: viewLabel[value] }))}
            />
          ) : null
        }
        bodyClassName="@container py-4"
      >
        <div className="space-y-4">
          {shownView === 'agents' ? (
            <>
              <UsageAgentsTable subjects={subjects} words={words} />
              <p className="text-xs text-muted-foreground">
                {t(
                  'usagePage.agentsNote',
                  'There is no sum: each agent cuts text into tokens in its own way, so they cannot be added up.'
                )}
              </p>
            </>
          ) : shownView === 'table' ? (
            <UsageTokenTable
              head={
                period === 'quarter'
                  ? t('usagePage.table.week', 'Week from')
                  : t('usagePage.table.day', 'Day')
              }
              partHead={ofLimit ? t('usagePage.table.part', 'Of the limit') : undefined}
              rows={bars.toReversed().map((bar) => ({
                key: bar.from,
                name: dayWords(bar.from, words.locale),
                subject,
                tokens: bar.tokens,
                part:
                  bar.percent === null
                    ? null
                    : bar.read
                      ? percentWords(bar.percent, words.locale)
                      : t('usagePage.chart.about', 'about {{value}}', {
                          value: percentWords(bar.percent, words.locale)
                        })
              }))}
              words={words}
            />
          ) : (
            <UsageChart subject={subject} bars={bars} period={period} words={words} />
          )}
          {shownView !== 'agents' && foot.length > 0 ? (
            <p className="text-[13px] text-muted-foreground">{foot.join(' ')}</p>
          ) : null}
          {shownView !== 'agents' && subject.agent && subject.rows.length > 0 ? (
            <div className="border-t border-border pt-4">
              <UsageTokenRow subject={subject} tokens={sumTokens(shown.rows)} words={words} />
            </div>
          ) : null}
        </div>
      </SettingsGroup>
      <UsageBreakdown
        key={subject.id}
        subject={shown}
        period={period}
        names={names}
        everyComputer={one === null}
        waiting={waiting}
        words={words}
      />
      {note}
      {nothingOn ? null : reading}
      <UsageTotals words={words} />
    </div>
  )
}
