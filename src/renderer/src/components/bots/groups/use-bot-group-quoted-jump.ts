import { useCallback, useLayoutEffect, useRef, type RefObject } from 'react'
import { botGroupTurnReplyText, type BotGroupMessage } from '#shared/bots/groups/bot-group'
import type { NativeChatMessage } from '#shared/native-chat/native-chat-types'
import {
  requestNativeChatMessageReveal,
  type NativeChatQuotedMessageJump
} from '../../native-chat/composer/reply/native-chat-reply-context'
import {
  findNativeChatQuotedMessage,
  nativeChatQuotableOf,
  type NativeChatQuotable
} from '../../native-chat/composer/reply/native-chat-quoted-message'
import type { BotGroupTranscriptRows } from './bot-group-transcript-rows'

/** Goes from a sent reply in a room to the message it quotes, loading earlier pages for it. */
export function useBotGroupQuotedJump({
  scrollRef,
  loadEarlierUntil,
  ...room
}: {
  messages: readonly BotGroupMessage[]
  hasEarlier: boolean
  ownerRows: ReadonlyMap<string, NativeChatMessage>
  rows: BotGroupTranscriptRows
  scrollRef: RefObject<HTMLElement | null>
  loadEarlierUntil: (reached: () => boolean) => void
}): NativeChatQuotedMessageJump {
  const latest = useRef(room)
  useLayoutEffect(() => {
    latest.current = room
  })
  return useCallback<NativeChatQuotedMessageJump>(
    ({ quote, messageId: replyId }, { focus, onMissing }) =>
      loadEarlierUntil(() => {
        const { messages, hasEarlier, ownerRows, rows } = latest.current
        const end = messages.findIndex(({ id }) => id === replyId)
        const above = messages.slice(0, end === -1 ? undefined : end).flatMap((message) => {
          const post = ownerRows.get(message.id)
          return [
            ...(post ? [nativeChatQuotableOf(post)] : []),
            ...message.turns.flatMap((turn): (NativeChatQuotable | null)[] => {
              const drawn = rows.drawnMessages(turn.operationId)
              return drawn?.length
                ? drawn.map(nativeChatQuotableOf)
                : [
                    {
                      id: turn.operationId,
                      author: 'agent',
                      text: botGroupTurnReplyText(turn.reply, turn.answer) ?? ''
                    }
                  ]
            })
          ].filter((entry) => entry !== null)
        })
        const messageId = findNativeChatQuotedMessage(above, quote)
        const reached =
          messageId !== null &&
          requestNativeChatMessageReveal(scrollRef.current, { messageId }, { probe: false, focus })
        if (!reached && !hasEarlier) {
          onMissing()
        }
        return reached
      }),
    [loadEarlierUntil, scrollRef]
  )
}
