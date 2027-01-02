// What "only my messages" in a chat's Find counts as the person's own words. The host that searches
// the stored chat and the rows that draw it both ask here, so their counts stay the same.
import { typistOtherThanViewer } from '../../agent-session/journal/agent-journal-typed-by'
import { isPersonPromptAnswer } from '../../agent-session/requests/prompts/agent-session-approval-record'
import type { BotItemNoteBy } from '../../bots/items/bot-item-note'
import type { NativeChatResolvedPrompt } from '../input/questions/native-chat-resolution-receipt'
import type { NativeChatMessage } from '../native-chat-types'

/** A message a person wrote in Orca, on any of their devices: not another agent's, a connector's, an
 *  automation's, or Orca's own. */
export function isNativeChatPersonMessage(message: NativeChatMessage): boolean {
  return (
    message.role === 'user' &&
    !message.from &&
    !message.asker &&
    !message.automationRun &&
    !message.restartContinuation &&
    !message.notTyped &&
    // A take-over's goal is the owner's own words, and all its bubble shows.
    (!message.orcaNotice || message.tookOver?.goal !== undefined)
  )
}

/** A person's message, and that person is the one looking. */
export function isNativeChatOwnMessage(
  message: NativeChatMessage,
  viewerAccountId: string | null | undefined
): boolean {
  return (
    isNativeChatPersonMessage(message) &&
    typistOtherThanViewer(message.typist, viewerAccountId) === undefined
  )
}

/** Whether a person, not a coordinator through Orca, settled this prompt. */
export function isNativeChatPersonAnswer({ resolution }: NativeChatResolvedPrompt): boolean {
  return resolution.state === 'resolved' && isPersonPromptAnswer(resolution.resolvedBy ?? '')
}

/** Only the owner's comments draw as their message; their other changes are Orca's wording. */
export const isNativeChatOwnerNote = (note: { by: BotItemNoteBy }): boolean => note.by === 'owner'
