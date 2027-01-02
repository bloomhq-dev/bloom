import { ProviderLogo } from '@/components/inference-providers/ProviderLogo'
import { useTranslate } from '@/i18n/use-translate'
import {
  inferenceProvider,
  MANAGED_PROVIDERS
} from '#shared/inference-providers/inference-providers'
import { SettingsGroup } from '../section-layout/SettingsGroup'
import { ProviderKeyCard, type ProviderComputer, type ProviderKeyActions } from './ProviderKeyCard'

export function ProvidersView({
  computersOf,
  actionsOf
}: {
  computersOf: (providerId: string) => readonly ProviderComputer[]
  actionsOf: (providerId: string) => ProviderKeyActions
}): React.JSX.Element {
  const t = useTranslate()
  const ownSetup = [
    {
      provider: inferenceProvider('routerplus'),
      about: t(
        'settings.providers.own.routerPlus',
        'RouterPlus can move a request between its own hosts, never to another model.'
      )
    },
    {
      provider: inferenceProvider('opencode-go'),
      about: t(
        'settings.providers.own.openCodeGo',
        'Turn off "Use balance" in the OpenCode Console, or Go goes on with paid credit when it is used up.'
      )
    }
  ]
  return (
    <div className="space-y-6">
      <p className="text-[13px] text-muted-foreground">
        {t(
          'settings.providers.about',
          'Who runs the model. OpenCode is the program that asks. When a provider fails or is out of credit the work stops and says so; Bloom never goes on with another one.'
        )}
      </p>
      {MANAGED_PROVIDERS.map((provider) => (
        <ProviderKeyCard
          key={provider.id}
          provider={provider}
          computers={computersOf(provider.id)}
          actions={actionsOf(provider.id)}
        />
      ))}
      <SettingsGroup
        title={t('settings.providers.own.title', 'Set up in OpenCode')}
        description={t(
          'settings.providers.own.about',
          'These use the key in OpenCode itself, on each computer. Bloom changes nothing there.'
        )}
      >
        <div className="divide-y divide-border">
          {ownSetup.map(({ provider, about }) => (
            <div key={provider.id} className="flex items-start gap-2.5 py-3">
              <span className="mt-0.5">
                <ProviderLogo provider={provider} size={16} />
              </span>
              <div className="min-w-0">
                <div className="text-[13px] font-medium">{provider.name}</div>
                <div className="text-xs text-muted-foreground">{about}</div>
              </div>
            </div>
          ))}
        </div>
      </SettingsGroup>
      <p className="text-xs text-muted-foreground">
        {t(
          'settings.providers.reach',
          'A key is kept sealed on each computer you turn on. While an agent works with a provider, its OpenCode holds that key, and a command the agent runs could read it. Use a key with a spending limit.'
        )}
      </p>
    </div>
  )
}
