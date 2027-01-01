import { useContext, useMemo } from 'react'
import { ChevronRight } from 'lucide-react'
import { useTranslate } from '@/i18n/use-translate'
import { cn } from '@/lib/class-names'
import { occurrenceKeyed } from '#shared/native-chat/input/task-lists/native-chat-task-list'
import type {
  NativeChatBlock,
  NativeChatToolCallBlock,
  NativeChatToolResultBlock
} from '#shared/native-chat/native-chat-types'
import { diffForToolCallRow } from '#shared/native-chat/tools/native-chat-diff'
import { nativeChatToolLineView } from '#shared/native-chat/tools/native-chat-tool-line-view'
import { nativeChatToolOutputText } from '#shared/native-chat/tools/native-chat-tool-output'
import { pairToolBlocks } from '#shared/native-chat/tools/native-chat-tool-pairs'
import { useNativeChatDisclosure } from '../messages/disclosure/native-chat-disclosure-store'
import { NativeChatDiffView } from '../tools/diffs/NativeChatDiffView'
import { NativeChatToolName } from '../tools/lines/NativeChatToolAnnotations'
import { NativeChatToolOutput } from '../tools/lines/NativeChatToolOutput'
import {
  nativeChatCallState,
  nativeChatEditIsOnApprovalCard,
  nativeChatRunningCalls,
  NativeChatStepRunContext
} from './native-chat-call-state'
import { NativeChatCallOutcome } from './NativeChatCallOutcome'
import { NativeChatStepSpinner } from './NativeChatStepSpinner'

/** One call as it runs: what it is for, the command, how long it has run and what it said so far. */
export function NativeChatLiveCall({
  call,
  result,
  turnIsWorking
}: {
  call: NativeChatToolCallBlock
  result: NativeChatToolResultBlock | undefined
  turnIsWorking: boolean | undefined
}): React.JSX.Element {
  const t = useTranslate()
  const step = useContext(NativeChatStepRunContext)
  const waiting = step?.waiting === true
  const approvalCard = step?.approvalCardText ?? null
  const { open, setOpen } = useNativeChatDisclosure(
    call.callId === undefined ? undefined : `live:${call.callId}`,
    false
  )
  const view = useMemo(() => nativeChatToolLineView(call, result, false), [call, result])
  const diff = useMemo(
    () =>
      nativeChatEditIsOnApprovalCard(call, approvalCard) ? null : diffForToolCallRow(call, false),
    [call, approvalCard]
  )
  const state = nativeChatCallState(call, result, turnIsWorking)
  const { label } = view
  const command = label?.fullCommand ?? null
  const output =
    view.body && nativeChatToolOutputText(view.body.output).trim() !== '' ? view.body : null
  const head = (
    <>
      {state === 'running' && !waiting ? (
        <span className="flex h-5 shrink-0 items-center">
          <NativeChatStepSpinner className="size-3" />
        </span>
      ) : null}
      <span className="min-w-0 flex-1">
        <span className="flex min-w-0 items-baseline gap-2 text-sm leading-5">
          <span className="min-w-0 break-words font-semibold text-chat-foreground-strong">
            {label?.described ? (
              label.target
            ) : (
              <NativeChatToolName name={call.name} mcpIdentity={call.mcpIdentity} />
            )}
          </span>
          {!command && label?.target ? (
            <span
              dir="auto"
              title={label.title ?? label.target}
              className="min-w-0 flex-1 truncate text-xs text-chat-foreground-faint"
            >
              {label.target}
            </span>
          ) : null}
        </span>
        {command ? (
          <span
            dir="auto"
            data-native-chat-live-command=""
            className={cn(
              'mt-0.5 block font-mono text-xs text-chat-foreground-faint',
              open
                ? 'max-h-64 overflow-auto break-words whitespace-pre-wrap scrollbar-sleek'
                : 'truncate'
            )}
          >
            {command}
          </span>
        ) : null}
      </span>
      <span className="flex h-5 shrink-0 items-center gap-1.5">
        <NativeChatCallOutcome call={call} state={state} />
        {command ? (
          <ChevronRight
            aria-hidden
            className={cn(
              'size-3.5 text-chat-foreground-faint transition-transform motion-reduce:transition-none',
              open && 'rotate-90'
            )}
          />
        ) : null}
      </span>
    </>
  )
  const headClass = 'flex w-full min-w-0 items-start gap-2 px-2.5 py-1.5 text-left'
  return (
    <div
      data-native-chat-live-call=""
      className="mt-1.5 overflow-hidden rounded-lg border border-chat-code-border bg-chat-code-surface"
    >
      {command ? (
        <button
          type="button"
          aria-expanded={open}
          className={cn(
            headClass,
            'rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring'
          )}
          onClick={() => setOpen(!open)}
        >
          {head}
        </button>
      ) : (
        <div className={headClass}>{head}</div>
      )}
      {diff || output ? (
        // The frame is the border, and the newest lines show first.
        <div className="flex max-h-44 flex-col-reverse overflow-y-auto border-t border-chat-code-border scrollbar-sleek [&_[data-native-chat-code-content]]:max-h-none [&_[data-native-chat-code-content]]:rounded-none [&_[data-native-chat-code-content]]:border-0">
          {diff ? (
            <NativeChatDiffView lines={diff} />
          ) : output ? (
            <NativeChatToolOutput body={output} />
          ) : null}
        </div>
      ) : state === 'running' && !waiting ? (
        <p className="border-t border-chat-code-border px-2.5 py-1.5 text-xs text-chat-foreground-faint">
          {t('studio.chat.noOutputYet', 'No output yet')}
        </p>
      ) : null}
    </div>
  )
}

/** What a working step is at: every call that runs, or the one that ended last. */
export function NativeChatLiveCallFrame({
  blocks,
  turnIsWorking
}: {
  blocks: readonly NativeChatBlock[]
  turnIsWorking: boolean | undefined
}): React.JSX.Element {
  const approvalCard = useContext(NativeChatStepRunContext)?.approvalCardText ?? null
  const shown = useMemo(() => {
    const running = nativeChatRunningCalls(blocks, turnIsWorking)
    const latest = pairToolBlocks(blocks).findLast(({ call }) => call)
    const now =
      running.length > 0 || !latest?.call ? running : [{ call: latest.call, result: latest.result }]
    return now.filter(({ call }) => !nativeChatEditIsOnApprovalCard(call, approvalCard))
  }, [blocks, turnIsWorking, approvalCard])
  return (
    <>
      {occurrenceKeyed(shown, ({ call }) => call.callId ?? call.name).map(
        ([{ call, result }, key]) => (
          <NativeChatLiveCall key={key} call={call} result={result} turnIsWorking={turnIsWorking} />
        )
      )}
    </>
  )
}
