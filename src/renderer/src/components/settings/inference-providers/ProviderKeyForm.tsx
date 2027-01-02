// A new account, or a new key for one: the key once, and the computers that get it.
import { useState } from 'react'
import { ExternalLink, Loader2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { useRequiredField } from '@/components/ui/field-error'
import { Input } from '@/components/ui/input'
import { Switch } from '@/components/ui/switch'
import { openAppHttpLink } from '@/lib/browser/navigation/app-http-link-open'
import { useTranslate } from '@/i18n/use-translate'
import {
  FIREWORKS_NEXUS,
  VERCEL_TOKEN_PASS,
  type ManagedInferenceProvider
} from '#shared/inference-providers/inference-providers'
import { errorMessage } from '#shared/errors/error-message'
import { takesKey, type ProviderComputer } from './provider-account-view'

export function ProviderKeyForm({
  provider,
  computers,
  name: startName,
  isNew,
  onSave,
  onClose
}: {
  provider: ManagedInferenceProvider
  computers: readonly ProviderComputer[]
  name: string
  isNew: boolean
  onSave: (input: { name: string; key: string }, computerIds: readonly string[]) => Promise<void>
  onClose: () => void
}): React.JSX.Element {
  const t = useTranslate()
  const [name, setName] = useState(startName)
  const [key, setKey] = useState('')
  const [picked, setPicked] = useState<Readonly<Record<string, boolean>>>({})
  const [busy, setBusy] = useState(false)
  const [failure, setFailure] = useState<string | null>(null)
  const nameField = useRequiredField(name)
  const keyField = useRequiredField(key)
  const open = computers.filter(takesKey)
  const isOn = ({ id, isHere, state }: ProviderComputer): boolean =>
    picked[id] ?? (isHere || state === 'saved' || state === 'unreadable')
  const chosen = open.filter(isOn).map(({ id }) => id)

  async function save(): Promise<void> {
    // Both are asked, so both say what is missing.
    const filled = [nameField.validate(), keyField.validate()].every(Boolean)
    if (!filled || chosen.length === 0) {
      return
    }
    setBusy(true)
    setFailure(null)
    try {
      await onSave({ name: name.trim(), key: key.trim() }, chosen)
      onClose()
    } catch (error) {
      setFailure(errorMessage(error))
      setBusy(false)
    }
  }

  return (
    <form
      className="space-y-3 px-5 py-4"
      onSubmit={(event) => {
        event.preventDefault()
        void save()
      }}
    >
      {isNew ? (
        <div className="space-y-1">
          <Input
            aria-label={t('settings.providers.accountName', 'Name of this account')}
            placeholder={t('settings.providers.accountNameHint', 'A name, such as Work')}
            maxLength={40}
            disabled={busy}
            {...nameField.props}
            value={name}
            onChange={(event) => setName(event.target.value)}
          />
          {nameField.hint}
        </div>
      ) : null}
      <div className="space-y-1">
        <Input
          type="password"
          autoComplete="off"
          spellCheck={false}
          aria-label={t('settings.providers.keyOf', 'Key of {{name}}', { name: provider.name })}
          placeholder={
            isNew
              ? t('settings.providers.enterKey', 'Paste your key')
              : t('settings.providers.replaceKey', 'Paste a new key')
          }
          disabled={busy}
          {...keyField.props}
          value={key}
          onChange={(event) => setKey(event.target.value)}
        />
        {keyField.hint}
        {provider === FIREWORKS_NEXUS ? (
          <p className="text-xs text-muted-foreground">
            {t(
              'settings.providers.nexusKey',
              'Your plan pays only for a key made on the Nexus page. A key of the ordinary Fireworks site is paid with its credits, and Bloom cannot see the difference.'
            )}
          </p>
        ) : provider === VERCEL_TOKEN_PASS ? (
          <p className="text-xs text-muted-foreground">
            {t(
              'settings.providers.passKey',
              'Choose “Restrict to Token Pass only” when you make the key. Then it can never spend ordinary credits.'
            )}
          </p>
        ) : null}
      </div>
      <div className="divide-y divide-border">
        {open.map((computer) => (
          <div key={computer.id} className="flex items-center gap-3 py-2">
            <span className="min-w-0 flex-1 truncate text-[13px]">{computer.name}</span>
            <Switch
              checked={isOn(computer)}
              disabled={busy}
              aria-label={t('settings.providers.sendTo', 'Send the key to {{computer}}', {
                computer: computer.name
              })}
              onCheckedChange={(on) => setPicked({ ...picked, [computer.id]: on })}
            />
          </div>
        ))}
      </div>
      {failure ? (
        <p role="alert" className="text-xs text-destructive">
          {failure}
        </p>
      ) : null}
      <div className="flex flex-wrap items-center gap-2">
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={() => openAppHttpLink(provider.managed.keyPage, { destination: 'system' })}
        >
          <ExternalLink className="size-3.5" />
          {t('settings.providers.getKey', 'Make a key at {{name}}', { name: provider.name })}
        </Button>
        <Button type="button" variant="ghost" size="sm" className="ml-auto" onClick={onClose}>
          {t('settings.providers.notNow', 'Not now')}
        </Button>
        <Button type="submit" size="sm" disabled={busy || chosen.length === 0}>
          {busy ? <Loader2 className="size-3.5 animate-spin" /> : null}
          {isNew
            ? t('settings.providers.addAccount', 'Add account')
            : t('settings.providers.replace', 'Replace')}
        </Button>
      </div>
    </form>
  )
}
