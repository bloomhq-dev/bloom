import { useTranslate } from '@/i18n/use-translate'
import {
  inferenceProvider,
  MANAGED_PROVIDERS
} from '#shared/inference-providers/inference-providers'
import { SettingsGroupHeader } from '../section-layout/SettingsGroup'
import { ProviderHead } from './ProviderHead'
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
      <div className="space-y-4">
        {MANAGED_PROVIDERS.map((provider) => (
          <ProviderKeyCard
            key={provider.id}
            provider={provider}
            computers={computersOf(provider.id)}
            actions={actionsOf(provider.id)}
          />
        ))}
      </div>
      <section className="space-y-3">
        <SettingsGroupHeader
          title={t('settings.providers.own.title', 'Set up in OpenCode')}
          description={t(
            'settings.providers.own.about',
            'These use the key in OpenCode itself, on each computer. Bloom changes nothing there.'
          )}
        />
        <div className="divide-y divide-border rounded-xl border border-border bg-card shadow-xs">
          {ownSetup.map(({ provider, about }) => (
            <ProviderHead key={provider.id} provider={provider} line={about} />
          ))}
        </div>
      </section>
      <p className="text-xs text-muted-foreground">
        {t(
          'settings.providers.reach',
          'A key is kept sealed on each computer you turn on. While an agent works with a provider, its OpenCode holds that key, and a command the agent runs could read it. Use a key with a spending limit.'
        )}
      </p>
    </div>
  )
}
