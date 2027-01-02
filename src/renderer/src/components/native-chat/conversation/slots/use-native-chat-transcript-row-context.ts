import { useMemo } from 'react'
import { structuredAgentLabel } from '@/lib/agent-session/launch/structured-agent-session-launch-label'
import { recomputeOn } from '@/lib/recompute-on'
import { useHostStructuredAgentsVersion } from '@/runtime/native-chat/agent-catalogs/use-host-structured-agent'
import { getRuntimeTargetHostId } from '@/runtime/rpc/targets/runtime-client-target'
import { agentHostName } from '#shared/agent-launch/catalog/agent-host-name'
import { useNativeChatStepsView } from '../../turn-cards/use-native-chat-turn-cards'
import type { NativeChatLiveSession } from '../../session/terminal/read/native-chat-live-session-contract'
import type { NativeChatTranscriptRowContext } from '../../messages/rows/NativeChatTranscriptRow'
import type { StructuredAgentSessionHostWork } from '../../session/structured/use-structured-agent-session-transport-state'

type NativeChatTranscriptRowContextInput = Omit<
  NativeChatTranscriptRowContext,
  | 'agent'
  | 'stepsView'
  | 'agentName'
  | 'hostAgentName'
  | 'actionablePromptIds'
  | 'timedRows'
  | 'heldTextSession'
  | 'savesAsRepliesGrow'
> & {
  session: Pick<NativeChatLiveSession, 'agent' | 'sessionId'>
  hostWork: StructuredAgentSessionHostWork | undefined
}

export function useNativeChatTranscriptRowContext({
  session: { agent, sessionId },
  executionHostId,
  turnBot,
  hostWork,
  approvalCardText,
  expandSignal,
  revealedDiff,
  taskListPredecessors,
  expandedTurnIds,
  latestTurnKey,
  deliveryNotices,
  runtimeContext,
  structuredAttachments,
  onToggleExpandedTurn,
  onToggleFoldedCard,
  onOpenSubagent,
  onScrollMessageToTop,
  onRevealDiff
}: NativeChatTranscriptRowContextInput): NativeChatTranscriptRowContext {
  const agentsVersion = useHostStructuredAgentsVersion()
  const actionablePromptIds = hostWork?.actionablePromptIds
  const stepsView = useNativeChatStepsView()
  const resolvedExecutionHostId =
    executionHostId ?? (runtimeContext ? getRuntimeTargetHostId(runtimeContext.target) : undefined)
  const agentName = recomputeOn([agentsVersion], () =>
    structuredAgentLabel(agent, resolvedExecutionHostId)
  )
  return useMemo<NativeChatTranscriptRowContext>(
    () => ({
      turnBot,
      agent,
      stepsView,
      agentName,
      hostAgentName: agentHostName(agent),
      executionHostId: resolvedExecutionHostId,
      heldTextSession: sessionId ?? undefined,
      savesAsRepliesGrow: agent === 'claude' || agent === 'codex',
      actionablePromptIds,
      approvalCardText,
      expandSignal,
      revealedDiff,
      taskListPredecessors,
      expandedTurnIds,
      latestTurnKey,
      deliveryNotices,
      runtimeContext,
      structuredAttachments,
      onToggleExpandedTurn,
      onToggleFoldedCard,
      onOpenSubagent,
      onScrollMessageToTop,
      onRevealDiff
    }),
    [
      agent,
      stepsView,
      agentName,
      resolvedExecutionHostId,
      sessionId,
      turnBot,
      actionablePromptIds,
      approvalCardText,
      expandSignal,
      expandedTurnIds,
      latestTurnKey,
      deliveryNotices,
      onRevealDiff,
      revealedDiff,
      runtimeContext,
      structuredAttachments,
      onScrollMessageToTop,
      taskListPredecessors,
      onOpenSubagent,
      onToggleExpandedTurn,
      onToggleFoldedCard
    ]
  )
}
