import { useState } from 'react'
import { ChevronDown } from 'lucide-react'
import { bookTotal } from '#shared/usage-book/usage-book'
import type { UsagePagePeriod } from '#shared/usage-book/usage-page'
import { cn } from '@/lib/class-names'
import { SettingsSegmentedControl } from '../settings/form-controls/SettingsSegmentedControl'
import { SettingsGroup } from '../settings/section-layout/SettingsGroup'
import { formatTokens } from '../stats/usage-formatters'
import {
  canBeWeighed,
  groupUsage,
  listCost,
  reportedCost,
  USAGE_GROUPINGS,
  type UsageGroup,
  type UsageGrouping,
  type UsageSubject
} from './usage-page-model'
import { UsageTokenRow } from './UsageTokens'
import {
  dayWords,
  groupName,
  hasAny,
  costOfWords,
  isUnderOneCent,
  moneyWords,
  percentWords,
  periodWords,
  SECOND_OF,
  subjectName,
  type UsageNames,
  type UsageWording
} from './usage-words'

type Measure = 'part' | 'tokens'

const FIRST_ROWS = 8
const MOST_ROWS = 4
// Not a settings row: those are higher, and a list of what used a limit is read in one look.
const LINE_CLASS = 'border-t border-border'
const ROW_CLASS =
  'grid w-full grid-cols-[minmax(0,1fr)_3.5rem_0.75rem] items-center gap-x-3.5 gap-y-1 px-5 py-2 text-left text-[13px] leading-5 @2xl:grid-cols-[minmax(0,1.25fr)_minmax(70px,1fr)_3.5rem_0.75rem]'

function groupingLabel(by: UsageGrouping, { t }: UsageWording): string {
  switch (by) {
    case 'bot':
      return t('usagePage.by.bot', 'Bot')
    case 'project':
      return t('usagePage.by.project', 'Project')
    case 'item':
      return t('usagePage.by.item', 'Item')
    case 'model':
      return t('usagePage.by.model', 'Model')
    case 'computer':
      return t('usagePage.by.computer', 'Computer')
  }
}

function RowBody({
  name,
  second,
  value,
  share,
  rest = false
}: {
  name: string
  second?: string
  value: string
  share: number
  rest?: boolean
}): React.JSX.Element {
  return (
    <>
      <span className="min-w-0">
        <span className="block truncate" title={name}>
          {name}
        </span>
        {second ? (
          <span className="block truncate text-xs text-muted-foreground">{second}</span>
        ) : null}
      </span>
      <span
        aria-hidden
        className="col-span-3 row-start-2 h-1.5 rounded-full bg-foreground/8 @2xl:col-span-1 @2xl:row-start-auto"
      >
        <span
          className={cn(
            'block h-full min-w-px rounded-full',
            rest ? 'bg-muted-foreground/50' : 'bg-primary'
          )}
          style={{ width: `${share * 100}%` }}
        />
      </span>
      <span className="text-right font-semibold whitespace-nowrap tabular-nums">{value}</span>
    </>
  )
}

function Shares({
  title,
  groups,
  by,
  valueOf,
  names,
  words
}: {
  title: string
  groups: readonly UsageGroup[]
  by: UsageGrouping
  valueOf: (group: UsageGroup) => string
  names: UsageNames
  words: UsageWording
}): React.JSX.Element {
  return (
    <div className="min-w-0">
      <h4 className="mb-1 text-xs font-semibold text-muted-foreground">{title}</h4>
      <dl className="grid grid-cols-[minmax(0,1fr)_auto] gap-x-3 gap-y-0.5 text-[13px]">
        {groups.slice(0, MOST_ROWS).map((group) => (
          <div key={group.key ?? ''} className="col-span-2 grid grid-cols-subgrid">
            <dt className="truncate">{groupName(by, group.key, names, words.t)}</dt>
            <dd className="text-right tabular-nums">{valueOf(group)}</dd>
          </div>
        ))}
      </dl>
    </div>
  )
}

function costWords(subject: UsageSubject, words: UsageWording): string {
  const { t, locale } = words
  const reported = reportedCost(subject)
  if (reported?.all) {
    return t('usagePage.list.costReported', 'Cost: {{cost}}, as {{name}} told it.', {
      cost: costOfWords(reported.usd, words),
      name: subjectName(subject, t)
    })
  }
  const cost = listCost(subject.rows)
  // "At least under 1 cent" says nothing.
  if (!cost && reported?.usd && !isUnderOneCent(reported.usd)) {
    return t(
      'usagePage.list.costAtLeast',
      'Cost: at least {{cost}}, as {{name}} told it. Some answers were broken off.',
      { cost: moneyWords(reported.usd, locale), name: subjectName(subject, t) }
    )
  }
  if (!cost) {
    return t('usagePage.list.costUnknown', 'Cost: not available.')
  }
  const day = dayWords(Date.parse(`${cost.of}T12:00`), locale, {
    day: 'numeric',
    month: 'short',
    year: 'numeric'
  })
  return isUnderOneCent(cost.usd)
    ? t('usagePage.list.costUnderOneCent', 'Cost: under 1 cent at its list prices of {{day}}.', {
        day
      })
    : t('usagePage.list.costKnown', 'Cost: about {{cost}} at its list prices of {{day}}.', {
        cost: moneyWords(cost.usd, locale),
        day
      })
}

/** What used the chosen agent, by bot, project, item, model or computer. */
export function UsageBreakdown({
  subject,
  period,
  names,
  everyComputer,
  waiting,
  words
}: {
  subject: UsageSubject
  period: UsagePagePeriod
  names: UsageNames
  /** False while one of several computers is picked: what the others used is not in the list. */
  everyComputer: boolean
  /** A computer has not answered yet. */
  waiting: boolean
  words: UsageWording
}): React.JSX.Element {
  const { t, locale } = words
  const [picked, setPicked] = useState<UsageGrouping | null>(null)
  const [wanted, setWanted] = useState<Measure>('part')
  const [open, setOpen] = useState<string | null>(null)
  const [everyRow, setEveryRow] = useState(false)
  const { rows } = subject
  const by = picked ?? (hasAny(rows, 'bot') ? 'bot' : 'project')
  const ofLimit = period === 'now' && subject.weightPerPercent !== null
  const measure: Measure = canBeWeighed(subject) ? wanted : 'tokens'
  const groups = groupUsage(subject, rows, by, ofLimit)
  const name = subjectName(subject, t)
  const about = periodWords(subject, period, words)
  const inTokens = (group: UsageGroup): string => formatTokens(bookTotal(group.tokens), locale)
  const valueOf = (group: UsageGroup): string =>
    measure === 'tokens' || group.percent === null
      ? inTokens(group)
      : percentWords(group.percent, locale)
  const sizeOf = (group: UsageGroup): number =>
    measure === 'tokens' ? bookTotal(group.tokens) : (group.percent ?? 0)
  const shownGroups =
    measure === 'tokens' ? groups.toSorted((a, b) => sizeOf(b) - sizeOf(a)) : groups
  const known = groups.reduce((sum, group) => sum + (group.percent ?? 0), 0)
  const unseen =
    measure === 'part' && ofLimit && everyComputer
      ? (subject.limit?.window.usedPercent ?? 0) - known
      : 0
  const most = Math.max(...shownGroups.map(sizeOf), unseen, Number.MIN_VALUE)
  const options = USAGE_GROUPINGS.filter(
    (each) => each !== 'computer' || Object.keys(names.computers).length > 1
  )
  const empty = !hasAny(rows, by)
  return (
    <SettingsGroup
      title={t('usagePage.list.title', 'What used {{name}}', { name })}
      wrapAction
      action={
        rows.length === 0 ? null : (
          <div className="flex flex-wrap gap-2">
            <SettingsSegmentedControl
              size="sm"
              value={by}
              onChange={(next) => {
                setPicked(next)
                setOpen(null)
                setEveryRow(false)
              }}
              ariaLabel={t('usagePage.list.groupBy', 'Group by')}
              options={options.map((value) => ({ value, label: groupingLabel(value, words) }))}
            />
            {canBeWeighed(subject) ? (
              <SettingsSegmentedControl
                size="sm"
                value={measure}
                onChange={setWanted}
                ariaLabel={t('usagePage.list.show', 'Show')}
                options={[
                  {
                    value: 'part',
                    label: ofLimit
                      ? t('usagePage.list.partOfLimit', 'Part of the limit')
                      : t('usagePage.list.partOfAll', 'Part of all')
                  },
                  { value: 'tokens', label: t('usagePage.list.tokens', 'Tokens') }
                ]}
              />
            ) : null}
          </div>
        )
      }
      bodyClassName="@container px-0"
    >
      {empty ? (
        <p className="px-5 py-5 text-[13px] text-muted-foreground">
          {subject.agent === null
            ? t(
                'usagePage.list.onlyLimit',
                '{{name}} tells only how far its limit is. What used it is not known.',
                { name }
              )
            : rows.length === 0 && waiting
              ? t('usagePage.waiting', 'Looking at what your agents used…')
              : rows.length === 0
                ? t('usagePage.list.nothing', 'Bloom found no work of {{name}} in this time.', {
                    name
                  })
                : by === 'bot'
                  ? t('usagePage.list.noBots', 'No bot used {{name}} in this time.', { name })
                  : t('usagePage.list.noItems', 'No work on an item used {{name}} in this time.', {
                      name
                    })}
        </p>
      ) : (
        <>
          {shownGroups.slice(0, everyRow ? undefined : FIRST_ROWS).map((group) => {
            const id = group.key ?? ''
            const isOpen = open === id
            const second = groupUsage(subject, group.rows, SECOND_OF[by], ofLimit)
            const models = groupUsage(subject, group.rows, 'model', ofLimit)
            const label = groupName(by, group.key, names, t)
            return (
              <div key={id} className={LINE_CLASS}>
                <button
                  type="button"
                  aria-expanded={isOpen}
                  onClick={() => setOpen(isOpen ? null : id)}
                  className={cn(
                    ROW_CLASS,
                    'outline-none hover:bg-accent/50 focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring'
                  )}
                >
                  <RowBody
                    name={label}
                    second={second
                      .filter(({ key }) => key !== null)
                      .slice(0, 2)
                      .map(({ key }) => groupName(SECOND_OF[by], key, names, t))
                      .join(', ')}
                    value={valueOf(group)}
                    share={sizeOf(group) / most}
                    rest={group.key === null}
                  />
                  <ChevronDown
                    aria-hidden
                    className={cn('size-3 text-muted-foreground', !isOpen && '-rotate-90')}
                  />
                </button>
                {isOpen ? (
                  <div className="space-y-4 px-5 pt-1 pb-4">
                    <div className="grid gap-x-8 gap-y-3 @2xl:grid-cols-2">
                      <Shares
                        title={
                          SECOND_OF[by] === 'bot'
                            ? t('usagePage.list.bots', 'Bots')
                            : t('usagePage.list.projects', 'Projects')
                        }
                        groups={second}
                        by={SECOND_OF[by]}
                        valueOf={valueOf}
                        names={names}
                        words={words}
                      />
                      {by === 'model' ? null : (
                        <Shares
                          title={t('usagePage.list.models', 'Models')}
                          groups={models}
                          by="model"
                          valueOf={valueOf}
                          names={names}
                          words={words}
                        />
                      )}
                    </div>
                    <UsageTokenRow subject={subject} tokens={group.tokens} words={words} />
                  </div>
                ) : null}
              </div>
            )
          })}
          {shownGroups.length > FIRST_ROWS ? (
            <button
              type="button"
              onClick={() => setEveryRow(!everyRow)}
              className="w-full border-t border-border px-5 py-2 text-left text-[13px] text-muted-foreground outline-none hover:bg-accent/50 focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
            >
              {everyRow
                ? t('usagePage.list.fewer', 'Show fewer')
                : t('usagePage.list.all', 'Show all {{number}}', { number: shownGroups.length })}
            </button>
          ) : null}
          {unseen >= 1 ? (
            <div className={cn(LINE_CLASS, ROW_CLASS)}>
              <RowBody
                name={t('usagePage.list.unseen', 'Outside Bloom, or not known')}
                value={percentWords(unseen, locale)}
                share={unseen / most}
                rest
              />
            </div>
          ) : null}
          <p className="border-t border-border px-5 py-3 text-xs text-muted-foreground">
            {measure === 'tokens'
              ? canBeWeighed(subject)
                ? t('usagePage.list.tokensNote', 'Tokens of {{name}}, {{period}}.', {
                    name,
                    period: about
                  })
                : t(
                    'usagePage.list.onlyTokensNote',
                    'Tokens of {{name}}, {{period}}. Which part of its limit that is, {{name}} does not tell.',
                    { name, period: about }
                  )
              : ofLimit
                ? t(
                    'usagePage.list.partNote',
                    'Part of the limit, {{period}}. An estimate: {{name}} tells only the whole, and Bloom divides it by what each chat used, where a large model and new text weigh more.',
                    { name, period: about }
                  )
                : t(
                    'usagePage.list.allNote',
                    'Part of all work of {{name}} that Bloom knows, {{period}}. A large model and new text weigh more.',
                    { name, period: about }
                  )}
            {subject.agent === 'opencode' ? ` ${costWords(subject, words)}` : null}
          </p>
        </>
      )}
    </SettingsGroup>
  )
}
