import { useCallback, type RefObject } from 'react'
import {
  markNativeChatJumpedMessage,
  type NativeChatQuotedMessageJump
} from '../../composer/reply/native-chat-reply-context'
import type { useNativeChatHistoryJump } from './use-native-chat-history-jump'

/** How far back a click on a sent quote looks for its message. */
const QUOTED_MESSAGE_MAX_PAGES = 40

/** Goes from a sent reply to the message it quotes, loading older history for it. */
export function useNativeChatQuotedJump({
  scrollRef,
  beginNavigation,
  readerLeavesEnd,
  startHistoryJump
}: {
  scrollRef: RefObject<HTMLElement | null>
  beginNavigation: () => void
  readerLeavesEnd: () => void
  startHistoryJump: ReturnType<typeof useNativeChatHistoryJump>['start']
}): NativeChatQuotedMessageJump {
  return useCallback<NativeChatQuotedMessageJump>(
    ({ quote, messageId }, { focus, onMissing }) => {
      beginNavigation()
      readerLeavesEnd()
      startHistoryJump(
        {
          kind: 'quoted',
          quote,
          replyId: messageId,
          budget: { pages: QUOTED_MESSAGE_MAX_PAGES },
          onFound: (id) => markNativeChatJumpedMessage(scrollRef.current, id, focus)
        },
        (result) => {
          if (result === 'missing' || result === 'failed' || result === 'budget-exhausted') {
            onMissing()
          }
        }
      )
    },
    [beginNavigation, readerLeavesEnd, scrollRef, startHistoryJump]
  )
}
