// What one account says in the list, and the order of the list. The layout is UsageLimitsCard's.
import { formatCurrencyAmount } from '#shared/agent-usage/display/currency-format'
import { planCreditAmounts } from '#shared/agent-usage/display/plan-credit-format'
import { formatPrepaidBalanceEntry } from '#shared/agent-usage/display/prepaid-balance-format'
import { hasUsageData } from '#shared/agent-usage/display/usage-provider-windows'
import type { ProviderRateLimits } from '#shared/agent-usage/rate-limits/rate-limit-types'
import { formatContextTokenCount } from '#shared/native-chat/native-chat-context-usage-summary'
import type { ProviderLimit } from '#shared/inference-providers/provider-accounts'
import { formatPlanLabel } from '@/lib/provider-accounts/usage-roster-formatting'
import { formatUiRelativeTime } from '@/i18n/relative-time-format'
import { dayOf } from '@/components/bots/work/finished-worker-time'
import { limitWords } from '../settings/inference-providers/provider-account-words'
import type { UsageLimit } from '../status-bar/usage/limits/usage-limits'
import { getUsageRosterRowState, usageRowWords } from '../status-bar/usage/usage-roster-row-state'
import { formatResetsInCaption } from '../status-bar/usage/usage-reset-caption'
import { decidingLimit, endsAt, limitState, pageLimits, type LimitState } from './usage-page-limits'
import type { UsageSubject } from './usage-page-model'
import { dayWords, subjectName, usedWords, type UsageWording } from './usage-words'

export type UsageRowLine = {
  limit: UsageLimit
  label: string
  state: LimitState
  /** What is left of this limit, where it is told in money too. */
  money: string | null
  /** More about that money, for the pointer. */
  moneyHint: string | null
}

/** A line without a bar: money without a whole, tokens, or why there is no reading. */
export type UsageRowFact = {
  id: string
  label: string | null
  value: string
  note: string | null
  hint: string | null
  kind: 'money' | 'tokens' | 'words'
  /** No money left to go on with. */
  empty: boolean
}

const RANKS = ['used', 'ending', 'open', 'money', 'tokens', 'unread'] as const
type UsageRank = (typeof RANKS)[number]

export type UsageRow = {
  subject: UsageSubject
  rank: UsageRank
  /** When the first of its limits in trouble runs out. */
  endsAt: number
  plan: string | null
  lines: readonly UsageRowLine[]
  facts: readonly UsageRowFact[]
  /** How an account without trouble is doing, in the words of the pop-up. */
  verdict: string | null
}

const fact = (
  more: Pick<UsageRowFact, 'id' | 'value' | 'kind'> & Partial<UsageRowFact>
): UsageRowFact => ({ label: null, note: null, hint: null, empty: false, ...more })

/** RouterPlus's balance: what pays once its Pass is used up. */
function routerPlusCredit(
  subject: UsageSubject,
  reading: ProviderRateLimits,
  words: UsageWording
): UsageRowFact[] {
  const { t, locale } = words
  const accounts = reading.routerPlus?.accounts ?? []
  const balance = accounts[0]?.balanceUsd ?? null
  if (balance === null) {
    return []
  }
  const notes = [
    (reading.buckets ?? []).some((bucket) => bucket.id === 'pass')
      ? t('usagePage.row.afterPass', 'for after the Pass')
      : null,
    accounts.length > 1
      ? t('auto.components.status.bar.routerPlus.moreKeys', '{{count}} more keys', {
          count: accounts.length - 1,
          defaultValue_one: '{{count}} more key'
        })
      : null
  ].filter(Boolean)
  const usage = reading.routerPlus?.usage
  const tokens =
    usage?.state === 'ok' && usage.models.length > 0
      ? t(
          'auto.components.status.bar.routerPlus.rowTokens',
          '{{number}} tokens here in {{days}} days',
          {
            number: formatContextTokenCount(
              usage.models.reduce((sum, { totalTokens }) => sum + totalTokens, 0)
            ),
            days: usage.days
          }
        )
      : null
  return [
    fact({
      id: 'credit',
      kind: 'money',
      label: t('usagePage.row.credit', 'Credit'),
      value: formatCurrencyAmount(balance, 'USD', locale),
      note: notes.join(' · ') || null,
      // The reading counts only OpenCode's own setup; an account of Bloom joined to it is in the rows.
      hint:
        subject.accounts.length > 0
          ? `${t('usagePage.row.used', 'Used')} ${usedWords(subject, words)}`
          : tokens
    })
  ]
}

function prepaidFacts(reading: ProviderRateLimits, { t, locale }: UsageWording): UsageRowFact[] {
  const balance = reading.prepaidBalance
  if (!balance) {
    return []
  }
  const label = t('auto.components.status.bar.prepaidBalance.balanceTitle', 'Balance')
  const short = balance.available
    ? null
    : t('auto.components.status.bar.prepaidBalance.insufficientShort', 'Insufficient balance')
  if (balance.entries.length === 0) {
    return [
      fact({
        id: 'balance',
        kind: 'words',
        label,
        empty: !balance.available,
        value:
          short ??
          t('auto.components.status.bar.prepaidBalance.noBalanceEntries', 'No balance reported')
      })
    ]
  }
  return balance.entries.map((entry) =>
    fact({
      id: `balance:${entry.currencyCode}`,
      kind: 'money',
      label,
      value: formatPrepaidBalanceEntry(entry, locale),
      note: short,
      empty: !balance.available,
      hint:
        entry.granted > 0 && entry.toppedUp > 0
          ? t(
              'auto.components.status.bar.prepaidBalance.splitShort',
              '({{toppedUp}} topped up · {{granted}} granted)',
              {
                toppedUp: formatCurrencyAmount(entry.toppedUp, entry.currencyCode, locale),
                granted: formatCurrencyAmount(entry.granted, entry.currencyCode, locale)
              }
            )
          : null
    })
  )
}

/** The dollars of a pass: on the line of its month, and on one of their own without that line. */
function planMoney(
  reading: ProviderRateLimits,
  words: UsageWording
): { left: string | null; hint: string | null; alone: string } | null {
  const { t, locale, now } = words
  const credit = reading.planCredit
  if (!credit) {
    return null
  }
  const amounts = planCreditAmounts(credit, locale)
  const left =
    amounts.left === null
      ? null
      : t('auto.components.status.bar.planCredit.left', '{{amount}} left', { amount: amounts.left })
  return {
    left,
    hint:
      amounts.used !== null && amounts.total !== null
        ? t('auto.components.status.bar.planCredit.usedOfTotal', '{{used}} of {{total}} used', {
            used: amounts.used,
            total: amounts.total
          })
        : formatResetsInCaption(credit.resetsAt, now, locale, t),
    alone:
      left ??
      (credit.resetsAt !== null && credit.resetsAt <= now
        ? t(
            'auto.components.status.bar.planCredit.afterReset',
            'Reset. Waiting for the new balance'
          )
        : t(
            'auto.components.status.bar.planCredit.unreadable',
            'The balance cannot be read right now'
          ))
  }
}

/** What an account Bloom keeps has left, as the newest of its computers heard it. */
function accountFacts(
  subject: UsageSubject,
  words: UsageWording
): { money: UsageRowFact[]; hint: string | null } {
  const { t, locale, now } = words
  const ids = new Set(subject.accounts.map(({ accountId }) => accountId))
  const read = subject.accounts.reduce<{ at: number; limits: ProviderLimit[] } | null>(
    (best, { limits }) => (limits && (!best || limits.at > best.at) ? limits : best),
    null
  )
  if (ids.size !== 1 || !read || read.limits.length === 0) {
    return { money: [], hint: null }
  }
  const source = t('usagePage.row.readFrom', 'Read from {{name}} {{time}}', {
    name: subjectName(subject, t),
    time: formatUiRelativeTime(Math.min(read.at - now, 0), locale, now)
  })
  const rest = read.limits.filter(({ unit }) => unit !== 'usd')
  const hint = [...rest.map((limit) => limitWords(limit, { t, locale, now })), source].join(' · ')
  const money = read.limits
    .filter(({ unit }) => unit === 'usd')
    .map(({ left, of, resetsAt }, index) => {
      const amount = (usd: number): string => formatCurrencyAmount(usd, 'USD', locale)
      return fact({
        id: `left:${index}`,
        kind: 'money',
        label: t('usagePage.row.left', 'Left'),
        value:
          of === null
            ? amount(left)
            : t('usagePage.row.leftOf', '{{left}} of {{of}}', {
                left: amount(left),
                of: amount(of)
              }),
        note:
          resetsAt === null
            ? null
            : t('usagePage.row.until', 'until {{date}}', { date: dayWords(resetsAt, locale) }),
        empty: left <= 0,
        hint
      })
    })
  return { money, hint }
}

export function usageRow(subject: UsageSubject, words: UsageWording): UsageRow {
  const { t } = words
  const { reading } = subject
  const plan = reading ? formatPlanLabel(reading.planType, reading.provider) : null
  const limits = reading ? pageLimits(reading, words) : []
  const pass = reading ? planMoney(reading, words) : null
  const lines = limits.map((limit): UsageRowLine => {
    const isPass = reading?.buckets?.some(
      (bucket) => bucket === limit.window && bucket.id === 'pass'
    )
    const ofPlan = pass && limit.window === reading?.monthly ? pass : null
    return {
      limit,
      // The plan's name stands beside the provider's already.
      label: isPass ? t('usagePage.row.pass', 'Pass') : limit.label,
      state: limitState(limit),
      money: ofPlan?.left ?? limit.left,
      moneyHint: ofPlan?.hint ?? null
    }
  })
  const facts: UsageRowFact[] = []
  const tokens = (hint: string | null): UsageRowFact =>
    fact({
      id: 'tokens',
      kind: 'tokens',
      label: t('usagePage.row.used', 'Used'),
      value: usedWords(subject, words),
      hint
    })
  if (reading) {
    facts.push(
      ...(reading.routerPlus
        ? routerPlusCredit(subject, reading, words)
        : prepaidFacts(reading, words))
    )
    if (pass && !lines.some(({ limit }) => limit.window === reading.monthly)) {
      facts.push(
        fact({
          id: 'plan',
          kind: pass.left ? 'money' : 'words',
          label: t('usagePage.row.credit', 'Credit'),
          value: pass.alone,
          hint: pass.hint,
          empty: reading.planCredit?.remaining === 0
        })
      )
    }
    if (!hasUsageData(reading)) {
      const said = usageRowWords(reading, getUsageRosterRowState(reading, false, t), t)
      if (said) {
        facts.push(fact({ id: 'status', kind: 'words', value: said }))
      }
      facts.push(...accountFacts(subject, words).money)
    }
    if (lines.length === 0 && facts.length === 0 && subject.rows.length > 0) {
      facts.push(tokens(null))
    }
  } else {
    const { money, hint } = accountFacts(subject, words)
    facts.push(...money, tokens(money.length > 0 ? null : hint))
  }

  const deciding = reading ? decidingLimit(reading, words) : null
  const trouble = lines.filter(({ state }) => state !== 'ok')
  const rank: UsageRank =
    deciding?.forecast?.kind === 'used' || (lines.length === 0 && facts.some(({ empty }) => empty))
      ? 'used'
      : trouble.length > 0
        ? 'ending'
        : lines.length > 0
          ? 'open'
          : facts.some(({ kind }) => kind === 'money')
            ? 'money'
            : facts.some(({ kind }) => kind === 'tokens')
              ? 'tokens'
              : 'unread'
  return {
    subject,
    rank,
    endsAt: Math.min(...trouble.map(({ limit }) => endsAt(limit)), Number.MAX_SAFE_INTEGER),
    plan,
    lines,
    facts,
    verdict: rank === 'open' ? (deciding?.forecast?.words ?? null) : null
  }
}

/** What is used up first, then what runs out, soonest first; else the order they came in. */
export function orderUsageRows(rows: readonly UsageRow[]): UsageRow[] {
  // By the day, so a forecast that moves by some minutes moves no row.
  const day = (row: UsageRow): number => (row.rank === 'ending' ? dayOf(row.endsAt) : 0)
  return rows.toSorted((a, b) => RANKS.indexOf(a.rank) - RANKS.indexOf(b.rank) || day(a) - day(b))
}
