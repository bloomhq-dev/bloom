import React, { useEffect } from 'react'
import { Server } from 'lucide-react'
import { useIntlLocale, useTranslate } from '@/i18n/use-translate'
import { updateBot } from '@/lib/bot-catalog'
import { WindowMarkerBadge } from '@/components/window-ownership/WindowMarkerBadge'
import { useSharedBotPendingOpen } from '@/lib/shared-bot-pending-open'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { useBotUpNextUnseen } from '@/lib/bot-up-next-unseen'
import type { Bot } from '../../../../../../shared/bot-types'
import type { FolderWorkspace } from '../../../../../../shared/folder-workspaces/folder-workspace-types'
import { botErrorMessage } from '../../core/bot-presentation'
import {
  botFoldLiveStatus,
  type BotWorkspaceLiveCounts
} from '../../../../../../shared/bots/sidebar/bot-sidebar-workspaces'
import { botRowLineAt } from '#shared/bots/sidebar/bot-row-line'
import { BotAvatar } from '../../avatars/BotAvatar'
import { BotNeedsYouBadge } from '../../needs-you/BotNeedsYouBadge'
import { BotFolderNeedsYou } from '../../needs-you/BotFolderNeedsYou'
import { BotActivityAge, BotRowLineView } from './BotRowActivityLine'
import { BotRowMenuFooter, BotRowMenuItems, SharedBotRowMenuFooter } from './BotRowContextMenu'
import { BotRowWindowMenuItems } from './BotRowWindowMenuItems'
import { openBotFromSidebar } from './open-bot-row'
import { BotSidebarRow, type BotSidebarRowSelection } from './BotSidebarRow'
import { revealBotHome } from '../../needs-you/BotHoverNeedsYou'
import { CardBots, ServerRowsItems } from '../main-bots/CardBots'
import { behindLine, useRowsBehind } from '../main-bots/use-main-bots'
import { BotHoverDetails, useBotRowDetails } from './BotHoverDetails'
import { usageLimitStopBadgeTip } from '../../core/BotUsageLimitMark'
import { BotUpNextCount } from '../../automations/BotUpNextCount'
import { useBotAccess } from '@/lib/bots/use-bot-member-limit'
import { holdBotPurpose, setBotPurpose } from '../../create/bot-purpose-cache'
import { botSidebarEntryKey } from '../../hosts/bot-sidebar-entry-keys'
import { BotShareMark, useBotShareLine } from '../../sharing/BotShareMark'
import { useSharedBotHostOf } from '@/runtime/hosts/shared-bot-hosts/shared-bot-host-catalog'
import { BotTeamShareDialogHost } from '../../team-share/BotTeamShareDialogHost'
import { useBotPanelSharing } from '../../team-share/use-bot-panel-sharing'

type BotRowFold = {
  folded: boolean
  total: number
  counts: BotWorkspaceLiveCounts
  onToggle: () => void
}

type BotRowSubject = Pick<
  BotRowProps,
  | 'bot'
  | 'home'
  | 'isActive'
  | 'fold'
  | 'windowMarkerKey'
  | 'windowMarkerCounts'
  | 'asks'
  | 'elsewhere'
>

type BotRowProps = {
  bot: Bot
  home: FolderWorkspace
  isActive: boolean
  onOpen: () => void
  /** The fold toggle for a bot with workspaces. */
  fold?: BotRowFold | null
  /** Set when another window owns this bot's home; renders as a quiet marker row with zero host reads. */
  windowMarkerKey?: string | null
  /** The marker row's workspaces, which it cannot unfold to show. */
  windowMarkerCounts?: BotWorkspaceLiveCounts
  /** The Bots section's reorder: this row is where a drag starts. */
  dragHandle?: boolean
  beginRename?: boolean
  onBeginRenameConsumed?: () => void
  selection?: BotSidebarRowSelection
  /** Its live asks as the list counts them; left out, whether its own status asks. */
  asks?: number
  /** Its workers in workspaces that aren't its own, as the list counts them. */
  elsewhere?: BotWorkspaceLiveCounts
  /** Opens its next pending decision from its Needs you badge; left out, the badge only counts. */
  onReview?: (bot: Bot) => void
  compact?: boolean
}

const NO_LIVE_WORKSPACES: BotWorkspaceLiveCounts = { permission: 0, working: 0 }

/** All a bot's row says, for the row itself and for a sidebar that draws it another way. */
export function useBotRowFacts({
  bot,
  home,
  isActive,
  fold = null,
  windowMarkerKey = null,
  windowMarkerCounts = NO_LIVE_WORKSPACES,
  asks,
  elsewhere
}: BotRowSubject) {
  const isMarker = Boolean(windowMarkerKey)
  const t = useTranslate()
  const intlLocale = useIntlLocale()
  const details = useBotRowDetails(bot, home, { skipHostReads: isMarker, asks, elsewhere })
  const { hostLabel, offline, description, line, quietLine, limit, now } = details
  const upNextNew = useBotUpNextUnseen(isMarker ? null : bot)
  const behind = useRowsBehind(botSidebarEntryKey(bot))
  const own = offline ? 0 : (behind.own ?? details.attentionCount)
  const needsYou = own + behind.needsYou
  const ownLine = line?.kind === 'needYouElsewhere' && line.count <= needsYou ? quietLine : line
  const pendingOpen = useSharedBotPendingOpen()
  const opening = !isMarker && pendingOpen?.hostId === bot.hostId && pendingOpen.botId === bot.id
  // A teammate's agent: its owner's computer runs it, named by the share mark, and only the owner manages it.
  const shared = useSharedBotHostOf(bot.hostId) !== null
  const hostPillLabel = shared ? null : hostLabel
  return {
    details,
    isMarker,
    shared,
    hostPillLabel,
    needsYou,
    behind,
    upNextNew,
    isUnread: (home.isUnread || behind.markRead !== null) && !offline,
    isActive: isMarker ? false : isActive || opening,
    dimmed: bot.paused || offline,
    status: offline ? null : behind.statusWith(details.status),
    /** When its newest line happened, where the row says so. */
    ageAt: isMarker || offline || needsYou ? null : botRowLineAt(line),
    // The badge alone says it: its tip names the limit and when it resumes.
    stopTip:
      !isMarker && !offline && limit
        ? usageLimitStopBadgeTip(t, limit.stop, now, intlLocale)
        : null,
    // A popped-out bot's row still says that the bot is paused.
    hasLine: isMarker
      ? bot.paused && !offline
      : Boolean(
          line || behind.asks || description || fold || upNextNew > 0 || hostPillLabel || offline
        ),
    line: own === 0 ? behindLine(behind, ownLine) : ownLine,
    workersStatus: offline
      ? null
      : botFoldLiveStatus(
          isMarker ? windowMarkerCounts : (fold?.counts ?? elsewhere ?? NO_LIVE_WORKSPACES)
        )
  }
}

/** The Bots search matches purposes from what each listed row shows; it never reads SOUL.md. */
export function useBotPurposeSaid(bot: Bot, isMarker: boolean, purpose: string | null): void {
  const key = botSidebarEntryKey(bot)
  useEffect(() => {
    if (!isMarker) {
      setBotPurpose(key, purpose)
    }
  }, [isMarker, key, purpose])
  useEffect(() => holdBotPurpose(key), [key])
}

export function BotRow({
  bot,
  home,
  isActive,
  onOpen,
  fold = null,
  windowMarkerKey = null,
  windowMarkerCounts = NO_LIVE_WORKSPACES,
  dragHandle = false,
  beginRename = false,
  onBeginRenameConsumed,
  selection,
  compact,
  asks,
  elsewhere,
  onReview
}: BotRowProps): React.JSX.Element {
  const facts = useBotRowFacts({
    bot,
    home,
    isActive,
    fold,
    windowMarkerKey,
    windowMarkerCounts,
    asks,
    elsewhere
  })
  const t = useTranslate()
  const { details, isMarker, hostPillLabel, needsYou, upNextNew, isUnread, behind } = facts
  const { workspaceId, down, offline, description, now } = details
  const shareLine = useBotShareLine(bot)
  useBotPurposeSaid(bot, isMarker, description)
  const access = useBotAccess(bot)
  const sharedHost = useSharedBotHostOf(bot.hostId)

  // Opening never unfolds; only the chevron folds. A double-click's second click renames, a held key repeats.
  const open = (event: { detail: number; repeat?: boolean }): void => {
    if (event.detail > 1 || event.repeat) {
      return
    }
    openBotFromSidebar(bot, onOpen)
  }
  const { sharing, setSharing, sharingOffered } = useBotPanelSharing()
  return (
    <>
      <BotSidebarRow
        entryKey={botSidebarEntryKey(bot)}
        compact={compact}
        avatar={<BotAvatar bot={bot} className="size-8 rounded-md text-sm" />}
        name={bot.name}
        nameMark={shareLine ? <BotShareMark line={shareLine} /> : null}
        windowBadge={
          isMarker && windowMarkerKey ? (
            <WindowMarkerBadge windowKey={windowMarkerKey} variant="icon" />
          ) : null
        }
        windowMarkerKey={windowMarkerKey}
        workspaceId={workspaceId}
        hostId={bot.hostId}
        status={facts.status}
        stopTip={facts.stopTip}
        isUnread={home.isUnread && !offline}
        markBehindRead={offline ? null : behind.markRead}
        isActive={facts.isActive}
        dimmed={facts.dimmed}
        actionsDisabled={offline || access === 'use'}
        dragHandle={dragHandle}
        beginRename={beginRename}
        onBeginRenameConsumed={onBeginRenameConsumed}
        onOpen={open}
        onRename={async (name) => {
          try {
            await updateBot(bot, { name })
          } catch (error) {
            throw new Error(botErrorMessage(error))
          }
        }}
        age={facts.ageAt === null ? null : <BotActivityAge at={facts.ageAt} />}
        needsYou={
          needsYou ? (
            onReview && behind.needsYou === 0 ? (
              <BotFolderNeedsYou
                name={bot.name}
                count={needsYou}
                tooltip={false}
                onPress={() => onReview(bot)}
              />
            ) : (
              <BotNeedsYouBadge count={needsYou} />
            )
          ) : null
        }
        line={
          sharedHost?.ended ? (
            <span className="min-w-0 truncate text-xs leading-4 text-muted-foreground">
              {t('bots.row.noLongerShared', 'No longer shared')}
            </span>
          ) : facts.hasLine ? (
            <BotRowLineView
              line={facts.line}
              fallback={description}
              unread={isUnread}
              now={now}
              down={down}
              leading={!isMarker && hostPillLabel ? <BotRowHostIcon label={hostPillLabel} /> : null}
            />
          ) : null
        }
        lineEnd={upNextNew > 0 && !offline ? <BotUpNextCount count={upNextNew} /> : null}
        workersStatus={facts.workersStatus}
        fold={fold ? { open: !fold.folded, name: bot.name, onToggle: fold.onToggle } : null}
        hoverDetails={(keyboardFocus) => (
          <div className="flex flex-col gap-2">
            <BotHoverDetails
              bot={bot}
              home={home}
              details={details}
              windowKey={windowMarkerKey}
              showHostOnFocus={keyboardFocus}
              onOpenHome={() => openBotHomePanelFromSidebar(bot, onOpen)}
            />
            <CardBots rowId={botSidebarEntryKey(bot)} />
          </div>
        )}
        menuHeader={
          <BotRowWindowMenuItems
            bot={bot}
            home={home}
            windowKey={windowMarkerKey}
            offline={offline}
          />
        }
        menuItems={
          access === 'use' ? null : (
            <>
              <ServerRowsItems rowId={botSidebarEntryKey(bot)} />
              <BotRowMenuItems
                bot={bot}
                home={home}
                offline={offline}
                onShare={
                  access === 'owner' && sharingOffered ? () => setSharing('people') : undefined
                }
              />
            </>
          )
        }
        menuFooter={
          access === 'owner' ? (
            <BotRowMenuFooter bot={bot} offline={offline} />
          ) : (
            <SharedBotRowMenuFooter bot={bot} />
          )
        }
        selection={selection}
      />
      {sharing === 'people' ? (
        <BotTeamShareDialogHost bot={bot} onClose={() => setSharing(null)} />
      ) : null}
    </>
  )
}

export function openBotHomePanelFromSidebar(bot: Bot, onOpened: () => void): void {
  openBotFromSidebar(bot, () => {
    onOpened()
    revealBotHome(bot)
  })
}

/** A paired server's bot: a glyph on its second line, the server's name in its tooltip, so the
 *  line keeps its width for what the bot is doing. */
function BotRowHostIcon({ label }: { label: string }): React.JSX.Element {
  const t = useTranslate()
  const tip = t('bots.row.runsOn', 'Runs on {{host}}', { host: label })
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <span role="img" aria-label={tip} className="flex shrink-0 items-center">
          <Server className="size-3" aria-hidden="true" />
        </span>
      </TooltipTrigger>
      <TooltipContent side="bottom">{tip}</TooltipContent>
    </Tooltip>
  )
}
