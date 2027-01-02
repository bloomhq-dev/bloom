import { focusCareMenu } from '@/components/care-dial/care-dial-focus'

/** Where the keyboard starts: the option a command asked for, else the step or the search. */
export function focusOpenedModelMenu(
  event: Event,
  { optionId, searches }: { optionId: string | null; searches: boolean }
): void {
  const content = event.currentTarget
  if (!(content instanceof HTMLElement)) {
    return
  }
  const row = optionId && content.querySelector(`[data-option-id="${CSS.escape(optionId)}"]`)
  const control = row
    ? (row.querySelector<HTMLElement>('[role="slider"]:not([aria-disabled])') ??
      row.querySelector<HTMLElement>('[aria-checked="true"]:not(:disabled)') ??
      row.querySelector<HTMLElement>('button:not(:disabled)'))
    : null
  if (control) {
    event.preventDefault()
    control.focus()
  } else if (searches) {
    event.preventDefault()
    // The search takes the focus from the window itself once its list is there.
    if (!focusCareMenu(content)) {
      content.focus()
    }
  }
}

/** Lays the menu out for the chat it belongs to, not for the whole window. Before its first paint. */
export const fitToChat =
  (trigger: React.RefObject<HTMLElement | null>) =>
  (content: HTMLElement | null): void => {
    const chat = trigger.current?.closest('[data-native-chat-root]')
    if (content && chat) {
      content.style.setProperty('--chat-width', `${chat.clientWidth}px`)
    }
  }
