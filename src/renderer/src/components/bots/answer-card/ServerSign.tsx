// Where a worker runs, said only of another computer: a small sign in a list, a line in a card.
import { Moon, Server, ServerOff } from 'lucide-react'
import { LoadingSpinner } from '@/components/ui/LoadingSpinner'
import { useTranslate, type Translate } from '@/i18n/use-translate'
import { cn } from '@/lib/class-names'
import { useNowSnapshot } from '@/lib/window-activity/use-now'
import { getLocalExecutionHostLabel } from '#shared/execution-host/execution-host'
import { dayOf, useFinishedWorkerTime } from '../work/finished-worker-time'
import type { WorkerServer } from './worker-server'

/** In a list, for its tooltip and for a screen reader. */
export function serverSignWords({ name, contact }: WorkerServer, t: Translate): string {
  const server = name ?? t('bots.server.unnamed', 'another computer')
  switch (contact) {
    case 'on':
      return t('bots.server.on', 'On {{server}}', { server })
    case 'connecting':
      return t('bots.server.connecting', 'On {{server}}, connecting', { server })
    case 'asleep':
      return t('bots.server.asleep', 'On {{server}}, asleep', { server })
    case 'off':
      return t('bots.server.off', 'On {{server}}, which cannot be reached', { server })
  }
}

function ServerGlyph({
  contact,
  className
}: {
  contact: WorkerServer['contact']
  className?: string
}): React.JSX.Element {
  const look = cn('size-3 shrink-0 text-muted-foreground', className)
  switch (contact) {
    case 'on':
      return <Server aria-hidden className={look} />
    case 'connecting':
      return <LoadingSpinner className={cn('size-3 shrink-0', className)} />
    case 'asleep':
      return <Moon aria-hidden className={look} />
    case 'off':
      return <ServerOff aria-hidden className={look} />
  }
}

export function ServerSign({ server }: { server: WorkerServer }): React.JSX.Element {
  const words = serverSignWords(server, useTranslate())
  return (
    <span
      data-server-sign={server.contact}
      title={words}
      className="inline-flex shrink-0 items-center"
    >
      <ServerGlyph contact={server.contact} />
      <span className="sr-only">{words}</span>
    </span>
  )
}

/** In a card. `workerHeardAt`: when the worker itself last said something; `isWorking`: something goes on there. */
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
  const words = serverSignWords(server, t)
  if (isOff) {
    return !heardAt
      ? words
      : dayOf(heardAt) === today
        ? t('bots.server.lastWordAt', '{{words}}. Last word at {{time}}', { words, time })
        : t('bots.server.lastWordOn', '{{words}}. Last word {{day}}', { words, day: time })
  }
  if (server.contact !== 'on' || !server.goesOn || !isWorking) {
    return words
  }
  return getLocalExecutionHostLabel() === 'Local Mac'
    ? t('bots.server.goesOnMac', '{{words}}, goes on when this Mac is off', { words })
    : t('bots.server.goesOn', '{{words}}, goes on when this computer is off', { words })
}

export function ServerLine({
  server,
  ...when
}: { server: WorkerServer } & Parameters<typeof useServerWords>[1]): React.JSX.Element {
  return (
    <div
      data-server-line={server.contact}
      className="flex items-start gap-1.5 text-xs leading-4 text-muted-foreground"
    >
      <ServerGlyph contact={server.contact} className="mt-0.5" />
      <span className="min-w-0 [overflow-wrap:anywhere]">{useServerWords(server, when)}</span>
    </div>
  )
}
