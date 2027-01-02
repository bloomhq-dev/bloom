import { getProviderDisplayName } from '#shared/agent-usage/display/usage-provider-windows'
import type { HourCycle } from '#shared/i18n/system-hour-cycle'
import { splitOpenCodeModel } from '#shared/agent-usage/rate-limits/routerplus-model-usage'
import { unlistedModelLabel } from '#shared/agent-session/options/model-catalog/model-id-label'
import {
  bookTotal,
  SEVERAL_ITEMS,
  type UsageBookTokenKind,
  type UsageBookTokens
} from '#shared/usage-book/usage-book'
import { limitStart, type UsagePagePeriod } from '#shared/usage-book/usage-page'
import type { Translate } from '@/i18n/use-translate'
import { getUsageRowProviderName } from '../status-bar/usage/usage-chip-title'
import { newestLimitWords } from '../settings/inference-providers/provider-account-words'
import { formatTokens } from '../stats/usage-formatters'
import {
  listCost,
  notTold,
  reportedCost,
  sumTokens,
  type UsageGrouping,
  type UsageRowAt,
  type UsageSubject
} from './usage-page-model'

export type UsageWording = {
  t: Translate
  locale: string
  hourCycle: HourCycle | undefined
  now: number
}

export const subjectName = (subject: UsageSubject, t: Translate): string =>
  subject.reading
    ? getUsageRowProviderName(subject.reading)
    : subject.provider === 'opencode'
      ? (subject.inference?.name ?? t('inferenceProviders.notKnown', 'Provider not known'))
      : getProviderDisplayName(subject.provider)

export const moneyWords = (usd: number, locale: string): string =>
  new Intl.NumberFormat(locale, { style: 'currency', currency: 'USD' }).format(usd)

/** What it used in the chosen period, for one whose limit nobody tells. */
export function usedWords(subject: UsageSubject, { t, locale }: UsageWording): string {
  const { rows } = subject
  const tokens = formatTokens(bookTotal(sumTokens(rows)), locale)
  const reported = reportedCost(subject)
  if (reported?.all) {
    return t('usagePage.limits.usedAndReported', '{{tokens}} tokens, {{cost}}', {
      tokens,
      cost: moneyWords(reported.usd, locale)
    })
  }
  const cost = listCost(rows) ?? (reported?.usd ? reported : null)
  return cost
    ? t('usagePage.limits.usedAndCost', '{{tokens}} tokens, about {{cost}}', {
        tokens,
        cost: moneyWords(cost.usd, locale)
      })
    : t('usagePage.limits.used', '{{tokens}} tokens', { tokens })
}

/** What its provider last said is left; the newest of its computers speaks. */
export function accountLimits(subject: UsageSubject, wording: UsageWording): string | null {
  const ids = new Set(subject.accounts.map(({ accountId }) => accountId))
  return ids.size === 1
    ? newestLimitWords(
        subject.accounts.map(({ limits }) => limits),
        subjectName(subject, wording.t),
        wording
      )
    : null
}

const isMonthly = (subject: UsageSubject): boolean =>
  (subject.limit?.window.windowMinutes ?? 0) > 8 * 24 * 60
const isShort = (subject: UsageSubject): boolean =>
  (subject.limit?.window.windowMinutes ?? Infinity) < 24 * 60

/** What the numbers are about, as in "Claude, this week". */
export function periodWords(
  subject: UsageSubject,
  period: UsagePagePeriod,
  { t, now }: UsageWording
): string {
  if (period === 'month') {
    return t('usagePage.period.lastFourWeeks', 'the last 4 weeks')
  }
  if (period === 'quarter') {
    return t('usagePage.period.lastThreeMonths', 'the last 3 months')
  }
  if (!subject.limit || limitStart(subject.limit.window, now) === null) {
    return t('usagePage.period.lastSevenDays', 'the last 7 days')
  }
  return isShort(subject)
    ? t('usagePage.period.now', 'now')
    : isMonthly(subject)
      ? t('usagePage.period.thisMonth', 'this month')
      : t('usagePage.period.thisWeek', 'this week')
}

export function percentWords(percent: number, locale: string): string {
  if (percent > 0 && percent < 0.95) {
    return `${new Intl.NumberFormat(locale, { maximumSignificantDigits: 1 }).format(Math.max(percent, 0.1))}%`
  }
  return `${Math.round(percent).toLocaleString(locale)}%`
}

export const dayWords = (
  at: number,
  locale: string,
  options: Intl.DateTimeFormatOptions = { day: 'numeric', month: 'short' }
): string => new Intl.DateTimeFormat(locale, options).format(at)

export const TOKEN_COLUMNS = ['input', 'output', 'cacheRead', 'cacheWrite', 'reasoning'] as const

export function tokenLabel(kind: UsageBookTokenKind, t: Translate): string {
  switch (kind) {
    case 'input':
      return t('usagePage.tokens.input', 'Input')
    case 'output':
      return t('usagePage.tokens.output', 'Output')
    case 'cacheRead':
      return t('usagePage.tokens.cacheRead', 'Cache read')
    case 'cacheWrite':
      return t('usagePage.tokens.cacheWrite', 'Cache written')
    case 'reasoning':
      return t('usagePage.tokens.reasoning', 'Reasoning')
  }
}

export function tokenHint(kind: UsageBookTokenKind, t: Translate): string {
  switch (kind) {
    case 'input':
      return t('usagePage.tokens.inputHint', 'New text the agent read.')
    case 'output':
      return t('usagePage.tokens.outputHint', 'What the agent wrote, with its reasoning.')
    case 'cacheRead':
      return t(
        'usagePage.tokens.cacheReadHint',
        'Text of the chat the agent had read before and was kept ready. It is read again at every step, and weighs about a tenth of new text.'
      )
    case 'cacheWrite':
      return t(
        'usagePage.tokens.cacheWriteHint',
        'New text that was kept ready, so the next step does not read it in full again.'
      )
    case 'reasoning':
      return t('usagePage.tokens.reasoningHint', 'The part of the output that was thinking.')
  }
}

/** Null where the agent does not tell it. */
export function tokenValue(
  subject: UsageSubject,
  tokens: UsageBookTokens,
  kind: UsageBookTokenKind | 'total',
  locale: string
): string | null {
  if (kind === 'total') {
    return formatTokens(bookTotal(tokens), locale)
  }
  return !subject.agent || notTold(subject.agent, tokens).includes(kind)
    ? null
    : formatTokens(tokens[kind], locale)
}

export type UsageNames = {
  bots: Readonly<Record<string, string>>
  items: Readonly<Record<string, string>>
  computers: Readonly<Record<string, string>>
}

export function groupName(
  by: UsageGrouping,
  key: string | null,
  names: UsageNames,
  t: Translate
): string {
  if (key === null) {
    switch (by) {
      case 'bot':
        return t('usagePage.group.noBot', 'Chats without a bot')
      case 'item':
        return t('usagePage.group.noItem', 'On no item')
      case 'project':
        return t('usagePage.group.noProject', 'In no project')
      case 'model':
      case 'computer':
        return t('usagePage.group.notKnown', 'Not known')
    }
  }
  switch (by) {
    case 'bot':
      return names.bots[key] ?? t('usagePage.group.goneBot', 'A bot that is gone')
    case 'item':
      return key === SEVERAL_ITEMS
        ? t('usagePage.group.severalItems', 'Several items at once')
        : (names.items[key] ?? t('usagePage.group.goneItem', 'An item that is gone'))
    case 'model':
      return modelName(key)
    case 'computer':
      return names.computers[key] ?? key
    case 'project':
      return key
  }
}

function modelName(id: string): string {
  // Logs add the day a model came out (claude-haiku-4-5-20251001); nobody chooses by it.
  const routed = (splitOpenCodeModel(id)?.model ?? id).replace(/-20\d{6}$/, '')
  return unlistedModelLabel(/^claude/i.test(routed) ? 'claude' : 'codex', routed)
}

/** What to say under a row: the other side of it, so a bot has its projects and a project its bots. */
export const SECOND_OF: Record<UsageGrouping, UsageGrouping> = {
  bot: 'project',
  project: 'bot',
  item: 'bot',
  model: 'project',
  computer: 'project'
}

export const hasAny = (rows: readonly UsageRowAt[], by: UsageGrouping): boolean =>
  by === 'bot'
    ? rows.some((row) => row.botId !== null)
    : by === 'item'
      ? rows.some((row) => row.itemUid !== null)
      : rows.length > 0
