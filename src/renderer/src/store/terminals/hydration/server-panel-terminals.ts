// Main saves every tab of the Terminal panel as this computer's own, so after a restart a server's tab would
// come back as a shell here under the server's name. The server's address is kept here and given back to it.
import { toRemoteRuntimePtyId } from '#shared/remote-runtime/remote-runtime-pty-id'
import { FLOATING_TERMINAL_WORKTREE_ID } from '#shared/workspace/identity/floating-workspace-id'
import type { WorkspaceSessionState } from '#shared/workspace-session/workspace-session-state-types'

type ServerRunTerminal = { tabId: string; leafId: string; ptyId: string }

const KEY = 'bloom.run-button.server-terminals'
const KEPT = 50

const isText = (value: unknown): value is string => typeof value === 'string' && value !== ''

function readKept(): ServerRunTerminal[] {
  try {
    const kept: unknown = JSON.parse(localStorage.getItem(KEY) ?? '[]')
    return Array.isArray(kept)
      ? kept.filter(
          (entry) => isText(entry?.tabId) && isText(entry?.leafId) && isText(entry?.ptyId)
        )
      : []
  } catch {
    return []
  }
}

/** Before its tab is made, so no tab of a server is ever without its address. */
export function keepServerTerminal(
  pane: { tabId: string; leafId: string },
  handle: string,
  environmentId: string
): string {
  const ptyId = toRemoteRuntimePtyId(handle, environmentId)
  const others = readKept().filter(({ tabId }) => tabId !== pane.tabId)
  localStorage.setItem(KEY, JSON.stringify([...others, { ...pane, ptyId }].slice(-KEPT)))
  return ptyId
}

export function withServerTerminals(
  session: WorkspaceSessionState,
  kept: readonly ServerRunTerminal[] = readKept()
): WorkspaceSessionState {
  const tabs = session.tabsByWorktree[FLOATING_TERMINAL_WORKTREE_ID] ?? []
  const onServer = new Map(kept.map((terminal) => [terminal.tabId, terminal]))
  const mine = tabs.filter(({ id }) => onServer.has(id))
  if (mine.length === 0) {
    return session
  }
  const layouts = { ...session.terminalLayoutsByTabId }
  for (const { id } of mine) {
    const { leafId, ptyId } = onServer.get(id)!
    const layout = layouts[id] ?? {
      root: { type: 'leaf' as const, leafId },
      activeLeafId: leafId,
      expandedLeafId: null
    }
    // A pane split off later is this computer's own.
    layouts[id] = { ...layout, ptyIdsByLeafId: { ...layout.ptyIdsByLeafId, [leafId]: ptyId } }
  }
  const openOnShutdown = session.activeWorktreeIdsOnShutdown
  return {
    ...session,
    tabsByWorktree: {
      ...session.tabsByWorktree,
      [FLOATING_TERMINAL_WORKTREE_ID]: tabs.map((tab) =>
        onServer.has(tab.id) ? { ...tab, ptyId: onServer.get(tab.id)!.ptyId } : tab
      )
    },
    terminalLayoutsByTabId: layouts,
    ...(openOnShutdown && !openOnShutdown.includes(FLOATING_TERMINAL_WORKTREE_ID)
      ? { activeWorktreeIdsOnShutdown: [...openOnShutdown, FLOATING_TERMINAL_WORKTREE_ID] }
      : {})
  }
}
