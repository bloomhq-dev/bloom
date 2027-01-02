import { AlertTriangle } from 'lucide-react'
import { translate } from '@/i18n/i18n'
import type { Translate } from '@/i18n/use-translate'
import { OpenAIIcon } from '../../../status-bar/accounts/provider-icons'
import { readCodexAccountSignIn } from './codex-sign-in-again'
import { codexAccountRowCopy } from './codex-account-row-copy'
import { codexOwnLogin, ownLoginWords } from '../own-login'
import { useAccountListStanding } from '../use-account-list-standing'
import { AccountSwitchingFoot } from '../account-switching-foot'
import { getObservedAccountUsage } from '#shared/agent-usage/rate-limits/account-usage-observations'
import { formatPlanLabel } from '@/lib/provider-accounts/usage-roster-formatting'
import {
  codexSystemDefaultIsShown,
  codexSystemDefaultReading,
  renderCodexSystemDefaultButton
} from './accounts-pane-codex-system-default'
import type { AccountsPaneSectionModel } from '../accounts-pane-types'
import { renderCodexAccountRow } from './accounts-pane-codex-account-row'
import { AccountProvider, useAccountFilter } from '../account-provider'
import { AccountRadioGroup } from '../account-radio-group'
import { AccountRosterStatus } from '../account-roster-status'
import { managedProviderSummary } from '../managed-provider-summary'
import { getProviderAccountRuntime } from '../../../provider-accounts/provider-account-visibility'
import { accountFacts, getCodexAccountRuntimeLabel } from '../scope/accounts-pane-runtime'
import { getObservedCodexAccountPlan } from '@/lib/provider-accounts/observed-account-plans'
import { SavedAccountList } from '../provider-account-list'
import { orderedAccountList } from '../accounts-pane-order'

const HOST_SLOT = { runtime: 'host', wslDistro: null } as const
/** No saved account has this id. */
const OWN_ROW_ID = 'own-login'

export function renderCodexAccountsSection(
  model: AccountsPaneSectionModel,
  t: Translate = translate,
  intlLocale?: string
): React.JSX.Element {
  return <CodexAccounts key="codex-accounts" model={model} t={t} intlLocale={intlLocale} />
}

function CodexAccounts({
  model,
  t,
  intlLocale
}: {
  model: AccountsPaneSectionModel
  t: Translate
  intlLocale?: string
}) {
  const name = 'Codex'
  const { query, match } = useAccountFilter(name)
  const summary = managedProviderSummary(model, 'codex', t)
  const searchText = (account: AccountsPaneSectionModel['visibleCodexAccounts'][number]) => {
    const plan = getObservedCodexAccountPlan(
      model.codexAccountUsage,
      account,
      getProviderAccountRuntime(account)
    )
    return [
      account.email,
      account.displayName,
      account.workspaceLabel,
      account.id,
      plan,
      getCodexAccountRuntimeLabel(account, accountRuntime.label)
    ]
      .filter(Boolean)
      .join(' ')
  }
  const {
    accountRuntime,
    accountRuntimeUnavailable,
    codexAction,
    codexConfigSync,
    codexConfigSyncWarning,
    accountOwner,
    visibleCodexAccounts,
    wslCapabilitiesLoading
  } = model
  const ownLogin = ownLoginWords(model, t)
  const accountInUse = visibleCodexAccounts.find(({ id }) => id === summary.accountId)
  const own = codexOwnLogin(model)
  // A login that needs signing in has something of its own to say.
  const joinedId = model.systemCodexNeedsSignIn ? null : own.joinedId
  const hasSystemRow = !joinedId && codexSystemDefaultIsShown(model)
  const showSystem =
    hasSystemRow &&
    match(
      ownLogin.start,
      model.systemCodexIdentity?.email,
      model.systemCodexIdentity?.workspaceLabel
    )
  const readingOf = (accountId: string) =>
    getObservedAccountUsage(model.codexAccountUsage, { accountId, ...HOST_SLOT })
  const savedRows = visibleCodexAccounts.map((account) => {
    const { name: rowName, facts } = codexAccountRowCopy({
      account,
      accounts: model.codexAccounts.accounts,
      plan: getObservedCodexAccountPlan(
        model.codexAccountUsage,
        account,
        getProviderAccountRuntime(account)
      ),
      scopeRuntimeLabel: accountRuntime.label,
      isRemoteScope: model.isRemoteAccountScope,
      t,
      intlLocale
    })
    return { id: account.id, name: rowName, facts }
  })
  const systemReading = codexSystemDefaultReading(model)
  const systemFacts = accountFacts([
    formatPlanLabel(systemReading?.planType, 'codex'),
    model.systemCodexIdentity?.workspaceLabel
  ])
  const rows = hasSystemRow
    ? [
        ...savedRows,
        { id: OWN_ROW_ID, name: model.systemCodexIdentity?.email ?? '', facts: systemFacts }
      ]
    : savedRows
  const standing = useAccountListStanding({
    model,
    provider: 'codex',
    rows,
    twin: own.twin,
    joinedId,
    systemInUse: summary.systemActive,
    systemReading,
    readingOf
  })
  const needsSignIn = model.systemCodexNeedsSignIn
    ? model.systemCodexMissingSignIn
      ? 'never'
      : 'again'
    : accountInUse && readCodexAccountSignIn(accountInUse, model).needsSignIn
      ? 'again'
      : null
  return (
    <AccountProvider
      id="accounts-codex"
      name={name}
      count={summary.count}
      current={summary.current}
      limits={needsSignIn ? null : summary.limits}
      needsSignIn={needsSignIn}
      matches={showSystem}
      matchedCount={
        query
          ? visibleCodexAccounts.filter((account) => match(searchText(account))).length
          : undefined
      }
      title={
        <span className="flex items-center gap-2">
          <OpenAIIcon size={16} />
          {t('auto.components.settings.AccountsPane.ef91cfa06b', 'Codex')}
        </span>
      }
    >
      <AccountRadioGroup
        label={t('auto.components.settings.AccountsPane.bd16d363ed', 'Codex accounts')}
      >
        {codexConfigSyncWarning ? (
          <div className="flex items-start gap-2 rounded-md border border-destructive/40 bg-destructive/5 px-3 py-2 text-xs text-destructive">
            <AlertTriangle className="mt-0.5 size-3.5 shrink-0" />
            <span>
              {codexConfigSyncWarning === 'managed-home-unavailable'
                ? t(
                    'auto.components.settings.AccountsPane.codexConfigSyncManagedHomeUnavailable',
                    'Orca could not read this account’s Codex files just now, so settings may not be syncing. This usually clears on its own — antivirus or a backup tool briefly locks them.'
                  )
                : codexConfigSyncWarning === 'missing-source'
                  ? t(
                      'auto.components.settings.AccountsPane.codexConfigSyncMissingSource',
                      'Codex is still using the settings it last synced because {{value0}} is missing. Restore that file to resume syncing.',
                      { value0: codexConfigSync?.systemConfigPath ?? '' }
                    )
                  : codexConfigSyncWarning === 'blank-source'
                    ? t(
                        'auto.components.settings.AccountsPane.codexConfigSyncBlankSource',
                        'Codex is still using the settings it last synced because {{value0}} is empty. That is expected while a synced folder finishes downloading.',
                        { value0: codexConfigSync?.systemConfigPath ?? '' }
                      )
                    : t(
                        'auto.components.settings.AccountsPane.codexConfigSyncUnreadableSource',
                        "Codex is still using the settings it last synced because {{value0}} could not be read. Check that file's permissions.",
                        { value0: codexConfigSync?.systemConfigPath ?? '' }
                      )}
            </span>
          </div>
        ) : null}
        {!summary.loaded ? (
          <AccountRosterStatus model={model} />
        ) : (
          <>
            <SavedAccountList
              {...orderedAccountList(
                model.accountOrder,
                'codex',
                model.codexAccounts.accounts,
                visibleCodexAccounts,
                codexAction !== 'idle' || accountRuntimeUnavailable || wslCapabilitiesLoading
              )}
              resetKey={`${accountOwner.kind}:${accountOwner.kind === 'environment' ? accountOwner.environmentId : 'local'}:${accountRuntime.runtime}:${accountRuntime.wslDistro ?? ''}`}
              t={t}
              getSearchText={searchText}
              renderAccount={(account, handle) =>
                renderCodexAccountRow(
                  account,
                  model,
                  t,
                  intlLocale,
                  handle,
                  standing.standingOf(account.id)
                )
              }
            />
            {showSystem &&
              renderCodexSystemDefaultButton(model, t, {
                own,
                facts: systemFacts,
                factsDiffer: standing.standingOf(OWN_ROW_ID).factsDiffer
              })}
            <AccountSwitchingFoot
              agent="Codex"
              switchedOff={standing.switchedOff}
              next={standing.next}
              rows={rows}
              inUseId={standing.inUseId ?? (summary.systemActive ? OWN_ROW_ID : null)}
              readingOf={readingOf}
            />
          </>
        )}
      </AccountRadioGroup>
    </AccountProvider>
  )
}
