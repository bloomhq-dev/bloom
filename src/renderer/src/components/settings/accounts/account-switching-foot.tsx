import { useIntlLocale, useTranslate } from '@/i18n/use-translate'
import { validResetAt } from '#shared/agent-usage/rate-limits/rate-limit-reset-format'
import type { ProviderRateLimits } from '#shared/agent-usage/rate-limits/rate-limit-types'
import {
  accountSentenceName,
  type NamedAccountRow
} from '../../provider-accounts/account-sentence-names'
import type { NextInLine } from '../../provider-accounts/account-standing'
import { formatUsageTime } from '../../status-bar/usage/limits/usage-limits'
import { getAccountUsageWindow } from '../../status-bar/usage/usage-headline-sections'
import { useUsageClock } from '../../status-bar/usage/limits/account-limits'

/** Under the accounts: who goes on when the one in use is used up, or why nobody can. */
export function AccountSwitchingFoot({
  agent,
  switchedOff,
  next,
  rows,
  inUseId,
  readingOf
}: {
  agent: string
  /** Switching is on, but not for this provider. */
  switchedOff: boolean
  next: NextInLine | null
  rows: readonly NamedAccountRow[]
  inUseId: string | null
  readingOf: (accountId: string) => ProviderRateLimits | null
}): React.JSX.Element | null {
  const t = useTranslate()
  const locale = useIntlLocale()
  const clock = useUsageClock(null)
  const words = ((): string | null => {
    if (switchedOff) {
      return t('accounts.foot.off', 'Automatic switching is off for {{agent}}.', { agent })
    }
    const account = inUseId && accountSentenceName(rows, inUseId)
    if (!next || !account) {
      return null
    }
    if (next.kind === 'account') {
      const other = accountSentenceName(rows, next.accountId)
      return other
        ? t('accounts.foot.goesOn', 'When {{account}} is used up, Bloom goes on with {{next}}.', {
            account,
            next: other
          })
        : null
    }
    const reasons = next.skipped.flatMap(({ id, reason }) => {
      const name = accountSentenceName(rows, id)
      if (!name) {
        return []
      }
      switch (reason) {
        case 'paused':
          return [t('accounts.foot.paused', '{{account}} is paused', { account: name })]
        case 'notSignedIn':
          return [
            t('accounts.foot.signedOut', '{{account}} needs a new sign-in', { account: name })
          ]
        case 'coolingDown': {
          const reading = readingOf(id)
          const at = validResetAt(reading && getAccountUsageWindow(reading)?.resetsAt)
          return [
            at !== null && at > clock.now
              ? t('accounts.foot.usedUpUntil', '{{account}} is used up until {{time}}', {
                  account: name,
                  time: formatUsageTime(at, clock)
                })
              : t('accounts.foot.usedUp', '{{account}} is used up', { account: name })
          ]
        }
        case 'couldNotCheck':
        case 'historyBlocked':
          return [
            t('accounts.foot.notChecked', '{{account}} could not be checked', { account: name })
          ]
      }
    })
    return reasons.length > 0
      ? t(
          'accounts.foot.nobody',
          'When {{account}} is used up, there is no account to go on with: {{reasons}}.',
          { account, reasons: new Intl.ListFormat(locale, { type: 'conjunction' }).format(reasons) }
        )
      : null
  })()
  return words ? (
    <p className="pt-2 pr-2 pl-[2.375rem] text-xs text-muted-foreground [overflow-wrap:anywhere]">
      {words}
    </p>
  ) : null
}
