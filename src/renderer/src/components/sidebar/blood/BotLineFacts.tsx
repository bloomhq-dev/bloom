import { readBotChatAhead } from '@/lib/agent-session/open/read-chat-ahead'
import { memo, useLayoutEffect, type ReactNode } from 'react'
import { serverKeepsRunning, serverSignWords } from '@/components/bots/answer-card/ServerSign'
import { useWorkerServer } from '@/components/bots/answer-card/worker-server'
import type { BehindLine } from '@/components/bots/sidebar/main-bots/use-behind-line'
import { useBotChatPress } from '@/components/bots/chat-tree/BotChatRowControls'
import { useBotChatStateLabel } from '@/components/bots/chats/BotChatOriginIcon'
import { needsYouCount } from '@/components/bots/needs-you/BotNeedsYouBadge'
import { botRowFoldLabel } from '@/components/bots/sidebar/rows/BotRowText'
import {
  pressBotSidebarChat,
  useBotSidebarChatRow,
  type useBotSidebarChatFacts
} from '@/components/bots/sidebar/rows/BotSidebarChats'
import { botFinishedLabel } from '@/components/bots/sidebar/rows/BotFinishedRow'
import { toggleBotFinishedLines } from '@/components/bots/work/use-bot-finished-lines'
import { useFinishedWorkerTime } from '@/components/bots/work/finished-worker-time'
import { repoMarkAppearance } from '@/components/repo/RepoMark'
import { formatUiShortTimeAgo } from '@/i18n/short-time-ago'
import { getWorktreeStatusLabel } from '@/lib/workspace/activity/worktree-status'
import { useIntlLocale, useTranslate } from '@/i18n/use-translate'
import { useNow } from '@/lib/window-activity/use-now'
import { useIsSleepingWorktree } from '@/lib/workspace/sleep/use-worktree-sleep-state'
import { appStoreActions } from '@/store/actions'
import { useAppStoreKey } from '@/store/use-app-store-keys'
import type { Bot } from '#shared/bot-types'
import { getWorktreeLineageGroupKey } from '#shared/sidebar-list/sections/group-keys'
import type { attachedLineCard } from '../AttachedWorktreeCards'
import WorktreeCard from '../workspace-card/surface/WorktreeCard'
import {
  useWorktreeCardController,
  type WorktreeCardController
} from '../workspace-card/controller/use-worktree-card-controller'
import { workerPlaceOfCard } from '../workspace-card/host/worker-place-of-card'
import {
  useIsWslHost,
  useRuntimeHostMark
} from '../workspace-card/identity/worktree-card-runtime-host-mark'
import { titleTimeTone } from '../workspace-card/slots/WorktreeCardSlot'
import {
  useWorktreeCardTitleStatus,
  WorktreeCardTitleStatusProvider,
  type TitleStatus
} from '../workspace-card/surface/worktree-card-title-status'
import { lineAgentType } from '../workspace-card/surface/WorktreeCardLineAgent'
import { worktreeLineEnd } from '../workspace-card/surface/WorktreeCardLineEnd'
import { useLineProject } from '../workspace-card/surface/WorktreeCardLineProject'
import { NEW_CARD_MIN_CONTENT_INSET } from '../worktree-list/rows/indentation'
import type { LineMark } from './bot-art'
import type { BotAct, BotFactsBook, LineFacts } from './bot-facts'

const ROW = 24
/** `pl-1` and the glyph's `gap-1.5`, BotSidebarChats.tsx. */
const CHAT_MARK = { x: 4, size: 12 }
const MARK_GAP = 6
/** The check's ink ends before its box does; the shift puts it on the edge the times have. An arrow
 *  among the checks has its middle where theirs is. */
const CHECK_SHIFT = 1.5
/** The project's name under a title: 11/16 high text, pulled up by 4 with 4 under it. */
const PROJECT_LINE = 16
const MUTED = 'var(--muted-foreground)'
export const PLAIN_LINE = {
  link: false,
  height: ROW,
  value: '',
  loud: false,
  needs: '',
  state: '',
  marks: [],
  endMarks: [],
  endWidth: 0,
  signMarks: [],
  signWidth: 0,
  ringX: 0,
  ringY: 0,
  ring: 0,
  working: false,
  active: false,
  bold: false,
  quiet: false,
  dimmed: false,
  size: 12,
  foldName: '',
  open: false,
  is: ''
} satisfies Partial<LineFacts>

export function useSaidLine(book: BotFactsBook, id: string, facts: LineFacts, act: BotAct): void {
  useLayoutEffect(() => {
    book.say('line', id, facts)
    book.act(id, act)
  })
  useLayoutEffect(
    () => () => {
      book.forget('line', id)
      book.endAct(id)
    },
    [book, id]
  )
}

/** Tells what a link among the lines says, such as Show more. */
export function LinkFacts({
  book,
  id,
  look,
  title,
  open
}: {
  book: BotFactsBook
  id: string
  look: Pick<LineFacts, 'height' | 'text' | 'size'> & Partial<LineFacts>
  title: string
  open: () => void
}): null {
  useSaidLine(book, id, { ...PLAIN_LINE, link: true, quiet: true, ...look, title }, { open })
  return null
}

type ChatFacts = ReturnType<typeof useBotSidebarChatFacts>

/** Tells what the row over a chat's finished workers says; draws nothing. */
export function FinishedRowFacts({
  book,
  id,
  text,
  bot,
  chatId,
  finished: { all, open }
}: {
  book: BotFactsBook
  id: string
  /** Where the workers' titles start, from the row's left edge. */
  text: number
  bot: Bot
  chatId: string
  finished: NonNullable<ChatFacts['recent'][number]['finished']>
}): null {
  const t = useTranslate()
  useSaidLine(
    book,
    id,
    {
      ...PLAIN_LINE,
      text,
      title: botFinishedLabel(t, all.length),
      quiet: true,
      ...foldMarkOf(open),
      is: 'fold',
      open
    },
    { open: () => toggleBotFinishedLines(bot, chatId, open) }
  )
  return null
}

/** Tells what one chat's row says; draws nothing. */
export function ChatLineFacts({
  book,
  id,
  bot,
  view,
  active,
  others,
  row
}: {
  book: BotFactsBook
  id: string
  bot: Bot
  view: ChatFacts['recent'][number]
  active: boolean
  others: ChatFacts['others']
  /** Orca's own row. */
  row: () => ReactNode
}): null {
  const t = useTranslate()
  const { chat, foldable, open } = view
  const { title, waiting, value } = useBotSidebarChatRow(bot, view, others)
  const { toggle, highlight } = useBotChatPress(bot, chat.chatId)
  const replies = chat.live === 'replying'
  const liveState = useBotChatStateLabel(chat)
  useSaidLine(
    book,
    id,
    {
      ...PLAIN_LINE,
      text: CHAT_MARK.x + CHAT_MARK.size + MARK_GAP,
      title,
      value: value ?? '',
      needs: waiting ? needsYouCount(waiting) : '',
      state: liveState ?? '',
      marks: [
        {
          kind: 'chat',
          x: CHAT_MARK.x,
          icon: `chat:${chat.homeOf ? 'home' : chat.origin}`,
          // Its number says it already.
          live: replies || (chat.live === 'needs-you' && !waiting) ? chat.live : ''
        }
      ],
      // BotChatOriginIcon.tsx: 7px, 3 past the icon's corner.
      ...(replies ? { ringX: CHAT_MARK.x + 8, ringY: 14, ring: 7 } : null),
      active,
      bold: chat.unread || active,
      foldName: foldable ? botRowFoldLabel(t, { open, name: title }) : '',
      open: foldable && open
    },
    {
      open: () => pressBotSidebarChat(bot, chat, active, highlight),
      readAhead: () => readBotChatAhead(bot, chat.chatId),
      fold: () => toggle(open),
      row
    }
  )
  return null
}

/** Tells what one workspace's line says; draws nothing. The card's parts are apart, so an unchanged line rests. */
export const WorkerLineFacts = memo(function WorkerLineFacts({
  book,
  id,
  ...props
}: ReturnType<typeof attachedLineCard> & {
  book: BotFactsBook
  id: string
}): React.JSX.Element {
  const card = useWorktreeCardController({
    ...props,
    lineageCollapsed: props.lineageCollapsed === true,
    activeSurfaceVariant: 'primary',
    isMultiSelected: false,
    revealHighlight: false,
    revealHighlightTone: 'default',
    inPinnedSection: false,
    isLineageDropTarget: false,
    affiliateListMode: false,
    statusPrDisplay: null
  })
  const sleeping = useIsSleepingWorktree(card.worktree.id) && !card.windowMarkerOwnerKey
  return (
    <WorktreeCardTitleStatusProvider card={card} sleeping={sleeping}>
      <WorkerLineSaid book={book} id={id} card={card} row={() => <WorktreeCard {...props} />} />
    </WorktreeCardTitleStatusProvider>
  )
})

type Line = {
  book: BotFactsBook
  id: string
  card: WorktreeCardController
  row: () => ReactNode
}

function WorkerLineSaid(props: Line): React.JSX.Element | null {
  const status = useWorktreeCardTitleStatus()
  return status ? <WorkerLineWithStatus {...props} status={status} /> : null
}

/** Before the title, only that a WSL distro on this computer is not there; another computer has its sign. */
function useWslMark(card: WorktreeCardController): Omit<IconMark, 'x'> | null {
  const { runtimeHostId, isRuntimeDisconnected } = card
  const isWsl = useIsWslHost(runtimeHostId)
  const mark = useRuntimeHostMark(
    isWsl ? runtimeHostId : null,
    isWsl && isRuntimeDisconnected,
    true
  )
  return !isWsl || card.windowMarkerOwnerKey || mark === null || mark === 'connected'
    ? null
    : {
        kind: 'icon',
        icon: mark === 'connecting' ? 'loader' : 'server-off',
        size: 12,
        ink: mark === 'disconnected' ? 'var(--destructive)' : MUTED
      }
}
const SIGN = 12
const SERVER_ICONS = {
  on: 'server',
  connecting: 'loader',
  asleep: 'server',
  off: 'server-off'
} as const
type IconMark = Extract<LineMark, { kind: 'icon' }>

const icon = (name: string, size: number, x: number, ink: string): IconMark => ({
  kind: 'icon',
  icon: name,
  size,
  x,
  ink
})
/** The sign at the end of a bot's own line; a turning ring is Blood's. */
export function endOfBot(
  sign: BehindLine['sign']
): Pick<LineFacts, 'endMarks' | 'endWidth' | 'working'> {
  const mark = sign && BOT_SIGNS[sign]
  return {
    endMarks: mark ? [icon(mark[0], 12, 0, mark[1])] : [],
    endWidth: mark ? 12 : 0,
    working: sign === 'working'
  }
}
const BOT_SIGNS: Partial<Record<NonNullable<BehindLine['sign']>, [name: string, ink: string]>> = {
  permission: ['question', 'var(--agent-question)'],
  monitoring: ['activity', 'var(--agent-working-text)'],
  failed: ['failed', 'var(--destructive)'],
  unconfirmed: ['dashed', 'var(--color-amber-500)'],
  limited: ['gauge', 'var(--status-warning-text)']
}
/** An arrow among the signs at the lines' ends. */
export const foldMarkOf = (open: boolean): Pick<LineFacts, 'endMarks' | 'endWidth'> => ({
  endMarks: [icon(open ? 'fold-down' : 'fold-right', 16, CHECK_SHIFT - 2, MUTED)],
  endWidth: 12
})
/** The state at a workspace line's end; a turning ring is Blood's. */
function endOf(
  mark: ReturnType<typeof worktreeLineEnd>['mark'],
  vm: TitleStatus['vmState']
): Pick<LineFacts, 'endMarks' | 'endWidth'> {
  switch (mark) {
    case 'permission':
    case 'page-prompt':
      return { endMarks: [icon('question', 12, 0, 'var(--agent-question)')], endWidth: 12 }
    case 'monitoring':
      return { endMarks: [icon('activity', 12, 0, 'var(--agent-working-text)')], endWidth: 12 }
    case 'failed':
      return { endMarks: [icon('failed', 12, 0, 'var(--destructive)')], endWidth: 12 }
    case 'done':
      return { endMarks: [icon('check', 12, CHECK_SHIFT, MUTED)], endWidth: 12 }
    case 'working':
      return { endMarks: [], endWidth: 0 }
    case null:
      break
  }
  const failed = vm === 'resume_failed' || vm === 'provision_failed'
  const name = failed ? 'alert' : vm === 'suspended' ? 'moon' : 'loader'
  return vm
    ? { endMarks: [icon(name, 13, 0.5, failed ? 'var(--destructive)' : MUTED)], endWidth: 14 }
    : { endMarks: [], endWidth: 0 }
}

function WorkerLineWithStatus({
  book,
  id,
  card,
  status,
  row
}: Line & { status: TitleStatus }): null {
  const t = useTranslate()
  const intlLocale = useIntlLocale()
  const display = useAppStoreKey('botSidebarView', (view) => view.workerDisplay)
  const project = useLineProject(display.projectBadge || display.projectName, card.worktree)
  const {
    fold,
    mark: ownMark,
    showCount,
    finishedAt,
    stateShown,
    hasTimeSlot,
    at
  } = worktreeLineEnd(card, status, display)
  const showsTime = !stateShown && hasTimeSlot && at !== null
  const finishedTime = useFinishedWorkerTime(finishedAt)
  const now = useNow(30_000, showsTime)
  const agentType = lineAgentType(card, status)
  const wsl = useWslMark(card)
  const server = useWorkerServer(workerPlaceOfCard(card))
  // Out of reach, nobody knows whether it still works.
  const mark = server?.contact === 'off' && ownMark === 'working' ? null : ownMark
  const repos = useAppStoreKey('repos')
  const look = project && repoMarkAppearance(repos, project)
  const marks: LineMark[] = []
  // The surface's border, then its own room.
  let x = 1 + Math.max(NEW_CARD_MIN_CONTENT_INSET, card.contentIndent)
  if (display.projectBadge && look) {
    marks.push({ kind: 'project', x, look })
    x += 16 + MARK_GAP
  }
  if (display.agentIcon) {
    if (agentType) {
      marks.push(icon(`agent:${agentType}`, 12, x + 1, 'var(--foreground)'))
    }
    x += 14 + MARK_GAP
  }
  if (wsl) {
    marks.push({ ...wsl, x })
    x += wsl.size + MARK_GAP
  }
  const unread = (card.showUnreadEmphasis || status.unread) && mark !== 'done'
  const offline = stateShown && !mark && !status.vmState && status.offline
  const time = offline
    ? t('sidebar.cardSlot.offline', 'offline')
    : showsTime
      ? formatUiShortTimeAgo(at, intlLocale, now)
      : finishedTime
  const active = card.isActiveSurface
  const value = [showCount ? String(card.lineageChildCount) : '', time].filter(Boolean).join('  ')
  useSaidLine(
    book,
    id,
    {
      ...PLAIN_LINE,
      height: ROW + (display.projectName && project ? PROJECT_LINE : 0),
      text: x,
      title: card.visibleCardTitle,
      value,
      state: [
        stateShown && mark
          ? mark === 'page-prompt'
            ? t('browserTab.pendingPrompt', 'Page is waiting for a response')
            : getWorktreeStatusLabel(mark)
          : '',
        server ? serverSignWords(server, t, mark === 'working') : '',
        server ? serverKeepsRunning(server, t, mark === 'working') : ''
      ]
        .filter(Boolean)
        .join(', '),
      loud: showsTime && titleTimeTone(status.exceptions) === 'unread',
      marks,
      ...endOf(stateShown ? mark : null, stateShown && status.showStatus ? status.vmState : null),
      ...(server
        ? {
            signMarks: [icon(SERVER_ICONS[server.contact], SIGN, 0, MUTED)],
            // A time is drawn a little wider than Blood measures it.
            signWidth: SIGN + (value ? 3 : 0)
          }
        : null),
      working: stateShown && mark === 'working',
      active,
      bold: unread,
      quiet: (mark === null || mark === 'done') && !unread && !active,
      dimmed: card.isDeleting || (card.isRuntimeDisconnected && !card.windowMarkerOwnerKey),
      foldName: fold
        ? botRowFoldLabel(t, { open: !card.lineageCollapsed, name: card.visibleCardTitle })
        : '',
      open: fold !== null && !card.lineageCollapsed
    },
    {
      open: card.activateCard,
      fold: () => appStoreActions.toggleCollapsedGroup(getWorktreeLineageGroupKey(card.worktree)),
      row,
      hasCard: true
    }
  )
  return null
}
