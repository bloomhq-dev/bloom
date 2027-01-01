import { expect, it } from 'vitest'
import { FLOATING_TERMINAL_WORKTREE_ID as PANEL } from '#shared/workspace/identity/floating-workspace-id'
import type { WorkspaceSessionState } from '#shared/workspace-session/workspace-session-state-types'
import { withServerTerminals } from './server-panel-terminals'

// Without its address a server's tab starts a shell on this computer, under the server's name.
it('gives a saved tab of a server its address back, and no other tab', () => {
  const tab = (id: string, ptyId: string | null) => ({ id, ptyId, worktreeId: PANEL })
  const saved = {
    tabsByWorktree: { [PANEL]: [tab('server', null), tab('here', 'local-1')] },
    terminalLayoutsByTabId: {
      server: { root: { type: 'leaf', leafId: 'leaf' }, activeLeafId: 'leaf', expandedLeafId: null }
    },
    activeWorktreeIdsOnShutdown: []
  } as unknown as WorkspaceSessionState
  const address = 'remote:env@@term_1'

  const restored = withServerTerminals(saved, [
    { tabId: 'server', leafId: 'leaf', ptyId: address },
    { tabId: 'closed-since', leafId: 'x', ptyId: 'remote:env@@term_2' }
  ])

  expect(restored.tabsByWorktree[PANEL].map(({ id, ptyId }) => [id, ptyId])).toEqual([
    ['server', address],
    ['here', 'local-1']
  ])
  expect(restored.terminalLayoutsByTabId.server.ptyIdsByLeafId).toEqual({ leaf: address })
  expect(Object.keys(restored.terminalLayoutsByTabId)).toEqual(['server'])
  expect(restored.activeWorktreeIdsOnShutdown).toEqual([PANEL])
})
