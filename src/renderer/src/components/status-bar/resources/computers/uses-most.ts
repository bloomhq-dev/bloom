// What uses the most of a computer now, named as the person knows it. Read when a sample comes in, not
// subscribed: titles and agent states change many times a second.
import type { Translate } from '@/i18n/use-translate'
import { LOOK_APP_NAME } from '@/components/looks/look-app-name'
import { readBots, readBotsEnabled } from '@/lib/bot-catalog'
import { findBotByWorkspace } from '@/lib/bots/workspaces/bot-workspace'
import { selectVisibleAgentOrchestration } from '@/runtime/agent-orchestration/visible-agent-orchestration'
import { useAppStore } from '@/store/index'
import { readLiveTerminalTabTitle } from '@/store/keyed-subscriptions/live-tab-title-store'
import { chatPaneKey } from '#shared/agent-session/view/chat-pane-address'
import type {
  ChatAgentMemory,
  MemorySnapshot,
  SessionMemory,
  UsageValues,
  WorktreeMemory
} from '#shared/diagnostics/process-stats-types'
import {
  LOCAL_EXECUTION_HOST_ID,
  type ExecutionHostId
} from '#shared/execution-host/execution-host'
import { makePaneKey, parsePaneKey } from '#shared/workspace-layout/stable-pane-id'
import { toWebTerminalSurfaceTabId } from '#shared/workspace-layout/terminal-surface-id'
import { resourceChatName } from '../popover/resource-chat-name'
import {
  buildResourceSessionBindingIndex,
  type ResourceSessionBindingIndex
} from '../workspace-attribution/resource-session-bindings'

export const MOST_LINES = 5
/** Less than this is not worth a line. */
const LEAST_PERCENT = 1
/** What the rest of the computer uses is an estimate from two counters; a small difference is no news. */
const LEAST_OTHERS_PERCENT = 5

export type UsePlace =
  | { to: 'chat'; worktreeId: string; sessionId: string; runtimeHostId?: string }
  | { to: 'terminal'; tabId: string; paneKey: string | null }
  /** Everything of this server, where its parts are listed. */
  | { to: 'all'; hostId: ExecutionHostId }

export type UseLine = {
  id: string
  name: string
  /** Of the whole computer, 0-100. */
  cpuPercent: number
  memory: number
  place: UsePlace | null
}

/** One server's sample of its own processes. */
export type ServerSample = {
  hostId: ExecutionHostId
  label: string
  snapshot: MemorySnapshot
}

type Naming = {
  t: Translate
  contexts: ReturnType<typeof selectVisibleAgentOrchestration>
  index: ResourceSessionBindingIndex
}

/** A worker's chat has the name of its first task; a terminal only knows the last one. */
function workerName(
  { t, contexts }: Naming,
  paneKey: string | null,
  chatName?: string | null
): string | null {
  const worker = paneKey === null ? undefined : contexts[paneKey]
  const name =
    worker && (chatName?.trim() || worker.displayName?.trim() || worker.taskTitle?.trim())
  return name ? t('resourceManager.computers.worker', '{{name}}, worker', { name }) : null
}

function chatLine(
  naming: Naming,
  { hostId }: ServerSample,
  { worktreeId }: WorktreeMemory,
  chat: ChatAgentMemory
): Omit<UseLine, 'cpuPercent' | 'memory'> {
  const { t } = naming
  const place: UsePlace = {
    to: 'chat',
    worktreeId,
    sessionId: chat.agentSessionId,
    ...(hostId === LOCAL_EXECUTION_HOST_ID ? {} : { runtimeHostId: hostId })
  }
  const worker = workerName(naming, chatPaneKey(chat.agentSessionId), chat.name)
  if (worker) {
    return { id: `${hostId}:${chat.agentSessionId}`, name: worker, place }
  }
  const bot = readBotsEnabled() ? findBotByWorkspace(readBots(), worktreeId, hostId) : null
  return bot
    ? {
        // All its chats together are the bot.
        id: `${hostId}:bot:${bot.id}`,
        name: t('resourceManager.computers.bot', '{{name}}, bot', { name: bot.name }),
        place
      }
    : {
        id: `${hostId}:${chat.agentSessionId}`,
        name: t('resourceManager.computers.chat', '{{name}}, chat', {
          name: resourceChatName(chat)
        }),
        place
      }
}

/** The tab here that shows this terminal; a server's pane has a tab of its own name here. */
function tabOf(
  { index }: Naming,
  { sessionId, paneKey }: SessionMemory,
  isHere: boolean
): { tabId: string; paneKey: string | null } | null {
  const bound = index.ptyIdToTabId.get(sessionId)
  if (bound) {
    return { tabId: bound, paneKey: index.paneKeyByPtyId.get(sessionId) ?? paneKey }
  }
  const pane = paneKey ? parsePaneKey(paneKey) : null
  if (!pane) {
    return null
  }
  const tabId = isHere ? pane.tabId : toWebTerminalSurfaceTabId(pane.tabId)
  return { tabId, paneKey: makePaneKey(tabId, pane.leafId) }
}

function terminalLine(
  naming: Naming,
  { hostId }: ServerSample,
  { worktreeName }: WorktreeMemory,
  session: SessionMemory
): Omit<UseLine, 'cpuPercent' | 'memory'> {
  const { t, index } = naming
  const shown = tabOf(naming, session, hostId === LOCAL_EXECUTION_HOST_ID)
  const worktreeId = shown && index.tabIdToWorktreeId.get(shown.tabId)
  const tab = worktreeId ? index.tabsByIdByWorktree.get(worktreeId)?.get(shown.tabId)?.tab : null
  const title =
    tab &&
    (tab.customTitle?.trim() ||
      readLiveTerminalTabTitle(tab.id, tab.title).trim() ||
      tab.defaultTitle?.trim())
  return {
    id: `${hostId}:${session.sessionId}`,
    name:
      workerName(naming, shown?.paneKey ?? session.paneKey) ??
      (title
        ? t('resourceManager.computers.terminal', '{{name}}, terminal', { name: title })
        : t('resourceManager.computers.terminalIn', 'Terminal in {{name}}', {
            name: worktreeName
          })),
    place: tab && shown ? { to: 'terminal', ...shown } : { to: 'all', hostId }
  }
}

/** Every user of one server's sample, by id; a bot with several chats is one. */
function linesOf(
  naming: Naming,
  sample: ServerSample,
  isAlone: boolean
): (Omit<UseLine, 'cpuPercent'> & { cpu: number })[] {
  const { t } = naming
  const { hostId, label, snapshot } = sample
  const all: UsePlace = { to: 'all', hostId }
  const byId = new Map<string, Omit<UseLine, 'cpuPercent'> & { cpu: number; most: number }>()
  const add = (line: Omit<UseLine, 'cpuPercent' | 'memory'>, use: UsageValues): void => {
    const known = byId.get(line.id)
    if (!known) {
      byId.set(line.id, { ...line, cpu: use.cpu, memory: use.memory, most: use.cpu })
      return
    }
    byId.set(line.id, {
      ...known,
      cpu: known.cpu + use.cpu,
      memory: known.memory + use.memory,
      most: Math.max(known.most, use.cpu),
      // A click goes to the one of its chats that is busiest.
      place: use.cpu > known.most ? line.place : known.place
    })
  }
  const shared = { ...(snapshot.agentProcesses ?? { cpu: 0, memory: 0 }) }
  for (const worktree of snapshot.worktrees) {
    for (const chat of worktree.chats ?? []) {
      add(chatLine(naming, sample, worktree, chat), chat)
      shared.cpu -= chat.cpu
      shared.memory -= chat.memory
    }
    for (const session of worktree.sessions) {
      add(terminalLine(naming, sample, worktree, session), session)
    }
  }
  if (shared.cpu > 0 || shared.memory > 0) {
    add(
      {
        id: `${hostId}:shared`,
        name: t('resourceManager.computers.shared', 'Shared by several agents'),
        place: all
      },
      { cpu: Math.max(0, shared.cpu), memory: Math.max(0, shared.memory) }
    )
  }
  for (const teammate of snapshot.teammates ?? []) {
    add(
      {
        id: `${hostId}:teammate:${teammate.teammateId}`,
        name: t('resourceManager.computers.teammate', '{{name}}, teammate', {
          name: teammate.name
        }),
        place: all
      },
      teammate
    )
  }
  if (snapshot.browserProcesses) {
    add(
      {
        id: `${hostId}:browser`,
        name: t('resourceManager.browserProcesses', 'Browser tabs'),
        place: all
      },
      snapshot.browserProcesses
    )
  }
  add(
    {
      id: `${hostId}:app`,
      name:
        hostId === LOCAL_EXECUTION_HOST_ID
          ? LOOK_APP_NAME
          : isAlone
            ? t('resourceManager.computers.server', 'The server itself')
            : t('resourceManager.computers.serverNamed', 'The server {{name}}', { name: label }),
      place: all
    },
    snapshot.app
  )
  return [...byId.values()]
}

/** At most five, the largest first. `by` memory when that is what runs out. */
export function usesMost(
  samples: readonly ServerSample[],
  by: 'cpu' | 'memory',
  computer: { cpuPercent: number | null; usedBytes: number | null; totalBytes: number | null },
  t: Translate
): UseLine[] {
  const state = useAppStore.getState()
  const naming: Naming = {
    t,
    contexts: selectVisibleAgentOrchestration(state),
    index: buildResourceSessionBindingIndex(state)
  }
  const lines = samples.flatMap((sample) => {
    const { cpuCoreCount } = sample.snapshot.host
    // `cpu` is of one core.
    const cores = Number.isFinite(cpuCoreCount) && cpuCoreCount > 0 ? cpuCoreCount : 1
    return linesOf(naming, sample, samples.length === 1).map(({ cpu, ...line }): UseLine => ({
      id: line.id,
      name: line.name,
      place: line.place,
      memory: line.memory,
      cpuPercent: Math.min(100, cpu / cores)
    }))
  })
  const known = lines.reduce(
    (sum, line) => ({ cpu: sum.cpu + line.cpuPercent, memory: sum.memory + line.memory }),
    { cpu: 0, memory: 0 }
  )
  const others: UseLine = {
    id: 'others',
    name: t('resourceManager.computers.others', 'Other programs'),
    cpuPercent: Math.max(0, (computer.cpuPercent ?? 0) - known.cpu),
    memory: Math.max(0, (computer.usedBytes ?? 0) - known.memory),
    place: null
  }
  const total = computer.totalBytes ?? 0
  const share = (line: UseLine): number =>
    by === 'cpu' ? line.cpuPercent : total > 0 ? (line.memory / total) * 100 : 0
  return [
    ...lines.filter((line) => share(line) >= LEAST_PERCENT),
    ...(share(others) >= LEAST_OTHERS_PERCENT ? [others] : [])
  ]
    .sort((a, b) => share(b) - share(a))
    .slice(0, MOST_LINES)
}
