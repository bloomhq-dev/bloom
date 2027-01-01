// The hover card of a worker, the same wherever it is listed: what it does now, its last words or what it
// asks, and what it uses.
import { useCallback, useId } from 'react'
import { useWorktreeActivityHost } from '@/components/sidebar/workspace-card/activity/use-worktree-activity-host'
import { useWorktreeAgentRows } from '@/components/sidebar/workspace-card/activity/useWorktreeAgentRows'
import { activateAiVaultStructuredSession } from '@/lib/agent-session/open/activate-ai-vault-structured-session'
import { useWorktreeAgentActivation } from '@/lib/agent-session/open/use-worktree-agent-activation'
import {
  resolveStructuredAgentSessionOwner,
  structuredAgentSessionOwnerForTab,
  structuredAgentSessionTargetForHost
} from '@/runtime/native-chat/session-ownership/structured-agent-session-owner'
import { getStructuredAgentSessionTabsByPaneKey } from '@/runtime/native-chat/tab-inventory/structured-agent-session-tabs'
import { workspaceOwnerKeys } from '@/lib/workspace/ownership/worktree-runtime-owner-state'
import { useTranslate } from '@/i18n/use-translate'
import { useAppStoreFields, useAppStoreKey } from '@/store/use-app-store-keys'
import type { AgentStatusEntry } from '#shared/agent-status/contracts/agent-status-types'
import { chatPaneKeySessionId } from '#shared/agent-session/view/chat-pane-address'
import type { BotWorkspaceTask } from '#shared/bots/chat-tree/bot-chat-tree'
import type { RuntimeClientTarget } from '#shared/remote-runtime/host-catalog/runtime-client-target'
import type { ExecutionHostId } from '#shared/execution-host/execution-host'
import { ChatCardBody, TerminalCardBody } from './AgentCardBody'
import { leadWorkerAgent, workerCardState, type WorkerCardState } from './worker-card-state'
import { WorkerCardStateLine } from './WorkerCardStateLine'
import { lastStatusMessage } from './worker-last-message'
import { WorkerResources } from './WorkerResources'
import { PlaceLine } from './ServerSign'
import { useWorkerServer, type WorkerPlace, type WorkerServer } from './worker-server'

export type WorkerCardProps = {
  worktreeId: string
  executionHostId: ExecutionHostId
  runtimeOwnerEnvironmentId?: string
  /** Where it runs. */
  place: WorkerPlace
  title: string
  task: BotWorkspaceTask | undefined
  done: boolean
  doneAt: number | undefined
  onOpenWorkspace: () => void
  onClose: () => void
}

/** Out of reach, what it did last is all that is known. */
function useReachedState(
  state: WorkerCardState,
  server: WorkerServer | null,
  /** It has reported nothing since this start: its record only says it is not over. */
  unheard = false
): WorkerCardState {
  const t = useTranslate()
  if (server?.contact !== 'off') {
    return state
  }
  switch (unheard && state.kind === 'idle' ? 'working' : state.kind) {
    case 'working':
      return { kind: 'other', words: t('bots.answerCard.wasWorking', 'Was working') }
    case 'idle':
      return { kind: 'other', words: t('bots.chats.statusUnknown', 'Status unknown') }
    case 'needs-you':
    case 'finished':
    case 'failed':
    case 'other':
      return state
  }
}

/** What the card says of one worker, whoever lists it. */
export function WorkerCardContent({
  title,
  state: known,
  place,
  sessionId,
  target,
  entry,
  onOpen,
  after
}: {
  title: string
  state: WorkerCardState
  place: WorkerPlace
  /** Its chat, with the host that has it; null for an agent in a terminal. */
  sessionId: string | null
  target: RuntimeClientTarget | null
  entry: AgentStatusEntry | undefined
  onOpen: () => void
  after?: React.ReactNode
}): React.JSX.Element {
  const id = useId()
  const server = useWorkerServer(place)
  const state = useReachedState(known, server, !entry)
  const where = (
    <PlaceLine
      server={server}
      isWorking={state.kind === 'working' || state.kind === 'needs-you'}
      workerHeardAt={entry?.updatedAt}
    />
  )
  return (
    <div
      data-worker-card=""
      role="group"
      aria-labelledby={`${id}-title`}
      aria-describedby={`${id}-body`}
      tabIndex={-1}
      className="space-y-2 rounded-sm outline-none focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:ring-offset-4 focus-visible:ring-offset-floating-surface"
    >
      <div
        id={`${id}-title`}
        className="text-[13px] leading-snug font-semibold text-foreground [overflow-wrap:anywhere]"
      >
        {title}
      </div>
      <div id={`${id}-body`} className="space-y-2">
        {sessionId && target ? (
          <ChatCardBody
            key={sessionId}
            target={target}
            sessionId={sessionId}
            fallback={entry ? lastStatusMessage(entry) : ''}
            onOpenChat={onOpen}
          >
            {(now) => (
              <>
                {now === 'answered' ? null : (
                  <WorkerCardStateLine state={now === 'asks' ? { kind: 'needs-you' } : state} />
                )}
                {where}
              </>
            )}
          </ChatCardBody>
        ) : (
          <>
            <WorkerCardStateLine state={state} />
            {where}
            {entry ? (
              <TerminalCardBody entry={entry} asks={state.kind === 'needs-you'} onOpen={onOpen} />
            ) : null}
          </>
        )}
        {after}
      </div>
    </div>
  )
}

/** The host that has a worker's chat, by its tab, else by its workspace. */
export function useWorkerChatTarget(
  paneKey: string | undefined,
  worktreeId: string | undefined
): RuntimeClientTarget | null {
  const tab = useAppStoreKey('unifiedTabsByWorktree', (tabs) =>
    paneKey ? getStructuredAgentSessionTabsByPaneKey(tabs).get(paneKey) : undefined
  )
  const owner = useAppStoreFields(workspaceOwnerKeys, (state) =>
    tab
      ? structuredAgentSessionOwnerForTab(state, tab)
      : worktreeId
        ? resolveStructuredAgentSessionOwner(state, worktreeId)
        : null
  )
  return structuredAgentSessionTargetForHost(owner)
}

type WorkerSubject = Pick<
  WorkerCardProps,
  'worktreeId' | 'executionHostId' | 'runtimeOwnerEnvironmentId' | 'task' | 'done' | 'doneAt'
>

function useWorkerSubject({
  worktreeId,
  executionHostId,
  runtimeOwnerEnvironmentId,
  task,
  done,
  doneAt
}: WorkerSubject) {
  const { activityHostId } = useWorktreeActivityHost(
    worktreeId,
    executionHostId,
    runtimeOwnerEnvironmentId
  )
  const rows = useWorktreeAgentRows(worktreeId, true, activityHostId)
  const lead = leadWorkerAgent(rows, task?.sessionId)
  return {
    lead,
    target: useWorkerChatTarget(lead?.paneKey, worktreeId),
    state: workerCardState(lead, task, { done, doneAt })
  }
}

/** The card of a worker in the Bots list, which stands for its workspace there. */
export function WorkerCard({
  title,
  place,
  onOpenWorkspace,
  onClose,
  ...subject
}: WorkerCardProps): React.JSX.Element {
  const { worktreeId, executionHostId, task } = subject
  const { lead, target, state } = useWorkerSubject(subject)
  const activate = useWorktreeAgentActivation(worktreeId, executionHostId)
  // Finished, its tab may be closed; its chat is still there to read.
  const closedChat = lead ? null : (task?.sessionId ?? null)
  const open = useCallback((): void => {
    onClose()
    if (lead) {
      activate(lead.tab.id, lead.paneKey)
    } else if (closedChat && target) {
      void activateAiVaultStructuredSession(
        { structuredSession: { workspaceId: worktreeId, sessionId: closedChat } },
        undefined,
        target
      )
    } else {
      onOpenWorkspace()
    }
  }, [activate, closedChat, lead, onClose, onOpenWorkspace, target, worktreeId])
  return (
    <WorkerCardContent
      title={title}
      state={state}
      place={place}
      sessionId={lead ? chatPaneKeySessionId(lead.paneKey) : closedChat}
      target={target}
      entry={lead?.entry}
      onOpen={open}
    />
  )
}

/** Under everything else that card has. Several agents can share the workspace: these are the ones of the
 *  worker with the row's task. */
export function WorkerCardResources(subject: WorkerSubject): React.JSX.Element | null {
  const { lead, target, state } = useWorkerSubject(subject)
  const sessionId = subject.task?.sessionId ?? (lead ? chatPaneKeySessionId(lead.paneKey) : null)
  const isOver = state.kind === 'finished' || state.kind === 'failed'
  return isOver || target?.kind !== 'local' ? null : (
    <WorkerResources sessionId={sessionId} paneKey={lead?.paneKey} />
  )
}
