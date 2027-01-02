// One account: folded its name and how it is, open the computers that have its key.
import { useState } from 'react'
import { ChevronDown, Loader2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Collapse } from '@/components/ui/collapse'
import { Input } from '@/components/ui/input'
import { Switch } from '@/components/ui/switch'
import { openAppHttpLink } from '@/lib/browser/navigation/app-http-link-open'
import { useTranslate } from '@/i18n/use-translate'
import { cn } from '@/lib/class-names'
import type { ManagedInferenceProvider } from '#shared/inference-providers/inference-providers'
import { errorMessage } from '#shared/errors/error-message'
import { UltraFastUntilMark } from '@/components/inference-providers/UltraFastUntilMark'
import { ProviderConfirm } from './ProviderConfirm'
import { rememberedFold, rememberFold } from './provider-account-fold'
import { ProviderKeyForm } from './ProviderKeyForm'
import {
  canTest,
  needsPerson,
  takesKey,
  type ProviderAccountActions,
  type ProviderAccountView,
  type ProviderComputer
} from './provider-account-view'
import {
  accountLimitWords,
  accountSummary,
  computerWords,
  foundWords,
  type ProviderWording
} from './provider-account-words'

function ComputerLines({
  computer,
  provider,
  wording
}: {
  computer: ProviderComputer
  provider: ManagedInferenceProvider
  wording: ProviderWording
}): React.JSX.Element {
  const { t } = wording
  const found = foundWords(computer, provider, wording)
  return (
    <div className="min-w-0 flex-1">
      <div className="truncate text-[13px]">{computer.name}</div>
      <div className="text-xs text-muted-foreground">
        {computerWords(computer, provider.name, wording)}
      </div>
      {computer.state === 'away' ? (
        <div className="text-xs text-muted-foreground">
          {t(
            'settings.providers.lost',
            'If it is lost, only a new key helps. Make one and remove the old one at'
          )}{' '}
          <button
            type="button"
            className="rounded-sm text-foreground underline decoration-border underline-offset-4 outline-none focus-visible:ring-2 focus-visible:ring-ring"
            onClick={() => openAppHttpLink(provider.managed.keyPage, { destination: 'system' })}
          >
            {provider.name}
          </button>
        </div>
      ) : null}
      {found ? (
        <div className={cn('text-xs', found.bad ? 'text-destructive' : 'text-muted-foreground')}>
          {found.text}
        </div>
      ) : null}
    </div>
  )
}

function AccountComputers({
  provider,
  account,
  wording,
  busy,
  onTurn
}: {
  provider: ManagedInferenceProvider
  account: ProviderAccountView
  wording: ProviderWording
  busy: string | null
  onTurn: (computerId: string, on: boolean) => void
}): React.JSX.Element {
  const { t } = wording
  const { computers } = account
  const keyHere = computers.some(({ isHere, state }) => isHere && state === 'saved')
  return (
    <div className="divide-y divide-border px-5">
      {computers.map((computer) => (
        <div key={computer.id} className="flex items-center gap-3 py-2.5">
          <ComputerLines computer={computer} provider={provider} wording={wording} />
          {busy === 'test' && canTest(computer) ? (
            <Loader2
              aria-label={t('settings.providers.test.busy', 'Testing')}
              className="size-3.5 shrink-0 animate-spin text-muted-foreground"
            />
          ) : null}
          <Switch
            checked={computer.state === 'saved'}
            disabled={
              busy !== null || !(computer.state === 'saved' || (takesKey(computer) && keyHere))
            }
            pending={busy === computer.id ? 'saving' : undefined}
            aria-label={t('settings.providers.useOn', '{{provider}} on {{computer}}', {
              provider: `${provider.name}, ${account.name}`,
              computer: computer.name
            })}
            onCheckedChange={(on) => onTurn(computer.id, on)}
          />
        </div>
      ))}
    </div>
  )
}

/** Only where a test can no longer prove who answers. */
function GoOnAnyway({
  provider,
  computers,
  wording,
  disabled,
  onGoOn
}: {
  provider: ManagedInferenceProvider
  computers: ProviderComputer[]
  wording: ProviderWording
  disabled: boolean
  onGoOn: (computerIds: string[]) => void
}): React.JSX.Element | null {
  const { t } = wording
  if (computers.length === 0) {
    return null
  }
  return (
    <ProviderConfirm
      label={t('settings.providers.goOn.button', 'Go on anyway')}
      title={t('settings.providers.goOn.title', 'Go on without proof?')}
      about={t(
        'settings.providers.goOn.about',
        '{{name}} does not say who answers. Work may start again on {{computers}}, and stops as soon as something else shows up.',
        {
          name: provider.name,
          computers: new Intl.ListFormat(wording.locale).format(computers.map(({ name }) => name))
        }
      )}
      confirm={t('settings.providers.goOn.button', 'Go on anyway')}
      disabled={disabled}
      onConfirm={() => onGoOn(computers.map(({ id }) => id))}
    />
  )
}

export function ProviderAccountRow({
  provider,
  account,
  actions,
  wording,
  startsOpen
}: {
  provider: ManagedInferenceProvider
  account: ProviderAccountView
  actions: ProviderAccountActions
  wording: ProviderWording
  startsOpen: boolean
}): React.JSX.Element {
  const t = useTranslate()
  const [open, setOpen] = useState(() => rememberedFold(account.id) ?? startsOpen)
  const [replacing, setReplacing] = useState(false)
  const [draftName, setDraftName] = useState<string | null>(null)
  const [busy, setBusy] = useState<string | null>(null)
  const [failure, setFailure] = useState<string | null>(null)
  const { computers } = account
  const testable = computers.filter(canTest)
  const holding = computers.filter(({ state }) => state === 'saved' || state === 'unreadable')
  const summary = accountSummary(account, provider, wording)
  const limits = accountLimitWords(account, provider.name, wording)
  const ultraFastUntil =
    Math.max(
      0,
      ...computers.map(({ state, account: known }) =>
        state === 'saved' ? (known?.ultraFastUntil ?? 0) : 0
      )
    ) || null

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
  const rename = (): void => {
    const name = draftName?.trim()
    setDraftName(null)
    if (name && name !== account.name) {
      void run('name', () => actions.rename(account.id, name))
    }
  }
  return (
    <div className="border-t border-border">
      <button
        type="button"
        aria-expanded={open}
        className="flex w-full items-center gap-3 px-5 py-3 text-left outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset"
        onClick={() => {
          setOpen(!open)
          rememberFold(account.id, !open)
        }}
      >
        <span className="min-w-0 flex-1">
          <span className="block truncate text-[13px] font-medium">{account.name}</span>
          <span className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-0.5">
            <span
              className={cn(
                'block text-xs',
                summary.bad ? 'text-destructive' : 'text-muted-foreground'
              )}
            >
              {summary.text}
            </span>
            <UltraFastUntilMark until={ultraFastUntil} />
          </span>
        </span>
        <ChevronDown
          aria-hidden
          className={cn('size-3 shrink-0 text-muted-foreground', !open && '-rotate-90')}
        />
      </button>
      <Collapse open={open}>
        {limits ? <p className="px-5 pb-2 text-xs text-muted-foreground">{limits}</p> : null}
        <AccountComputers
          provider={provider}
          account={account}
          wording={wording}
          busy={busy}
          onTurn={(id, on) =>
            void run(id, () =>
              on ? actions.give(account.id, id) : actions.takeOut(account.id, id)
            )
          }
        />
        {failure ? (
          <p role="alert" className="px-5 pb-2 text-xs text-destructive">
            {failure}
          </p>
        ) : null}
        {replacing ? (
          <ProviderKeyForm
            provider={provider}
            computers={computers}
            name={account.name}
            isNew={false}
            onSave={(input, ids) => actions.save(account.id, input, ids)}
            onClose={() => setReplacing(false)}
          />
        ) : draftName !== null ? (
          <div className="flex gap-2 px-5 py-3">
            <Input
              autoFocus
              aria-label={t('settings.providers.accountName', 'Name of this account')}
              maxLength={40}
              value={draftName}
              onChange={(event) => setDraftName(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === 'Enter') {
                  rename()
                } else if (event.key === 'Escape') {
                  event.stopPropagation()
                  setDraftName(null)
                }
              }}
            />
            <Button onClick={rename}>{t('settings.providers.saveName', 'Save')}</Button>
          </div>
        ) : (
          <div className="flex flex-wrap items-center gap-2 px-5 pt-1 pb-4">
            <ProviderConfirm
              label={t('settings.providers.test.button', 'Test on all computers')}
              title={t('settings.providers.test.title', 'Send {{count}} small paid requests?', {
                count: testable.length,
                defaultValue_one: 'Send {{count}} small paid request?'
              })}
              about={t(
                'settings.providers.test.about',
                'One from {{computers}}, a few words each. This account pays for it, normally far less than a cent.',
                {
                  computers: new Intl.ListFormat(wording.locale).format(
                    testable.map(({ name }) => name)
                  )
                }
              )}
              confirm={t('settings.providers.test.confirm', 'Test')}
              disabled={busy !== null || testable.length === 0}
              onConfirm={() =>
                void run('test', () =>
                  actions.test(
                    account.id,
                    testable.map(({ id }) => id)
                  )
                )
              }
            />
            <GoOnAnyway
              provider={provider}
              computers={computers.filter(needsPerson)}
              wording={wording}
              disabled={busy !== null}
              onGoOn={(ids) => void run('go-on', () => actions.goOn(account.id, ids))}
            />
            <Button
              variant="ghost"
              size="sm"
              disabled={busy !== null}
              onClick={() => setReplacing(true)}
            >
              {t('settings.providers.replaceButton', 'Replace key')}
            </Button>
            <Button
              variant="ghost"
              size="sm"
              disabled={busy !== null}
              onClick={() => setDraftName(account.name)}
            >
              {t('settings.providers.rename', 'Rename')}
            </Button>
            <span className="ml-auto">
              <ProviderConfirm
                label={t('settings.providers.remove', 'Remove')}
                title={t('settings.providers.removeTitle', 'Remove {{name}}?', {
                  name: account.name
                })}
                about={t(
                  'settings.providers.removeAbout',
                  'Its key is taken out of every connected computer. Work that uses this account will not start again. Past use keeps its name.'
                )}
                confirm={t('settings.providers.remove', 'Remove')}
                variant="destructive"
                disabled={busy !== null || holding.length === 0}
                onConfirm={() =>
                  void run('remove', async () => {
                    const failed: string[] = []
                    for (const { id, name } of holding) {
                      // One that fails leaves the key on none of the others.
                      await actions
                        .takeOut(account.id, id)
                        .catch((error: unknown) => failed.push(`${name}: ${errorMessage(error)}`))
                    }
                    if (failed.length > 0) {
                      throw new Error(failed.join(' '))
                    }
                  })
                }
              />
            </span>
          </div>
        )}
      </Collapse>
    </div>
  )
}
