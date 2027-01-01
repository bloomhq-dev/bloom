import { focusFrontPane } from '@/components/tab-group/front-pane-focus'
import { requestNativeChatComposerFocus } from '@/lib/text-input/focus/native-chat-composer-focus-intent'
import { useAppStore } from '@/store'

const FOCUSABLE =
  'button:not([disabled]), input:not([disabled]), a[href], [tabindex]:not([tabindex="-1"])'

const ownBrowserWindowFrame = (): HTMLElement | null =>
  document.querySelector('[data-own-browser-window]')

/** The page's own pane, drawn over the middle of the window but elsewhere in the DOM. */
export const ownBrowserWindowPane = (): HTMLElement | null =>
  document.querySelector('[data-live-browser-float="own"]')

export function isInOwnBrowserWindow(target: EventTarget | null): boolean {
  return (
    target instanceof Element &&
    target.closest('[data-own-browser-window], [data-live-browser-float="own"]') !== null
  )
}

function focusables(root: Element | null): HTMLElement[] {
  return root
    ? Array.from(root.querySelectorAll<HTMLElement>(FOCUSABLE)).filter(
        (each) => !('ownWindowStep' in each.dataset) && each.checkVisibility()
      )
    : []
}

const part = (name: 'bar' | 'end'): HTMLElement[] =>
  focusables(ownBrowserWindowFrame()?.querySelector(`[data-own-window-${name}]`) ?? null)
const tools = (): HTMLElement[] =>
  focusables(ownBrowserWindowPane()?.querySelector('[data-own-window-tools]') ?? null)

function focusPage(): boolean {
  const page = ownBrowserWindowPane()?.querySelector<HTMLElement>('webview')
  page?.focus({ preventScroll: true })
  return page !== undefined && page !== null && document.activeElement === page
}

const focusOne = (element: HTMLElement | undefined): void => element?.focus({ preventScroll: true })

export type OwnWindowStep = 'after-bar' | 'before-page' | 'after-page' | 'after-tools'

/** Tab goes bar, address row, page, lower edge, as it looks: the DOM has the page elsewhere and before its tools. */
export function takeOwnWindowStep(step: OwnWindowStep, from: EventTarget | null): void {
  const pane = ownBrowserWindowPane()
  const inside = (selector: string): boolean =>
    from instanceof Element && from.closest(selector) !== null
  const usable =
    tools().length > 0 && pane?.querySelector('[inert] [data-own-window-tools]') === null
  if (step === 'after-bar') {
    if (inside('[data-own-window-bar]')) {
      focusOne(usable ? tools()[0] : part('end')[0])
    } else if (!usable) {
      focusOne(part('bar').at(-1))
    } else if (!focusPage()) {
      focusOne(tools().at(-1))
    }
  } else if (step === 'before-page') {
    focusOne(tools().at(-1))
  } else if (step === 'after-page') {
    focusOne(inside('[data-own-window-tools]') ? part('bar').at(-1) : part('end')[0])
  } else if (!focusPage()) {
    focusOne(part('end')[0])
  }
}

/** Back to where the person worked before the window, or to what stands in front now. */
export function leaveOwnBrowserWindow(opener: HTMLElement | null): void {
  if (
    isInOwnBrowserWindow(document.activeElement) &&
    document.activeElement instanceof HTMLElement
  ) {
    document.activeElement.blur()
  }
  if (opener?.isConnected && opener.checkVisibility() && !opener.closest('[inert]')) {
    opener.focus({ preventScroll: true })
    if (document.activeElement === opener) {
      return
    }
  }
  const { activeView, activeWorktreeId, getActiveTab } = useAppStore.getState()
  if (activeView !== 'terminal' || !activeWorktreeId) {
    return
  }
  const front = getActiveTab(activeWorktreeId)
  if (front?.contentType === 'agent-session') {
    requestNativeChatComposerFocus(front.id)
  } else {
    focusFrontPane(activeWorktreeId)
  }
}
