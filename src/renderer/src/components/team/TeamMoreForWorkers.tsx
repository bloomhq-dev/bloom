// What stood in Settings > Orchestration: how workers start workers, and the skill that teaches it.
import { useState } from 'react'
import { OrchestrationPane } from '@/components/settings/orchestration/OrchestrationPane'
import {
  SettingsHostScopePicker,
  shouldShowSettingsHostScopePicker
} from '@/components/settings/host-scope/SettingsHostScopePicker'
import { PickedSettingsHostProvider } from '@/components/settings/host-scope/setting-scope-label'
import { useSavedHostName } from '@/runtime/hosts/display/saved-host-name'
import { resolveSettingsHostScope } from '@/runtime/hosts/selection/settings-host-scope'
import { appStoreActions } from '@/store/actions'
import { useAppStoreKey } from '@/store/use-app-store-keys'
import type { RuntimeClientTarget } from '#shared/remote-runtime/host-catalog/runtime-client-target'

export function TeamMoreForWorkers(): React.JSX.Element | null {
  const settings = useAppStoreKey('settings')
  const environments = useAppStoreKey('runtimeEnvironments')
  const [choice, setChoice] = useState<RuntimeClientTarget>({ kind: 'local' })
  const scope = resolveSettingsHostScope({
    choice,
    defaultEnvironmentId: null,
    savedEnvironmentIds: environments.map(({ id }) => id),
    catalogHydrated: true
  })
  const name = useSavedHostName(
    scope.target.kind === 'environment' ? scope.target.environmentId : null
  )
  return settings ? (
    <PickedSettingsHostProvider value={name ?? null}>
      <div className="flex max-w-3xl flex-col gap-3 pt-2">
        {shouldShowSettingsHostScopePicker(scope, environments) ? (
          <div className="self-start">
            <SettingsHostScopePicker
              scope={scope}
              environments={environments}
              onChoose={setChoice}
            />
          </div>
        ) : null}
        <OrchestrationPane
          shownElsewhere
          hostScope={scope}
          settings={settings}
          updateSettings={appStoreActions.updateSettings}
        />
      </div>
    </PickedSettingsHostProvider>
  ) : null
}
