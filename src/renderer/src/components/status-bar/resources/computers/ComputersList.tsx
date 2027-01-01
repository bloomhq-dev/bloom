import { useEffect, useRef, useState, useSyncExternalStore, type KeyboardEvent } from 'react'
import { Laptop, Server } from 'lucide-react'
import { useFinishedWorkerTime } from '@/components/bots/work/finished-worker-time'
import { noHostsMatchLabel } from '@/components/host-picker/host-picker-copy'
import { HostListOverflowNote } from '@/components/host-picker/HostListOverflowNote'
import { HostListSearchField } from '@/components/host-picker/HostListSearchField'
import { useBoundedHostRows } from '@/components/host-picker/use-bounded-host-rows'
import { useTranslate, type Translate } from '@/i18n/use-translate'
import { cn } from '@/lib/class-names'
import type { ExecutionHostId } from '#shared/execution-host/execution-host'
import { useComputerVitals } from '../computer/use-computer-vitals'
import { RESOURCE_LIST_CLS } from '../popover/resource-usage-metrics'
import { ComputerBar } from './ComputerBar'
import { ComputerDetails } from './ComputerDetails'
import {
  heardAtOf,
  numbersOfComputer,
  serversToAsk,
  stateOfComputer,
  type ComputerNumber,
  type ComputerNumbers,
  type ComputerState
} from './computer-numbers'
import { moveBetweenComputerLines } from './computer-line-keys'
import { readSamePairs, subscribeToSamePairs, type ServerPair } from './same-computer'
import { useAskServers, useServerLoads } from './server-loads'
import { useComputers, type Computer } from './use-computers'
import type { UsePlace } from './uses-most'

// Under 21rem the bars make room, so the names stay readable.
const COLUMNS =
  'grid grid-cols-[16px_minmax(0,1fr)_repeat(3,52px)] items-center gap-x-1.5 @min-[21rem]/computers:grid-cols-[16px_minmax(0,1fr)_repeat(3,64px)] @min-[21rem]/computers:gap-x-2.5'

/** A pair found while the pointer is on the list waits until it leaves, so no line moves under it. */
function useShownPairs(list: React.RefObject<HTMLElement | null>): {
  pairs: readonly ServerPair[]
  show: () => void
} {
  const found = useSyncExternalStore(subscribeToSamePairs, readSamePairs)
  const [pairs, setPairs] = useState(found)
  useEffect(() => {
    if (!list.current?.matches(':hover')) {
      setPairs(found)
    }
  }, [found, list])
  return { pairs, show: () => setPairs(found) }
}

/** Every computer on one line; a click opens what it does now, under its line. */
export function ComputersList({
  active,
  followed,
  focusHostId,
  onGo,
  onLeave
}: {
  /** Nothing is read while false. */
  active: boolean
  followed: { hostId: ExecutionHostId | null; label: string | null }
  /** Coming back from everything of one server, its line has the focus. */
  focusHostId: ExecutionHostId | null
  onGo: (place: UsePlace) => void
  /** Settings open; this closes. */
  onLeave: () => void
}): React.JSX.Element {
  const t = useTranslate()
  const list = useRef<HTMLDivElement>(null)
  const { pairs, show } = useShownPairs(list)
  const computers = useComputers(followed, pairs)
  const focused = computers.find(({ servers }) =>
    servers.some(({ hostId }) => hostId === focusHostId)
  )
  // With one computer there is nothing to choose, so it stands open.
  const [picked, setPicked] = useState<string | null | undefined>(focused?.id)
  const openId = picked === undefined && computers.length === 1 ? computers[0].id : picked
  const rows = useBoundedHostRows(computers, new Set(openId ? [openId] : []))
  const loads = useServerLoads()
  useAskServers(
    active ? serversToAsk(computers, new Set(rows.shown.map(({ id }) => id)), loads) : []
  )
  const vitals = useComputerVitals()
  return (
    <div
      ref={list}
      className="@container/computers flex min-h-0 flex-1 flex-col"
      onPointerLeave={show}
      onKeyDown={(event: KeyboardEvent<HTMLDivElement>) => moveBetweenComputerLines(event)}
    >
      {rows.searchable && <HostListSearchField value={rows.query} onChange={rows.setQuery} />}
      <div
        aria-hidden
        className={cn(COLUMNS, 'shrink-0 px-3.5 pt-2 text-2xs text-muted-foreground')}
      >
        <span className="col-start-3">{t('resourceManager.computer.cpu', 'CPU')}</span>
        <span className="truncate">{t('resourceManager.memory', 'Memory')}</span>
        <span className="truncate">{t('resourceManager.computer.disk', 'Disk')}</span>
      </div>
      <div data-resource-list="" className={cn(RESOURCE_LIST_CLS, 'min-h-0 flex-1 pt-0.5 pb-1.5')}>
        {rows.shown.length === 0 && (
          <p className="px-2.5 py-3 text-xs text-muted-foreground">{noHostsMatchLabel(t)}</p>
        )}
        {rows.shown.map((computer) => (
          <ComputerLine
            key={computer.id}
            computer={computer}
            state={stateOfComputer(computer, loads)}
            numbers={numbersOfComputer(computer, loads, vitals)}
            active={active}
            autoFocus={focused?.id === computer.id}
            isOpen={openId === computer.id}
            onToggle={() => setPicked(openId === computer.id ? null : computer.id)}
            onGo={onGo}
            onLeave={onLeave}
          />
        ))}
      </div>
      <HostListOverflowNote hiddenCount={rows.hiddenCount} />
    </div>
  )
}

const stateWords = (state: ComputerState, since: string, t: Translate): string | null => {
  switch (state) {
    case 'on':
      return null
    case 'off':
      return since
        ? t('resourceManager.computers.offSince', 'Off since {{time}}', { time: since })
        : t('resourceManager.computers.off', 'Off')
    case 'connecting':
      return t('runtime.health.connecting', 'Connecting')
    case 'needs-update':
      return t('auto.components.settings.serverList.needsUpdate', 'Needs update')
    case 'not-shared':
      return t('resourceManager.computers.notShared', 'Not shared with you')
    case 'not-answering':
      return t('resourceManager.computers.notAnswering', 'Does not answer')
  }
}

function ComputerLine({
  computer,
  state,
  numbers,
  active,
  autoFocus,
  isOpen,
  onToggle,
  onGo,
  onLeave
}: {
  computer: Computer
  state: ComputerState
  numbers: ComputerNumbers
  active: boolean
  autoFocus: boolean
  isOpen: boolean
  onToggle: () => void
  onGo: (place: UsePlace) => void
  onLeave: () => void
}): React.JSX.Element {
  const t = useTranslate()
  const since = useFinishedWorkerTime(state === 'off' ? heardAtOf(computer) : undefined)
  const words = stateWords(state, since, t)
  const Icon = computer.isThis ? Laptop : Server
  return (
    <div>
      <button
        type="button"
        data-computer-line={computer.id}
        aria-expanded={isOpen}
        autoFocus={autoFocus}
        onClick={onToggle}
        className={cn(
          COLUMNS,
          'w-full rounded-md px-2.5 py-1.5 text-left text-[13px] transition-colors hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none focus-visible:ring-inset'
        )}
      >
        <Icon className="size-4 text-muted-foreground" strokeWidth={1.5} aria-hidden />
        <span
          className={cn('truncate font-semibold', words && 'text-muted-foreground')}
          // Only a name that is cut off has more to say.
          onPointerEnter={({ currentTarget }) => {
            currentTarget.title =
              currentTarget.scrollWidth > currentTarget.clientWidth ? computer.label : ''
          }}
        >
          {computer.label}
        </span>
        {words ? (
          <span className="col-span-3 truncate text-right text-xs text-muted-foreground">
            {words}
          </span>
        ) : (
          <>
            <NumberCell
              name={t('resourceManager.computer.cpu', 'CPU')}
              number={numbers.cpu}
              kind="busy"
            />
            <NumberCell
              name={t('resourceManager.memory', 'Memory')}
              number={numbers.memory}
              kind="full"
            />
            <NumberCell
              name={t('resourceManager.computer.disk', 'Disk')}
              number={numbers.disk}
              kind="full"
            />
          </>
        )}
      </button>
      {isOpen && (
        <ComputerDetails
          computer={computer}
          state={state}
          numbers={numbers}
          active={active}
          onGo={onGo}
          onLeave={onLeave}
        />
      )}
    </div>
  )
}

function NumberCell({
  name,
  number,
  kind
}: {
  name: string
  number: ComputerNumber
  kind: 'busy' | 'full'
}): React.JSX.Element {
  const t = useTranslate()
  const unknown = t('resourceManager.computers.unknown', 'Not known for this version')
  const percent = `${number.percent ?? 0}%`
  return (
    <span className="flex items-center gap-1.5 text-xs tabular-nums">
      <span className="sr-only">{`, ${name} `}</span>
      <ComputerBar number={number} className="hidden min-w-0 flex-1 @min-[21rem]/computers:block" />
      {number.why === 'unknown' ? (
        <span
          className="ml-auto w-8 shrink-0 text-right text-muted-foreground"
          title={unknown}
          aria-label={unknown}
        >
          –
        </span>
      ) : number.isHigh ? (
        <span className="ml-auto shrink-0 font-medium whitespace-nowrap text-status-warning-text">
          {kind === 'busy'
            ? t('resourceManager.computers.percentBusy', '{{percent}} busy', { percent })
            : t('resourceManager.computers.percentFull', '{{percent}} full', { percent })}
        </span>
      ) : (
        <span className="ml-auto w-8 shrink-0 text-right">
          {number.why === 'waiting' ? '' : percent}
        </span>
      )}
    </span>
  )
}
