import { botSidebarEntryKey } from '../../hosts/bot-sidebar-entry-keys'
import React, { useMemo, useState } from 'react'
import { useBotHostDown } from '@/lib/bot-host-views'
import { botRefKey, callBotRpc } from '@/lib/bot-hosts'
import { Trash2, Users } from 'lucide-react'
import { ContextMenuItem, ContextMenuSeparator } from '@/components/ui/context-menu'
import { createAgentStatusEpochSelector } from '@/lib/agent-status/evidence/agent-status-epoch-selector'
import { useNow } from '@/lib/window-activity/use-now'
import { useAppStoreFieldsWhen } from '@/store/use-app-store-keys'
import type { AppState } from '@/store/types'
import { useIntlLocale, useTranslate } from '@/i18n/use-translate'
import type { Bot } from '../../../../../../shared/bot-types'
import type { BotGroup } from '#shared/bots/groups/bot-group'
import { useGroupItemCount } from './use-group-item-count'
import type { FolderWorkspace } from '../../../../../../shared/folder-workspaces/folder-workspace-types'
import { folderWorkspaceKey } from '../../../../../../shared/workspace/identity/workspace-scope'
import { CardBots, ServerRowsItems } from '../main-bots/CardBots'
import { behindLine, useRowsBehind } from '../main-bots/use-main-bots'
import { useFolderAttention, type BotAskPanes } from '../../folders/bot-folder-attention'
import { BotNeedsYouBadge } from '../../needs-you/BotNeedsYouBadge'
import { botRowLineAge, BotHoverLatestLine, BotRowLineView } from './BotRowActivityLine'
import { selectBotGroupRowLine, type BotRowLine } from './bot-row-activity-line'
import { botGroupStatus } from '../../../../../../shared/bots/groups/bot-group-status'
import { isServerRoom, useMovedGroupStatus } from '../../home-chat/bot-feed-home-status'
import { openBotGroupFromSidebar } from './open-bot-row'
import { BotSidebarRow, type BotSidebarRowSelection } from './BotSidebarRow'
import { BotRowWindowMenuItems } from './BotRowWindowMenuItems'
import { botErrorMessage } from '../../core/bot-presentation'
import { botGroupFaces } from '../../../../../../shared/bots/groups/bot-group-face-layout'
import { BotGroupFaces } from '../../groups/BotGroupFaces'
import { WindowMarkerBadge } from '@/components/window-ownership/WindowMarkerBadge'
import {
  getSidebarWorkspaceMarkerWindowKey,
  useWindowOwnershipIndex
} from '@/lib/workspace/ownership/window-ownership-index'

const createBotGroupStatusSelector = () =>
  createAgentStatusEpochSelector(
    (
      state: Pick<AppState, 'agentStatusByPaneKey' | 'agentStatusEpoch'>,
      group: Pick<BotGroup, 'members' | 'threads'>
    ) => botGroupStatus(group, state.agentStatusByPaneKey, Date.now())
  )

const NO_ASKS: BotAskPanes = new Map()

/** All a group's row says, for the row itself and for a sidebar that draws it another way. */
export function useBotGroupRowFacts({
  group,
  home,
  members,
  isActive
}: Pick<React.ComponentProps<typeof BotGroupRow>, 'group' | 'home' | 'members' | 'isActive'>) {
  const intlLocale = useIntlLocale()
  const t = useTranslate()
  const down = useBotHostDown(group.hostId)
  const offline = down !== null
  const workspaceId = folderWorkspaceKey(home.id)
  const ownershipIndex = useWindowOwnershipIndex()
  const windowMarkerKey = getSidebarWorkspaceMarkerWindowKey(
    workspaceId,
    group.hostId,
    ownershipIndex
  )
  const now = useNow(60_000)
  const fromFeed = Boolean(windowMarkerKey) || isServerRoom(group)
  // Recompute only when agentStatusEpoch or group changes (turn/state updates and freshness ticks).
  const [selectGroupStatus] = useState(createBotGroupStatusSelector)
  const storeStatus = useAppStoreFieldsWhen(
    !offline && !fromFeed,
    ['agentStatusByPaneKey', 'agentStatusEpoch'],
    (state) => selectGroupStatus(state, group),
    null
  )
  const movedStatus = useMovedGroupStatus(group, !offline && fromFeed)
  const status = fromFeed ? movedStatus : storeStatus
  const entry = useMemo(
    () => [{ id: botSidebarEntryKey(group), kind: 'group' as const, group, home }],
    [group, home]
  )
  const { count: asks } = useFolderAttention(entry, NO_ASKS)
  const behind = useRowsBehind(botSidebarEntryKey(group))
  // A member behind this row already counts its own items.
  const listedMembers = behind.entries.length
    ? members.filter((bot) => !behind.entries.some(({ id }) => id === botSidebarEntryKey(bot)))
    : members
  const own = asks + useGroupItemCount(group, listedMembers, now)
  const needsYou = own + behind.needsYou
  const latest: BotRowLine = {
    kind: 'activity',
    place: null,
    ...selectBotGroupRowLine(group, members, t('bots.groups.you', 'You'))
  }
  return {
    down,
    offline,
    workspaceId,
    windowMarkerKey,
    now,
    fold: offline || windowMarkerKey ? null : behind.fold,
    status: offline ? status : behind.statusWith(status),
    needsYou,
    behind,
    isUnread: home.isUnread || (behind.markRead !== null && !offline),
    /** The room's newest post, which the hover card shows whole. */
    latest,
    line: own === 0 ? behindLine(behind, latest) : latest,
    isActive: isActive && !windowMarkerKey,
    age: offline || windowMarkerKey || needsYou ? null : botRowLineAge(latest, now, intlLocale)
  }
}

/** A group in the Bots section: its members' faces, then the room's newest post. */
export function BotGroupRow({
  group,
  home,
  members,
  isActive,
  onOpen,
  onManageMembers,
  onDelete,
  dragHandle = false,
  beginRename = false,
  onBeginRenameConsumed,
  selection,
  compact
}: {
  group: BotGroup
  home: FolderWorkspace
  /** Its members' bots, as loaded. */
  members: readonly Bot[]
  isActive: boolean
  onOpen: () => void
  onManageMembers: () => void
  onDelete: () => void
  dragHandle?: boolean
  beginRename?: boolean
  onBeginRenameConsumed?: () => void
  selection?: BotSidebarRowSelection
  compact?: boolean
}): React.JSX.Element {
  const t = useTranslate()
  const { down, offline, workspaceId, windowMarkerKey, now, needsYou, line, behind, ...facts } =
    useBotGroupRowFacts({ group, home, members, isActive })
  return (
    <BotSidebarRow
      entryKey={botSidebarEntryKey(group)}
      compact={compact}
      avatar={
        <BotGroupFaces faces={botGroupFaces(members, botRefKey)} className="size-8" slot={32} />
      }
      name={group.name}
      windowBadge={
        windowMarkerKey ? <WindowMarkerBadge windowKey={windowMarkerKey} variant="icon" /> : null
      }
      windowMarkerKey={windowMarkerKey}
      workspaceId={workspaceId}
      hostId={group.hostId}
      status={facts.status}
      isUnread={home.isUnread}
      markBehindRead={offline ? null : behind.markRead}
      isActive={facts.isActive}
      dragHandle={dragHandle}
      beginRename={beginRename}
      onBeginRenameConsumed={onBeginRenameConsumed}
      onOpen={() => openBotGroupFromSidebar(group, onOpen)}
      onRename={async (name) => {
        try {
          await callBotRpc(group, 'bots.groups.update', {
            groupId: group.id,
            revision: group.revision,
            name
          })
        } catch (error) {
          throw new Error(botErrorMessage(error))
        }
      }}
      fold={facts.fold ? { ...facts.fold, name: group.name } : null}
      age={facts.age}
      needsYou={needsYou ? <BotNeedsYouBadge count={needsYou} /> : null}
      line={
        windowMarkerKey ? null : (
          <BotRowLineView line={line} unread={facts.isUnread} now={now} down={down} />
        )
      }
      hoverDetails={() => (
        <BotGroupHoverDetails
          group={group}
          members={members}
          latest={group.latest ? <BotHoverLatestLine line={facts.latest} now={now} /> : null}
        />
      )}
      menuHeader={
        <BotRowWindowMenuItems
          bot={group}
          home={home}
          windowKey={windowMarkerKey}
          offline={offline}
        />
      }
      menuItems={
        <>
          <ServerRowsItems rowId={botSidebarEntryKey(group)} />
          <ContextMenuItem onSelect={onManageMembers}>
            <Users className="size-3.5" />
            {t('bots.groups.manageMembersMenu', 'Manage members…')}
          </ContextMenuItem>
        </>
      }
      menuFooter={
        <>
          <ContextMenuSeparator />
          <ContextMenuItem variant="destructive" onSelect={onDelete}>
            <Trash2 className="size-3.5" />
            {t('bots.groups.deleteGroupMenu', 'Delete group…')}
          </ContextMenuItem>
        </>
      }
      selection={selection}
    />
  )
}

/** The one card of every group: its name, the last news, then its bots with what they do. */
function BotGroupHoverDetails({
  group,
  members,
  latest
}: {
  group: BotGroup
  members: readonly Bot[]
  latest: React.ReactNode
}): React.JSX.Element {
  return (
    <div className="flex flex-col gap-2">
      <div>
        <div className="break-words text-[13px] font-semibold leading-snug text-foreground">
          {group.name}
        </div>
        {latest}
      </div>
      <CardBots rowId={botSidebarEntryKey(group)} group={group} members={members} />
    </div>
  )
}
