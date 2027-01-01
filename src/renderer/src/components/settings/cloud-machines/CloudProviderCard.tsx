import { errorMessage } from '#shared/errors/error-message'
import { useId, useState } from 'react'
import { ExternalLink } from 'lucide-react'
import { askCloud } from '@/components/cloud-machines/use-cloud-machines'
import { money, planWords } from '@/components/cloud-machines/cloud-words'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { useIntlLocale, useTranslate } from '@/i18n/use-translate'
import {
  MOST_CLOUD_MACHINES,
  SLEEP_AFTER_QUIET_MINUTES,
  type CloudProviderView
} from '#shared/cloud-machines/cloud-machines'
import { SettingsGroup } from '../section-layout/SettingsGroup'
import { SettingsRow } from '../form-controls/SettingsFormControls'
import { ClaudeTokenRow } from './ClaudeTokenRow'

/** What the key should be allowed to do, in the words of the provider's own page. */
const INSTABOX_SCOPES = [
  'machines:read',
  'machines:write',
  'machines:delete',
  'images:read',
  'images:write',
  'images:delete'
]

export function CloudProviderCard({
  provider,
  machines
}: {
  provider: CloudProviderView
  machines: number
}): React.JSX.Element {
  const t = useTranslate()
  const { name } = provider
  return (
    <SettingsGroup
      title={name}
      description={
        provider.untried
          ? t(
              'cloudMachines.settings.untried',
              'Not tried for real yet, only against a copy of it. Start with one small job.'
            )
          : t(
              'cloudMachines.settings.about',
              'A machine of its own for each job. You pay {{name}}, not Bloom.',
              { name }
            )
      }
      action={
        <Button
          variant="ghost-muted"
          size="sm"
          onClick={() => void window.api.shell.openUrl(provider.website)}
        >
          {new URL(provider.website).host}
          <ExternalLink className="size-3.5" />
        </Button>
      }
    >
      {provider.connected ? (
        <>
          <ConnectedRow provider={provider} machines={machines} />
          <LimitsRow
            key={`${provider.limits.maxMachines}:${provider.limits.maxPerMonth}`}
            provider={provider}
          />
          {provider.id === 'instabox' && <ClaudeTokenRow provider={provider} />}
        </>
      ) : (
        <KeyRow provider={provider} />
      )}
    </SettingsGroup>
  )
}

function KeyRow({ provider }: { provider: CloudProviderView }): React.JSX.Element {
  const t = useTranslate()
  const id = useId()
  const [key, setKey] = useState('')
  const [busy, setBusy] = useState(false)
  const [why, setWhy] = useState<string | null>(null)
  const { name } = provider
  const connect = (event: React.FormEvent): void => {
    event.preventDefault()
    setBusy(true)
    setWhy(null)
    askCloud('cloudMachines.connect', { provider: provider.id, key })
      .then(() => setKey(''))
      .catch((error: unknown) => setWhy(errorMessage(error)))
      .finally(() => setBusy(false))
  }
  return (
    <form data-settings-row="" className="space-y-2.5 py-3.5" onSubmit={connect}>
      <label htmlFor={id} className="block text-sm font-medium">
        {t('cloudMachines.settings.key', 'Your key')}
      </label>
      <div className="flex flex-wrap gap-2">
        <Input
          id={id}
          type="password"
          autoComplete="off"
          spellCheck={false}
          value={key}
          className="min-w-48 flex-1"
          aria-invalid={why !== null}
          aria-describedby={`${id}-about`}
          onChange={(event) => setKey(event.target.value)}
        />
        <Button
          type="button"
          variant="outline"
          onClick={() => void window.api.shell.openUrl(provider.keyPage)}
        >
          <ExternalLink className="size-3.5" />
          {t('cloudMachines.settings.makeKey', 'Make a key at {{name}}', { name })}
        </Button>
        <Button type="submit" disabled={busy || key.trim().length < 8}>
          {busy
            ? t('cloudMachines.settings.trying', 'Trying it')
            : t('cloudMachines.settings.connect', 'Connect')}
        </Button>
      </div>
      {why && (
        <p role="alert" className="text-xs text-destructive">
          {why}
        </p>
      )}
      <div id={`${id}-about`} className="space-y-1 text-xs text-muted-foreground">
        {provider.id === 'instabox' && (
          <p>
            {t(
              'cloudMachines.settings.scopes',
              'Choose a restricted key and tick only these, so it cannot touch your account or your card:'
            )}{' '}
            <span className="font-mono text-foreground select-text">
              {INSTABOX_SCOPES.join('  ')}
            </span>
          </p>
        )}
        <p>
          {t(
            'cloudMachines.settings.keyKept',
            'It is kept in the keychain of this computer, goes to {{name}} only, and is never shown again. You take it back on the same page at {{name}}.',
            { name }
          )}
        </p>
      </div>
    </form>
  )
}

function ConnectedRow({
  provider,
  machines
}: {
  provider: CloudProviderView
  machines: number
}): React.JSX.Element {
  const t = useTranslate()
  const locale = useIntlLocale()
  const [open, setOpen] = useState(false)
  const [why, setWhy] = useState<string | null>(null)
  const { name, account, trouble, spent, currency } = provider
  return (
    <SettingsRow
      label={
        trouble?.kind === 'key'
          ? t('cloudMachines.settings.keyRefused', 'The key does not work any more')
          : t('cloudMachines.settings.connected', 'Connected')
      }
      description={
        why ? (
          <span role="alert" className="text-destructive">
            {why}
          </span>
        ) : trouble ? (
          <span className="text-destructive">
            {trouble.kind === 'key'
              ? t(
                  'cloudMachines.settings.keyRefusedText',
                  '{{name}} refuses it. Your machines stay there as they are. Take the key away here and give a new one.',
                  { name }
                )
              : trouble.text}
          </span>
        ) : (
          [
            account?.label,
            t('cloudMachines.settings.machines', '{{count}} machines now', {
              count: machines,
              defaultValue_one: '1 machine now'
            }),
            spent === null
              ? null
              : t('cloudMachines.settings.spent', '{{spent}} this month', {
                  spent: money(spent, currency, locale)
                })
          ]
            .filter(Boolean)
            .join(' · ')
        )
      }
      control={
        <Popover open={open} onOpenChange={setOpen}>
          <PopoverTrigger asChild>
            <Button variant="outline" size="sm">
              {t('cloudMachines.settings.takeAway', 'Take the key away')}
            </Button>
          </PopoverTrigger>
          <PopoverContent align="end" tone="panel" className="w-72">
            <div className="flex flex-col gap-3 p-3">
              <div className="space-y-1">
                <p className="text-sm font-medium">
                  {t('cloudMachines.settings.takeAwayTitle', 'Take away the key of {{name}}?', {
                    name
                  })}
                </p>
                <p className="text-xs text-muted-foreground">
                  {t(
                    'cloudMachines.settings.takeAwayText',
                    'Bloom forgets it. Machines stay at {{name}} with their work and their cost, and the key itself lives on until you delete it there.',
                    { name }
                  )}
                </p>
              </div>
              <div className="flex justify-end gap-2">
                <Button variant="ghost" size="sm" autoFocus onClick={() => setOpen(false)}>
                  {t('cloudMachines.cancel', 'Cancel')}
                </Button>
                <Button
                  variant="destructive"
                  size="sm"
                  onClick={() => {
                    setOpen(false)
                    setWhy(null)
                    askCloud('cloudMachines.disconnect', { provider: provider.id }).catch(
                      (error: unknown) => setWhy(errorMessage(error))
                    )
                  }}
                >
                  {t('cloudMachines.settings.takeAwayYes', 'Take away')}
                </Button>
              </div>
            </div>
          </PopoverContent>
        </Popover>
      }
    />
  )
}

/** At most so many machines and so much a month; saved when the field is left. */
function LimitsRow({ provider }: { provider: CloudProviderView }): React.JSX.Element {
  const t = useTranslate()
  const id = useId()
  const { name, limits, currency } = provider
  const [machines, setMachines] = useState(String(limits.maxMachines))
  const [month, setMonth] = useState(limits.maxPerMonth === null ? '' : String(limits.maxPerMonth))
  const [why, setWhy] = useState<string | null>(null)
  const save = (): void => {
    const maxMachines = Math.round(Number(machines))
    const maxPerMonth = month.trim() === '' ? null : Number(month)
    if (!(maxMachines >= 1 && maxMachines <= MOST_CLOUD_MACHINES)) {
      setWhy(
        t('cloudMachines.settings.badMachines', 'Choose 1 to {{most}} machines.', {
          most: MOST_CLOUD_MACHINES
        })
      )
      return
    }
    if (maxPerMonth !== null && !(maxPerMonth >= 1)) {
      setWhy(
        t('cloudMachines.settings.badMonth', 'Choose an amount of 1 or more, or leave it empty.')
      )
      return
    }
    setWhy(null)
    if (maxMachines !== limits.maxMachines || maxPerMonth !== limits.maxPerMonth) {
      askCloud('cloudMachines.setLimits', {
        provider: provider.id,
        maxMachines,
        maxPerMonth
      }).catch((error: unknown) => setWhy(errorMessage(error)))
    }
  }
  const field = {
    onBlur: save,
    onKeyDown: (event: React.KeyboardEvent) => {
      if (event.key === 'Enter') {
        save()
      }
    },
    className: 'inline-flex h-8 w-16 text-right'
  }
  const plan = planWords(provider, t)
  return (
    <div data-settings-row="" className="space-y-1.5 py-3.5">
      <div className="flex flex-wrap items-center gap-2 text-sm">
        <label htmlFor={`${id}-machines`}>{t('cloudMachines.settings.atMost', 'At most')}</label>
        <Input
          id={`${id}-machines`}
          inputMode="numeric"
          value={machines}
          onChange={(event) => setMachines(event.target.value)}
          {...field}
        />
        <label htmlFor={`${id}-month`}>
          {t('cloudMachines.settings.machinesAnd', 'machines at the same time and {{currency}}', {
            currency: currency === 'EUR' ? '€' : '$'
          })}
        </label>
        <Input
          id={`${id}-month`}
          inputMode="decimal"
          value={month}
          onChange={(event) => setMonth(event.target.value)}
          {...field}
        />
        <span>{t('cloudMachines.settings.aMonth', 'a month')}</span>
      </div>
      {why && (
        <p role="alert" className="text-xs text-destructive">
          {why}
        </p>
      )}
      <p className="text-xs text-muted-foreground">
        {[
          plan,
          t(
            'cloudMachines.settings.limitsText',
            'Above this Bloom starts no new machine; what runs goes on. A machine sleeps after {{minutes}} quiet minutes, never while its agent works. Set a limit at {{name}} too: only that one holds for certain.',
            { minutes: SLEEP_AFTER_QUIET_MINUTES, name }
          )
        ]
          .filter(Boolean)
          .join(' ')}
      </p>
    </div>
  )
}
