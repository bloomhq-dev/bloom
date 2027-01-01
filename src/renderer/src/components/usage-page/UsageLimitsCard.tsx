import { hasUsageData } from '#shared/agent-usage/display/usage-provider-windows'
import { formatPlanLabel } from '@/lib/provider-accounts/usage-roster-formatting'
import { cn } from '@/lib/class-names'
import { SettingsGroup } from '../settings/section-layout/SettingsGroup'
import { readingLimit, readingLimits } from '../status-bar/usage/limits/usage-limits'
import { usePercentText } from '../status-bar/usage/limits/use-percent-text'
import { PlanCreditRosterSummary } from '../status-bar/usage/PlanCreditDetails'
import { PrepaidBalanceRosterSummary } from '../status-bar/usage/PrepaidBalanceDetails'
import { ProviderIcon } from '../status-bar/usage/provider-usage-labels'
import { getUsageRosterRowState, usageRowWords } from '../status-bar/usage/usage-roster-row-state'
import { RouterPlusRosterSummary } from '../status-bar/usage/RouterPlusDetails'
import type { UsageSubject } from './usage-page-model'
import { subjectName, type UsageWording } from './usage-words'

function LimitRow({
  subject,
  place,
  selected,
  onSelect,
  words
}: {
  subject: UsageSubject
  /** Which computers, where two sign-ins of one agent need telling apart. */
  place: string | null
  selected: boolean
  onSelect: () => void
  words: UsageWording
}): React.JSX.Element {
  const { t } = words
  const percentText = usePercentText()
  const { reading, limit } = subject
  const leading = reading && limit ? readingLimit(reading, limit.window, words, t) : null
  const others = reading
    ? readingLimits(reading, words, t).limits.filter(({ id }) => id !== leading?.id)
    : []
  const plan = reading && formatPlanLabel(reading.planType, reading.provider)
  const used = leading?.usedPercent ?? null
  const second = [plan, place].filter(Boolean).join(' · ')
  return (
    <button
      type="button"
      aria-pressed={selected}
      onClick={onSelect}
      className={cn(
        'grid w-full border-t border-border grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3.5 gap-y-1 px-5 py-2.5 text-left text-[13px] leading-5 outline-none',
        'focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring @2xl:grid-cols-[178px_minmax(90px,1fr)_auto_minmax(0,216px)]',
        selected ? 'bg-accent' : 'hover:bg-accent/50'
      )}
    >
      <span className="flex min-w-0 items-center gap-2">
        <span className="flex shrink-0" aria-hidden>
          <ProviderIcon provider={subject.provider} size={14} />
        </span>
        <span className="min-w-0 truncate font-semibold">
          {subjectName(subject)}
          {second ? <span className="font-normal text-muted-foreground"> {second}</span> : null}
        </span>
      </span>
      {used === null ? (
        <span className="hidden @2xl:block" />
      ) : (
        <span
          aria-hidden
          className="relative col-span-2 row-start-2 h-1.5 rounded-full bg-foreground/12 @2xl:col-span-1 @2xl:row-start-auto"
        >
          <span
            className={cn(
              'block h-full rounded-full',
              leading?.high ? 'bg-agent-question' : 'bg-primary'
            )}
            style={{ width: `${used}%` }}
          />
          {leading?.passedPercent == null ? null : (
            <span
              className="absolute -top-[3px] h-3 w-0.5 -translate-x-1/2 rounded-full bg-foreground/70"
              style={{ left: `${leading.passedPercent}%` }}
            />
          )}
        </span>
      )}
      <span
        className={cn(
          'min-w-10 text-right font-semibold whitespace-nowrap tabular-nums',
          leading?.high && 'text-agent-question-text'
        )}
      >
        {used === null ? null : percentText(used)}
        {leading?.passedPercent == null ? null : (
          <span className="sr-only">
            {t('statusBar.usage.passed', '{{percent}}% of the time has passed', {
              percent: Math.round(leading.passedPercent)
            })}
          </span>
        )}
      </span>
      <span className="col-span-2 min-w-0 text-xs text-muted-foreground tabular-nums @2xl:col-span-1">
        {leading ? (
          <span className="block">
            {leading.forecast ? (
              <span
                className={
                  leading.forecast.kind === 'used-up'
                    ? 'block font-medium text-foreground'
                    : undefined
                }
              >
                {leading.forecast.words}
                {leading.reset && leading.forecast.kind !== 'used-up' ? ' · ' : null}
              </span>
            ) : null}
            {[leading.left, leading.reset].filter(Boolean).join(' · ')}
          </span>
        ) : reading ? (
          hasUsageData(reading) ? null : (
            usageRowWords(reading, getUsageRosterRowState(reading, false, t), t)
          )
        ) : (
          t('usagePage.limits.none', 'Its limit is not known')
        )}
        {others.map((other) => (
          <span key={other.id} className="block">
            {[
              other.usedPercent === null
                ? other.label
                : `${other.label} ${percentText(other.usedPercent)}`,
              other.forecast?.kind === 'used-up' ? other.forecast.words : null,
              other.reset
            ]
              .filter(Boolean)
              .join(' · ')}
          </span>
        ))}
        {reading?.routerPlus ? <RouterPlusRosterSummary reading={reading.routerPlus} /> : null}
        {reading?.prepaidBalance && !reading.routerPlus ? (
          <PrepaidBalanceRosterSummary balance={reading.prepaidBalance} />
        ) : null}
        {reading?.planCredit ? (
          <PlanCreditRosterSummary credit={reading.planCredit} now={words.now} />
        ) : null}
      </span>
    </button>
  )
}

/** Every limit; a click shows that agent below. */
export function UsageLimitsCard({
  subjects,
  selectedId,
  computerNames,
  onSelect,
  words
}: {
  subjects: readonly UsageSubject[]
  selectedId: string
  computerNames: Readonly<Record<string, string>>
  onSelect: (id: string) => void
  words: UsageWording
}): React.JSX.Element {
  const counts = Map.groupBy(subjects, (subject) => subject.provider)
  return (
    <SettingsGroup bodyClassName="@container px-0">
      {subjects.map((subject) => (
        <LimitRow
          key={subject.id}
          subject={subject}
          place={
            (counts.get(subject.provider)?.length ?? 0) > 1
              ? subject.computerIds.map((id) => computerNames[id] ?? id).join(', ')
              : null
          }
          selected={subject.id === selectedId}
          onSelect={() => onSelect(subject.id)}
          words={words}
        />
      ))}
    </SettingsGroup>
  )
}
