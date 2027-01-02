// One provider with its accounts. Each has its own key, its own computers and its own limits.
import { useState } from 'react'
import { Button } from '@/components/ui/button'
import { useTranslate } from '@/i18n/use-translate'
import {
  newAccountId,
  type ManagedInferenceProvider
} from '#shared/inference-providers/inference-providers'
import { ProviderAccountRow } from './ProviderAccountRow'
import { ProviderHead, ProviderModels } from './ProviderHead'
import { ProviderKeyForm } from './ProviderKeyForm'
import type {
  ProviderAccountActions,
  ProviderAccountView,
  ProviderComputer
} from './provider-account-view'
import type { ProviderWording } from './provider-account-words'

const randomSuffix = (): string =>
  Array.from(crypto.getRandomValues(new Uint8Array(6)), (byte) => (byte % 36).toString(36)).join('')

export function ProviderCard({
  provider,
  accounts,
  blank,
  actions,
  wording
}: {
  provider: ManagedInferenceProvider
  accounts: readonly ProviderAccountView[]
  /** The computers as an account sees them that none of them has yet. */
  blank: readonly ProviderComputer[]
  actions: ProviderAccountActions
  wording: ProviderWording
}): React.JSX.Element {
  const t = useTranslate()
  // Its id stays while the form is open, so trying again after one computer failed makes no second account.
  const [adding, setAdding] = useState<string | null>(null)
  return (
    <section
      id={`provider-${provider.id}`}
      aria-label={provider.name}
      className="overflow-hidden rounded-xl border border-border bg-card shadow-xs"
    >
      <ProviderHead provider={provider} line={<ProviderModels provider={provider} />}>
        {adding ? null : (
          <Button
            variant="outline"
            size="sm"
            onClick={() => setAdding(newAccountId(provider.id, randomSuffix()))}
          >
            {accounts.length > 0
              ? t('settings.providers.addAccount', 'Add account')
              : t('settings.providers.connect', 'Connect')}
          </Button>
        )}
      </ProviderHead>
      {adding ? (
        <div className="border-t border-border">
          <ProviderKeyForm
            provider={provider}
            computers={blank}
            name=""
            isNew
            onSave={(input, ids) => actions.save(adding, input, ids)}
            onClose={() => setAdding(null)}
          />
        </div>
      ) : null}
      {accounts.map((account, index) => (
        <ProviderAccountRow
          key={account.id}
          provider={provider}
          account={account}
          actions={actions}
          wording={wording}
          startsOpen={index === 0 && accounts.length < 3}
        />
      ))}
    </section>
  )
}
