// The busy workers of one bot, from what its computer already sent. Starts no read, so a card may ask.
import { useMemo } from 'react'
import { useWorktreeAgentRows } from '@/components/sidebar/workspace-card/activity/useWorktreeAgentRows'
import { useBotOthersWorkScope } from '@/lib/bot-own-work'
import { useShallow } from '@/store/shallow'
import { getIndexedAllWorktrees } from '@/store/slices/worktrees/listing/worktree-catalog-index'
import type { AppState } from '@/store/types'
import { useAppStoreKeyWhen } from '@/store/use-app-store-keys'
import type { AgentStatusEntry } from '#shared/agent-status/contracts/agent-status-types'
import { getAgentRowPrimaryText } from '#shared/agent-status/presentation/agent-row-primary-text'
import type { Bot } from '#shared/bot-types'
import { botWorkerTasks, isPersonNamedWorkspace } from '#shared/bots/work/bot-worker-title'
import { orderBusyWorkers, type BusyWorker } from '#shared/bots/work/busy-workers'
import {
  LOCAL_EXECUTION_HOST_ID,
  parseExecutionHostId
} from '#shared/execution-host/execution-host'
import type { FolderWorkspace } from '#shared/folder-workspaces/folder-workspace-types'
import type { Worktree } from '#shared/worktree/types'
import { folderWorkspaceKey } from '#shared/workspace/identity/workspace-scope'
import { useKeptBotChatTree } from '../../chat-tree/use-bot-chat-tree'
import { useBotStatusWorkerWorkspaces, useLiveWorkspaceStatuses } from '../use-bot-worker-statuses'
import { useBotsWorkersElsewhere } from '../use-bot-workers-elsewhere'

const NOBODY: readonly BusyWorker[] = []
const NO_ENTRIES: readonly (AgentStatusEntry | undefined)[] = []
const NO_WORKTREES: readonly (Worktree | undefined)[] = []

/** The one with the job, else who began last: a workspace counts as one worker everywhere. */
function leadOf(entries: readonly AgentStatusEntry[]): AgentStatusEntry | undefined {
  const working = entries.filter(({ state, paneSleep }) => state === 'working' && !paneSleep)
  return working.toSorted(
    (a, b) =>
      Number(Boolean(b.orchestration)) - Number(Boolean(a.orchestration)) ||
      b.stateStartedAt - a.stateStartedAt
  )[0]
}

/** Of a job, when it began; of a chat the person talks in, when this turn did. */
function beganAt(entry: AgentStatusEntry): number {
  const turn = entry.turnStartedAt ?? entry.stateStartedAt
  return entry.orchestration ? Math.min(turn, entry.firstStateStartedAt ?? turn) : turn
}

/** Mail of another agent that woke it: its header says nothing to a person. */
const AGENT_MAIL = /^\s*(?:────|\[\w+: \d+ messages, oldest first)/

const askedOf = (entry: AgentStatusEntry): string =>
  AGENT_MAIL.test(entry.prompt) ? '' : getAgentRowPrimaryText(entry)

const jobOf = ({ orchestration }: AgentStatusEntry): string =>
  orchestration?.taskTitle?.trim() || orchestration?.displayName?.trim() || ''

export function useBotBusyWorkers(bot: Bot | null, home: FolderWorkspace): readonly BusyWorker[] {
  const homeKey = folderWorkspaceKey(home.id)
  const others = useBotOthersWorkScope(bot)
  const homeRows = useWorktreeAgentRows(homeKey, bot !== null)
  const workspaces = useBotStatusWorkerWorkspaces(bot, home)
  const statuses = useLiveWorkspaceStatuses(
    useMemo(() => (bot ? workspaces.map(({ id }) => id) : []), [bot, workspaces])
  )
  const busy = useMemo(
    () => workspaces.filter(({ id }) => statuses.get(id) === 'working'),
    [workspaces, statuses]
  )
  const [found] = useBotsWorkersElsewhere(
    useMemo(() => (bot ? [{ bot, home }] : []), [bot, home]),
    useMemo(() => [workspaces], [workspaces])
  )
  const elsewhere = useMemo(
    () => (found ?? []).filter(({ status }) => status === 'working'),
    [found]
  )
  const entries = useAppStoreKeyWhen(
    bot !== null && busy.length + elsewhere.length > 0,
    'agentStatusByPaneKey',
    useShallow((agentStatusByPaneKey: AppState['agentStatusByPaneKey']) => [
      ...busy.map(({ id }) =>
        leadOf(agentStatusByPaneKey.projection.entries(id, agentStatusByPaneKey))
      ),
      ...elsewhere.map(({ paneKey }) => agentStatusByPaneKey.get(paneKey))
    ]),
    NO_ENTRIES
  )
  const shared = useAppStoreKeyWhen(
    elsewhere.length > 0,
    'worktreesByRepo',
    useShallow((byRepo: AppState['worktreesByRepo']) =>
      elsewhere.map(({ worktreeId }) =>
        getIndexedAllWorktrees(byRepo).find(({ id }) => id === worktreeId)
      )
    ),
    NO_WORKTREES
  )
  const tree = useKeptBotChatTree(bot)
  return useMemo(() => {
    if (!bot) {
      return NOBODY
    }
    const startOf = new Map(
      (tree?.chats ?? []).flatMap(({ running }) =>
        running.flatMap(({ dispatchId, startedAt }) =>
          dispatchId ? [[dispatchId, startedAt] as const] : []
        )
      )
    )
    const taskOf = botWorkerTasks(tree?.workspaceTasks, bot.hostId)
    const workerOf = (
      entry: AgentStatusEntry | undefined,
      place: { key: string; worktreeId: string; hostId: string; isOwn?: boolean; title: string }
    ): BusyWorker => {
      const dispatch = entry?.orchestration?.dispatchId
      return {
        ...place,
        hostId: entry?.mirroredFromHostId ?? parseExecutionHostId(place.hostId)?.id ?? bot.hostId,
        isOwn: place.isOwn === true,
        paneKey: entry?.paneKey,
        agent: entry?.agentType,
        model: entry?.model,
        since: entry && ((dispatch && startOf.get(dispatch)) || beganAt(entry)),
        heardAt: entry && (entry.evidenceObservedAt ?? entry.updatedAt)
      }
    }
    const own = homeRows.flatMap(({ entry, rowSource, state }) =>
      state === 'working' && rowSource !== 'subagent' && !others.hasPane(entry.paneKey)
        ? [
            workerOf(entry, {
              key: entry.paneKey,
              worktreeId: homeKey,
              hostId: bot.hostId,
              isOwn: !entry.orchestration,
              title: jobOf(entry) || askedOf(entry)
            })
          ]
        : []
    )
    const worktrees = [...busy, ...shared]
    const hosts = [...busy, ...elsewhere].map(({ hostId }) => hostId ?? LOCAL_EXECUTION_HOST_ID)
    const ids = [...busy.map(({ id }) => id), ...elsewhere.map(({ worktreeId }) => worktreeId)]
    const workers = ids.map((worktreeId, at) => {
      const entry = entries[at]
      const worktree = worktrees[at]
      const isOwnPlace = at < busy.length
      // A name the person gave wins, as on the worker's own line; others share a project's workspace.
      const named = isOwnPlace && worktree && isPersonNamedWorkspace(worktree)
      return workerOf(entry, {
        key: isOwnPlace
          ? `${hosts[at]} ${worktreeId}`
          : (elsewhere[at - busy.length]?.paneKey ?? ''),
        worktreeId,
        hostId: hosts[at] ?? bot.hostId,
        title:
          (named && worktree.displayName) ||
          (isOwnPlace && worktree && taskOf(worktree)?.title) ||
          (entry && (jobOf(entry) || askedOf(entry))) ||
          worktree?.displayName ||
          ''
      })
    })
    return orderBusyWorkers([...own, ...workers])
  }, [bot, homeKey, tree, homeRows, others, busy, elsewhere, entries, shared])
}
