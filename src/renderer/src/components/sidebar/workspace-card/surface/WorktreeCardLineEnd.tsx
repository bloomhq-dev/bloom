import React, { useId } from 'react'
import { Activity } from 'lucide-react'
import {
  BotRowChevron,
  BotRowMarkGlyph,
  type BotRowMark
} from '@/components/bots/sidebar/rows/BotRowText'
import { useFinishedWorkerTime } from '@/components/bots/work/finished-worker-time'
import { workerDockWorkerCount } from '@/components/native-chat/tools/tasks/dock/worker-dock-labels'
import type { AppState } from '@/store/types'
import { useAppStoreKey } from '@/store/use-app-store-keys'
import { useTranslate } from '@/i18n/use-translate'
import { cn } from '@/lib/class-names'
import { getWorktreeStatusLabel } from '@/lib/workspace/activity/worktree-status'
import { CARD_TIME_SLOT_CLASS_NAME, WorktreeCardSlot } from '../slots/WorktreeCardSlot'
import { ServerSign } from '@/components/bots/answer-card/ServerSign'
import { useWorkerServer } from '@/components/bots/answer-card/worker-server'
import { workerPlaceOfCard } from '../host/worker-place-of-card'
import type { WorktreeCardController } from '../controller/use-worktree-card-controller'
import type { TitleStatus } from './worktree-card-title-status'
import { LiveTitleTime, OFFLINE_SLOT_SIGNAL } from './worktree-card-title-time'
import { WorktreeCardVmStateBadge } from './WorktreeCardVmStateBadge'

type LineMark = BotRowMark | 'monitoring' | 'page-prompt'

/** Its computer is there and its status may show. */
const isPlain = ({ showStatus, offline, vmState }: TitleStatus): boolean =>
  showStatus && !offline && !vmState

/** The most urgent state a one-line card speaks for, hidden agents and folded workers included. */
export function worktreeLineMark(status: TitleStatus | null): LineMark | null {
  if (!status || !isPlain(status)) {
    return null
  }
  const claims = (kind: 'needs' | 'failed'): boolean =>
    status.ownAttention === kind || status.exceptions.some((exception) => exception.kind === kind)
  if (claims('needs')) {
    return 'permission'
  }
  if (claims('failed')) {
    return 'failed'
  }
  return status.pendingBrowserPrompt ? 'page-prompt' : status.liveWork
}

/** Its worker is finished and nothing else is to be said of it. */
export function isFinishedLine(
  card: Pick<WorktreeCardController, 'lineDone'>,
  status: TitleStatus | null
): boolean {
  return (
    card.lineDone === true &&
    status !== null &&
    isPlain(status) &&
    worktreeLineMark(status) === null
  )
}

/** What the end of a one-line card shows, by what the Bot options let through. */
export function worktreeLineEnd(
  card: WorktreeCardController,
  status: TitleStatus,
  display: AppState['botSidebarView']['workerDisplay']
) {
  const { lineageChildCount, lineageCollapsed, onLineageToggle, windowMarkerOwnerKey } = card
  const fold =
    !windowMarkerOwnerKey && lineageChildCount > 0 && onLineageToggle ? onLineageToggle : null
  const mark = worktreeLineMark(status) ?? (isFinishedLine(card, status) ? 'done' : null)
  const hasState = Boolean(mark || (status.vmState && status.showStatus) || status.offline)
  return {
    fold,
    mark,
    showCount: fold !== null && lineageCollapsed,
    finishedAt:
      mark === 'done' && display.status && display.timestamp ? card.lineDoneAt : undefined,
    // Open in another window: only its state shows, before the window icon.
    stateShown: hasState && display.status && (mark !== null || !windowMarkerOwnerKey),
    // Empty, the slot keeps marks and the fold arrow lined up.
    hasTimeSlot: !windowMarkerOwnerKey && (display.timestamp || display.status || fold !== null),
    at: display.timestamp ? status.at : null
  }
}

/** The end of a one-line card: its state, else its time; a card with children folds with the chevron over it. */
export function WorktreeCardLineEnd({
  card,
  status
}: {
  card: WorktreeCardController
  status: TitleStatus
}): React.JSX.Element | null {
  const t = useTranslate()
  const markId = useId()
  const countId = useId()
  const { lineageChildCount, lineageCollapsed } = card
  const display = useAppStoreKey('botSidebarView', (view) => view.workerDisplay)
  const {
    fold,
    mark: ownMark,
    showCount,
    finishedAt,
    stateShown,
    hasTimeSlot,
    at
  } = worktreeLineEnd(card, status, display)
  const finishedTime = useFinishedWorkerTime(finishedAt)
  const server = useWorkerServer(workerPlaceOfCard(card))
  // Out of reach, nobody knows whether it still works.
  const mark = server?.contact === 'off' && ownMark === 'working' ? null : ownMark
  const label =
    mark === 'page-prompt'
      ? t('browserTab.pendingPrompt', 'Page is waiting for a response')
      : mark && getWorktreeStatusLabel(mark)
  const foldDescribedBy = [showCount && countId, mark && markId].filter(Boolean).join(' ')
  const { vmState, offline } = status
  const moved = Boolean(card.windowMarkerOwnerKey)
  if (card.windowMarkerOwnerKey && !mark) {
    return null
  }
  const time = hasTimeSlot ? <LiveTitleTime exceptions={status.exceptions} at={at} /> : null
  const slotClassName = cn('inline-flex', fold && 'row-end-active:opacity-0')
  return (
    <span
      className={
        stateShown || time || server
          ? 'relative flex h-5 shrink-0 items-center gap-1.5 not-can-hover:pr-7'
          : 'contents'
      }
    >
      {showCount ? (
        <span className="text-3xs leading-none text-muted-foreground tabular-nums">
          <span aria-hidden="true">{lineageChildCount}</span>
          <span id={countId} className="sr-only">
            {workerDockWorkerCount(t, lineageChildCount)}
          </span>
        </span>
      ) : null}
      {server ? <ServerSign server={server} /> : null}
      {finishedTime ? (
        <span className="text-3xs leading-none text-muted-foreground tabular-nums">
          {finishedTime}
        </span>
      ) : null}
      <span className={stateShown ? slotClassName : 'sr-only'}>
        {mark && label ? (
          <span
            id={markId}
            role="img"
            aria-label={label}
            title={label}
            data-worktree-card-slot={mark}
            className={CARD_TIME_SLOT_CLASS_NAME}
          >
            {mark === 'monitoring' ? (
              <Activity
                className="size-3 text-agent-working-text"
                strokeWidth={2.4}
                aria-hidden="true"
              />
            ) : (
              <BotRowMarkGlyph mark={mark === 'page-prompt' ? 'permission' : mark} />
            )}
          </span>
        ) : vmState ? (
          <WorktreeCardVmStateBadge
            state={vmState}
            failure={status.vmFailure}
            className="size-3.5 p-0"
          />
        ) : offline ? (
          <WorktreeCardSlot signal={OFFLINE_SLOT_SIGNAL} now={0} />
        ) : null}
      </span>
      {!stateShown && time ? <span className={slotClassName}>{time}</span> : null}
      {!stateShown && !time && card.showDeleteQuickAction && !moved ? (
        // Keep the delete button's slot reserved so hover does not shift or re-truncate the title.
        <span aria-hidden="true" className="block w-5.5 shrink-0" />
      ) : null}
      {fold ? (
        <span className="absolute right-0 flex can-hover:opacity-0 row-end-active:opacity-100">
          <BotRowChevron
            fold={{ open: !lineageCollapsed, name: card.visibleCardTitle, onToggle: fold }}
            describedBy={foldDescribedBy || undefined}
            besideBadge={moved}
          />
        </span>
      ) : null}
    </span>
  )
}
