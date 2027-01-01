import { createContext } from 'react'
import { agentJournalToolCallLifecycle } from '#shared/agent-session/journal/agent-journal-tool-call-lifecycle'
import {
  isToolCallBlock,
  type NativeChatBlock,
  type NativeChatMessage,
  type NativeChatToolCallBlock,
  type NativeChatToolResultBlock
} from '#shared/native-chat/native-chat-types'
import { diffForToolCallRow } from '#shared/native-chat/tools/native-chat-diff'
import { nativeChatEditFileBaseName } from '#shared/native-chat/tools/native-chat-edit-model'
import { pairToolBlocks } from '#shared/native-chat/tools/native-chat-tool-pairs'

export type NativeChatCallState = 'running' | 'done' | 'failed' | 'stopped'

/** How Claude ends the result of a call the person stopped, which it reports as an error. */
const CUT_SHORT =
  /\[Request interrupted by user|<error>Command was aborted before completion<\/error>/

/** What the agent said of a call; null where it never said. */
export function nativeChatCallState(
  call: NativeChatToolCallBlock,
  result: NativeChatToolResultBlock | undefined,
  turnIsWorking: boolean | undefined
): NativeChatCallState | null {
  const lifecycle = agentJournalToolCallLifecycle(call)
  const failed = lifecycle === 'failed' || result?.isError === true
  if (lifecycle === 'interrupted' || (failed && CUT_SHORT.test(result?.output ?? ''))) {
    return 'stopped'
  }
  if (failed) {
    return 'failed'
  }
  if (lifecycle === 'completed') {
    return 'done'
  }
  // A call without a state counts only while its turn works, or an old one would run forever.
  const runs = lifecycle === 'running' ? turnIsWorking !== false : turnIsWorking === true && !result
  return runs ? 'running' : null
}

export type NativeChatRunningCall = {
  call: NativeChatToolCallBlock
  result: NativeChatToolResultBlock | undefined
}

export function nativeChatRunningCalls(
  blocks: readonly NativeChatBlock[],
  turnIsWorking: boolean | undefined
): NativeChatRunningCall[] {
  return pairToolBlocks(blocks).flatMap(({ call, result }) =>
    call && nativeChatCallState(call, result, turnIsWorking) === 'running' ? [{ call, result }] : []
  )
}

/** How many calls failed and how many were stopped. */
export function nativeChatCallCounts(blocks: readonly NativeChatBlock[]): {
  failed: number
  stopped: number
} {
  const states = pairToolBlocks(blocks).map(({ call, result }) =>
    call ? nativeChatCallState(call, result, undefined) : result?.isError ? 'failed' : null
  )
  return {
    failed: states.filter((state) => state === 'failed').length,
    stopped: states.filter((state) => state === 'stopped').length
  }
}

/** When a call began: a grouped run's blocks no longer say which message brought them. */
export function nativeChatCallStartedAt(
  call: NativeChatToolCallBlock,
  messages: readonly NativeChatMessage[]
): number | null {
  const holder = messages.find(({ blocks }) =>
    blocks.some(
      (block) =>
        block === call ||
        (call.callId !== undefined && isToolCallBlock(block) && block.callId === call.callId)
    )
  )
  return holder?.timestamp ?? null
}

export type NativeChatStepRun = {
  messages: readonly NativeChatMessage[]
  /** The agent waits for the person, so its open call is not running yet. */
  waiting: boolean
  /** What the approval card above the message box says; null without such a card. */
  approvalCardText: string | null
}

/** The step a call is drawn in; null outside Studio's cards. */
export const NativeChatStepRunContext = createContext<NativeChatStepRun | null>(null)

/** Whether the approval card shows all of this edit, so its step need not draw it again. */
export function nativeChatEditIsOnApprovalCard(
  call: NativeChatToolCallBlock,
  cardText: string | null
): boolean {
  const diff = cardText === null ? null : diffForToolCallRow(call, false)
  if (cardText === null || !diff) {
    return false
  }
  // The card marks a line that stays the same as context; the call has it on both sides.
  const onCard = new Set(cardText.split('\n'))
  const edited = diff.filter(({ kind }) => kind === 'add' || kind === 'del')
  const named = diff.filter(({ kind }) => kind === 'meta')
  return (
    edited.length > 0 &&
    edited.every(({ kind, text }) =>
      [kind === 'add' ? '+' : '-', ' ', ''].some((mark) => onCard.has(`${mark}${text}`))
    ) &&
    named.every(({ text }) => cardText.includes(nativeChatEditFileBaseName(text)))
  )
}
