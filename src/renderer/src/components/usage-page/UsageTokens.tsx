import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import type { Translate } from '@/i18n/use-translate'
import type { UsageBookTokens } from '#shared/usage-book/usage-book'
import { sumTokens, type UsageSubject } from './usage-page-model'
import {
  subjectName,
  TOKEN_COLUMNS,
  tokenHint,
  tokenLabel,
  tokenValue,
  type UsageWording
} from './usage-words'

const COLUMNS = ['total', ...TOKEN_COLUMNS] as const
type Column = (typeof COLUMNS)[number]

const label = (column: Column, t: Translate): string =>
  column === 'total' ? t('usagePage.tokens.total', 'Total') : tokenLabel(column, t)

const hint = (column: Column, t: Translate): string =>
  column === 'total'
    ? t('usagePage.tokens.totalHint', 'Input, output, cache read and cache written together.')
    : tokenHint(column, t)

/** The name of a kind of token, with what it means under the pointer and on focus. */
function TokenName({ column, t }: { column: Column; t: Translate }): React.JSX.Element {
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <button
          type="button"
          className="cursor-help rounded-sm text-xs font-normal whitespace-nowrap text-muted-foreground underline decoration-dotted decoration-muted-foreground/50 underline-offset-3 outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          {label(column, t)}
        </button>
      </TooltipTrigger>
      <TooltipContent side="top" className="max-w-64">
        {hint(column, t)}
      </TooltipContent>
    </Tooltip>
  )
}

const NotKnown = ({ t }: { t: Translate }): React.JSX.Element => (
  <span className="font-normal text-muted-foreground">{t('usagePage.notKnown', 'not known')}</span>
)

/** All tokens of one agent, or of one row of the list. */
export function UsageTokenRow({
  subject,
  tokens,
  words
}: {
  subject: UsageSubject
  tokens: UsageBookTokens
  words: UsageWording
}): React.JSX.Element {
  const { t, locale } = words
  return (
    <dl className="grid grid-cols-3 gap-x-4 gap-y-2 @xl:grid-cols-6">
      {COLUMNS.map((column) => (
        <div key={column} className="min-w-0">
          <dt className="leading-4">
            <TokenName column={column} t={t} />
          </dt>
          <dd className="text-[13px] leading-5 font-semibold tabular-nums">
            {tokenValue(subject, tokens, column, locale) ?? <NotKnown t={t} />}
          </dd>
        </div>
      ))}
    </dl>
  )
}

type UsageTableRow = {
  key: string | number
  name: string
  subject: UsageSubject
  tokens: UsageBookTokens
  part?: string | null
}

/** Every column for each row; scrolls on its own where it has no room. Twelve weeks fit, and of more days half a
 *  row shows at the edge: a Mac hides its scroll bar. */
export function UsageTokenTable({
  head,
  partHead,
  rows,
  words
}: {
  head: string
  partHead?: string
  rows: readonly UsageTableRow[]
  words: UsageWording
}): React.JSX.Element {
  const { t, locale } = words
  const cell = 'py-1.5 pl-4 text-right whitespace-nowrap tabular-nums'
  return (
    <div
      className="max-h-[27.5rem] overflow-auto scrollbar-sleek"
      tabIndex={0}
      role="group"
      aria-label={head}
    >
      <table className="w-full border-collapse text-[13px]">
        <thead className="sticky top-0 bg-card">
          <tr>
            <th className="py-1.5 text-left text-xs font-normal text-muted-foreground">{head}</th>
            {partHead ? (
              <th className={`${cell} text-xs font-normal text-muted-foreground`}>{partHead}</th>
            ) : null}
            {COLUMNS.map((column) => (
              <th key={column} className={cell}>
                <TokenName column={column} t={t} />
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.key} className="border-t border-border">
              <th className="py-1.5 text-left font-normal whitespace-nowrap">{row.name}</th>
              {partHead ? <td className={cell}>{row.part ?? <NotKnown t={t} />}</td> : null}
              {COLUMNS.map((column) => (
                <td key={column} className={column === 'total' ? `${cell} font-semibold` : cell}>
                  {tokenValue(row.subject, row.tokens, column, locale) ?? <NotKnown t={t} />}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

/** One row for each agent. There is no sum: a token of one agent is not a token of another. */
export function UsageAgentsTable({
  subjects,
  words
}: {
  subjects: readonly UsageSubject[]
  words: UsageWording
}): React.JSX.Element {
  const { t } = words
  return (
    <UsageTokenTable
      head={t('usagePage.tokens.agent', 'Agent')}
      rows={subjects
        .filter((subject) => subject.agent !== null)
        .map((subject) => ({
          key: subject.id,
          name: subjectName(subject, words.t),
          subject,
          tokens: sumTokens(subject.rows)
        }))}
      words={words}
    />
  )
}
