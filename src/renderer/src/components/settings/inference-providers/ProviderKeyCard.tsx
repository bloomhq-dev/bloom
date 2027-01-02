// One provider whose key Bloom keeps: the key once, and which computers may use it.
import { useState } from 'react'
import { ExternalLink, Loader2 } from 'lucide-react'
import { ProviderLogo } from '@/components/inference-providers/ProviderLogo'
import { Button } from '@/components/ui/button'
import { useRequiredField } from '@/components/ui/field-error'
import { Input } from '@/components/ui/input'
import { Switch } from '@/components/ui/switch'
import { useTranslate, type Translate } from '@/i18n/use-translate'
import type { ManagedInferenceProvider } from '#shared/inference-providers/inference-providers'
import { SettingsGroup } from '../section-layout/SettingsGroup'

export type ProviderComputer = {
  id: string
  name: string
  isHere: boolean
  state: 'saved' | 'none' | 'unreadable' | 'older' | 'away' | 'cannot-seal' | 'reading'
}

export type ProviderKeyActions = {
  save: (key: string, computerIds: readonly string[]) => Promise<void>
  give: (computerId: string) => Promise<void>
  takeOut: (computerId: string) => Promise<void>
}

const takesKey = ({ state }: ProviderComputer): boolean =>
  state === 'saved' || state === 'none' || state === 'unreadable'

function stateWords({ state }: ProviderComputer, t: Translate): string {
  switch (state) {
    case 'saved':
      return t('settings.providers.state.saved', 'Has the key')
    case 'none':
      return t('settings.providers.state.none', 'No key')
    case 'unreadable':
      return t('settings.providers.state.unreadable', 'Cannot open its key. Enter it again')
    case 'older':
      return t('settings.providers.state.older', 'Needs a newer version of Bloom')
    case 'away':
      return t('settings.providers.state.away', 'Not connected')
    case 'cannot-seal':
      return t(
        'settings.providers.state.cannotSeal',
        'Cannot keep a key safely, so it does not get one'
      )
    case 'reading':
      return t('settings.providers.state.reading', 'Looking…')
  }
}

export function ProviderKeyCard({
  provider,
  computers,
  actions
}: {
  provider: ManagedInferenceProvider
  computers: readonly ProviderComputer[]
  actions: ProviderKeyActions
}): React.JSX.Element {
  const t = useTranslate()
  const [draft, setDraft] = useState('')
  const [picked, setPicked] = useState<Readonly<Record<string, boolean>>>({})
  const [busy, setBusy] = useState<string | null>(null)
  const [failure, setFailure] = useState<string | null>(null)
  const field = useRequiredField(draft)
  const { managed, name } = provider
  const keyHere = computers.some(({ isHere, state }) => isHere && state === 'saved')
  const typing = draft.trim() !== ''
  const isOn = (computer: ProviderComputer): boolean =>
    typing && takesKey(computer)
      ? (picked[computer.id] ?? (computer.isHere || computer.state === 'saved'))
      : computer.state === 'saved'

  async function run(id: string, work: () => Promise<void>): Promise<void> {
    setBusy(id)
    setFailure(null)
    try {
      await work()
    } catch (error) {
      setFailure(error instanceof Error ? error.message : String(error))
    } finally {
      setBusy(null)
    }
  }
  const save = (): Promise<void> =>
    run('key', async () => {
      await actions.save(
        draft.trim(),
        computers.filter((each) => takesKey(each) && isOn(each)).map(({ id }) => id)
      )
      setDraft('')
      setPicked({})
    })
  const turn = (computer: ProviderComputer, on: boolean): void => {
    if (typing) {
      setPicked({ ...picked, [computer.id]: on })
    } else {
      void run(computer.id, () => (on ? actions.give(computer.id) : actions.takeOut(computer.id)))
    }
  }

  return (
    <SettingsGroup
      id={`provider-${provider.id}`}
      title={
        <span className="flex items-center gap-2">
          <ProviderLogo provider={provider} size={16} />
          {name}
        </span>
      }
      description={managed.models.map((model) => model.name).join(', ')}
      action={
        <a
          href={managed.keyPage}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground"
        >
          {t('settings.providers.getKey', 'Get a key')}
          <ExternalLink className="size-3" />
        </a>
      }
    >
      <div className="py-4">
        <label htmlFor={`provider-key-${provider.id}`} className="text-[13px] font-medium">
          {t('settings.providers.key', 'Key')}
        </label>
        <div className="mt-1.5 flex gap-2">
          <Input
            id={`provider-key-${provider.id}`}
            type="password"
            autoComplete="off"
            spellCheck={false}
            className="min-w-0 flex-1"
            disabled={busy !== null}
            {...field.props}
            value={draft}
            placeholder={
              computers.some(({ state }) => state === 'saved')
                ? t('settings.providers.replaceKey', 'Enter a new key to replace it')
                : t('settings.providers.enterKey', 'Paste the key from {{name}}', { name })
            }
            onChange={(event) => setDraft(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Enter' && typing && computers.some(isOn)) {
                void save()
              }
            }}
          />
          <Button
            size="sm"
            className="shrink-0"
            disabled={busy !== null || (typing && !computers.some(isOn))}
            onClick={() => {
              if (field.validate()) {
                void save()
              }
            }}
          >
            {busy === 'key' ? <Loader2 className="size-3.5 animate-spin" /> : null}
            {t('settings.providers.save', 'Save')}
          </Button>
        </div>
        {field.hint}
        {failure ? (
          <p role="alert" className="mt-2 text-xs text-destructive">
            {failure}
          </p>
        ) : null}
      </div>
      <div className="divide-y divide-border border-t border-border">
        {computers.map((computer) => {
          const on = isOn(computer)
          const canTurn = typing
            ? takesKey(computer)
            : computer.state === 'saved' || (takesKey(computer) && keyHere)
          return (
            <div key={computer.id} className="flex items-center gap-3 py-2.5">
              <div className="min-w-0 flex-1">
                <div className="truncate text-[13px]">{computer.name}</div>
                <div className="text-xs text-muted-foreground">{stateWords(computer, t)}</div>
              </div>
              <Switch
                checked={on}
                disabled={busy !== null || !canTurn}
                pending={busy === computer.id ? 'saving' : undefined}
                aria-label={t('settings.providers.useOn', '{{provider}} on {{computer}}', {
                  provider: name,
                  computer: computer.name
                })}
                onCheckedChange={(next) => turn(computer, next)}
              />
            </div>
          )
        })}
      </div>
    </SettingsGroup>
  )
}
