import { createContext, useLayoutEffect, useRef, type RefObject } from 'react'
import {
  createNativeChatReplyTarget,
  setNativeChatReplyTarget,
  type NativeChatReplySource
} from '@/store/native-chat/replies/native-chat-reply-target'
import {
  rememberNativeChatQuotedMessage,
  type NativeChatSentQuote
} from './native-chat-quoted-message'
import { nativeChatPrimaryComposer } from '@/store/native-chat/mounted-composers/native-chat-composer-destination'

export type NativeChatReplyBot = Required<Pick<NativeChatReplySource, 'botId' | 'botName'>>

/** The group member whose turn the agent rows below belong to. */
export const NativeChatReplyBotContext = createContext<NativeChatReplyBot | null>(null)

/** Goes to the message a sent reply quotes; `onMissing` when this chat no longer holds it. */
export type NativeChatQuotedMessageJump = (
  reply: { quote: Pick<NativeChatSentQuote, 'author' | 'excerpt'>; messageId: string },
  options: { focus: boolean; onMissing: () => void }
) => void

/** Absent where a sent reply stands outside a transcript, as on a queued card. */
export const NativeChatQuotedMessageJumpContext = createContext<NativeChatQuotedMessageJump | null>(
  null
)

/** Points the chat's message box at `source` and hands the user back to typing there. Does nothing
 *  while the box is not shown (a question card answers instead); a queued-message editor never takes it. */
export function startNativeChatReply(from: Element | null, source: NativeChatReplySource): boolean {
  const root = from?.closest<HTMLElement>('[data-native-chat-root]') ?? null
  const composer = nativeChatPrimaryComposer(root)
  if (!composer) {
    return false
  }
  const target = createNativeChatReplyTarget({
    ...source,
    forgotten: readNativeChatMessageForgotten(root, source.messageId)
  })
  setNativeChatReplyTarget(composer.scopeKey, target)
  rememberNativeChatQuotedMessage(target, source.messageId)
  composer.handle.focus()
  return true
}

/** A message jump the transcript answers when it holds that message; `found` reports whether it did. */
const REVEAL_MESSAGE_EVENT = 'native-chat:reveal-message'
/** Fired on the chat root when the transcript's messages change, so availability is asked again. */
export const NATIVE_CHAT_MESSAGES_CHANGED_EVENT = 'native-chat:messages-changed'
/** Tells `from`'s chat that its transcript's messages changed, so a reply strip asks again. */
export function announceNativeChatMessagesChanged(from: Element | null): void {
  from
    ?.closest('[data-native-chat-root]')
    ?.dispatchEvent(new Event(NATIVE_CHAT_MESSAGES_CHANGED_EVENT))
}
/** The message a live reply answers. */
export type NativeChatRevealMessage = {
  messageId: string
}
type RevealMessageDetail = {
  message: NativeChatRevealMessage
  probe: boolean
  found: string | null
  forgotten?: boolean
}

/** Whether the agent's history was summarized or handed over after this message. */
function readNativeChatMessageForgotten(root: Element | null, messageId: string): boolean {
  const detail: RevealMessageDetail = { message: { messageId }, probe: true, found: null }
  root?.dispatchEvent(new CustomEvent(REVEAL_MESSAGE_EVENT, { detail }))
  return detail.forgotten === true
}

/** Each chat's latest jump; an older one still waiting for its row must not land after it. */
const latestReveal = new WeakMap<Element, number>()
let revealSequence = 0

/** With `probe`, only asks whether the transcript holds the message; `focus` moves focus to it once it lands. */
export function requestNativeChatMessageReveal(
  from: Element | null,
  message: NativeChatRevealMessage,
  options: { probe: boolean; focus?: boolean }
): boolean {
  const root = from?.closest('[data-native-chat-root]')
  if (!root) {
    return false
  }
  const detail: RevealMessageDetail = { message, probe: options.probe, found: null }
  root.dispatchEvent(new CustomEvent(REVEAL_MESSAGE_EVENT, { detail }))
  if (detail.found && !options.probe) {
    revealSequence += 1
    latestReveal.set(root, revealSequence)
    markNativeChatRevealedMessage(root, detail.found, options.focus === true, revealSequence)
  }
  return detail.found !== null
}

const LANDED_MS = 1500
/** Each row's pending outline removal, so jumping to it again gives the new outline its full time. */
const landedTimers = new WeakMap<Element, ReturnType<typeof setTimeout>>()
const LANDING_FRAMES = 60

/** Outlines a message a jump of the transcript's own just went to. */
export function markNativeChatJumpedMessage(
  from: Element | null,
  messageId: string,
  focus: boolean
): void {
  const root = from?.closest('[data-native-chat-root]')
  if (root) {
    revealSequence += 1
    latestReveal.set(root, revealSequence)
    markNativeChatRevealedMessage(root, messageId, focus, revealSequence)
  }
}

/** Once the jumped-to row is drawn: outline it briefly and move focus there, so keyboard and screen-reader users land too. */
function markNativeChatRevealedMessage(
  root: Element,
  messageId: string,
  focus: boolean,
  request: number,
  frame = 0
): void {
  if (latestReveal.get(root) !== request) {
    return
  }
  const named = `[data-native-chat-message-id="${CSS.escape(messageId)}"]`
  // The transcript's slot carries the id too; the ring is drawn by the message inside it.
  const row =
    root.querySelector<HTMLElement>(`${named}[data-native-chat-message-author]`) ??
    root.querySelector<HTMLElement>(named)
  if (!row) {
    if (frame < LANDING_FRAMES) {
      requestAnimationFrame(() =>
        markNativeChatRevealedMessage(root, messageId, focus, request, frame + 1)
      )
    }
    return
  }
  row.setAttribute('data-native-chat-reply-landed', '')
  // Keyboard users land on the message; a mouse click keeps the caret in the message box.
  if (focus) {
    if (!row.hasAttribute('tabindex')) {
      row.tabIndex = -1
    }
    row.focus({ preventScroll: true })
  }
  clearTimeout(landedTimers.get(row))
  landedTimers.set(
    row,
    setTimeout(() => row.removeAttribute('data-native-chat-reply-landed'), LANDED_MS)
  )
}

/** The transcript's side: answers reveal requests in its chat. Layout-time, so a strip's
 *  passive probe on the same commit already finds it. The listener stays attached while the
 *  transcript updates and always asks the latest `reveal`; each update announces one change. */
export function useNativeChatMessageRevealAnswer(
  scrollRef: RefObject<HTMLElement | null>,
  reveal: ((message: NativeChatRevealMessage, probe: boolean) => string | null) | null,
  isForgotten?: (messageId: string) => boolean
): void {
  const latest = useRef(reveal)
  const latestIsForgotten = useRef(isForgotten)
  const answering = reveal !== null
  useLayoutEffect(() => {
    const root = scrollRef.current?.closest('[data-native-chat-root]')
    if (!root || !answering) {
      return
    }
    const onReveal = (event: Event): void => {
      const detail: RevealMessageDetail | undefined =
        event instanceof CustomEvent ? event.detail : undefined
      if (detail && !detail.found) {
        detail.found = latest.current?.(detail.message, detail.probe) ?? null
        detail.forgotten = latestIsForgotten.current?.(detail.message.messageId)
      }
    }
    root.addEventListener(REVEAL_MESSAGE_EVENT, onReveal)
    return () => {
      root.removeEventListener(REVEAL_MESSAGE_EVENT, onReveal)
      // The transcript leaving (an empty, loading or error view) is a change too.
      announceNativeChatMessagesChanged(root)
    }
  }, [answering, scrollRef])
  useLayoutEffect(() => {
    latestIsForgotten.current = isForgotten
  }, [isForgotten])
  // After the listener above: `reveal` changes with the transcript's messages, so anything showing
  // availability asks again, once, and gets the new answer.
  useLayoutEffect(() => {
    latest.current = reveal
    if (reveal) {
      announceNativeChatMessagesChanged(scrollRef.current)
    }
  }, [reveal, scrollRef])
}
