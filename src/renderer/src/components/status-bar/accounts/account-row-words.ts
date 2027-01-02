import { isCodexPlanWorkspaceLabel } from '#shared/agent-accounts/codex/codex-plan-workspace-label'
import type { ProviderRateLimits } from '#shared/agent-usage/rate-limits/rate-limit-types'
import type { Translate } from '@/i18n/use-translate'
import { formatPlanLabel } from '@/lib/provider-accounts/usage-roster-formatting'
import { accountFacts } from '../../settings/accounts/scope/accounts-pane-runtime'
import { managedAccountFactsDiffer } from '../../provider-accounts/account-sentence-names'

/** What a row's second line can say besides its plan. */
export type AccountRowFacts = {
  /** Organisation, or the address of an account with a name of its own. */
  facts: readonly string[]
  /** A saved account that is also the computer's own login, in words: "this Mac's own login". */
  alsoOwnLogin?: string
  /** That login is what runs now, not the saved sign-in. */
  ownLoginInUse?: boolean
  /** The own login has the address of a saved account, but nobody says it is the same one. */
  maybeSaved?: boolean
}

export function accountRowFacts(
  { facts }: Pick<AccountRowFacts, 'facts'>,
  reading: ProviderRateLimits | null | undefined
): string[] {
  const plan = formatPlanLabel(reading?.planType, reading?.provider)
  // A saved Codex label may already name its plan.
  return accountFacts([
    reading?.provider === 'codex' && facts.some(isCodexPlanWorkspaceLabel) ? null : plan,
    ...facts
  ])
}

/** "Max · also this Mac's own login · next in line" */
export function accountRowDetail(
  row: AccountRowFacts,
  { reading, next = false }: { reading: ProviderRateLimits | null | undefined; next?: boolean },
  t: Translate
): string {
  return [
    ...accountRowFacts(row, reading),
    row.alsoOwnLogin
      ? row.ownLoginInUse
        ? t('accounts.switcher.inUseThrough', 'in use through {{ownLogin}}', {
            ownLogin: row.alsoOwnLogin
          })
        : t('accounts.ownLogin.also', 'also {{ownLogin}}', { ownLogin: row.alsoOwnLogin })
      : null,
    row.maybeSaved
      ? t('accounts.switcher.maybeSaved', 'may be the same account as the saved one')
      : null,
    next ? t('accounts.switcher.next', 'next in line') : null
  ]
    .filter(Boolean)
    .join(' · ')
}

/** Keys of the rows whose name stands on another row too. */
export function rowsWithSharedName(
  rows: readonly { id: string | null; label: string }[]
): ReadonlySet<string> {
  return managedAccountFactsDiffer(
    rows.map(({ id, label }) => ({ id: id ?? '', name: label, facts: [] }))
  )
}
