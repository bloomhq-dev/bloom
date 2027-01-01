import type { GlobalSettings } from '#shared/settings/global-settings-types'

export type TerminalLinkClickBehavior = 'actions' | 'open' | 'none'

/** Resolves the new preference while keeping older profiles behaviorally identical. */
export function terminalLinkClickBehaviorFor(
  settings:
    | Pick<GlobalSettings, 'terminalLinkClickBehavior' | 'terminalLinkActionPopoverEnabled'>
    | null
    | undefined
): TerminalLinkClickBehavior {
  if (settings?.terminalLinkClickBehavior === 'open') {
    return 'open'
  }
  if (settings?.terminalLinkClickBehavior === 'none') {
    return 'none'
  }
  return settings?.terminalLinkActionPopoverEnabled === false ? 'none' : 'actions'
}

/** A web link stops asking once a place is chosen; files keep the plain-click setting as it is. */
export function webLinkClickBehaviorFor(
  behavior: TerminalLinkClickBehavior,
  settings: Pick<GlobalSettings, 'askWhereLinksOpen'> | null | undefined
): TerminalLinkClickBehavior {
  return behavior === 'actions' && settings?.askWhereLinksOpen === false ? 'open' : behavior
}
