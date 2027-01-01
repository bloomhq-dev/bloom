import React from 'react'
import { useTranslate } from '@/i18n/use-translate'
import { getWorktreeStatusLabel } from '@/lib/workspace/activity/worktree-status'
import { DetailHeader } from '../metadata/WorktreeCardMetadataControls'
import WorktreeCardAgents from '../activity/WorktreeCardAgents'
import {
  WorktreeCardDetailSection,
  WorktreeCardDetailSectionContent
} from './WorktreeCardDetailSection'
import StatusIndicator from '../surface/StatusIndicator'
import { useWorktreeActivityStatus } from '../activity/use-worktree-activity-status'
import { useWorktreeActivityHost } from '../activity/use-worktree-activity-host'
import { useWorktreeAgentRows } from '../activity/useWorktreeAgentRows'
import { workerAgents } from '@/components/bots/answer-card/worker-card-state'
import {
  WORKTREE_CONTEXT_MENU_PORTAL_SCOPE_ATTR,
  WorktreeContextMenuPortalScope
} from '../../workspace-actions/context-menu/worktree-context-menu-policy'
import type { ExecutionHostId } from '#shared/execution-host/execution-host'
import {
  applyAgentPaneActivityFlags,
  createAgentPaneActivityFlags,
  rankWorktreeStatus
} from '#shared/worktree/row-display/worktree-status-rollup'

/** The agents of a worker's workspace; a single one is what the card itself speaks of. */
export function WorktreeCardLineActivity({
  worktreeId,
  executionHostId,
  runtimeOwnerEnvironmentId,
  workspaceMenuEnabled
}: {
  worktreeId: string
  executionHostId: ExecutionHostId
  runtimeOwnerEnvironmentId?: string
  workspaceMenuEnabled: boolean
}): React.JSX.Element | null {
  const t = useTranslate()
  const menuScope = React.useContext(WorktreeContextMenuPortalScope)
  const workspaceStatus = useWorktreeActivityStatus(worktreeId)
  const { hasHostCopies, activityHostId } = useWorktreeActivityHost(
    worktreeId,
    executionHostId,
    runtimeOwnerEnvironmentId
  )
  const agents = useWorktreeAgentRows(worktreeId, true, activityHostId)
  let status = workspaceStatus
  if (hasHostCopies) {
    // The bare-ID rollup cannot attribute terminal titles or permission to one copy.
    const flags = createAgentPaneActivityFlags()
    for (const { entry, state } of agents) {
      if (state === entry.state && !entry.restoredUnconfirmed) {
        applyAgentPaneActivityFlags(flags, entry)
      }
    }
    status = rankWorktreeStatus('active', flags)
  }
  if (workerAgents(agents).length < 2) {
    return null
  }
  const statusLabel =
    status === 'permission'
      ? t('auto.components.skills.skillPlanOpCopy.needsAttention', 'Needs attention')
      : getWorktreeStatusLabel(status)
  const label = t('sidebar.agentSummary.mixedStates', '{{subject}}: {{states}}', {
    subject: t('auto.components.sidebar.WorktreeCardAgents.1b0a156717', 'Agents'),
    states: statusLabel
  })
  return (
    <WorktreeCardDetailSection data-worktree-card-line-activity="" className="relative">
      <DetailHeader
        icon={
          <StatusIndicator
            status={status}
            showTooltip={false}
            className="[--agent-working-text:currentColor] [&_svg]:text-inherit [&>.rounded-full]:bg-current"
          />
        }
        label={label}
        count={agents.length}
      />
      <WorktreeCardDetailSectionContent
        {...{
          [WORKTREE_CONTEXT_MENU_PORTAL_SCOPE_ATTR]: workspaceMenuEnabled ? menuScope : undefined
        }}
      >
        <WorktreeCardAgents
          worktreeId={worktreeId}
          executionHostId={activityHostId}
          className="mt-0"
        />
      </WorktreeCardDetailSectionContent>
    </WorktreeCardDetailSection>
  )
}
