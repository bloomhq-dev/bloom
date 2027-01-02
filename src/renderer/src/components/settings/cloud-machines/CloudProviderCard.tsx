import { useState } from 'react'
import { ExternalLink, MoreHorizontal } from 'lucide-react'
import { CloudKeyForm } from '@/components/cloud-machines/CloudKeyForm'
import { CloudProviderLogo } from '@/components/cloud-machines/CloudProviderLogo'
import { planShort } from '@/components/cloud-machines/cloud-words'
import { askCloud } from '@/components/cloud-machines/use-cloud-machines'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuTrigger
} from '@/components/ui/dropdown-menu'
import { useTranslate } from '@/i18n/use-translate'
import { useConfirmationDialog } from '@/lib/confirmation/confirmation-dialog-context'
import type { CloudProviderView } from '#shared/cloud-machines/cloud-machines'
import { errorMessage } from '#shared/errors/error-message'
import { SettingsGroup } from '../section-layout/SettingsGroup'
import { ClaudeTokenRow } from './ClaudeTokenRow'
import { CloudLimits } from './CloudLimits'
import { CloudNumbers } from './CloudNumbers'
import { CloudSite } from './CloudSite'

export function CloudProviderCard({
  provider,
  running
}: {
  provider: CloudProviderView
  /** How many of its machines are awake. */
  running: number
}): React.JSX.Element {
  // One that nobody tried for real waits until the person asks for it.
  const [isOpen, setIsOpen] = useState(!provider.untried)
  const [site, setSite] = useState<string | null>(null)
  const isRefused = provider.trouble?.kind === 'key'
  const card = (
    <SettingsGroup>
      <Header
        provider={provider}
        onOpenSite={() => setSite(provider.website)}
        onConnect={isOpen ? null : () => setIsOpen(true)}
      />
      {(provider.connected ? isRefused : isOpen) ? (
        <div data-settings-row="" className="py-4">
          <CloudKeyForm provider={provider} onOpenKeyPage={setSite} />
        </div>
      ) : null}
      {provider.connected ? (
        <>
          {provider.account ? <CloudNumbers provider={provider} running={running} /> : null}
          <CloudLimits provider={provider} />
          {provider.id === 'instabox' ? <ClaudeTokenRow provider={provider} /> : null}
        </>
      ) : null}
    </SettingsGroup>
  )
  return (
    <div className="@container/cloud-site">
      <div
        className={
          site
            ? 'grid grid-cols-[minmax(0,1fr)] gap-3.5 @3xl/cloud-site:grid-cols-[minmax(0,1fr)_minmax(0,1.05fr)]'
            : undefined
        }
      >
        {card}
        {site ? <CloudSite key={site} url={site} onClose={() => setSite(null)} /> : null}
      </div>
    </div>
  )
}

function Header({
  provider,
  onOpenSite,
  onConnect
}: {
  provider: CloudProviderView
  onOpenSite: () => void
  /** Null once the field is there. */
  onConnect: (() => void) | null
}): React.JSX.Element {
  const t = useTranslate()
  const [why, setWhy] = useState<string | null>(null)
  const { name, connected, trouble, untried } = provider
  const problem =
    why ??
    (trouble?.kind === 'key'
      ? t(
          'cloudMachines.settings.keyRefusedText',
          '{{name}} refuses the key. Your machines stay as they are; give a new key here.',
          { name }
        )
      : trouble?.text)
  const words = connected
    ? planShort(provider, t)
    : untried
      ? t('cloudMachines.settings.untried', 'Not tried for real yet')
      : t(
          'cloudMachines.settings.about',
          'Your code goes to their machines, and you pay {{name}}, not Bloom.',
          { name }
        )
  return (
    <div data-settings-row="" className="flex flex-wrap items-center gap-x-3 gap-y-2 py-4">
      <CloudProviderLogo id={provider.id} size="lg" />
      <div className="min-w-0 flex-1 basis-48">
        <h3 className="flex flex-wrap items-baseline gap-x-2.5 text-settings-heading font-semibold">
          {name}
          {connected && !trouble ? (
            <span className="inline-flex items-center gap-1.5 text-xs font-medium text-status-success">
              <span className="size-1.5 rounded-full bg-current" aria-hidden />
              {t('cloudMachines.settings.connected', 'Connected')}
            </span>
          ) : null}
        </h3>
        {problem ? (
          <p role="alert" className="text-xs text-destructive">
            {problem}
          </p>
        ) : (
          <p className="text-xs text-muted-foreground">{words}</p>
        )}
      </div>
      {connected ? (
        <div className="flex items-center gap-1">
          <Button variant="outline" size="sm" onClick={onOpenSite}>
            <ExternalLink className="size-3.5" />
            {t('cloudMachines.settings.open', 'Open {{name}}', { name })}
          </Button>
          <KeyMenu provider={provider} onFailed={setWhy} />
        </div>
      ) : onConnect ? (
        <Button variant="outline" size="sm" onClick={onConnect}>
          {t('cloudMachines.settings.connect', 'Connect')}
        </Button>
      ) : null}
    </div>
  )
}

function KeyMenu({
  provider,
  onFailed
}: {
  provider: CloudProviderView
  onFailed: (why: string | null) => void
}): React.JSX.Element {
  const t = useTranslate()
  const confirm = useConfirmationDialog()
  const { id, name, account } = provider
  const takeAway = async (): Promise<void> => {
    onFailed(null)
    const isSure = await confirm({
      title: t('cloudMachines.settings.takeAwayTitle', 'Take away the key of {{name}}?', { name }),
      description: t(
        'cloudMachines.settings.takeAwayText',
        'Bloom forgets it. Machines stay at {{name}} with their work and their cost, and the key itself lives on until you delete it there.',
        { name }
      ),
      confirmLabel: t('cloudMachines.settings.takeAwayYes', 'Take away'),
      confirmVariant: 'destructive'
    })
    if (isSure) {
      await askCloud('cloudMachines.disconnect', { provider: id })
    }
  }
  return (
    <DropdownMenu modal={false}>
      <DropdownMenuTrigger asChild>
        <Button
          variant="ghost-muted"
          size="icon-sm"
          aria-label={t('cloudMachines.settings.more', 'More about {{name}}', { name })}
        >
          <MoreHorizontal className="size-4" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        {account ? <DropdownMenuLabel>{account.label}</DropdownMenuLabel> : null}
        <DropdownMenuItem
          variant="destructive"
          onSelect={() => void takeAway().catch((error: unknown) => onFailed(errorMessage(error)))}
        >
          {t('cloudMachines.settings.takeAway', 'Take the key away')}
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
