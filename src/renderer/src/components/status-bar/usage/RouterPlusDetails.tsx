import type {
  ProviderRateLimits,
  RouterPlusAccount,
  RouterPlusModelUsage,
  RouterPlusReading
} from '#shared/agent-usage/rate-limits/rate-limit-types'
import { formatCurrencyAmount } from '#shared/agent-usage/display/currency-format'
import { getBlockedUsageWindows } from '#shared/agent-usage/rate-limits/rate-limit-spent-windows'
import { normalizeUsagePercentageDisplay } from '#shared/agent-usage/display/usage-percentage-display'
import { usageAfterReset } from '#shared/agent-usage/display/usage-after-reset'
import { getProviderUsageStatusLabel } from '#shared/agent-usage/status-copy/usage-error-copy'
import { formatContextTokenCount } from '#shared/native-chat/native-chat-context-usage-summary'
import { useIntlLocale, useTranslate } from '@/i18n/use-translate'
import { useSystemHourCycle } from '@/i18n/use-system-hour-cycle'
import { useAppStoreKey } from '@/store/use-app-store-keys'
import { formatUsageTime } from './limits/usage-limits'
import { getWindowSections } from './provider-usage-labels'
import { UsageLimitLines } from './UsageLimitLines'

function useMoney(): (amount: number | null) => string | null {
  const locale = useIntlLocale()
  return (amount) => (amount === null ? null : formatCurrencyAmount(amount, 'USD', locale))
}

type FactRow = { label: string; value: string | null }

/** Known numbers as rows; what nobody gives in one line, so it is said without filling the panel. */
function Facts({ facts }: { facts: readonly FactRow[] }): React.JSX.Element {
  const t = useTranslate()
  const missing = facts.filter(({ value }) => value === null)
  return (
    <>
      {facts.map(({ label, value }) =>
        value === null ? null : (
          <div key={label} className="flex min-h-5 items-baseline justify-between gap-3">
            <span className="min-w-0 text-muted-foreground">{label}</span>
            <span className="text-right font-medium tabular-nums">{value}</span>
          </div>
        )
      )}
      {missing.length > 0 ? (
        <div className="text-muted-foreground">
          {t('auto.components.status.bar.routerPlus.notAvailable', 'Not available: {{names}}', {
            names: missing.map(({ label }) => label.toLowerCase()).join(', ')
          })}
        </div>
      ) : null}
    </>
  )
}

function Group({
  title,
  source,
  children
}: {
  title: string
  source: string
  children: React.ReactNode
}): React.JSX.Element {
  return (
    <section className="space-y-0.5">
      <div className="font-medium">{title}</div>
      {children}
      <div className="pt-0.5 text-[11px] text-muted-foreground">{source}</div>
    </section>
  )
}

function useRateLimitText(): (limit: RouterPlusAccount['rateLimit']) => string | null {
  const t = useTranslate()
  return (limit) => {
    const parts = limit && [
      limit.requestsPerMinute === null
        ? null
        : t('auto.components.status.bar.routerPlus.requestsPerMinute', '{{number}} requests', {
            number: formatContextTokenCount(limit.requestsPerMinute)
          }),
      limit.tokensPerMinute === null
        ? null
        : t('auto.components.status.bar.routerPlus.tokensPerMinute', '{{number}} tokens', {
            number: formatContextTokenCount(limit.tokensPerMinute)
          }),
      limit.concurrentRequests === null
        ? null
        : t('auto.components.status.bar.routerPlus.atOnce', '{{number}} at once', {
            number: limit.concurrentRequests
          })
    ]
    return parts?.filter(Boolean).join(' · ') || null
  }
}

function hasNumbers(account: RouterPlusAccount): boolean {
  return account.failureKind === null || account.limits.length > 0 || account.balanceUsd !== null
}

function AccountGroup({
  p,
  account,
  isFirst,
  isOnly,
  now
}: {
  p: ProviderRateLimits
  account: RouterPlusAccount
  isFirst: boolean
  isOnly: boolean
  now: number
}): React.JSX.Element {
  const t = useTranslate()
  const locale = useIntlLocale()
  const hourCycle = useSystemHourCycle()
  const money = useMoney()
  const rateLimitText = useRateLimitText()
  const display = normalizeUsagePercentageDisplay(useAppStoreKey('usagePercentageDisplay'))
  const own = usageAfterReset(
    { ...p, buckets: account.limits, prepaidBalance: null, routerPlus: null },
    now
  )
  // A single key's failure is told once, by the panel itself.
  const failed =
    account.failureKind && !isOnly
      ? getProviderUsageStatusLabel(
          {
            provider: p.provider,
            error: p.error ?? '',
            usageMetadata: { failureKind: account.failureKind }
          },
          t
        )
      : null
  const isEmpty = !hasNumbers(account)
  return (
    <Group
      title={[account.providerId, account.maskedName].filter(Boolean).join(' · ')}
      source={
        failed && isEmpty
          ? failed
          : [
              failed,
              t(
                'auto.components.status.bar.routerPlus.sourceAccount',
                'From RouterPlus at {{time}}, counted on every computer with this account',
                { time: formatUsageTime(account.updatedAt, { now, locale, hourCycle }) }
              )
            ]
              .filter(Boolean)
              .join(' · ')
      }
    >
      {isFirst ? null : (
        <UsageLimitLines
          limits={own}
          sections={getWindowSections(own, t)}
          blocked={getBlockedUsageWindows(own)}
          display={display}
          now={now}
        />
      )}
      {failed && isEmpty ? null : (
        <Facts
          facts={[
            ...(own.buckets ?? []).flatMap((limit) =>
              limit.amountLeft
                ? {
                    label: t('auto.components.status.bar.routerPlus.leftIn', 'Left in {{limit}}', {
                      limit: limit.name
                    }),
                    value: money(limit.amountLeft.amount)
                  }
                : []
            ),
            {
              label: t('auto.components.status.bar.routerPlus.balance', 'Balance'),
              value: money(account.balanceUsd)
            },
            {
              label: t('auto.components.status.bar.routerPlus.spent', 'Spent from balance so far'),
              value: money(account.spentUsd)
            },
            {
              label: t('auto.components.status.bar.routerPlus.keySpent', 'Spent with this key'),
              value: money(account.keySpentUsd)
            },
            {
              label: t('auto.components.status.bar.routerPlus.perMinute', 'Key allows per minute'),
              value: rateLimitText(account.rateLimit)
            },
            {
              label: t(
                'auto.components.status.bar.routerPlus.leftThisMinute',
                'Requests left this minute'
              ),
              value: null
            }
          ]}
        />
      )}
    </Group>
  )
}

function ModelGroup({
  usage,
  now
}: {
  usage: Extract<RouterPlusModelUsage, { state: 'ok' }>
  now: number
}): React.JSX.Element {
  const t = useTranslate()
  const locale = useIntlLocale()
  const hourCycle = useSystemHourCycle()
  const names = new Set(usage.models.map(({ providerId }) => providerId))
  return (
    <Group
      title={t('auto.components.status.bar.routerPlus.models', 'Per model, last {{days}} days', {
        days: usage.days
      })}
      source={t(
        'auto.components.status.bar.routerPlus.sourceModels',
        'Counted by OpenCode on the shown computer only, {{time}}. These requests are part of the numbers of RouterPlus, not extra.',
        { time: formatUsageTime(usage.readAt, { now, locale, hourCycle }) }
      )}
    >
      {usage.models.length === 0 ? (
        <div className="text-muted-foreground">
          {t(
            'auto.components.status.bar.routerPlus.noRequests',
            'No requests on the shown computer'
          )}
        </div>
      ) : null}
      {usage.models.map((row) => (
        <div key={`${row.providerId}/${row.model}`} className="py-0.5">
          <div className="flex items-baseline justify-between gap-3">
            <span className="min-w-0 truncate" title={`${row.providerId}/${row.model}`}>
              {names.size > 1 ? `${row.providerId}: ` : ''}
              {row.model.slice(row.model.lastIndexOf('/') + 1)}
            </span>
            <span className="shrink-0 font-medium tabular-nums">
              {t('auto.components.status.bar.routerPlus.tokens', '{{number}} tokens', {
                number: formatContextTokenCount(row.totalTokens)
              })}
            </span>
          </div>
          <div className="text-muted-foreground tabular-nums">
            {t(
              'auto.components.status.bar.routerPlus.tokenSplit',
              '{{requests}} requests · in {{input}} · cached {{cached}} · out {{output}} · reasoning {{reasoning}}',
              {
                requests: row.requests.toLocaleString(locale),
                input: formatContextTokenCount(row.inputTokens),
                cached: formatContextTokenCount(row.cachedInputTokens),
                output: formatContextTokenCount(row.outputTokens),
                reasoning: formatContextTokenCount(row.reasoningTokens)
              }
            )}
          </div>
        </div>
      ))}
      {usage.models.length > 0 ? (
        <Facts
          facts={[
            {
              label: t('auto.components.status.bar.routerPlus.costPerModel', 'Cost per model'),
              value: null
            }
          ]}
        />
      ) : null}
    </Group>
  )
}

/** Every RouterPlus key of a computer on its own, then the tokens OpenCode counted there. */
export function RouterPlusDetails({
  p,
  reading: { accounts, usage },
  now
}: {
  p: ProviderRateLimits
  reading: RouterPlusReading
  now: number
}): React.JSX.Element | null {
  const t = useTranslate()
  const shown = accounts.length === 1 && !hasNumbers(accounts[0]) ? [] : accounts
  if (shown.length === 0 && p.status === 'error' && usage.state !== 'ok') {
    return null
  }
  return (
    <div className="space-y-3 text-foreground">
      {shown.map((account, index) => (
        <AccountGroup
          key={account.providerId}
          p={p}
          account={account}
          isFirst={index === 0}
          isOnly={accounts.length === 1}
          now={now}
        />
      ))}
      {usage.state === 'ok' ? (
        <ModelGroup usage={usage} now={now} />
      ) : (
        <div className="text-muted-foreground">
          {usage.state === 'tracking-off'
            ? t(
                'auto.components.status.bar.routerPlus.trackingOff',
                'For tokens per model, turn on OpenCode for that computer in Usage details.'
              )
            : t(
                'auto.components.status.bar.routerPlus.tokensNotRead',
                'Tokens per model: no reading yet'
              )}
        </div>
      )}
    </div>
  )
}

/** The line under the row's limits: money from RouterPlus, tokens from OpenCode, each named. */
export function RouterPlusRosterSummary({
  reading: { accounts, usage }
}: {
  reading: RouterPlusReading
}): React.JSX.Element | null {
  const t = useTranslate()
  const money = useMoney()
  const balance = money(accounts[0]?.balanceUsd ?? null)
  const tokens =
    usage.state === 'ok' && usage.models.length > 0
      ? usage.models.reduce((sum, { totalTokens }) => sum + totalTokens, 0)
      : null
  const parts = [
    balance &&
      t('auto.components.status.bar.routerPlus.rowBalance', 'Balance {{amount}}', {
        amount: balance
      }),
    accounts.length > 1 &&
      t('auto.components.status.bar.routerPlus.moreKeys', '{{count}} more keys', {
        count: accounts.length - 1,
        defaultValue_one: '{{count}} more key'
      }),
    tokens !== null &&
      usage.state === 'ok' &&
      t(
        'auto.components.status.bar.routerPlus.rowTokens',
        '{{number}} tokens here in {{days}} days',
        {
          number: formatContextTokenCount(tokens),
          days: usage.days
        }
      )
  ].filter(Boolean)
  return parts.length > 0 ? (
    <div className="text-xs text-muted-foreground tabular-nums">{parts.join(' · ')}</div>
  ) : null
}
