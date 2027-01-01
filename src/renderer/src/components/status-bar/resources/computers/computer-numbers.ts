import type { DiskRoom } from '#shared/diagnostics/computer-vitals'
import type { ShownVitals } from '../computer/use-computer-vitals'
import { FULL_PERCENT, percentOf } from './computer-limits'
import { isPairJudged } from './same-computer'
import type { ServerLoad } from './server-loads'
import type { Computer, ComputerServer } from './use-computers'

/** `waiting`: the first reading is on its way. `unknown`: this server does not tell it. */
export type ComputerNumber = {
  percent: number | null
  /** Really getting full, or busy for a while. */
  isHigh: boolean
  why: 'read' | 'waiting' | 'unknown'
}

export type ComputerNumbers = {
  cpu: ComputerNumber
  memory: ComputerNumber & { usedBytes: number | null; totalBytes: number | null }
  disk: ComputerNumber & { freeBytes: number | null }
}

export type ComputerState =
  | 'on'
  | 'connecting'
  | 'off'
  | 'needs-update'
  | 'not-answering'
  | 'not-shared'

const full = (percent: number | null): boolean => percent !== null && percent >= FULL_PERCENT

function numbersFrom(
  cpuPercent: number | null,
  isBusy: boolean,
  memory: { usedBytes: number; totalBytes: number } | null,
  disk: DiskRoom | null,
  why: { cpu: 'waiting' | 'unknown'; memory: 'waiting' | 'unknown'; disk: 'waiting' | 'unknown' }
): ComputerNumbers {
  const used = memory && percentOf(memory.usedBytes, memory.totalBytes)
  const diskUsed = disk && percentOf(disk.totalBytes - disk.freeBytes, disk.totalBytes)
  return {
    cpu: {
      percent: cpuPercent === null ? null : Math.round(cpuPercent),
      isHigh: isBusy,
      why: cpuPercent === null ? why.cpu : 'read'
    },
    memory: {
      percent: used,
      isHigh: full(used),
      why: used === null ? why.memory : 'read',
      usedBytes: memory?.usedBytes ?? null,
      totalBytes: memory?.totalBytes ?? null
    },
    disk: {
      percent: diskUsed,
      isHigh: full(diskUsed),
      why: diskUsed === null ? why.disk : 'read',
      freeBytes: disk?.freeBytes ?? null
    }
  }
}

const isOn = (server: ComputerServer): boolean => server.contact === 'on'

/** The server that speaks for its computer: one that is on, best one that tells the disk too. */
function speakerOf(
  { servers }: Computer,
  loads: ReadonlyMap<string, ServerLoad>
): ComputerServer | undefined {
  const on = servers.filter(isOn)
  return (
    on.find(({ id }) => loads.get(id)?.disk) ??
    on.find(({ id }) => loads.get(id)?.state === 'read') ??
    on[0]
  )
}

/** Which servers to ask: one for each computer, and both of a pair until they were compared. */
export function serversToAsk(
  computers: readonly Computer[],
  /** The ids on screen; the others are not asked. */
  shown: ReadonlySet<string>,
  loads: ReadonlyMap<string, ServerLoad>
): string[] {
  const drawn = computers.filter(({ id }) => shown.has(id))
  const on = drawn.flatMap(({ servers }) => servers.filter(isOn))
  const speakers = new Set(
    drawn.filter(({ isThis }) => !isThis).map((computer) => speakerOf(computer, loads)?.id)
  )
  return on
    .filter(
      ({ id }) =>
        speakers.has(id) || on.some((other) => other.id !== id && !isPairJudged(id, other.id))
    )
    .map(({ id }) => id)
}

export function stateOfComputer(
  computer: Computer,
  loads: ReadonlyMap<string, ServerLoad>
): ComputerState {
  if (computer.isThis) {
    return 'on'
  }
  const { servers } = computer
  if (servers.some(isOn)) {
    const state = loads.get(speakerOf(computer, loads)?.id ?? '')?.state
    return state === 'not-answering' ? state : state === 'refused' ? 'not-shared' : 'on'
  }
  return servers.some(({ contact }) => contact === 'connecting')
    ? 'connecting'
    : servers.some(({ contact }) => contact === 'needs-update')
      ? 'needs-update'
      : 'off'
}

/** When it was last heard; undefined when that is not known. */
export function heardAtOf({ servers }: Computer): number | undefined {
  return Math.max(0, ...servers.map(({ heardAt }) => heardAt ?? 0)) || undefined
}

export function numbersOfComputer(
  computer: Computer,
  loads: ReadonlyMap<string, ServerLoad>,
  vitals: ShownVitals | null
): ComputerNumbers {
  if (computer.isThis) {
    // The same reading as the status bar has, so the two never differ.
    const why = vitals ? 'unknown' : 'waiting'
    return numbersFrom(
      vitals?.cpuPercent ?? null,
      vitals?.isBusy ?? false,
      vitals?.memory ?? null,
      vitals?.disk ?? null,
      { cpu: why, memory: why, disk: why }
    )
  }
  const speaker = speakerOf(computer, loads)
  const load = speaker && loads.get(speaker.id)
  if (!load || load.state !== 'read') {
    const why = load ? 'unknown' : 'waiting'
    return numbersFrom(null, false, null, null, { cpu: why, memory: why, disk: why })
  }
  // A Mac from before the disk was told counts memory another way: what its programs hold seems free there.
  const memory = speaker.isMac && load.disk === undefined ? null : load.memory
  return numbersFrom(load.cpuPercent, load.isBusy, memory, load.disk ?? null, {
    cpu: 'waiting',
    memory: 'unknown',
    disk: 'unknown'
  })
}
