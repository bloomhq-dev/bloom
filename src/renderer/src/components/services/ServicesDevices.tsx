// Who else may: programs outside Bloom, and which paired devices may choose on this page. A bot can pair one by command, so a device that did
// not get its link in a window of Bloom waits here until the owner allows it.
import { Fragment, useCallback, useEffect, useMemo, useState } from 'react'
import { Smartphone } from 'lucide-react'
import { toast } from 'sonner'
import { botToolErrorMessage } from '@/components/bots/tools/bot-tools-client'
import { useBotHostLabel } from '@/components/bots/hosts/use-bot-host-label'
import { Switch } from '@/components/ui/switch'
import { useIntlLocale, useTranslate } from '@/i18n/use-translate'
import { botHostTarget } from '@/lib/bot-hosts'
import { onBotsChanged } from '@/lib/bots-changed-window-event'
import { callRuntimeRpc } from '@/runtime/rpc/calls/runtime-rpc-call'
import type { Bot } from '#shared/bot-types'
import type { BotServicesDevices } from '#shared/bots/services/bot-services'
import type { ExecutionHostId } from '#shared/execution-host/execution-host'

type ByHost = ReadonlyMap<ExecutionHostId, BotServicesDevices>
type Change = (
  hostId: ExecutionHostId,
  change: { allow: { id: string; may: boolean } } | { outside: boolean }
) => Promise<void>

/** By computer; one that is older or away is not in it. */
export function useServicesDevices(bots: readonly Bot[]): { byHost: ByHost; change: Change } {
  const [byHost, setByHost] = useState<ByHost>(new Map())
  const hosts = [...new Set(bots.map(({ hostId }) => hostId))].join('\n')
  const put = useCallback((hostId: ExecutionHostId, answer: BotServicesDevices): void => {
    setByHost((known) => new Map(known).set(hostId, answer))
  }, [])
  useEffect(() => {
    // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: joined from host ids just above.
    const ids = hosts.split('\n').filter(Boolean) as ExecutionHostId[]
    let isOpen = true
    const read = (hostId: ExecutionHostId): Promise<void> =>
      callRuntimeRpc(botHostTarget(hostId), 'bots.services.devices', {}).then(
        (answer) => {
          if (isOpen) {
            put(hostId, answer)
          }
        },
        () => undefined
      )
    for (const hostId of ids) {
      void read(hostId)
    }
    const stop = onBotsChanged((hostId) => ids.includes(hostId) && void read(hostId), undefined, {
      kinds: ['settings']
    })
    return () => {
      isOpen = false
      stop()
    }
  }, [hosts, put])
  const change = useCallback<Change>(
    async (hostId, next) =>
      put(hostId, await callRuntimeRpc(botHostTarget(hostId), 'bots.services.devices', next)),
    [put]
  )
  return useMemo(() => ({ byHost, change }), [byHost, change])
}

function useComputer(hostId: ExecutionHostId): string {
  const t = useTranslate()
  return useBotHostLabel(hostId) ?? t('services.thisComputer', 'this computer')
}

function MayNot({ hostId }: { hostId: ExecutionHostId }): React.JSX.Element {
  const t = useTranslate()
  const computer = useComputer(hostId)
  return (
    <p className="rounded-lg border border-border px-3.5 py-2.5 text-[13px]">
      {t(
        'services.devices.mayNot',
        'Here you can look, but not choose yet for the bots on {{computer}}. Allow this device on the page Services there, or on a device that may choose already.',
        { computer }
      )}
    </p>
  )
}

export function ServicesMayNot({ byHost }: { byHost: ByHost }): React.JSX.Element | null {
  const closed = [...byHost].filter(([, { may }]) => !may)
  return closed.length === 0 ? null : (
    <div className="flex flex-col gap-2 pt-4">
      {closed.map(([hostId]) => (
        <MayNot key={hostId} hostId={hostId} />
      ))}
    </div>
  )
}

function OutsidePrograms({
  hostId,
  on,
  change
}: {
  hostId: ExecutionHostId
  on: boolean
  change: Change
}): React.JSX.Element {
  const t = useTranslate()
  const [isSaving, setSaving] = useState(false)
  const computer = useComputer(hostId)
  const title = t('services.outsidePrograms.title', 'Programs outside Bloom on {{computer}}', {
    computer
  })
  return (
    <section className="mt-5 flex items-start gap-3 rounded-lg border border-border px-3.5 py-2.5">
      <div className="min-w-0 flex-1">
        <h2 className="text-[13px] font-medium">{title}</h2>
        <p className="pt-0.5 text-xs text-muted-foreground">
          {t(
            'services.outsidePrograms.text',
            'For an app such as Cursor that uses the services you keep in Bloom. Off at first; it was on already if Bloom kept its services in the settings of Cursor, Grok, Droid or Antigravity. While it is on, a bot can get those services this way too, past its choices here.'
          )}
        </p>
      </div>
      <Switch
        checked={on}
        disabled={isSaving}
        aria-label={title}
        onCheckedChange={(next) => {
          setSaving(true)
          void change(hostId, { outside: next })
            .catch((error: unknown) => toast.error(botToolErrorMessage(error)))
            .finally(() => setSaving(false))
        }}
      />
    </section>
  )
}

function DevicesOf({
  hostId,
  devices,
  change
}: {
  hostId: ExecutionHostId
  devices: BotServicesDevices['devices']
  change: Change
}): React.JSX.Element {
  const t = useTranslate()
  const locale = useIntlLocale()
  const [saving, setSaving] = useState<string | null>(null)
  const computer = useComputer(hostId)
  const date = new Intl.DateTimeFormat(locale, { dateStyle: 'medium' })
  return (
    <section className="pt-5">
      <h2 className="text-[13px] font-medium text-muted-foreground">
        {t('services.devices.title', 'Who may choose for the bots on {{computer}}', { computer })}
      </h2>
      <p className="pt-1 text-xs text-muted-foreground">
        {t(
          'services.devices.text',
          'You, in Bloom on that computer, and the devices that are on here; only they can delete a bot there too. Turn on only what you paired yourself: a bot can pair one by command, under any name.'
        )}
      </p>
      <ul className="mt-2 divide-y divide-border rounded-lg border border-border">
        {devices.map(({ id, name, pairedAt, may, self }) => (
          <li key={id} className="flex items-center gap-3 px-3.5 py-2">
            <Smartphone aria-hidden className="size-4 shrink-0 text-muted-foreground" />
            <div className="min-w-0 flex-1">
              <p className="truncate text-[13px] font-medium">{name}</p>
              <p className="text-xs text-muted-foreground">
                {self
                  ? t('services.devices.self', 'This device')
                  : t('services.devices.paired', 'Paired on {{date}}', {
                      date: date.format(pairedAt)
                    })}
              </p>
            </div>
            <Switch
              checked={may}
              disabled={self || saving !== null}
              aria-label={t('services.devices.switch', '{{device}} may choose', { device: name })}
              onCheckedChange={(next) => {
                setSaving(id)
                void change(hostId, { allow: { id, may: next } })
                  .catch((error: unknown) => toast.error(botToolErrorMessage(error)))
                  .finally(() => setSaving(null))
              }}
            />
          </li>
        ))}
      </ul>
    </section>
  )
}

export function ServicesDevices({
  byHost,
  change
}: {
  byHost: ByHost
  change: Change
}): React.JSX.Element[] {
  return [...byHost].map(([hostId, { devices, outside }]) => (
    <Fragment key={hostId}>
      {outside === undefined ? null : <OutsidePrograms {...{ hostId, on: outside, change }} />}
      {devices.length > 0 ? <DevicesOf {...{ hostId, devices, change }} /> : null}
    </Fragment>
  ))
}
