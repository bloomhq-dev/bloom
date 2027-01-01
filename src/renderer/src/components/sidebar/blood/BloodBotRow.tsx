import type { ComponentProps } from 'react'
import { KnownBotPurposes, useBotPurposeReader } from '@/components/bots/create/bot-purpose-cache'
import { BotFolderRow } from '@/components/bots/folders/BotFolderRow'
import { useBotGroupDelete } from '@/components/bots/groups/use-bot-group-delete'
import type { useReviewFolder } from '@/components/bots/sharing/use-review-folder'
import type { useBotWindowScopedLists } from '@/components/bots/hosts/bot-window-scope'
import { BotSidebarDragFrame } from '@/components/bots/sidebar/ordering/BotSidebarDragFrame'
import { BotsUnderMain } from '@/components/bots/sidebar/main-bots/BotsUnderMain'
import { BotGroupRow } from '@/components/bots/sidebar/rows/BotGroupRow'
import { BotRow } from '@/components/bots/sidebar/rows/BotRow'
import { BotSidebarEntry } from '@/components/bots/sidebar/rows/BotSidebarEntry'
import type { useBotSidebarList } from '@/components/bots/sidebar/use-bot-sidebar-list'
import { botRefKey } from '@/lib/bot-hosts'
import {
  getSidebarWorkspaceMarkerWindowKey,
  useWindowOwnershipIndex
} from '@/lib/workspace/ownership/window-ownership-index'
import type { BotGroup } from '#shared/bots/groups/bot-group'
import { botGroupMemberBots } from '#shared/bots/groups/bot-group-roster'
import { folderWorkspaceKey } from '#shared/workspace/identity/workspace-scope'
import type { BotDrag } from './BotDragList'

const nothing = (): void => {}

type RowProps = Omit<ComponentProps<typeof BotRow>, 'windowMarkerKey'>

/** A bot's row without its lines; open in another window, it is that window's, as in BotSidebarEntry.tsx. */
function LoneBotRow(props: RowProps): React.JSX.Element {
  const { bot, home } = props
  const markerKey = getSidebarWorkspaceMarkerWindowKey(
    folderWorkspaceKey(home.id),
    bot.hostId,
    useWindowOwnershipIndex()
  )
  return <BotRow {...props} windowMarkerKey={markerKey} />
}

/** One of Orca's own rows, put together as SidebarBotsSectionContent.tsx does. */
export function BloodBotRow({
  entry,
  index,
  list,
  folderId,
  allBots,
  isActive,
  drag,
  onReview,
  onManageMembers,
  rename,
  open,
  compact = false
}: {
  entry: ReturnType<typeof useBotSidebarList>['rows'][number]
  index: number
  list: ReturnType<typeof useBotSidebarList>
  folderId: string | undefined
  allBots: ReturnType<typeof useBotWindowScopedLists>['allBots']
  isActive: boolean
  /** Null for the row alone, without what stands under it. */
  drag: BotDrag | null
  onReview: ReturnType<typeof useReviewFolder>
  onManageMembers: (group: BotGroup) => void
  /** Whether the section is; folded, nobody else reads what a bot is for. */
  open: boolean
  /** Where its line under another row is. */
  compact?: boolean
  rename?: Pick<ComponentProps<typeof BotRow>, 'beginRename' | 'onBeginRenameConsumed'>
}): React.JSX.Element {
  const deleteGroup = useBotGroupDelete()
  const purposeOf = useBotPurposeReader()
  if (entry.kind === 'folder') {
    const canDrag =
      drag && ((list.grouped?.rootIds.length ?? 0) > 1 || window.api?.ownership?.dropTarget)
    return (
      <BotFolderRow
        row={entry}
        permissions={list.permissions}
        onReview={(asked) => void onReview(asked)}
        filtered={entry.folder.keys.some((key) => list.savedIds.has(key))}
        showFilterHint={drag !== null}
        dragging={drag?.state.draggingGroupId === entry.id}
        onPointerDown={canDrag ? (event) => drag.onHandlePointerDown(event, entry.id) : undefined}
      />
    )
  }
  const dragIndex = drag ? index - list.topCount : undefined
  const bot = entry.kind === 'bot' && {
    bot: entry.bot,
    home: entry.home,
    asks: list.permissions.get(botRefKey(entry.bot))?.length ?? 0,
    elsewhere: list.elsewhere.get(entry.id),
    isActive,
    onOpen: nothing,
    ...rename
  }
  const row = bot ? (
    drag ? (
      <BotSidebarEntry {...bot} dragIndex={dragIndex} draggedList />
    ) : (
      <LoneBotRow {...bot} compact={compact} />
    )
  ) : entry.kind === 'group' ? (
    <BotSidebarDragFrame id={entry.id} dragIndex={dragIndex}>
      <BotGroupRow
        group={entry.group}
        home={entry.home}
        members={botGroupMemberBots(entry.group, allBots)}
        isActive={isActive}
        onOpen={nothing}
        onManageMembers={() => onManageMembers(entry.group)}
        onDelete={() => void deleteGroup(entry.group)}
        dragHandle={drag !== null}
        compact={compact}
        {...rename}
      />
      {drag ? <BotsUnderMain mainId={entry.id} dragged /> : null}
    </BotSidebarDragFrame>
  ) : null
  return (
    // Unfolded, BotFacts.tsx has read the purpose already.
    <KnownBotPurposes value={open ? purposeOf : null}>
      <div data-bot-parent-folder={folderId} className={folderId && 'pl-3'}>
        {row}
      </div>
    </KnownBotPurposes>
  )
}
