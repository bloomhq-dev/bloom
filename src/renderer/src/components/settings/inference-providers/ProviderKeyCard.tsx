// One provider whose key Bloom keeps: the key once, and which computers may use it.
import { useState } from 'react'
import { ExternalLink, Loader2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { useRequiredField } from '@/components/ui/field-error'
import { Input } from '@/components/ui/input'
import { Switch } from '@/components/ui/switch'
import { openAppHttpLink } from '@/lib/browser/navigation/app-http-link-open'
import { useTranslate, type Translate } from '@/i18n/use-translate'
import type { ManagedInferenceProvider } from '#shared/inference-providers/inference-providers'
import { errorMessage } from '#shared/errors/error-message'
import { ProviderHead, ProviderModels, ProviderRow } from './ProviderHead'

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
      return t(
        'settings.providers.state.away',
        'Not connected. A key it has stays there until you take it out'
      )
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
      setFailure(errorMessage(error))
    }
    setBusy(null)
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

  const connected = computers.some(({ state }) => state === 'saved')
  const [adding, setAdding] = useState(false)
  if (!connected && !adding) {
    return (
      <ProviderRow provider={provider} line={<ProviderModels provider={provider} />}>
        <Button variant="outline" size="sm" onClick={() => setAdding(true)}>
          {t('settings.providers.connect', 'Connect')}
        </Button>
      </ProviderRow>
    )
  }

  return (
    <section
      id={`provider-${provider.id}`}
      aria-label={name}
      className="overflow-hidden rounded-xl border border-border bg-card shadow-xs"
    >
      <ProviderHead
        provider={provider}
        connected={connected}
        line={<ProviderModels provider={provider} />}
      />
      <div className="space-y-3 border-t border-border px-5 py-4">
        <div className="flex gap-2">
          <Input
            id={`provider-key-${provider.id}`}
            type="password"
            autoComplete="off"
            spellCheck={false}
            className="min-w-0 flex-1"
            aria-label={t('settings.providers.keyOf', 'Key of {{name}}', { name })}
            disabled={busy !== null}
            {...field.props}
            value={draft}
            placeholder={
              connected
                ? t('settings.providers.replaceKey', 'Paste a new key')
                : t('settings.providers.enterKey', 'Paste your key')
            }
            onChange={(event) => setDraft(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Enter' && typing && computers.some(isOn)) {
                void save()
              }
            }}
          />
          <Button
            variant={connected && !typing ? 'outline' : 'default'}
            className="shrink-0"
            disabled={busy !== null || (typing && !computers.some(isOn))}
            onClick={() => {
              if (field.validate()) {
                void save()
              }
            }}
          >
            {busy === 'key' ? <Loader2 className="size-3.5 animate-spin" /> : null}
            {connected
              ? t('settings.providers.replace', 'Replace')
              : t('settings.providers.connect', 'Connect')}
          </Button>
        </div>
        {field.hint}
        {failure ? (
          <p role="alert" className="text-xs text-destructive">
            {failure}
          </p>
        ) : null}
        <div className="flex flex-wrap items-center gap-2">
          <Button
            variant="outline"
            size="sm"
            onClick={() => openAppHttpLink(managed.keyPage, { destination: 'system' })}
          >
            <ExternalLink className="size-3.5" />
            {t('settings.providers.getKey', 'Make a key at {{name}}', { name })}
          </Button>
          {connected ? null : (
            <Button
              variant="ghost"
              size="sm"
              className="ml-auto"
              onClick={() => {
                setDraft('')
                setFailure(null)
                setAdding(false)
              }}
            >
              {t('settings.providers.notNow', 'Not now')}
            </Button>
          )}
        </div>
      </div>
      <div className="divide-y divide-border border-t border-border px-5">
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
      <p className="border-t border-border px-5 py-2.5 text-xs text-muted-foreground">
        {t(
          'settings.providers.projectSettingsOff',
          'Project settings of OpenCode are off in its chats'
        )}
      </p>
    </section>
  )
}
