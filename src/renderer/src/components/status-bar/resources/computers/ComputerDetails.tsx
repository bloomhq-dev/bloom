import { useState } from 'react'
import { ChevronRight } from 'lucide-react'
import { useTranslate } from '@/i18n/use-translate'
import { cn } from '@/lib/class-names'
import { formatMemoryCompact } from '../popover/resource-memory-format'
import { HostRecoveryBlock } from '../popover/resource-usage-host-notice-row'
import { ComputerBar } from './ComputerBar'
import type { ComputerNumber, ComputerNumbers, ComputerState } from './computer-numbers'
import { percentOf } from './computer-limits'
import { diskSizeText, memoryOfText } from './computer-size-text'
import type { Computer } from './use-computers'
import { useServerSamples } from './use-server-samples'
import { MOST_LINES, usesMost, type UseLine, type UsePlace } from './uses-most'

const PART =
  '-mx-1.5 flex h-6 min-w-0 items-center gap-2.5 rounded-md px-1.5 text-left transition-colors'
const PART_BUTTON =
  'hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none focus-visible:ring-inset'

/** Under the line of the open computer: its numbers in words, and what uses the most of it now. */
export function ComputerDetails({
  computer,
  state,
  numbers,
  active,
  onGo,
  onLeave
}: {
  computer: Computer
  state: ComputerState
  numbers: ComputerNumbers
  active: boolean
  onGo: (place: UsePlace) => void
  onLeave: () => void
}): React.JSX.Element {
  const t = useTranslate()
  const { servers } = computer
  const [away] = servers
  if (away.environmentId !== null && (state === 'off' || state === 'needs-update')) {
    return (
      <HostRecoveryBlock
        problem={state === 'off' ? 'unreachable' : 'update-required'}
        environmentId={away.environmentId}
        hostLabel={away.label}
        onLeave={onLeave}
        onReconnected={() => {}}
      />
    )
  }
  return (
    <div className="mr-2.5 mb-1.5 ml-9 flex flex-col gap-1.5 pt-0.5 text-xs">
      <Numbers computer={computer} active={active} numbers={numbers} onGo={onGo} />
      {servers.length > 1 && <ServersHere computer={computer} />}
      <div className="flex flex-col">
        {servers.map(({ contact, environmentId, hostId, id, label }) =>
          contact === 'on' ? (
            <button
              key={id}
              type="button"
              data-computer-part=""
              className={cn(PART, PART_BUTTON, 'text-muted-foreground hover:text-foreground')}
              onClick={() => onGo({ to: 'all', hostId })}
            >
              <span className="min-w-0 flex-1 truncate">
                {servers.length > 1 && environmentId !== null
                  ? t('resourceManager.computers.everythingOf', 'Everything of {{name}}', {
                      name: label
                    })
                  : t('resourceManager.computers.everything', 'Everything that runs here')}
              </span>
              <ChevronRight className="size-3 shrink-0" aria-hidden />
            </button>
          ) : servers.length > 1 ? (
            <div key={id} className={cn(PART, 'text-muted-foreground')}>
              <span className="min-w-0 flex-1 truncate">{label}</span>
              <span className="shrink-0">{t('resourceManager.computers.off', 'Off')}</span>
            </div>
          ) : null
        )}
      </div>
    </div>
  )
}

function ServersHere({ computer }: { computer: Computer }): React.JSX.Element {
  const t = useTranslate()
  const { servers, isThis } = computer
  return (
    <p className="mt-0.5 -mb-1 text-muted-foreground">
      {isThis
        ? t('resourceManager.computers.serverHere', 'Also paired as a server')
        : servers.length === 2
          ? t('resourceManager.computers.twoServers', 'Two servers on this computer')
          : t('resourceManager.computers.manyServers', 'Several servers on this computer')}
    </p>
  )
}

function Numbers({
  computer,
  numbers,
  active,
  onGo
}: {
  computer: Computer
  numbers: ComputerNumbers
  active: boolean
  onGo: (place: UsePlace) => void
}): React.JSX.Element {
  const t = useTranslate()
  const { samples, isSettled } = useServerSamples(computer, active)
  const shown = withMemoryOf(numbers, computer, samples[0]?.snapshot.host)
  const { cpu, memory, disk } = shown
  const byMemory = memory.isHigh && !cpu.isHigh
  const lines = usesMost(
    samples,
    byMemory ? 'memory' : 'cpu',
    { cpuPercent: cpu.percent, usedBytes: memory.usedBytes, totalBytes: memory.totalBytes },
    t
  )
  return (
    <>
      <dl className="grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-x-2.5 gap-y-1.5 tabular-nums">
        <NumberLine
          name={t('resourceManager.computer.cpu', 'CPU')}
          number={cpu}
          text={`${cpu.percent}%`}
        />
        <NumberLine
          name={t('resourceManager.memory', 'Memory')}
          number={memory}
          text={memoryOfText(memory.usedBytes ?? 0, memory.totalBytes ?? 0, t)}
        />
        <NumberLine
          name={t('resourceManager.computer.disk', 'Disk')}
          number={disk}
          text={t('resourceManager.computer.diskFree', '{{free}} free', {
            free: diskSizeText(disk.freeBytes ?? 0)
          })}
        />
      </dl>
      <section>
        <h3 className="mt-0.5 mb-0.5 font-normal text-muted-foreground">
          {byMemory
            ? t('resourceManager.computers.mostMemory', 'Uses the most memory now')
            : t('resourceManager.computers.most', 'Uses the most now')}
        </h3>
        {samples.length > 0 ? (
          <MostLines lines={lines} byMemory={byMemory} onGo={onGo} />
        ) : isSettled ? (
          <p className="flex h-6 items-center text-muted-foreground">
            {t('resourceManager.computers.mostUnknown', 'This could not be read')}
          </p>
        ) : (
          // Its usual room, so what stands below does not move when the answer comes.
          <div aria-busy style={{ height: `${(MOST_LINES * 24) / 16}rem` }} />
        )}
      </section>
    </>
  )
}

/** A server too old to tell its load does tell its memory with its processes; not a Mac, which counts it otherwise there. */
function withMemoryOf(
  numbers: ComputerNumbers,
  { servers }: Computer,
  host: { usedMemory: number; totalMemory: number } | undefined
): ComputerNumbers {
  if (numbers.memory.why !== 'unknown' || !host?.usedMemory || servers.some(({ isMac }) => isMac)) {
    return numbers
  }
  return {
    ...numbers,
    memory: {
      percent: percentOf(host.usedMemory, host.totalMemory),
      isHigh: false,
      why: 'read',
      usedBytes: host.usedMemory,
      totalBytes: host.totalMemory
    }
  }
}

function NumberLine({
  name,
  number,
  text
}: {
  name: string
  number: ComputerNumber
  text: string
}): React.JSX.Element {
  const t = useTranslate()
  return (
    <div className="contents">
      <dt className="text-muted-foreground">{name}</dt>
      {number.why === 'unknown' ? (
        <dd className="col-span-2 text-right text-muted-foreground">
          {t('resourceManager.computers.unknown', 'Not known for this version')}
        </dd>
      ) : (
        <>
          <ComputerBar number={number} />
          <dd className={cn('min-w-19 text-right', number.isHigh && 'text-status-warning-text')}>
            {number.why === 'waiting' ? '' : text}
          </dd>
        </>
      )}
    </div>
  )
}

/** While the pointer or the focus is on them the lines keep their place; only the numbers change. */
function MostLines({
  lines,
  byMemory,
  onGo
}: {
  lines: readonly UseLine[]
  byMemory: boolean
  onGo: (place: UsePlace) => void
}): React.JSX.Element {
  const t = useTranslate()
  const [held, setHeld] = useState<readonly UseLine[] | null>(null)
  const shown = held?.map((line) => lines.find(({ id }) => id === line.id) ?? line) ?? lines
  if (shown.length === 0) {
    return (
      <p className="flex h-6 items-center text-muted-foreground">
        {t('resourceManager.computers.calm', 'Nothing uses much now')}
      </p>
    )
  }
  return (
    <div
      className="flex flex-col tabular-nums"
      onPointerEnter={() => setHeld((kept) => kept ?? lines)}
      onPointerLeave={() => setHeld(null)}
      onFocus={() => setHeld((kept) => kept ?? lines)}
      onBlur={() => setHeld(null)}
    >
      {shown.map(({ id, name, cpuPercent, memory, place }) => {
        const content = (
          <>
            <span className="min-w-0 flex-1 truncate">{name}</span>
            <span className="shrink-0">
              {byMemory ? formatMemoryCompact(memory) : `${Math.round(cpuPercent)}%`}
            </span>
          </>
        )
        return place ? (
          <button
            key={id}
            type="button"
            data-computer-part=""
            className={cn(PART, PART_BUTTON)}
            onClick={() => onGo(place)}
          >
            {content}
          </button>
        ) : (
          <div key={id} className={cn(PART, 'text-muted-foreground')}>
            {content}
          </div>
        )
      })}
    </div>
  )
}
