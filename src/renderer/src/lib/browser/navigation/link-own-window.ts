import { isFloatingWorkspaceId } from '#shared/workspace/identity/floating-workspace-worktree'
import type { BrowserLinkOpeningSettings } from '#shared/browser/navigation/browser-link-opening-settings'
import type { BrowserLinkOpenContext, BrowserOpenResult } from './browser-link-destination'

/** Whether links open in the window over the app; the panel of a floating workspace is one already. */
export function opensLinksInWindow(
  settings: Pick<BrowserLinkOpeningSettings, 'openLinksInAppPlacement'> | null | undefined,
  worktreeId: string
): boolean {
  return settings?.openLinksInAppPlacement === 'window' && !isFloatingWorkspaceId(worktreeId)
}

/** An open that names its own group, or a setup step that shows a tab, keeps its place. */
export function linkOpensInWindow(
  settings: Pick<BrowserLinkOpeningSettings, 'openLinksInAppPlacement'> | null | undefined,
  worktreeId: string,
  context: BrowserLinkOpenContext | undefined
): boolean {
  return (
    context !== undefined &&
    !context.foreground &&
    !context.linkIntent?.targetGroupId &&
    opensLinksInWindow(settings, worktreeId)
  )
}

export async function showLinkInWindow(
  result: Pick<BrowserOpenResult, 'browserWorkspaceId' | 'worktreeId'>,
  focus: boolean
): Promise<void> {
  // Loaded on demand: moving tabs imports the tab bar, which imports link routing.
  const { popOutBrowser } =
    await import('@/components/tab-bar/own-browser-window/own-browser-window-placement')
  popOutBrowser({ id: result.browserWorkspaceId, worktreeId: result.worktreeId }, { focus })
}
