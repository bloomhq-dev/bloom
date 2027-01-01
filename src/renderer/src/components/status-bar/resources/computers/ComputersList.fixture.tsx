import { defineFixture } from '@/component-fixtures/component-fixture'
import { fixtureServers } from '@/component-fixtures/fixture-servers'
import { createCompatibleRuntimeStatusResponse } from '@/runtime/rpc/testing/runtime-compatibility-test-fixture'
import type { AppState } from '@/store/types'
import { chatPaneKey } from '#shared/agent-session/view/chat-pane-address'
import type { ComputerVitals } from '#shared/diagnostics/computer-vitals'
import type { HostLoad } from '#shared/diagnostics/host-load'
import type { ChatAgentMemory, MemorySnapshot } from '#shared/diagnostics/process-stats-types'
import { getDefaultSettings } from '#shared/orca-profiles/constants'
import { ResourceUsageStatusSegment } from '../ResourceUsageStatusSegment'

const GiB = 1024 ** 3
const DAYS_MS = 86_400_000
// One for all pictures: counters that step back would be another computer.
const STARTED_AT = Date.now()

type FixtureServer = {
  id: string
  name: string
  lastAnswerAt?: number
  cpu?: number
  usedGiB?: number
  totalGiB?: number
  disk?: HostLoad['disk']
  /** Servers with one clock are one computer. */
  clock?: number
}

const NORTH_1: FixtureServer = {
  id: 'north-1',
  name: 'north-1',
  cpu: 3,
  usedGiB: 4.1,
  totalGiB: 15.6,
  disk: { freeBytes: 412e9, totalBytes: 515e9 },
  clock: 9 * DAYS_MS
}
const NORTH_2: FixtureServer = {
  id: 'north-2',
  name: 'north-2',
  cpu: 27,
  usedGiB: 9.7,
  totalGiB: 31.3,
  disk: { freeBytes: 628e9, totalBytes: 1030e9 },
  clock: 21 * DAYS_MS
}
const CALM: ComputerVitals = {
  cpuPercent: 36,
  memory: { usedBytes: 30.9 * GiB, totalBytes: 48 * GiB },
  disk: { freeBytes: 302e9, totalBytes: 995e9 }
}

const chat = (id: string, name: string, cpu: number, gib: number): ChatAgentMemory => ({
  agentSessionId: id,
  agent: 'claude',
  name,
  cpu,
  memory: gib * GiB
})

function snapshot(totalGiB: number, cores: number, busy: number): MemorySnapshot {
  const chats = [
    chat('faster-switching', 'Faster switching', busy, 1.9),
    chat('release-notes', 'Release notes for the week', busy / 4, 0.6)
  ]
  return {
    app: {
      cpu: busy / 1.6,
      memory: 2.3 * GiB,
      main: { cpu: 1, memory: GiB },
      renderer: { cpu: 1, memory: GiB },
      other: { cpu: 0, memory: 0.3 * GiB },
      history: []
    },
    agentProcesses: { cpu: busy * 1.25, memory: 2.5 * GiB },
    worktrees: [
      {
        worktreeId: 'wt',
        worktreeName: 'bloom',
        repoId: 'repo',
        repoName: 'bloom',
        cpu: busy * 1.3,
        memory: 2.6 * GiB,
        sessions: [{ sessionId: 'pty', paneKey: null, pid: 1, cpu: busy / 6, memory: 0.1 * GiB }],
        chats,
        history: []
      }
    ],
    host: {
      totalMemory: totalGiB * GiB,
      freeMemory: 0,
      availableMemory: 0,
      availableMemorySource: 'proc-meminfo',
      usedMemory: 0.4 * totalGiB * GiB,
      memoryUsagePercent: 40,
      cpuCoreCount: cores,
      loadAverage1m: 1
    },
    processMemoryMetric: 'footprint',
    totalCpu: busy * 2,
    totalMemory: 5 * GiB,
    collectedAt: Date.now() + 60_000
  }
}

function statusOf(servers: readonly FixtureServer[]): Partial<AppState> {
  const base = fixtureServers(servers)
  const status = new Map(base.runtimeStatusByEnvironmentId)
  for (const { id, lastAnswerAt } of servers) {
    const entry = status.get(id)
    if (lastAnswerAt === undefined && entry?.snapshot) {
      // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: the list reads only the platform of it.
      const answered = { runtimeId: id, hostPlatform: 'linux' } as NonNullable<typeof entry.status>
      status.set(id, {
        ...entry,
        status: answered,
        snapshot: { ...entry.snapshot, status: answered, verification: 'verified' }
      })
    }
  }
  return { ...base, runtimeStatusByEnvironmentId: status }
}

function listFixture({
  servers,
  vitals = CALM,
  open,
  width = 412,
  tab = 1
}: {
  servers: readonly FixtureServer[]
  vitals?: ComputerVitals
  open?: string
  width?: number
  tab?: number
}) {
  return defineFixture({
    width,
    look: 'studio',
    store: {
      settings: getDefaultSettings('/tmp'),
      workspaceSessionReady: true,
      runtimeAgentOrchestrationByPaneKey: {
        [chatPaneKey('faster-switching')]: {
          taskId: 'task',
          dispatchId: 'dispatch',
          taskTitle: 'Faster switching'
        }
      },
      ...statusOf(servers)
    },
    setup: () => {
      localStorage.removeItem('bloom.sameComputer.v1')
      window.api.memory.readComputerVitals = async () => vitals
      window.api.memory.getSnapshot = async () => snapshot(48, 14, 196)
      window.api.pty.listSessions = async () => []
      const answer = (id: string | undefined, method: string): unknown => {
        const server = servers.find((entry) => entry.id === id)
        if (method === 'status.get') {
          return createCompatibleRuntimeStatusResponse(id).result
        }
        if (method === 'diagnostics.memory') {
          return snapshot(server?.totalGiB ?? 48, 8, 120)
        }
        const passed = Date.now() - STARTED_AT
        const clock = (server?.clock ?? 3 * DAYS_MS) + passed
        return {
          cpuTotalMs: clock * 8,
          cpuBusyMs: (clock * 8 * (server?.cpu ?? 36)) / 100,
          usedMemory: (server?.usedGiB ?? 31) * GiB,
          totalMemory: (server?.totalGiB ?? 48) * GiB,
          ...(server && 'disk' in server ? { disk: server.disk } : {})
        }
      }
      const reply = (id: string | undefined, method: string) => ({
        id: 'fixture',
        ok: true as const,
        result: answer(id, method),
        _meta: { runtimeId: 'fixture' }
      })
      // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: the list reads only the result.
      window.api.runtime.call = (async ({ method }: { method: string }) =>
        reply(undefined, method)) as unknown as typeof window.api.runtime.call
      // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: as above.
      window.api.runtimeEnvironments.call = (async ({
        selector,
        method
      }: {
        selector: string
        method: string
      }) => reply(selector, method)) as unknown as typeof window.api.runtimeEnvironments.call
    },
    render: () => (
      <div className="flex h-[440px] items-end justify-end">
        <ResourceUsageStatusSegment />
      </div>
    ),
    interact: async (frame) => {
      frame.querySelector<HTMLButtonElement>('button[data-resource-manager-trigger]')?.click()
      const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))
      await wait(600)
      const popover = document.querySelector<HTMLElement>('[data-slot="popover-content"]')
      if (popover && width < 412) {
        popover.style.width = `${width - 32}px`
      }
      popover
        ?.querySelector(`[role="tab"]:nth-child(${tab})`)
        ?.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, button: 0 }))
      await wait(servers.some(({ id }) => id === 'second') ? 6_000 : 1_900)
      if (open) {
        document.querySelector<HTMLElement>(`[data-computer-line="${open}"]`)?.click()
        await wait(600)
      }
    }
  })
}

const today = (hours: number, minutes: number): number => new Date().setHours(hours, minutes, 0, 0)

export const three = listFixture({ servers: [NORTH_1, NORTH_2] })
export const thisOpen = listFixture({ servers: [NORTH_1, NORTH_2], open: 'local' })
/** north-1 runs Orca and second: one line, and both named in the details. */
export const twoServers = listFixture({
  servers: [
    { ...NORTH_1, id: 'second', name: 'second-north-1' },
    { ...NORTH_1, disk: undefined },
    NORTH_2
  ],
  open: 'second'
})
export const oneOff = listFixture({
  servers: [{ ...NORTH_1, lastAnswerAt: today(0, 1) }, NORTH_2]
})
export const offOpen = listFixture({
  servers: [{ ...NORTH_1, lastAnswerAt: today(0, 1) }, NORTH_2],
  open: 'north-1'
})
const { disk: _told, ...OLD } = NORTH_1
export const oldServer = listFixture({ servers: [OLD, NORTH_2], open: 'north-1' })
export const nearlyFull = listFixture({
  servers: [NORTH_1, { ...NORTH_2, usedGiB: 29.6, disk: { freeBytes: 41e9, totalBytes: 1030e9 } }],
  open: 'north-2'
})
export const onlyOne = listFixture({ servers: [] })
export const narrow = listFixture({
  servers: [
    { ...NORTH_1, name: 'a-server-with-a-long-name' },
    { ...NORTH_2, usedGiB: 29.6 }
  ],
  open: 'local',
  width: 320
})
export const terminals = listFixture({ servers: [NORTH_1, NORTH_2], tab: 2 })
