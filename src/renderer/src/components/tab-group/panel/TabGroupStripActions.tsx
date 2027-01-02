import type { PaneExpansion } from '@/components/pane-header/PaneExpandAndClose'
import { useCallback, useRef, useState } from 'react'
import { useAppStoreKey } from '@/store/use-app-store-keys'
import { getIndexedReposById } from '@/store/repos/repository-catalog-index'
import { getRepoIdFromWorktreeId } from '../../../../../shared/worktree/id'
import { FLOATING_TERMINAL_WORKTREE_ID } from '../../../../../shared/workspace/identity/floating-workspace-id'
import { cn } from '@/lib/class-names'
import { TabBarQuickCommandsButton } from '../../tab-bar/quick-commands/TabBarQuickCommandsButton'
import { PaneActionsSlot } from './pane-actions-slot'
import { PartSplitButtons } from './PartSplitButtons'
import { TabGroupPaneActionsMenu } from './TabGroupPaneActionsMenu'

const QUICK_COMMANDS_SLOT_CLASS =
  'contents @max-[163px]/tab-strip:invisible @max-[163px]/tab-strip:absolute @max-[163px]/tab-strip:end-0 @max-[163px]/tab-strip:top-0 @max-[163px]/tab-strip:block group-has-[[data-pinned-home-with-strip]]/tab-strip-row:@max-[203px]/tab-strip:invisible group-has-[[data-pinned-home-with-strip]]/tab-strip-row:@max-[203px]/tab-strip:absolute group-has-[[data-pinned-home-with-strip]]/tab-strip-row:@max-[203px]/tab-strip:end-0 group-has-[[data-pinned-home-with-strip]]/tab-strip-row:@max-[203px]/tab-strip:top-0 group-has-[[data-pinned-home-with-strip]]/tab-strip-row:@max-[203px]/tab-strip:block'

const PANE_ACTIONS_SINGLE_SLOT_CLASS =
  'contents group-has-[[data-quick-commands-trigger]]/strip-actions:hidden group-has-[[data-quick-commands-trigger]]/strip-actions:@max-[163px]/tab-strip:contents group-has-[[data-quick-commands-trigger]]/strip-actions:group-has-[[data-pinned-home-with-strip]]/tab-strip-row:@max-[203px]/tab-strip:contents'

type TabGroupStripActionsProps = {
  worktreeId: string
  groupId: string
  isFocused: boolean
  hasSplitGroups: boolean
  /** Studio: the pane's own buttons stand here, before the group's menu. */
  holdsPaneActions?: boolean
  onCloseGroup?: () => void
  expansion?: PaneExpansion
}

export function TabGroupStripActions({
  worktreeId,
  groupId,
  isFocused,
  hasSplitGroups,
  holdsPaneActions = false,
  expansion,
  onCloseGroup
}: TabGroupStripActionsProps): React.JSX.Element {
  const quickCommandsSlotRef = useRef<HTMLDivElement>(null)
  const paneActionsSlotRef = useRef<HTMLDivElement>(null)
  const [paneActionsOpen, setPaneActionsOpen] = useState(false)
  const canOpenPaneActions = useCallback((): boolean => {
    const trigger = paneActionsSlotRef.current?.querySelector('[data-pane-actions-menu-trigger]')
    return trigger != null && trigger.checkVisibility?.() !== false
  }, [])
  const repoCandidate =
    worktreeId === FLOATING_TERMINAL_WORKTREE_ID ? null : getRepoIdFromWorktreeId(worktreeId)
  const hasQuickCommandsTarget = useAppStoreKey('repos', (repos) =>
    repoCandidate ? getIndexedReposById(repos, repoCandidate).length > 0 : false
  )

  return (
    <div
      className={cn(
        'group/strip-actions my-auto flex items-center pl-1.5 transition-opacity duration-150 motion-reduce:transition-none',
        // Studio's last icon, not the button around it, stands 16px from the panel's edge.
        holdsPaneActions
          ? 'shrink-0 gap-1 pr-1.75'
          : 'min-w-0 gap-0.5 overflow-hidden pr-0.5 empty:hidden',
        hasSplitGroups &&
          !isFocused &&
          'opacity-(--strip-unfocused-actions-opacity) hover:opacity-100 focus-within:opacity-100'
      )}
      data-strip-menu={hasSplitGroups ? 'split' : 'single'}
      style={{ WebkitAppRegion: 'no-drag' } as React.CSSProperties}
    >
      {holdsPaneActions ? (
        <>
          <PaneActionsSlot groupId={groupId} />
          <PartSplitButtons worktreeId={worktreeId} groupId={groupId} isFocused={isFocused} />
        </>
      ) : null}
      {/* Why: drop an action whole once it cannot fit beside the tab floor. */}
      {repoCandidate !== null ? (
        <div ref={quickCommandsSlotRef} className={QUICK_COMMANDS_SLOT_CLASS}>
          <TabBarQuickCommandsButton
            worktreeId={worktreeId}
            groupId={groupId}
            isFocused={isFocused}
            overflowMenuOpen={paneActionsOpen}
            onOverflowMenuOpenChange={setPaneActionsOpen}
            canOpenOverflowMenu={canOpenPaneActions}
          />
        </div>
      ) : null}
      {hasSplitGroups || hasQuickCommandsTarget ? (
        <div
          ref={paneActionsSlotRef}
          data-strip-menu-slot=""
          className="contents @max-[114px]/tab-strip:hidden group-has-[[data-pinned-home-with-strip]]/tab-strip-row:@max-[154px]/tab-strip:hidden"
        >
          <div className={hasSplitGroups ? 'contents' : PANE_ACTIONS_SINGLE_SLOT_CLASS}>
            <TabGroupPaneActionsMenu
              isFocused={isFocused}
              expansion={expansion}
              onCloseGroup={hasSplitGroups ? onCloseGroup : undefined}
              hasQuickCommandsTarget={hasQuickCommandsTarget}
              open={paneActionsOpen}
              onOpenChange={setPaneActionsOpen}
              worktreeId={worktreeId}
              groupId={groupId}
              quickCommandsSlotRef={quickCommandsSlotRef}
            />
          </div>
        </div>
      ) : null}
    </div>
  )
}
