import { useRef, useState } from 'react'
import { isKeyboardOrVirtualFocus } from '@/lib/keyboard/keyboard-input-modality'
import { hasUsageData } from '#shared/agent-usage/display/usage-provider-windows'
import { formatPlanLabel } from '@/lib/provider-accounts/usage-roster-formatting'
import { ProviderLogo } from '@/components/agent/icons/ProviderLogo'
import { cn } from '@/lib/class-names'
import { SettingsGroup } from '../settings/section-layout/SettingsGroup'
import type { Translate } from '@/i18n/use-translate'
import type { UsageLimit } from '../status-bar/usage/limits/usage-limits'
import { usePercentText } from '../status-bar/usage/limits/use-percent-text'
import { PlanCreditRosterSummary } from '../status-bar/usage/PlanCreditDetails'
import { PrepaidBalanceRosterSummary } from '../status-bar/usage/PrepaidBalanceDetails'
import { ProviderIcon } from '../status-bar/usage/provider-usage-labels'
import { getUsageRosterRowState, usageRowWords } from '../status-bar/usage/usage-roster-row-state'
import { RouterPlusRosterSummary } from '../status-bar/usage/RouterPlusDetails'
import {
  endsEarly,
  limitLines,
  LIMIT_COLUMNS,
  limitsByColumn,
  type LimitColumn
} from './usage-limit-columns'
import type { UsageSubject } from './usage-page-model'
import { subjectName, accountLimits, usedWords, type UsageWording } from './usage-words'

/** By how many columns there are; every row has the same. */
const GRID = [
  '',
  '@xl:grid-cols-[minmax(150px,1.35fr)_minmax(0,1fr)]',
  '@xl:grid-cols-[minmax(150px,1.35fr)_repeat(2,minmax(0,1fr))]',
  '@xl:grid-cols-[minmax(150px,1.35fr)_repeat(3,minmax(0,1fr))]',
  '@xl:grid-cols-[minmax(150px,1.35fr)_repeat(4,minmax(0,1fr))]',
  '@xl:gap-x-3.5 @xl:grid-cols-[minmax(128px,1.1fr)_repeat(5,minmax(0,1fr))]'
] as const

function LimitCell({ limit, t }: { limit: UsageLimit; t: Translate }): React.JSX.Element {
  const percentText = usePercentText()
  const { label, usedPercent, passedPercent, forecast, reset } = limit
  const early = endsEarly(limit)
  // A period that has just begun has no line yet.
  const passed = passedPercent !== null && passedPercent >= 1 ? passedPercent : null
  return (
    <span className="block min-w-0" title={early ? forecast?.words : undefined}>
      <span className="flex items-baseline justify-between gap-2">
        <span className="min-w-0 truncate text-muted-foreground">{label}</span>
        {usedPercent === null ? null : (
          <span
            className={cn(
              'shrink-0 font-semibold tabular-nums',
              early && 'text-agent-question-text'
            )}
          >
            {percentText(usedPercent)}
          </span>
        )}
      </span>
      {usedPercent === null ? null : (
        <span aria-hidden className="relative my-1.5 block h-[5px] rounded-full bg-foreground/12">
          <span
            className={cn('block h-full rounded-full', early ? 'bg-agent-question' : 'bg-primary')}
            style={{ width: `${usedPercent}%` }}
          />
          {passed === null ? null : (
            <span
              className="absolute -top-[3px] h-[11px] w-0.5 -translate-x-1/2 rounded-full bg-foreground/70"
              style={{ left: `${passed}%` }}
            />
          )}
        </span>
      )}
      <span className="block text-xs leading-4 text-muted-foreground tabular-nums">{reset}</span>
      <span className="sr-only">
        {[
          early ? forecast?.words : null,
          passed === null
            ? null
            : t('statusBar.usage.passed', '{{percent}}% of the time has passed', {
                percent: Math.round(passed)
              })
        ]
          .filter(Boolean)
          .join(', ')}
      </span>
    </span>
  )
}

/** A click and then any key, such as Shift for a screenshot, also counts as `:focus-visible`; this edge is for the keyboard alone. */
function useKeyboardEdge(): {
  edge: boolean
  handlers: Pick<React.ComponentProps<'button'>, 'onFocus' | 'onBlur' | 'onPointerDown'>
} {
  const [edge, setEdge] = useState(false)
  const windowLeft = useRef(false)
  return {
    edge,
    handlers: {
      onFocus: () => {
        // Back in the window: the row had the keyboard already, or the pointer.
        if (!windowLeft.current) {
          setEdge(isKeyboardOrVirtualFocus())
        }
        windowLeft.current = false
      },
      onBlur: (event) => {
        windowLeft.current = document.activeElement === event.currentTarget
        if (!windowLeft.current) {
          setEdge(false)
        }
      },
      onPointerDown: () => setEdge(false)
    }
  }
}

function LimitRow({
  subject,
  columns,
  limits,
  place,
  selected,
  onSelect,
  words
}: {
  subject: UsageSubject
  /** Those any agent has, so every row lines up. */
  columns: readonly LimitColumn[]
  limits: ReadonlyMap<LimitColumn, readonly UsageLimit[]>
  /** Which computers, where two sign-ins of one agent need telling apart. */
  place: string | null
  selected: boolean
  onSelect: () => void
  words: UsageWording
}): React.JSX.Element {
  const { t } = words
  const { reading } = subject
  const { edge, handlers } = useKeyboardEdge()
  const plan = reading && formatPlanLabel(reading.planType, reading.provider)
  const second = [plan, place].filter(Boolean).join(' · ')
  const lines = reading ? limitLines(reading, words) : []
  // No limit to draw: what it used, or the same words as in the pop-up.
  const untold = !reading
    ? usedWords(subject, words)
    : hasUsageData(reading)
      ? null
      : usageRowWords(reading, getUsageRosterRowState(reading, false, t), t)
  const accountLeft = accountLimits(subject, words)
  const left = [...limits.values()].flat().flatMap((limit) => limit.left ?? [])
  return (
    <button
      type="button"
      aria-pressed={selected}
      onClick={onSelect}
      {...handlers}
      className={cn(
        'grid w-full items-center gap-x-5 gap-y-3 border-t border-border px-5 py-3.5 text-left text-[13px] leading-5 outline-none',
        'first:rounded-t-xl first:border-t-transparent last:rounded-b-xl',
        edge && 'ring-2 ring-ring ring-inset',
        GRID[columns.length],
        selected ? 'bg-accent' : 'hover:bg-accent/50'
      )}
    >
      <span className="flex min-w-0 items-start gap-2.5">
        <span className="mt-0.5 flex shrink-0" aria-hidden>
          {subject.inference ? (
            <ProviderLogo provider={subject.inference} size={16} />
          ) : (
            <ProviderIcon provider={subject.provider} size={16} />
          )}
        </span>
        <span className="min-w-0">
          <span className="block font-semibold">
            {subjectName(subject, words.t)}
            {second ? (
              <span className="text-xs font-normal text-muted-foreground"> {second}</span>
            ) : null}
          </span>
          {lines.map(({ limit, words: said, early }) => (
            <span
              key={limit.id}
              className={cn(
                'block first-letter:uppercase',
                early ? 'text-agent-question-text' : 'text-muted-foreground'
              )}
            >
              {said}
            </span>
          ))}
          {untold ? <span className="block text-muted-foreground">{untold}</span> : null}
          {untold && accountLeft ? (
            <span className="block text-xs text-muted-foreground">{accountLeft}</span>
          ) : null}
          {left.length > 0 ? (
            <span className="block text-xs text-muted-foreground tabular-nums">
              {left.join(' · ')}
            </span>
          ) : null}
          {reading?.routerPlus ? <RouterPlusRosterSummary reading={reading.routerPlus} /> : null}
          {reading?.prepaidBalance && !reading.routerPlus ? (
            <PrepaidBalanceRosterSummary balance={reading.prepaidBalance} />
          ) : null}
          {reading?.planCredit ? (
            <PlanCreditRosterSummary credit={reading.planCredit} now={words.now} />
          ) : null}
        </span>
      </span>
      {columns.map((column) => (
        <span
          key={column}
          className={cn('min-w-0 space-y-3 self-start', !limits.has(column) && 'hidden @xl:block')}
        >
          {limits.get(column)?.map((limit) => (
            <LimitCell key={limit.id} limit={limit} t={words.t} />
          ))}
        </span>
      ))}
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
  const nameOf = (subject: UsageSubject): string => subjectName(subject, words.t)
  const counts = Map.groupBy(subjects, nameOf)
  const limitsOf = new Map(
    subjects.map(({ id, reading }) => [
      id,
      reading ? limitsByColumn(reading, words) : new Map<LimitColumn, UsageLimit[]>()
    ])
  )
  const columns = LIMIT_COLUMNS.filter((column) =>
    [...limitsOf.values()].some((limits) => limits.has(column))
  )
  return (
    <SettingsGroup bodyClassName="@container px-0">
      {subjects.map((subject) => (
        <LimitRow
          key={subject.id}
          subject={subject}
          columns={columns}
          limits={limitsOf.get(subject.id) ?? new Map()}
          place={
            (counts.get(nameOf(subject))?.length ?? 0) > 1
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
