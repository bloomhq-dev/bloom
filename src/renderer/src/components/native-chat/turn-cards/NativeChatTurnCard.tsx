import { useMemo, type ReactNode } from 'react'
import { useTranslate, type Translate } from '@/i18n/use-translate'
import { diffNativeChatTaskLists } from '#shared/native-chat/input/task-lists/native-chat-task-list'
import type { NativeChatTaskListRow } from '#shared/native-chat/input/task-lists/native-chat-task-list-history'
import type { NativeChatTurnStatus } from '#shared/native-chat/transcript/turns/native-chat-turn-status'
import type { NativeChatMessageSlot } from '../conversation/slots/native-chat-transcript-slots'
import type { NativeChatTranscriptRowContext } from '../messages/rows/NativeChatTranscriptRow'
import { NativeChatStepRunContext } from './native-chat-call-state'
import { nativeChatTaskChangeLabel } from '../tools/tasks/NativeChatTaskList'
import { NativeChatExecutionHead } from './NativeChatExecutionHead'
import { NativeChatPlanCard } from './NativeChatPlanCard'
import { NativeChatTasksUnderWay, NativeChatTimelineStep } from './NativeChatTimelineStep'
import {
  nativeChatPlanUpdates,
  nativeChatPlanUpdateState,
  nativeChatSlotIsCurrentStep,
  nativeChatStepState
} from './native-chat-step-state'
import {
  nativeChatRowOnlyPlans,
  type NativeChatTurnCard,
  type NativeChatTurnCardRow
} from './native-chat-turn-cards'

/** The turn's Plan card, when it kept a task list, and the head of its Execution card. */
export function NativeChatTurnCardHead({
  card,
  status,
  turnKey,
  worktreeId,
  waiting,
  onToggleFold
}: {
  card: NativeChatTurnCard
  status: NativeChatTurnStatus | undefined
  turnKey: string | undefined
  worktreeId: string | null | undefined
  /** The turn waits for the person. */
  waiting: boolean
  onToggleFold: () => void
}): React.JSX.Element {
  return (
    <>
      {card.plan && card.plan.tasks.length > 0 ? (
        <NativeChatPlanCard
          list={card.plan}
          disclosureKey={`plan:${turnKey}`}
          initialOpen={card.latest}
        />
      ) : null}
      {card.executes ? (
        <NativeChatExecutionHead
          card={card}
          status={status}
          worktreeId={worktreeId}
          waiting={waiting}
          onToggleFold={onToggleFold}
        />
      ) : null}
    </>
  )
}

function planUpdateWords({ list, previous }: NativeChatTaskListRow, t: Translate): string[] {
  return previous
    ? diffNativeChatTaskLists(previous, list).map((change) => nativeChatTaskChangeLabel(change, t))
    : [
        t('studio.chat.planned', 'Made a plan of {{count}} tasks', {
          count: list.tasks.length,
          defaultValue_one: 'Made a plan of {{count}} task'
        })
      ]
}

/** One transcript row as an entry of its turn's Execution card. */
export function NativeChatTurnCardStep({
  slot,
  row,
  context,
  marker,
  after,
  children
}: {
  slot: NativeChatMessageSlot
  row: NativeChatTurnCardRow
  context: Pick<
    NativeChatTranscriptRowContext,
    'actionablePromptIds' | 'approvalCardText' | 'taskListPredecessors'
  >
  /** The "New" line, when it opens this row. */
  marker: ReactNode
  /** Rows from outside the conversation that came right after this one. */
  after: readonly ReactNode[]
  children: ReactNode
}): React.JSX.Element {
  const t = useTranslate()
  const { message } = slot
  const predecessors = context.taskListPredecessors.get(message.id)
  const updates = useMemo(
    () =>
      nativeChatRowOnlyPlans(message) ? nativeChatPlanUpdates(message.blocks, predecessors) : null,
    [message, predecessors]
  )
  const current = nativeChatSlotIsCurrentStep(slot, context.actionablePromptIds)
  const waiting = (context.actionablePromptIds?.length ?? 0) > 0
  const approvalCardText = context.approvalCardText ?? null
  const run = useMemo(
    () => ({ messages: slot.workRun ?? [message], waiting, approvalCardText }),
    [slot.workRun, message, waiting, approvalCardText]
  )
  const words = updates?.flatMap((update) => planUpdateWords(update, t))
  return (
    <>
      {marker ? (
        <div className="-mb-4">
          <NativeChatTimelineStep first={row.first} clock={row.clock}>
            {marker}
          </NativeChatTimelineStep>
        </div>
      ) : null}
      <NativeChatTimelineStep
        state={
          updates
            ? nativeChatPlanUpdateState(updates)
            : nativeChatStepState(slot, context.actionablePromptIds)
        }
        timestamp={message.timestamp}
        clock={row.clock}
        moving={!waiting}
        first={row.first && !marker}
        last={row.last}
      >
        {current ? <NativeChatTasksUnderWay tasks={row.underWay ?? []} /> : null}
        {words ? (
          <p className="text-sm leading-6 break-words text-chat-foreground-faint">
            {words.length > 0
              ? words.join(' · ')
              : t('components.native-chat.taskList.unchanged', 'Tasks unchanged')}
          </p>
        ) : (
          <NativeChatStepRunContext value={run}>{children}</NativeChatStepRunContext>
        )}
        {after}
      </NativeChatTimelineStep>
    </>
  )
}
