import { useCallback, useMemo, useState } from 'react'
import type {
  NativeChatBlock,
  NativeChatToolCallBlock
} from '#shared/native-chat/native-chat-types'
import { NativeChatDiffCard } from '../diffs/NativeChatDiffCard'
import { NativeChatTaskList } from '../tasks/NativeChatTaskList'
import { NativeChatToolLine } from '../lines/NativeChatToolLine'
import type { NativeChatDiffReveal } from '#shared/native-chat/tools/native-chat-turn-diffs'
import type { NativeChatToolRunAsides } from './NativeChatToolRun'
import { buildNativeChatToolRunRows, type NativeChatToolRunRow } from './native-chat-tool-run-rows'
import { NativeChatToolRunMembers } from './NativeChatToolRunMembers'
import { isToolCallBlock } from '#shared/native-chat/native-chat-types'
import type { NativeChatStepsView } from '#shared/native-chat/settings/native-chat-appearance-settings'
import { nativeChatCallState } from '../../turn-cards/native-chat-call-state'
import { NativeChatLiveCall } from '../../turn-cards/NativeChatLiveCallFrame'

/** Mount only while expanded so collapsed runs avoid member pairing and diff work. */
export function NativeChatToolRunMemberList({
  blocks,
  headerBlocks,
  openedCommand,
  stepsView = null,
  turnIsWorking,
  previousTodoWrite,
  previousUpdatePlan,
  revealedDiff,
  onRevealDiff,
  disclosureId,
  asides
}: {
  /** Every tool block of the run; `headerBlocks` is those minus its asks. */
  blocks: NativeChatBlock[]
  headerBlocks: NativeChatBlock[]
  /** The call that opens with the run: the one its line named, or the run's one command. */
  openedCommand?: NativeChatToolCallBlock
  /** Studio's steps, whose calls say how they ended. */
  stepsView?: NativeChatStepsView | null
  turnIsWorking?: boolean
  /** Rows the transcript draws among the calls, such as the thoughts between them. */
  asides?: NativeChatToolRunAsides
  previousTodoWrite?: NativeChatToolCallBlock
  previousUpdatePlan?: NativeChatToolCallBlock
  revealedDiff?: NativeChatDiffReveal
  onRevealDiff?: (element: HTMLElement) => void
  disclosureId?: string
}): React.JSX.Element {
  // One flat keyed row list with or without asides, so a row gaining its first never remounts a line.
  const rows = useMemo(
    () =>
      buildNativeChatToolRunRows({
        blocks,
        headerBlocks,
        asides,
        previousTodoWrite,
        previousUpdatePlan
      }),
    [asides, blocks, headerBlocks, previousTodoWrite, previousUpdatePlan]
  )
  // Kept from when the run was opened: a second call must not close the first under the reader.
  const [openedRowKey] = useState(
    () =>
      rows.find(
        (row) =>
          row.kind === 'line' &&
          openedCommand !== undefined &&
          (row.block === openedCommand ||
            (row.block.type === 'tool-call' &&
              row.block.callId !== undefined &&
              row.block.callId === openedCommand.callId))
      )?.key
  )

  const renderRow = useCallback(
    (row: NativeChatToolRunRow): React.ReactNode => {
      switch (row.kind) {
        case 'aside':
          return row.element
        case 'tasks':
          return (
            <NativeChatTaskList
              {...row.taskList}
              disclosureKey={
                disclosureId === undefined ? undefined : `tasks:${disclosureId}:${row.key}`
              }
            />
          )
        case 'edit':
          return row.files.map((file, fileIndex) => (
            <NativeChatDiffCard
              key={`${row.editKey}:${fileIndex}`}
              file={file}
              revealSignal={
                revealedDiff?.editKey === row.editKey && revealedDiff.fileIndex === fileIndex
                  ? revealedDiff.requestId
                  : undefined
              }
              onReveal={onRevealDiff}
              disclosureKey={
                disclosureId === undefined
                  ? undefined
                  : `diff:${disclosureId}:${row.editKey}:${fileIndex}`
              }
            />
          ))
        case 'line': {
          const call = stepsView !== null && isToolCallBlock(row.block) ? row.block : null
          const state = call && nativeChatCallState(call, row.result, turnIsWorking)
          if (call && state === 'running') {
            return (
              <div className="pb-1.5">
                <NativeChatLiveCall call={call} result={row.result} turnIsWorking={turnIsWorking} />
              </div>
            )
          }
          return (
            <NativeChatToolLine
              callState={call ? state : undefined}
              showsCommand={stepsView === 'detailed'}
              block={row.block}
              result={row.result}
              hasDiffRow={row.hasDiffRow}
              defaultOpen={row.key === openedRowKey}
              disclosureKey={
                disclosureId === undefined ? undefined : `line:${disclosureId}:${row.lineIdentity}`
              }
            />
          )
        }
      }
    },
    [disclosureId, onRevealDiff, openedRowKey, revealedDiff, stepsView, turnIsWorking]
  )

  return (
    <NativeChatToolRunMembers
      rows={rows}
      renderRow={renderRow}
      flush={stepsView === 'detailed'}
      measurementKey={disclosureId}
      revealRowKey={revealedDiff ? `edit:${revealedDiff.editKey}` : undefined}
    />
  )
}
