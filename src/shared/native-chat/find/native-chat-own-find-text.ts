// The person's own words in stored rows, as text a Find over the whole chat can count.
import type { AgentJournalItemBody } from '../../agent-session/journal/agent-session-journal-types'
import { urlApprovalProgress } from '../../agent-session/requests/prompts/agent-session-approval-subject'
import {
  isQueuedBatchText,
  readQueuedBatchHeading
} from '../input/queued-messages/queued-batch-heading'
import { nativeChatReceiptAnswers } from '../input/questions/native-chat-resolution-receipt'
import { stripSentImagePromptMarkers } from '../transcript/images/native-chat-sent-image-prompt-markers'
import { NATIVE_CHAT_FIND_SEGMENT_BREAK } from './native-chat-find-match-count'
import { nativeChatFindText } from './native-chat-find-text'
import { isNativeChatOwnerNote, isNativeChatPersonAnswer } from './native-chat-own-words'

/** The person's words in a row that is no message, as its transcript row draws them: the answer to a
 *  question, words sent with a refusal, comments on an item. Null when it holds none. */
export function nativeChatOwnAnswerText(body: AgentJournalItemBody): string | null {
  let words: string[] = []
  if (body.kind === 'question' && isNativeChatPersonAnswer(body)) {
    words = nativeChatReceiptAnswers(body).flatMap(({ answer }) => answer || [])
  } else if (
    body.kind === 'approval' &&
    isNativeChatPersonAnswer(body) &&
    !urlApprovalProgress(body)
  ) {
    words = body.resolution.feedback ? [body.resolution.feedback] : []
  } else if (body.kind === 'bot-item-note' && isNativeChatOwnerNote(body)) {
    words = body.entries.flatMap((entry) =>
      entry.event === 'commented'
        ? nativeChatFindText(
            stripSentImagePromptMarkers(entry.text, entry.images?.length ?? 0),
            false
          )
        : []
    )
  }
  return words.length > 0 ? words.join(NATIVE_CHAT_FIND_SEGMENT_BREAK) : null
}

/** A message's drawn text with only the viewer's words: queued messages sent together lose Orca's
 *  headings and what another person wrote. */
export function nativeChatOwnFindText(source: string, text: string): string {
  if (!isQueuedBatchText(source)) {
    return text
  }
  let otherPerson = false
  return text
    .split(NATIVE_CHAT_FIND_SEGMENT_BREAK)
    .filter((segment) => {
      const heading = readQueuedBatchHeading(segment)
      otherPerson = heading?.otherPerson ?? otherPerson
      return !heading && !otherPerson
    })
    .join(NATIVE_CHAT_FIND_SEGMENT_BREAK)
}
