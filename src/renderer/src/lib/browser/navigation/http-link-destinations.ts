import { beginLinkOpenRequest } from '../../links/link-open-request'
import { translate } from '@/i18n/i18n'
import {
  openHttpLink,
  captureHttpLinkIntent,
  httpLinkModifierInverts
} from '@/lib/browser/navigation/http-link-routing'
import { resolveModifierRouting } from './http-link-modifier-routing'
import { isRemoteLoopbackHttpLink } from '@/lib/browser/navigation/http-link-localhost-route'
import type { HttpLinkSourceOwner } from '@/lib/browser/navigation/http-link-routing'
import type { BrowserLinkOpenContext } from './browser-link-destination'
import type { HttpLinkBrowserRequestFields } from './http-link-browser-placement'
import type { Translate } from '@/i18n/use-translate'
import type { BrowserLinkOpenAs } from '#shared/browser/navigation/browser-link-opening-settings'
import { isBrowserCardOn } from '../card/browser-card'
import { isFloatingWorkspaceId } from '#shared/workspace/identity/floating-workspace-worktree'
import type { GlobalSettings } from '#shared/settings/global-settings-types'
import { terminalLinkClickBehaviorFor } from '@/components/terminal-pane/links/gestures/terminal-link-click-behavior'

type LinkPlaceSettings = Partial<
  Pick<
    GlobalSettings,
    'openLinksInApp' | 'terminalLinkClickBehavior' | 'terminalLinkActionPopoverEnabled'
  >
>

export type OpenHttpLinkOptions = {
  worktreeId?: string | null
  /** Opt-in for routing a remote-owned source through its managed browser. */
  allowRemoteInApp?: boolean
  /** Preserve a source surface's existing desktop-browser provider for remote documents. */
  allowClientBrowserFallback?: boolean
  /** Unconditional: always use the system browser regardless of settings. */
  forceSystemBrowser?: boolean
  /** Unconditional for local sources: open inside Orca regardless of settings. */
  forceInApp?: boolean
  /** The Shift escape-hatch modifier was held; resolveModifierRouting decides what it means. */
  modifierHeld?: boolean
  /** Cmd/Ctrl+click: the system browser, unless only the link's own host can reach the page. */
  systemBrowserClick?: boolean
  sourceOwner?: HttpLinkSourceOwner
  linkContext?: BrowserLinkOpenContext
  onBrowserOpenComplete?: (result: HttpLinkBrowserCompletion) => void
}

export type HttpLinkBrowserCompletion = { pageId: string | null; background: boolean }

type WorkspaceHttpLinkBrowserRequest = HttpLinkBrowserRequestFields & {
  workspaceId: string
  url: string
  intent: { kind: 'url' }
  linkContext?: BrowserLinkOpenContext
  expectedRuntimeEnvironmentId?: string
  expectedSshConnectionId?: string
  allowClientBrowserFallback?: boolean
  allowSshDeviceBrowser?: boolean
}

/** Resolves to the page id when the page renders on this desktop, else null. */
export type WorkspaceHttpLinkBrowserOpener = (
  request: WorkspaceHttpLinkBrowserRequest
) => Promise<string | null | void>

// Keep original terminal catalog keys: their shipped translations are now shared with native chat.

export type HttpLinkDestination = 'orca' | 'system'

export type HttpLinkActionDestinations = {
  primary: HttpLinkDestination
  alternate?: HttpLinkDestination
  /** Where Cmd/Ctrl+click goes when that is not the primary. */
  direct?: HttpLinkDestination
}

/** Where a web link can open, in the order the menu shows. */
export type LinkPlace = BrowserLinkOpenAs | 'system'

export type HttpLinkAction = {
  external?: boolean
  place?: LinkPlace
  /** Cmd/Ctrl+click does the same as this row. */
  directClick?: boolean
  label: string
  run: () => void | Promise<void>
}

export function canSourceOwnerOpenInOrca(
  sourceOwner: HttpLinkSourceOwner,
  canOpenOwnedBrowser: boolean
): boolean {
  return (
    sourceOwner.kind === 'local' ||
    ((sourceOwner.kind === 'runtime' || sourceOwner.kind === 'ssh') && canOpenOwnedBrowser)
  )
}

/** Which destinations a clicked link offers, primary first; a remote source that
 *  cannot reach Orca's managed browser offers only the system browser. */
export function httpLinkActionDestinationsFor(
  settings: LinkPlaceSettings | null | undefined,
  sourceOwner: HttpLinkSourceOwner,
  canOpenOwnedBrowser: boolean,
  url?: string,
  worktreeId?: string | null
): HttpLinkActionDestinations {
  if (!canSourceOwnerOpenInOrca(sourceOwner, canOpenOwnedBrowser)) {
    return { primary: 'system' }
  }
  if (isRemoteLoopbackHttpLink(url, sourceOwner, worktreeId)) {
    return { primary: 'orca', alternate: 'system' }
  }
  if (settings?.openLinksInApp !== true) {
    return { primary: 'system', alternate: 'orca' }
  }
  return {
    primary: 'orca',
    alternate: 'system',
    // Without a plain click, Cmd/Ctrl+click is the only way to the chosen place.
    ...(terminalLinkClickBehaviorFor(settings) === 'none' ? {} : { direct: 'system' as const })
  }
}

/** Where a modifier click goes; Shift reaches the alternate only as the inversion setting allows. */
export function httpLinkDirectClickDestination(
  { primary, alternate, direct }: HttpLinkActionDestinations,
  shiftKey: boolean
): HttpLinkDestination {
  if (!shiftKey && direct) {
    return direct
  }
  const { wantsOrca, wantsSystemBrowser } = resolveModifierRouting(
    shiftKey,
    primary === 'orca',
    httpLinkModifierInverts()
  )
  const takesAlternate = alternate === 'orca' ? wantsOrca : wantsSystemBrowser
  return alternate && takesAlternate ? alternate : primary
}

export function httpLinkDestinationLabel(
  destination: HttpLinkDestination,
  t: Translate = translate
): string {
  return destination === 'orca'
    ? t('auto.components.terminal.pane.TerminalLinkActionPopover.orcaBrowser', 'Orca Browser')
    : t('auto.components.terminal.pane.TerminalLinkActionPopover.systemBrowser', 'System Browser')
}

export type HttpLinkActions = {
  primary: HttpLinkAction
  alternate?: HttpLinkAction
  secondaryActions?: HttpLinkAction[]
  /** What a click that shows no menu does, when that is not the first row. */
  openDirectly?: () => void | Promise<void>
}

export function linkPlaceLabel(
  place: LinkPlace,
  t: Translate = translate,
  hasCard = false
): string {
  switch (place) {
    case 'window':
      return t('components.linkPlace.window', 'In a window')
    case 'split':
      return hasCard
        ? t('components.linkPlace.sidebar', 'In the sidebar')
        : t('components.linkPlace.beside', 'Beside the chat')
    case 'tab':
      return t('components.linkPlace.tab', 'In a tab')
    case 'system':
      return httpLinkDestinationLabel('system', t)
  }
}

/** One row per place, always in the same order; the chosen one answers the next plain click. */
function linkPlaceActions(
  destinations: HttpLinkActionDestinations,
  open: (destination: HttpLinkDestination) => void | Promise<void>,
  worktreeId: string,
  t: Translate
): HttpLinkActions {
  const directClick = httpLinkDirectClickDestination(destinations, false)
  const rowFor = (place: LinkPlace): HttpLinkAction => ({
    place,
    external: place === 'system',
    directClick: place === 'system' && directClick === 'system',
    label: linkPlaceLabel(place, t, isBrowserCardOn() && !isFloatingWorkspaceId(worktreeId)),
    run: async () => {
      // Loaded on demand: it reads the store, which imports link routing.
      const { rememberLinkPlace } = await import('./remember-link-place')
      await rememberLinkPlace(place)
      await open(place === 'system' ? 'system' : 'orca')
    }
  })
  return {
    // The panel of a floating workspace is a window already.
    primary: rowFor(isFloatingWorkspaceId(worktreeId) ? 'split' : 'window'),
    secondaryActions: (isFloatingWorkspaceId(worktreeId)
      ? (['tab', 'system'] as const)
      : (['split', 'tab', 'system'] as const)
    ).map(rowFor),
    openDirectly: () => open(destinations.primary)
  }
}

export function buildHttpLinkActions(
  destinations: HttpLinkActionDestinations | undefined,
  open: (destination: HttpLinkDestination | undefined) => void | Promise<void>,
  source?: {
    worktreeId: string
    url: string
    sourceOwner?: HttpLinkSourceOwner
    sourceTabId?: string | null
  },
  t: Translate = translate
): HttpLinkActions {
  if (source && (destinations?.primary === 'orca' || destinations?.alternate === 'orca')) {
    return linkPlaceActions(destinations, open, source.worktreeId, t)
  }
  const primaryDestination = destinations?.primary
  const primary: HttpLinkAction = {
    external: primaryDestination === 'system',
    label: primaryDestination
      ? httpLinkDestinationLabel(primaryDestination, t)
      : t('auto.components.terminal.pane.TerminalLinkActionPopover.openLink', 'Open link'),
    run: () => open(primaryDestination)
  }
  if (!destinations?.alternate) {
    return { primary }
  }
  const alternateDestination = destinations.alternate
  return {
    primary,
    alternate: {
      external: alternateDestination === 'system',
      label: httpLinkDestinationLabel(alternateDestination, t),
      run: () => open(alternateDestination)
    }
  }
}

export type HttpLinkRoutingPreferenceRequester = (
  url: string
) => boolean | Promise<boolean> | null | undefined

export type RoutedHttpLinkOptions = {
  onBrowserOpenComplete?: (result: HttpLinkBrowserCompletion) => void
  worktreeId: string
  sourceTabId?: string | null
  sourceOwner?: HttpLinkSourceOwner
  modifierHeld?: boolean
  forceDestination?: HttpLinkDestination
  requestOpenLinksInAppPreference?: HttpLinkRoutingPreferenceRequester
}

export function openRoutedHttpLink(url: string, deps: RoutedHttpLinkOptions): void {
  const isCurrentRequest = beginLinkOpenRequest()
  const linkIntent = captureHttpLinkIntent(deps.worktreeId, deps.sourceTabId)
  const linkContext = deps.sourceTabId ? { linkIntent, isCurrentRequest } : undefined
  // Why: the clicked link's owner beats the global active runtime for both local and remote routes.
  const sourceOwner = deps.sourceOwner ?? { kind: 'local' }
  if (deps.forceDestination) {
    openHttpLink(url, {
      ...(linkContext ? { linkContext } : {}),
      allowRemoteInApp: true,
      worktreeId: deps.worktreeId,
      forceInApp: deps.forceDestination === 'orca',
      forceSystemBrowser: deps.forceDestination === 'system',
      sourceOwner,
      ...(deps.onBrowserOpenComplete ? { onBrowserOpenComplete: deps.onBrowserOpenComplete } : {})
    })
    return
  }
  if (deps.modifierHeld) {
    // Explicit modifier routing skips the one-time preference prompt; openHttpLink resolves its destination.
    openHttpLink(url, {
      ...(linkContext ? { linkContext } : {}),
      allowRemoteInApp: true,
      worktreeId: deps.worktreeId,
      modifierHeld: true,
      sourceOwner,
      ...(deps.onBrowserOpenComplete ? { onBrowserOpenComplete: deps.onBrowserOpenComplete } : {})
    })
    return
  }

  // Why: remote sources use the persisted routing preference and never prompt the viewing client.
  const preferenceDecision =
    sourceOwner.kind === 'local' ? deps.requestOpenLinksInAppPreference?.(url) : null
  if (preferenceDecision === null || preferenceDecision === undefined) {
    openHttpLink(url, {
      ...(linkContext ? { linkContext } : {}),
      allowRemoteInApp: true,
      worktreeId: deps.worktreeId,
      sourceOwner,
      ...(deps.onBrowserOpenComplete ? { onBrowserOpenComplete: deps.onBrowserOpenComplete } : {})
    })
    return
  }

  // Prevent native navigation before awaiting the initial routing-preference dialog.
  void Promise.resolve(preferenceDecision)
    .then((openInOrca) => {
      openHttpLink(url, {
        ...(linkContext ? { linkContext } : {}),
        allowRemoteInApp: true,
        worktreeId: deps.worktreeId,
        forceSystemBrowser: !openInOrca,
        sourceOwner,
        ...(deps.onBrowserOpenComplete ? { onBrowserOpenComplete: deps.onBrowserOpenComplete } : {})
      })
    })
    .catch(() => {
      openHttpLink(url, {
        ...(linkContext ? { linkContext } : {}),
        allowRemoteInApp: true,
        worktreeId: deps.worktreeId,
        forceSystemBrowser: true,
        sourceOwner,
        ...(deps.onBrowserOpenComplete ? { onBrowserOpenComplete: deps.onBrowserOpenComplete } : {})
      })
    })
}
