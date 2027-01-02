import type { RefObject } from 'react'
import { copySelectedTextFromUserInput } from '@/lib/clipboard/copy-selected-text-from-user-input'
import { useAppStore } from '../../../store/index'
import type { NativeChatComposerHandle } from '@/store/native-chat/mounted-composers/native-chat-composer-handle'
import {
  formatNativeChatQuote,
  readNativeChatQuotableSelection
} from '../../../../../shared/native-chat/input/quotes/native-chat-quote-selection'
import { readNativeChatTranscriptSelection } from './native-chat-transcript-selection'
import {
  startNativeChatReply,
  type NativeChatReplyBot
} from '../composer/reply/native-chat-reply-context'
import { nativeChatPartReply } from '../composer/reply/native-chat-part-reply'
import { SelectionAddToChatPopover } from './SelectionAddToChatPopover'

function copyTranscriptSelectionOnSelect(root: HTMLElement): void {
  if (!useAppStore.getState().settings?.terminalClipboardOnSelect) {
    return
  }
  // Swallowed like the terminal's copy on select: a failed copy leaves the selection to retry.
  void copySelectedTextFromUserInput({
    text: readNativeChatTranscriptSelection(root),
    writeClipboardText: window.api.ui.writeClipboardText
  }).catch(() => {})
}

/** A box a selection is quoted into: chat's composer, or an item's comment box. */
export type NativeChatQuoteTarget = Pick<NativeChatComposerHandle, 'acceptsText' | 'appendText'>

/** The quote target of a box built on chat's composer. */
export function composerQuoteTarget(
  composer: RefObject<NativeChatComposerHandle | null>
): NativeChatQuoteTarget {
  return {
    acceptsText: () => composer.current?.acceptsText() === true,
    appendText: (text, options) => composer.current?.appendText(text, options)
  }
}

export function NativeChatSelectionQuote({
  rootRef,
  composerRef,
  enabled,
  replyBotOf
}: {
  rootRef: RefObject<HTMLElement | null>
  composerRef: RefObject<NativeChatQuoteTarget | null>
  enabled: boolean
  /** Set in a chat, where a selected part is replied to; elsewhere it goes into the box as text. */
  replyBotOf?: (messageId: string) => NativeChatReplyBot | null | undefined
}): React.JSX.Element {
  return (
    <SelectionAddToChatPopover
      rootRef={rootRef}
      enabled={enabled}
      readQuotable={(root) => {
        const quotable = composerRef.current?.acceptsText()
          ? readNativeChatQuotableSelection(root)
          : null
        return (
          quotable && {
            ...quotable,
            replies: replyBotOf !== undefined && nativeChatPartReply(quotable, replyBotOf) !== null
          }
        )
      }}
      onSelectionSettled={copyTranscriptSelectionOnSelect}
      onAdd={(text) => {
        const quotable =
          replyBotOf && rootRef.current ? readNativeChatQuotableSelection(rootRef.current) : null
        const reply = quotable && replyBotOf ? nativeChatPartReply(quotable, replyBotOf) : null
        if (!reply || !startNativeChatReply(reply.from, reply.source)) {
          composerRef.current?.appendText(formatNativeChatQuote(text))
        }
      }}
    />
  )
}
