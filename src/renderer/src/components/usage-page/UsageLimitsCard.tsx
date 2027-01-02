// One account per row and one limit per line, so bars, percents and reset times each form a column.
import { useRef, useState } from 'react'
import { isKeyboardOrVirtualFocus } from '@/lib/keyboard/keyboard-input-modality'
import { normalizeUsagePercentageDisplay } from '#shared/agent-usage/display/usage-percentage-display'
import { ProviderLogo } from '@/components/agent/icons/ProviderLogo'
import { cn } from '@/lib/class-names'
import { useAppStoreKey } from '@/store/use-app-store-keys'
import { SettingsGroup } from '../settings/section-layout/SettingsGroup'
import { formatUsageTime } from '../status-bar/usage/limits/usage-limits'
import { usePercentText } from '../status-bar/usage/limits/use-percent-text'
import { ProviderIcon } from '../status-bar/usage/provider-usage-labels'
import type { UsageSubject } from './usage-page-model'
import {
  orderUsageRows,
  usageRow,
  type UsageRow,
  type UsageRowFact,
  type UsageRowLine
} from './usage-page-rows'
import { subjectName, type UsageWording } from './usage-words'

/** The name of a limit, its bar, its percent and, with room for it, when it resets. */
const LINE =
  'grid grid-cols-[3.75rem_minmax(0,1fr)_var(--percent)] items-center gap-x-2.5 @lg:grid-cols-[4.5rem_minmax(0,1fr)_var(--percent)_9rem] @lg:gap-x-3'

function Meter({ line }: { line: UsageRowLine }): React.JSX.Element {
  const { usedPercent, passedPercent } = line.limit
  // A period that has just begun has no line yet.
  const passed = passedPercent !== null && passedPercent >= 1 ? passedPercent : null
  return (
    <span aria-hidden className="relative block h-1.5 rounded-full bg-foreground/10">
      <span
        className={cn(
          'absolute inset-y-0 left-0 rounded-full',
          line.state === 'used' ? 'bg-destructive' : 'bg-foreground/55'
        )}
        style={{ width: `${usedPercent ?? 0}%` }}
      />
      {line.state === 'ending' ? (
        <span
          className="usage-runs-out absolute inset-y-0 right-0 rounded-r-full"
          style={{ left: `${usedPercent ?? 0}%` }}
        />
      ) : null}
      {passed === null ? null : (
        <span
          className="absolute -top-[3px] h-3 w-0.5 -translate-x-1/2 rounded-full bg-foreground/75"
          style={{ left: `${passed}%` }}
        />
      )}
    </span>
  )
}

function LimitLine({
  line,
  words
}: {
  line: UsageRowLine
  words: UsageWording
}): React.JSX.Element {
  const { t } = words
  const percentText = usePercentText()
  const { limit, state, label, money, moneyHint } = line
  const { usedPercent, passedPercent, forecast, reset, window } = limit
  const ends = state === 'ending' ? (forecast?.words ?? null) : null
  const when =
    state !== 'used'
      ? reset
      : window.resetsAt === null
        ? t('usagePage.forecast.used', 'used up')
        : t('usagePage.row.freeAgain', 'free again {{time}}', {
            time: formatUsageTime(window.resetsAt, words)
          })
  const passed =
    passedPercent !== null && passedPercent >= 1
      ? t('statusBar.usage.passed', '{{percent}}% of the time has passed', {
          percent: Math.round(passedPercent)
        })
      : null
  // What the line does not already say in words.
  const unsaid = state === 'ok' ? (forecast?.words ?? null) : null
  const whenClass = cn(
    'text-xs tabular-nums',
    state === 'used' ? 'font-medium text-destructive' : 'text-muted-foreground'
  )
  return (
    <span
      className={LINE}
      title={[unsaid, passed, moneyHint].filter(Boolean).join(' · ') || undefined}
    >
      <span className="text-xs leading-4 text-muted-foreground">{label}</span>
      {usedPercent === null ? (
        // Its reset passed without a new reading: no number and no bar.
        <span className="col-start-2 col-end-[-1] text-xs text-muted-foreground">{reset}</span>
      ) : (
        <>
          <Meter line={line} />
          <span
            className={cn(
              'text-right font-semibold tabular-nums',
              state === 'used' && 'text-destructive'
            )}
          >
            {percentText(usedPercent)}
          </span>
          <span className={cn('hidden text-right whitespace-nowrap @lg:block', whenClass)}>
            {when}
          </span>
          <span
            className={cn(
              'col-start-2 col-end-[-1] flex flex-wrap items-baseline gap-x-3 text-xs leading-4',
              !money && !ends && '@lg:hidden'
            )}
          >
            {money ? <span className="text-muted-foreground tabular-nums">{money}</span> : null}
            {ends ? (
              <span className="inline-block text-agent-question-text first-letter:uppercase">
                {ends}
              </span>
            ) : null}
            <span className={cn('ml-auto @lg:hidden', whenClass)}>{when}</span>
          </span>
        </>
      )}
      <span className="sr-only">{[unsaid, passed, moneyHint].filter(Boolean).join(', ')}</span>
    </span>
  )
}

function FactLine({ fact }: { fact: UsageRowFact }): React.JSX.Element {
  return (
    <span className={LINE} title={fact.hint ?? undefined}>
      <span className="text-xs leading-4 text-muted-foreground">{fact.label}</span>
      <span className="col-start-2 col-end-[-1] min-w-0 tabular-nums">
        <span
          className={cn(fact.kind === 'money' && 'font-semibold', fact.empty && 'text-destructive')}
        >
          {fact.value}
        </span>
        {fact.note ? <span className="text-xs text-muted-foreground"> {fact.note}</span> : null}
        {fact.hint ? <span className="sr-only">, {fact.hint}</span> : null}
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

function AccountRow({
  row,
  place,
  selected,
  onSelect,
  words
}: {
  row: UsageRow
  /** Which computers, where two sign-ins of one agent need telling apart. */
  place: string | null
  selected: boolean
  onSelect: () => void
  words: UsageWording
}): React.JSX.Element {
  const { subject, plan, verdict, lines, facts } = row
  const { edge, handlers } = useKeyboardEdge()
  return (
    <button
      type="button"
      aria-pressed={selected}
      onClick={onSelect}
      {...handlers}
      className={cn(
        'grid w-full items-start gap-x-4 gap-y-2 border-t border-border px-4 py-3.5 text-left text-[13px] leading-5 outline-none @lg:grid-cols-[10.5rem_minmax(0,1fr)] @lg:px-5',
        'first:rounded-t-xl first:border-t-transparent last:rounded-b-xl',
        edge && 'ring-2 ring-ring ring-inset',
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
        <span className="min-w-0 break-words">
          <span className="block font-semibold">
            {subjectName(subject, words.t)}
            {plan ? (
              <span className="text-xs font-normal text-muted-foreground"> {plan}</span>
            ) : null}
          </span>
          {place ? <span className="block text-xs text-muted-foreground">{place}</span> : null}
          {verdict ? (
            <span className="block text-xs text-muted-foreground first-letter:uppercase">
              {verdict}
            </span>
          ) : null}
        </span>
      </span>
      <span className="flex min-w-0 flex-col gap-1.5">
        {lines.map((line) => (
          <LimitLine key={line.limit.id} line={line} words={words} />
        ))}
        {facts.map((fact) => (
          <FactLine key={fact.id} fact={fact} />
        ))}
      </span>
    </button>
  )
}

/** Every account with what is used up or will be on top; a click shows it below. */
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
  // Rows keep their places under the pointer: a new reading may not swap what is about to be clicked.
  const [held, setHeld] = useState<readonly string[] | null>(null)
  const remaining =
    normalizeUsagePercentageDisplay(useAppStoreKey('usagePercentageDisplay')) === 'remaining'
  const ordered = orderUsageRows(subjects.map((subject) => usageRow(subject, words)))
  const placeOf = (id: string): number => {
    const at = held?.indexOf(id) ?? -1
    return at === -1 ? ordered.length : at
  }
  const rows = held
    ? ordered.toSorted((a, b) => placeOf(a.subject.id) - placeOf(b.subject.id))
    : ordered
  const counts = Map.groupBy(subjects, (subject) => subjectName(subject, words.t))
  // "62% left" takes more room than "38%"; every row has the same, so the columns line up.
  const columns: React.CSSProperties & { '--percent': string } = {
    '--percent': remaining ? '4.5rem' : '2.5rem'
  }
  return (
    <SettingsGroup bodyClassName="@container px-0">
      <div
        style={columns}
        onPointerEnter={() => setHeld(ordered.map(({ subject }) => subject.id))}
        onPointerLeave={() => setHeld(null)}
      >
        {rows.map((row) => (
          <AccountRow
            key={row.subject.id}
            row={row}
            place={
              (counts.get(subjectName(row.subject, words.t))?.length ?? 0) > 1
                ? row.subject.computerIds.map((id) => computerNames[id] ?? id).join(', ')
                : null
            }
            selected={row.subject.id === selectedId}
            onSelect={() => onSelect(row.subject.id)}
            words={words}
          />
        ))}
      </div>
    </SettingsGroup>
  )
}
