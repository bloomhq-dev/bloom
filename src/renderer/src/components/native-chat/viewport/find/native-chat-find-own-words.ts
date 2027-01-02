// How the transcript marks the viewer's own words, and which drawn matches "only my messages" keeps.
import {
  isQueuedBatchText,
  readQueuedBatchHeading
} from '#shared/native-chat/input/queued-messages/queued-batch-heading'

const OWN_ATTRIBUTE = 'data-native-chat-find-own'
const OWN_SELECTOR = `[${OWN_ATTRIBUTE}]`
/** An answer or comment the host lists under its row's journal id. */
export const NATIVE_CHAT_FIND_ANSWER_ATTRIBUTE = 'data-native-chat-find-answer'

export type NativeChatOwnWordsAttributes = {
  [OWN_ATTRIBUTE]?: '' | 'batch'
  [NATIVE_CHAT_FIND_ANSWER_ATTRIBUTE]?: string
}

/** For the element drawing a message the viewer wrote, as `markdown`. */
export function nativeChatOwnMessageAttributes(markdown: string): NativeChatOwnWordsAttributes {
  return { [OWN_ATTRIBUTE]: isQueuedBatchText(markdown) ? 'batch' : '' }
}

/** For the element drawing the person's answer or comment in the row `itemId`. */
export function nativeChatOwnAnswerAttributes(
  itemId: string | undefined
): NativeChatOwnWordsAttributes {
  return itemId === undefined
    ? { [OWN_ATTRIBUTE]: '' }
    : { [OWN_ATTRIBUTE]: '', [NATIVE_CHAT_FIND_ANSWER_ATTRIBUTE]: itemId }
}

type BatchHeading = { element: Element; otherPerson: boolean }

/** Queued messages sent together: Orca's headings and another person's part are not the viewer's. */
function isOwnBatchPart(match: Range, headings: readonly BatchHeading[]): boolean {
  const heading = headings.findLast(
    ({ element }) =>
      element.contains(match.startContainer) ||
      (element.compareDocumentPosition(match.startContainer) & Node.DOCUMENT_POSITION_FOLLOWING) !==
        0
  )
  return !heading || (!heading.element.contains(match.startContainer) && !heading.otherPerson)
}

export function nativeChatOwnFindMatches(matches: readonly Range[]): Range[] {
  const batches = new Map<Element, BatchHeading[]>()
  return matches.filter((match) => {
    const start = match.startContainer
    const own = (start instanceof Element ? start : start.parentElement)?.closest(OWN_SELECTOR)
    if (!own) {
      return false
    }
    if (own.getAttribute(OWN_ATTRIBUTE) !== 'batch') {
      return true
    }
    let headings = batches.get(own)
    if (!headings) {
      headings = Array.from(own.querySelectorAll('p')).flatMap((element) => {
        const heading = readQueuedBatchHeading(element.textContent ?? '')
        return heading ? { element, ...heading } : []
      })
      batches.set(own, headings)
    }
    return isOwnBatchPart(match, headings)
  })
}
