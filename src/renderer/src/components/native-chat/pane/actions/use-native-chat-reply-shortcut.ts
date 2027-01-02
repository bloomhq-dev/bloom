import { useEffect, type RefObject } from 'react'
import { addAppKeyListener, removeAppKeyListener } from '@/lib/keyboard/app-keyboard-router'
import { getShortcutPlatform } from '@/lib/keyboard/shortcut-platform'
import { keybindingMatchesAction } from '#shared/keybindings/matching'
import { useAppStore } from '@/store'
import { NATIVE_CHAT_SUBAGENT_SHEET_ATTRIBUTE } from '@/lib/agent-session/navigation/native-chat-open-subagent'
import type { NativeChatComposerHandle } from '@/store/native-chat/mounted-composers/native-chat-composer-handle'
import type { NativeChatMessageListHandle } from '../../messages/actions/use-native-chat-reveal-latest'
import { startNativeChatReply } from '../../composer/reply/native-chat-reply-context'
import {
  readNativeChatContextMenuTarget,
  type NativeChatContextMenuTarget
} from './native-chat-context-menu-target'

const ROW = '[data-native-chat-message-id]'

/** What the Reply key answers: the selected part, else the focused message, else the newest answer drawn. */
function replyTargetOf(
  focused: Element,
  sources: Parameters<typeof readNativeChatContextMenuTarget>[1]
): NativeChatContextMenuTarget['replyTo'] {
  const { root } = sources
  const inMessage = readNativeChatContextMenuTarget(focused, sources).replyTo
  if (inMessage || !root) {
    return inMessage
  }
  const newest = [...root.querySelectorAll(`${ROW}[data-native-chat-message-author="agent"]`)].at(
    -1
  )
  return newest ? readNativeChatContextMenuTarget(newest, sources).replyTo : null
}

export function useNativeChatReplyShortcut({
  enabled,
  rootRef,
  composerRef,
  messageListRef
}: {
  enabled: boolean
  rootRef: RefObject<HTMLElement | null>
  composerRef: RefObject<NativeChatComposerHandle | null>
  messageListRef?: RefObject<Partial<
    Pick<NativeChatMessageListHandle, 'messageCopyText' | 'messageReplyBot'>
  > | null>
}): void {
  useEffect(() => {
    if (!enabled) {
      return
    }
    const platform = getShortcutPlatform()
    const onKeyDown = (event: KeyboardEvent): void => {
      const root = rootRef.current
      if (
        event.defaultPrevented ||
        !root ||
        !(event.target instanceof Element) ||
        !root.contains(event.target) ||
        !keybindingMatchesAction('chat.reply', event, platform, useAppStore.getState().keybindings)
      ) {
        return
      }
      event.preventDefault()
      event.stopPropagation()
      // A subagent sheet covers the conversation this would answer.
      if (event.repeat || root.querySelector(`[${NATIVE_CHAT_SUBAGENT_SHEET_ATTRIBUTE}]`)) {
        return
      }
      const replyTo = replyTargetOf(event.target, {
        root,
        composer: composerRef.current,
        messageList: messageListRef?.current ?? null,
        linkContext: null
      })
      if (replyTo) {
        startNativeChatReply(replyTo.from, replyTo.source)
      }
    }
    addAppKeyListener('keydown', onKeyDown)
    return () => removeAppKeyListener('keydown', onKeyDown)
  }, [composerRef, enabled, messageListRef, rootRef])
}
