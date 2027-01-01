import type { PtyTransport } from '../../pty-transport/pty-transport-types'
import {
  buildHttpLinkActions,
  httpLinkActionDestinationsFor,
  openRoutedHttpLink,
  type HttpLinkAction
} from '@/lib/browser/navigation/http-link-destinations'
import { canOpenRemoteLinkInWorkspaceBrowser } from '@/lib/browser/workspace/workspace-browser-route-eligibility'
import { useAppStore } from '@/store'
import { resolveTerminalHttpLinkSourceOwner } from './terminal-http-link-source-owner'

/** The places a right-clicked web link of a terminal can open in. */
export function terminalMenuLinkActions(
  url: string,
  source: { worktreeId: string; sourceTabId: string; transport: PtyTransport | undefined }
): HttpLinkAction[] {
  const { worktreeId, sourceTabId } = source
  const state = useAppStore.getState()
  const sourceOwner = resolveTerminalHttpLinkSourceOwner(source.transport)
  const { primary, alternate, secondaryActions } = buildHttpLinkActions(
    httpLinkActionDestinationsFor(
      state.settings,
      sourceOwner,
      canOpenRemoteLinkInWorkspaceBrowser(state, worktreeId, sourceOwner),
      url,
      worktreeId
    ),
    (forceDestination) =>
      openRoutedHttpLink(url, { worktreeId, sourceTabId, sourceOwner, forceDestination }),
    { worktreeId, url, sourceOwner, sourceTabId }
  )
  return [primary, ...(alternate ? [alternate] : []), ...(secondaryActions ?? [])]
}
