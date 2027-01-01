import { isFloatingWorkspaceId } from '#shared/workspace/identity/floating-workspace-worktree'
import {
  opensLinksAsTab,
  type BrowserLinkOpeningSettings
} from '#shared/browser/navigation/browser-link-opening-settings'
import type { GlobalSettings } from '#shared/settings/global-settings-types'
import { hasBrowserCard } from '../card/browser-card'
import type { BrowserLinkOpenContext, BrowserOpenResult } from './browser-link-destination'

/** Whether links open in the window over the app; the panel of a floating workspace is one already. */
export function opensLinksInWindow(
  settings: Pick<BrowserLinkOpeningSettings, 'openLinksInAppPlacement'> | null | undefined,
  worktreeId: string
): boolean {
  return settings?.openLinksInAppPlacement === 'window' && !isFloatingWorkspaceId(worktreeId)
}

type LinkSettings = Pick<BrowserLinkOpeningSettings, 'openLinksInAppPlacement'> &
  Partial<Pick<GlobalSettings, 'experimentalUnifiedSidebar' | 'experimentalBloodSidebar'>>

/** Whether links open in the Browser card of the right sidebar, which takes the place of the split beside the chat. */
export function opensLinksInCard(
  settings: LinkSettings | null | undefined,
  worktreeId: string
): boolean {
  return (
    !!settings &&
    (settings.openLinksInAppPlacement ?? 'split') === 'split' &&
    hasBrowserCard(
      {
        experimentalUnifiedSidebar: settings.experimentalUnifiedSidebar === true,
        experimentalBloodSidebar: settings.experimentalBloodSidebar === true
      },
      worktreeId
    )
  )
}

/** The page's tab stays in the group its link came from: it is one there, or stands outside the panes. */
export const keepsLinkInSourceGroup = (
  settings: LinkSettings | null | undefined,
  worktreeId: string
): boolean => opensLinksAsTab(settings) || opensLinksInCard(settings, worktreeId)

export type LinkPlaceOutsidePanes = 'window' | 'card'

/** An open that names its own group, or a setup step that shows a tab, keeps its place. */
export function linkPlaceOutsidePanes(
  settings: LinkSettings | null | undefined,
  worktreeId: string,
  context: BrowserLinkOpenContext | undefined
): LinkPlaceOutsidePanes | null {
  if (!context || context.foreground || context.linkIntent?.targetGroupId) {
    return null
  }
  return opensLinksInWindow(settings, worktreeId)
    ? 'window'
    : opensLinksInCard(settings, worktreeId)
      ? 'card'
      : null
}

export async function showLinkOutsidePanes(
  place: LinkPlaceOutsidePanes,
  result: Pick<BrowserOpenResult, 'browserWorkspaceId' | 'worktreeId'>,
  focus: boolean
): Promise<void> {
  const tab = { id: result.browserWorkspaceId, worktreeId: result.worktreeId }
  if (place === 'card') {
    const { showInBrowserCard } = await import('../card/browser-card-placement')
    showInBrowserCard(tab)
    return
  }
  // Loaded on demand: moving tabs imports the tab bar, which imports link routing.
  const { popOutBrowser } =
    await import('@/components/tab-bar/own-browser-window/own-browser-window-placement')
  popOutBrowser(tab, { focus, fromPane: false })
}
