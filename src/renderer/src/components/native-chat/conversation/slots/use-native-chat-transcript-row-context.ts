import { useMemo } from 'react'
import { structuredAgentLabel } from '@/lib/agent-session/launch/structured-agent-session-launch-label'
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
  const actionablePromptIds = hostWork?.actionablePromptIds
  const stepsView = useNativeChatStepsView()
  return useMemo<NativeChatTranscriptRowContext>(
    () => ({
      turnBot,
      agent,
      stepsView,
      agentName: structuredAgentLabel(agent),
      hostAgentName: agentHostName(agent),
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
