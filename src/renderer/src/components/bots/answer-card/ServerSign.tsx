// Where a worker runs: in a card always one line, in a list a small sign for another computer only.
import { Laptop, Moon, Server, ServerOff } from 'lucide-react'
import { isPairedWebClientWindow } from '@/app-shell/chrome/desktop-window-chrome'
import { CloudProviderLogo } from '@/components/cloud-machines/CloudProviderLogo'
import { LoadingSpinner } from '@/components/ui/LoadingSpinner'
import { useTranslate, type Translate } from '@/i18n/use-translate'
import { cn } from '@/lib/class-names'
import { useNowSnapshot } from '@/lib/window-activity/use-now'
import { getLocalExecutionHostLabel } from '#shared/execution-host/execution-host'
import { dayOf, useFinishedWorkerTime } from '../work/finished-worker-time'
import type { WorkerServer } from './worker-server'

/** In a list, for its tooltip and for a screen reader. */
export function serverSignWords(
  { name, contact }: WorkerServer,
  t: Translate,
  isWorking = false
): string {
  const server = name ?? t('bots.server.unnamed', 'another computer')
  switch (contact) {
    case 'on':
      return isWorking
        ? t('bots.server.runsOn', 'Runs on {{server}}', { server })
        : t('bots.server.on', 'On {{server}}', { server })
    case 'connecting':
      return t('bots.server.connecting', 'On {{server}}, connecting', { server })
    case 'asleep':
      return t('bots.server.asleep', 'On {{server}}, asleep', { server })
    case 'off':
      return t('bots.server.off', 'On {{server}}, which cannot be reached', { server })
  }
}

/** For its tooltip and a screen reader; nothing where its work stops with this computer. */
export function serverKeepsRunning(
  { contact, goesOn }: WorkerServer,
  t: Translate,
  isWorking: boolean
): string {
  return !isWorking || !goesOn || contact !== 'on'
    ? ''
    : getLocalExecutionHostLabel() === 'Local Mac'
      ? t('bots.server.keepsRunningMac', 'Keeps running when your Mac is off')
      : t('bots.server.keepsRunning', 'Keeps running when your computer is off')
}

export function ServerGlyph({
  server: { contact, cloud },
  className
}: {
  server: Pick<WorkerServer, 'contact' | 'cloud'>
  className?: string
}): React.JSX.Element {
  const look = cn('size-3 shrink-0 text-muted-foreground', className)
  switch (contact) {
    case 'on':
      return cloud ? (
        <CloudProviderLogo id={cloud} size="xs" className={cn('size-3', className)} />
      ) : (
        <Server aria-hidden className={look} />
      )
    case 'connecting':
      return <LoadingSpinner className={cn('size-3 shrink-0', className)} />
    case 'asleep':
      return <Moon aria-hidden className={look} />
    case 'off':
      return <ServerOff aria-hidden className={look} />
  }
}

export function ServerSign({
  server,
  isWorking = false
}: {
  server: WorkerServer
  /** Its work is not over. */
  isWorking?: boolean
}): React.JSX.Element {
  const t = useTranslate()
  const words = [serverSignWords(server, t, isWorking), serverKeepsRunning(server, t, isWorking)]
    .filter(Boolean)
    .join('. ')
  return (
    <span
      data-server-sign={server.contact}
      title={words}
      className="inline-flex shrink-0 items-center"
    >
      <ServerGlyph server={server} />
      <span className="sr-only">{words}</span>
    </span>
  )
}

/** In a card. `workerHeardAt`: when the worker itself last said something; `isWorking`: its work is not over. */
function useServerWords(
  server: WorkerServer | null,
  { isWorking, workerHeardAt }: { isWorking: boolean; workerHeardAt?: number }
): string {
  const t = useTranslate()
  const isOff = server?.contact === 'off'
  const heardAt = Math.max(server?.heardAt ?? 0, workerHeardAt ?? 0) || undefined
  const time = useFinishedWorkerTime(isOff ? heardAt : undefined)
  const today = useNowSnapshot(60_000, dayOf, isOff)
  if (!server) {
    return ''
  }
  const words = serverSignWords(server, t, isWorking)
  if (isOff) {
    return !heardAt
      ? words
      : dayOf(heardAt) === today
        ? t('bots.server.lastWordAt', '{{words}}. Last word at {{time}}', { words, time })
        : t('bots.server.lastWordOn', '{{words}}. Last word {{day}}', { words, day: time })
  }
  return words
}

/** In a card: the other computer, else this one. */
export function PlaceLine({
  server,
  ...when
}: { server: WorkerServer | null } & Parameters<typeof useServerWords>[1]): React.JSX.Element {
  return server ? <ServerLine server={server} {...when} /> : <HereLine {...when} />
}

/** What the computer in front of the person is called, and its sign. */
export function thisComputer(t: Translate): {
  name: string
  Icon: typeof Laptop
  isServer: boolean
  isMac: boolean
} {
  // A browser's "here" is the server it shows.
  const isServer = isPairedWebClientWindow()
  const isMac = !isServer && getLocalExecutionHostLabel() === 'Local Mac'
  const computer = isServer
    ? t('bots.server.thisServer', 'this server')
    : isMac
      ? t('bots.server.thisMac', 'this Mac')
      : t('bots.server.thisComputer', 'this computer')
  return { name: computer, Icon: isServer ? Server : Laptop, isServer, isMac }
}

function HereLine({ isWorking }: { isWorking: boolean }): React.JSX.Element {
  const t = useTranslate()
  const { name: computer, Icon, isServer, isMac } = thisComputer(t)
  // A sleeping computer holds its workers still; they go on when it wakes.
  const pauses =
    isServer || !isWorking
      ? ''
      : isMac
        ? t('bots.server.pausesMac', 'Pauses while this Mac sleeps')
        : t('bots.server.pauses', 'Pauses while this computer sleeps')
  return (
    <div
      data-server-line="here"
      title={pauses || undefined}
      className="flex items-start gap-1.5 text-xs leading-4 text-muted-foreground"
    >
      <Icon aria-hidden className="mt-0.5 size-3 shrink-0" />
      <span className="min-w-0 [overflow-wrap:anywhere]">
        {isWorking
          ? t('bots.server.runsOn', 'Runs on {{server}}', { server: computer })
          : t('bots.server.on', 'On {{server}}', { server: computer })}
      </span>
      {pauses ? <span className="sr-only">{pauses}</span> : null}
    </div>
  )
}

function ServerLine({
  server,
  ...when
}: { server: WorkerServer } & Parameters<typeof useServerWords>[1]): React.JSX.Element {
  const keeps = serverKeepsRunning(server, useTranslate(), when.isWorking)
  return (
    <div
      title={keeps || undefined}
      data-server-line={server.contact}
      className="flex items-start gap-1.5 text-xs leading-4 text-muted-foreground"
    >
      <ServerGlyph server={server} className="mt-0.5" />
      <span className="min-w-0 [overflow-wrap:anywhere]">{useServerWords(server, when)}</span>
      {keeps ? <span className="sr-only">{keeps}</span> : null}
    </div>
  )
}
