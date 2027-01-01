import type { GlobalSettings } from '#shared/settings/global-settings-types'
import {
  terminalLinkClickBehaviorFor,
  webLinkClickBehaviorFor,
  type TerminalLinkClickBehavior
} from '@/components/terminal-pane/links/gestures/terminal-link-click-behavior'

/** Preserve direct link opens for profiles that disabled terminal popovers before click actions existed. */
export function nativeChatPlainLinkClickBehavior(
  settings:
    | Pick<GlobalSettings, 'terminalLinkClickBehavior' | 'terminalLinkActionPopoverEnabled'>
    | null
    | undefined
): TerminalLinkClickBehavior {
  if (settings?.terminalLinkClickBehavior === undefined) {
    return settings?.terminalLinkActionPopoverEnabled === false ? 'open' : 'actions'
  }
  return terminalLinkClickBehaviorFor(settings)
}

export function nativeChatPlainWebLinkClickBehavior(
  settings:
    | Pick<
        GlobalSettings,
        'terminalLinkClickBehavior' | 'terminalLinkActionPopoverEnabled' | 'askWhereLinksOpen'
      >
    | null
    | undefined
): TerminalLinkClickBehavior {
  return webLinkClickBehaviorFor(nativeChatPlainLinkClickBehavior(settings), settings)
}
