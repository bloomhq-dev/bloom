import type { NativeChatMessageListProps } from './native-chat-message-list-props'
import { useNativeChatShownRows } from './conversation/slots/use-native-chat-shown-rows'
import { useMemo } from 'react'
import { useAppStoreKey } from '@/store/use-app-store-keys'
import { nativeChatShowsTurnDiffSummary } from '#shared/native-chat/settings/native-chat-appearance-settings'
import { useNativeChatTaskListPredecessors } from './tools/use-native-chat-task-list-predecessors'
import { useNativeChatTurnStatus } from './conversation/turns/use-native-chat-turn-status'
import type { useNativeChatHeldSettledTurns } from './messages/reasoning/NativeChatSwitchingAccountsLine'
import type { useNativeChatSubagentScope } from './subagents/use-native-chat-subagent-scope'
import { useNativeChatTurnDiffs } from './tools/diffs/use-native-chat-turn-diffs'
import { useNativeChatTurnOpenedPullRequests } from './tools/pull-requests/use-native-chat-turn-opened-pull-requests'
export function useChatListTurns(
  scope: ReturnType<typeof useNativeChatSubagentScope>,
  turnBot: NativeChatMessageListProps['turnBot'],
  deliveryNotices: NativeChatMessageListProps['deliveryNotices'],
  workingStartedAt: NativeChatMessageListProps['workingStartedAt'],
  settledTurns: ReturnType<typeof useNativeChatHeldSettledTurns>
) {
  const { messages, turnRows, working, rowsInOrder } = scope
  const saved = turnRows.structureMessages ?? messages
  const loadedMessageIds = useMemo(() => new Set(saved.map(({ id }) => id)), [saved])
  const taskListPredecessors = useNativeChatTaskListPredecessors(messages)
  const { liveTurnKey } = turnRows
  const shown = useNativeChatShownRows(turnRows)
  const { turnKeys } = shown
  const latestTurnKey = turnKeys.findLast((key) => key !== undefined)
  const showTurnDiffs = useAppStoreKey('settings', nativeChatShowsTurnDiffSummary)
  const turns = scope.conversationTurns
  const turnDiffs = useNativeChatTurnDiffs(showTurnDiffs && !turnBot ? turns : null, rowsInOrder)
  const openedPullRequests = useNativeChatTurnOpenedPullRequests(turns, rowsInOrder)
  // The clock starts once the host has the opening message.
  const turnWorking =
    working && (liveTurnKey === undefined || deliveryNotices?.get(liveTurnKey)?.sending !== true)
  const turnStatuses = useNativeChatTurnStatus({
    turnKeys,
    liveTurnKey,
    isWorking: turnWorking,
    workingStartedAt,
    settledTurns
  })
  return {
    saved,
    loadedMessageIds,
    taskListPredecessors,
    liveTurnKey,
    shown,
    turnKeys,
    latestTurnKey,
    turnDiffs,
    openedPullRequests,
    turnWorking,
    turnStatuses
  }
}
