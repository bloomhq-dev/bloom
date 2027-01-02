import type { HostSettingsReply } from '#shared/rpc-contract/client-ui/client-settings-rpc-results'
import { useEffect, useMemo, useRef, useState, useTransition } from 'react'
import { toast } from 'sonner'
import { useIntlLocale, useTranslate } from '@/i18n/use-translate'
import { indexPausedAccounts } from '@/runtime/provider-accounts/observations/owner-accounts-stream'
import { onAutomaticAccountSwitchChanged } from '@/app-shell/ipc-events/runtime-events/runtime-client-events'
import { errorMessage } from '#shared/errors/error-message'
import { toRuntimeExecutionHostId } from '#shared/execution-host/execution-host'
import {
  hostAcceptsSettingWrite,
  readHostOwnedSetting,
  type AutomaticAccountSwitchProvider
} from '#shared/settings/host-owned-settings'
import type { PausedAccounts } from '#shared/settings/paused-accounts'
import { useServerSettingValue } from '../../host-scope/use-host-setting'
import { SettingsSwitchRow } from '../../form-controls/SettingsFormControls'
import { SearchableSetting } from '../../section-layout/SearchableSetting'
import type {
  AccountsPanePaused,
  AccountsPaneSectionModel,
  AccountsPaneSwitchingProviders
} from '../accounts-pane-types'
import type { GlobalSettings } from '#shared/settings/global-settings-types'
import { AUTOMATIC_ACCOUNT_SWITCH_PROVIDERS } from '#shared/agent-accounts/automatic-switch-providers'
import { getAgentLabel } from '@/lib/agent-catalog/agent-catalog'

const EMPTY_PAUSED_ACCOUNTS: PausedAccounts = {}
const NO_PROVIDER_CHOICES: ProviderChoices = {}

type ProviderChoices = NonNullable<GlobalSettings['automaticAccountSwitchingByProvider']>

type HostAutomaticSwitchState = {
  enabled: boolean
  pausedAccounts?: PausedAccounts
  byProvider?: ProviderChoices
}

const readSetting = (settings: HostSettingsReply): HostAutomaticSwitchState | undefined => {
  const enabled = readHostOwnedSetting(settings, 'automaticAccountSwitching')
  if (enabled === undefined) {
    return undefined
  }
  return {
    enabled,
    pausedAccounts: hostAcceptsSettingWrite(settings, 'pausedAccounts')
      ? readHostOwnedSetting(settings, 'pausedAccounts')
      : undefined,
    byProvider: hostAcceptsSettingWrite(settings, 'automaticAccountSwitchingByProvider')
      ? readHostOwnedSetting(settings, 'automaticAccountSwitchingByProvider')
      : undefined
  }
}

export function useAutomaticAccountSwitching({
  available,
  environmentId,
  settings,
  updateSettingsOrThrow
}: {
  available: boolean
  environmentId: string | null
} & Pick<AccountsPaneSectionModel, 'settings' | 'updateSettingsOrThrow'>): {
  enabled: boolean
  pausedAccounts?: AccountsPanePaused
  /** Present while switching is on for a machine that keeps a choice per provider. */
  providers?: AccountsPaneSwitchingProviders
  save: (on: boolean) => Promise<void>
} | null {
  const t = useTranslate()
  const owner = available ? environmentId : null
  const updateFailedMessage = t(
    'accounts.automaticSwitch.saveFailed',
    'Could not save automatic account switching'
  )
  const { setting, retry, update } = useServerSettingValue({
    environmentId: owner,
    read: readSetting,
    updateFailedMessage
  })
  useEffect(
    () =>
      owner ? onAutomaticAccountSwitchChanged(retry, toRuntimeExecutionHostId(owner)) : undefined,
    [owner, retry]
  )
  const [localPendingPaused, setLocalPendingPaused] = useState<PausedAccounts | null>(null)
  const localGenerationRef = useRef(0)

  const pausedValue = owner
    ? setting.state === 'ready'
      ? setting.value.pausedAccounts
      : undefined
    : (localPendingPaused ?? settings.pausedAccounts ?? EMPTY_PAUSED_ACCOUNTS)
  // Every row and its handle ask, so each answer must not scan the list.
  const pausedLookup = useMemo(
    () => (pausedValue ? indexPausedAccounts(pausedValue) : undefined),
    [pausedValue]
  )

  if (!available || (owner && setting.state !== 'ready')) {
    return null
  }
  const enabled = owner
    ? setting.state === 'ready' && setting.value.enabled
    : settings.automaticAccountSwitching === true
  // Undefined for a machine whose Orca is too old to keep a choice per provider.
  const byProvider = owner
    ? setting.state === 'ready'
      ? setting.value.byProvider
      : undefined
    : (settings.automaticAccountSwitchingByProvider ?? NO_PROVIDER_CHOICES)

  const pausedAccounts: AccountsPanePaused | undefined =
    enabled && pausedValue !== undefined
      ? {
          isPaused: (provider, id) => pausedLookup?.[provider]?.has(id) === true,
          toggle: (provider: AutomaticAccountSwitchProvider, id: string) => {
            const current = pausedValue[provider] ?? []
            const nextIds = current.includes(id)
              ? current.filter((entry) => entry !== id)
              : [...current, id]
            const nextMap: PausedAccounts = { ...pausedValue, [provider]: nextIds }
            const patch = { pausedAccounts: { [provider]: nextIds } }
            if (owner) {
              void update(patch, { enabled, pausedAccounts: nextMap, byProvider })
              return
            }
            const generation = ++localGenerationRef.current
            setLocalPendingPaused(nextMap)
            void Promise.resolve(updateSettingsOrThrow(patch))
              .catch((error) => {
                toast.error(updateFailedMessage, { description: errorMessage(error) })
              })
              .finally(() => {
                if (generation === localGenerationRef.current) {
                  setLocalPendingPaused(null)
                }
              })
          }
        }
      : undefined

  return {
    enabled,
    pausedAccounts,
    providers:
      enabled && byProvider
        ? {
            isOff: (provider) => byProvider[provider] === false,
            save: (provider, on) => {
              const patch = { automaticAccountSwitchingByProvider: { [provider]: on } }
              if (owner) {
                const next = { ...byProvider, [provider]: on }
                void update(patch, { enabled, pausedAccounts: pausedValue, byProvider: next })
                return
              }
              void Promise.resolve(updateSettingsOrThrow(patch)).catch((error) => {
                toast.error(updateFailedMessage, { description: errorMessage(error) })
              })
            }
          }
        : undefined,
    save: async (on: boolean) => {
      const patch = { automaticAccountSwitching: on }
      try {
        await (owner ? update(patch) : updateSettingsOrThrow(patch))
      } catch {
        toast.error(updateFailedMessage)
      }
    }
  }
}

export function AutomaticAccountSwitchingSetting({
  label,
  switching: { enabled, providers, save: saveSetting },
  rotates
}: {
  label: string
  switching: Pick<
    NonNullable<ReturnType<typeof useAutomaticAccountSwitching>>,
    'enabled' | 'providers' | 'save'
  >
  /** Whether a provider has two or more accounts to switch between here. */
  rotates: (provider: AutomaticAccountSwitchProvider) => boolean
}): React.JSX.Element {
  const t = useTranslate()
  const [saving, startTransition] = useTransition()
  const locale = useIntlLocale()
  const named = (list: readonly AutomaticAccountSwitchProvider[]): string =>
    new Intl.ListFormat(locale, { type: 'conjunction' }).format(
      list.map((agent) => getAgentLabel(agent))
    )
  const able = AUTOMATIC_ACCOUNT_SWITCH_PROVIDERS.filter(rotates)
  const on = able.filter((provider) => !providers?.isOff(provider))
  const off = able.filter((provider) => providers?.isOff(provider))
  const description = [
    t(
      'accounts.automaticSwitch.about',
      'When an account is used up, Bloom goes on with the next one.'
    ),
    able.length === 0
      ? t(
          'accounts.automaticSwitch.nothingYet',
          'Nothing to switch to yet: that needs two accounts of one provider.'
        )
      : null,
    enabled && on.length > 0
      ? t('accounts.automaticSwitch.onFor', 'On for {{providers}}.', { providers: named(on) })
      : null,
    enabled && off.length > 0
      ? t('accounts.automaticSwitch.offFor', 'Off for {{providers}}.', { providers: named(off) })
      : null
  ]
    .filter(Boolean)
    .join(' ')
  return (
    <div id="accounts-automatic-switch" className="scroll-mt-6">
      <SearchableSetting title={label} forceVisible>
        <SettingsSwitchRow
          className="py-3"
          label={label}
          description={description}
          ariaLabel={label}
          checked={enabled}
          disabled={saving}
          onChange={() => startTransition(() => saveSetting(!enabled))}
        />
      </SearchableSetting>
    </div>
  )
}
