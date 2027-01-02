import { useTranslate } from '@/i18n/use-translate'
import {
  inferenceProvider,
  MANAGED_PROVIDERS
} from '#shared/inference-providers/inference-providers'
import { SettingsGroupHeader } from '../section-layout/SettingsGroup'
import { SettingsPageLink } from '../accounts/settings-page-link'
import { ProviderHead } from './ProviderHead'
import { ProviderCard } from './ProviderCard'
import type {
  ProviderAccountActions,
  ProviderAccountView,
  ProviderComputer
} from './provider-account-view'
import type { ProviderWording } from './provider-account-words'

export type ProvidersViewProps = {
  accountsOf: (providerId: string) => readonly ProviderAccountView[]
  blank: readonly ProviderComputer[]
  actions: ProviderAccountActions
  wording: ProviderWording
}

export function ProvidersView({
  accountsOf,
  blank,
  actions,
  wording
}: ProvidersViewProps): React.JSX.Element {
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
          <ProviderCard
            key={provider.id}
            provider={provider}
            accounts={accountsOf(provider.id)}
            blank={blank}
            actions={actions}
            wording={wording}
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
          'settings.providers.howKept',
          'A key is kept sealed on each computer you turn on. Bloom itself adds it to each request, so an agent never holds it. Chats on these providers do not read the OpenCode settings of a project. When an account is used up, the work stops and says so.'
        )}
      </p>
      <SettingsPageLink
        pane="accounts"
        text={t(
          'settings.providers.toAccounts',
          'These are keys for OpenCode. Sign-ins with a subscription, such as Claude and Codex, have a page of their own.'
        )}
        link={t('accounts.directory.title', 'Accounts')}
      />
    </div>
  )
}
