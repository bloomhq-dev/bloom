import { readBotChatAhead } from '@/lib/agent-session/open/read-chat-ahead'
import type { ReviewScope } from '@/components/bots/sharing/use-review-folder'
import { memo, useContext, useLayoutEffect, useState } from 'react'
import {
  useFolderAttention,
  type FolderReview
} from '@/components/bots/folders/bot-folder-attention'
import { toggleBotFolder } from '@/components/bots/folders/bot-folder-storage'
import { FolderMenuContext } from '@/components/bots/folders/BotFolderMenu'
import { botFolderSize, useBotFolderFacts } from '@/components/bots/folders/BotFolderRow'
import { needsYouCount } from '@/components/bots/needs-you/BotNeedsYouBadge'
import { useWithBehindMain } from '@/components/bots/sidebar/main-bots/use-main-bots'
import { saveBotPins } from '@/components/bots/sidebar/ordering/bot-pins'
import { botPreviewState } from '@/components/bots/sidebar/rows/BotCollapsedPreview'
import { useBotGroupRowFacts } from '@/components/bots/sidebar/rows/BotGroupRow'
import { useBotPurposeSaid, useBotRowFacts } from '@/components/bots/sidebar/rows/BotRow'
import { botRowLineWords } from '@/components/bots/sidebar/rows/BotRowActivityLine'
import { useBotSidebarEntryFacts } from '@/components/bots/sidebar/rows/BotSidebarEntry'
import { useBotRowBadge } from '@/components/bots/sidebar/rows/BotSidebarRow'
import { botRowFoldLabel } from '@/components/bots/sidebar/rows/BotRowText'
import {
  openBotFromSidebar,
  openBotGroupFromSidebar
} from '@/components/bots/sidebar/rows/open-bot-row'
import type { useBotSidebarList } from '@/components/bots/sidebar/use-bot-sidebar-list'
import { formatUiShortTimeAgo } from '@/i18n/short-time-ago'
import { useIntlLocale, useTranslate } from '@/i18n/use-translate'
import { botRefKey } from '@/lib/bot-hosts'
import { useNowSnapshot } from '@/lib/window-activity/use-now'
import type { Bot } from '#shared/bot-types'
import { BOT_GROUP_FACE_SLOT, botGroupFaces } from '#shared/bots/groups/bot-group-face-layout'
import { BehindFacts } from './BehindFacts'
import { useBotArt } from './bot-art'
import type { BotAct, BotFactsBook, RowFacts } from './bot-facts'
import { BotListFacts } from './BotListFacts'
import { LinkFacts } from './BotLineFacts'
import { useSaidList } from './use-said-list'

type BotList = ReturnType<typeof useBotSidebarList>
type Entry = BotList['rows'][number]
type EntryOf<K extends Entry['kind']> = Extract<Entry, { kind: K }>
type Base = { book: BotFactsBook; isActive: boolean }
type Review = (asked: FolderReview, scope?: ReviewScope) => void

export const NO_ROW: RowFacts = {
  line: '',
  age: '',
  needs: '',
  working: false,
  active: false,
  unread: false,
  dimmed: false,
  menuName: '',
  foldName: '',
  open: false,
  art: null,
  badge: { status: null, sleeping: false, stopped: false }
}
/** A row's picture, `size-8`. */
const PICTURE = 32
const nothing = (): void => {}

function useSaidRow(book: BotFactsBook, id: string, facts: RowFacts, act: BotAct): void {
  useLayoutEffect(() => {
    book.say('row', id, facts)
    book.act(id, act)
  })
  useLayoutEffect(
    () => () => {
      book.forget('row', id)
      book.endAct(id)
    },
    [book, id]
  )
}

/** Tells what one bot and what stands under it say. */
export const BotFacts = memo(function BotFacts({
  book,
  entry: { id, bot, home },
  isActive,
  asks,
  elsewhere
}: Base & {
  entry: EntryOf<'bot'>
  asks: number
  elsewhere: ReturnType<BotList['elsewhere']['get']>
}): React.JSX.Element | null {
  const t = useTranslate()
  const intlLocale = useIntlLocale()
  const art = useBotArt(bot)
  const entry = useBotSidebarEntryFacts({ bot, home, elsewhere })
  const [frontRowShown, setFrontRowShown] = useState(false)
  const facts = useBotRowFacts({
    bot,
    home,
    isActive: isActive && !frontRowShown,
    fold: entry.fold,
    windowMarkerKey: entry.windowMarkerKey,
    windowMarkerCounts: entry.liveCounts,
    asks,
    elsewhere
  })
  const { details, ageAt, stopTip } = facts
  useBotPurposeSaid(bot, facts.isMarker, details.description)
  const badge = useBotRowBadge({
    status: facts.status,
    workersStatus: facts.workersStatus,
    stopTip,
    workspaceId: details.workspaceId,
    hostId: bot.hostId,
    windowMarkerKey: entry.windowMarkerKey
  })
  const age = useNowSnapshot(60_000, (now) =>
    ageAt === null ? '' : formatUiShortTimeAgo(ageAt, intlLocale, now)
  )
  useSaidRow(
    book,
    id,
    {
      ...NO_ROW,
      line: facts.hasLine
        ? botRowLineWords(t, {
            line: facts.line,
            fallback: details.description,
            now: details.now,
            down: details.down
          })
        : '',
      age,
      needs: facts.needsYou ? needsYouCount(facts.needsYou) : '',
      working: badge.status === 'working' && !stopTip,
      active: facts.isActive,
      unread: facts.isUnread,
      dimmed: facts.dimmed && !facts.isMarker,
      art,
      badge: { status: badge.status, sleeping: badge.sleeping, stopped: Boolean(stopTip) },
      ...(entry.fold
        ? {
            foldName: botRowFoldLabel(t, { open: !entry.fold.folded, name: bot.name }),
            open: !entry.fold.folded
          }
        : null)
    },
    {
      open: () => openBotFromSidebar(bot, nothing),
      readAhead: () => readBotChatAhead(bot),
      fold: entry.toggleFold,
      hasCard: true
    }
  )
  return entry.listsUnderRow ? (
    <>
      <BotListFacts
        book={book}
        id={id}
        bot={bot}
        list={entry.list}
        onFold={entry.toggleFold}
        onFrontRowShown={setFrontRowShown}
      />
      <BehindFacts book={book} id={id} behind={facts.behind} isBot />
    </>
  ) : null
})

/** Tells what a bot's face in the folded header says, which is all Orca reads of it there. */
export function FaceFacts({
  book,
  id,
  fact,
  isActive
}: Base & { id: string; fact: BotList['facts'][number] }): null {
  const t = useTranslate()
  const art = useBotArt(fact.bot)
  useSaidRow(
    book,
    id,
    {
      ...NO_ROW,
      line: botPreviewState(fact, t),
      art,
      active: isActive,
      dimmed: Boolean(fact.hostDown)
    },
    { open: () => openBotFromSidebar(fact.bot, nothing), hasCard: true }
  )
  return null
}

const memberKey = (group: string, bot: Bot): string => `${group} ${botRefKey(bot)}`

function MemberFace({ book, group, bot }: { book: BotFactsBook; group: string; bot: Bot }): null {
  const art = useBotArt(bot)
  const key = memberKey(group, bot)
  useLayoutEffect(() => book.say('face', key, art))
  useLayoutEffect(() => () => book.forget('face', key), [book, key])
  return null
}

export function GroupFacts({
  book,
  entry: { id, group, home },
  members,
  isActive
}: Base & { entry: EntryOf<'group'>; members: readonly Bot[] }): React.JSX.Element {
  const t = useTranslate()
  const facts = useBotGroupRowFacts({ group, home, members, isActive })
  const badge = useBotRowBadge({
    status: facts.status,
    workspaceId: facts.workspaceId,
    hostId: group.hostId,
    windowMarkerKey: facts.windowMarkerKey
  })
  const faces = botGroupFaces(members, botRefKey)
  const scale = PICTURE / BOT_GROUP_FACE_SLOT
  useSaidRow(
    book,
    id,
    {
      ...NO_ROW,
      line: facts.windowMarkerKey ? '' : botRowLineWords(t, { ...facts, fallback: null }),
      age: facts.age ?? '',
      needs: facts.needsYou ? needsYouCount(facts.needsYou) : '',
      working: badge.status === 'working',
      active: facts.isActive,
      unread: facts.isUnread,
      art: {
        kind: 'group',
        circles: faces.map(({ face, x, y, size, font }) => ({
          x: x * scale,
          y: y * scale,
          size: size * scale,
          font: font * scale,
          who: 'member' in face ? memberKey(id, face.member) : '',
          more: 'member' in face ? '' : `+${face.more}`
        }))
      },
      badge: { status: badge.status, sleeping: badge.sleeping, stopped: false },
      ...(facts.fold
        ? {
            foldName: botRowFoldLabel(t, { open: facts.fold.open, name: group.name }),
            open: facts.fold.open
          }
        : null)
    },
    {
      open: () => openBotGroupFromSidebar(group, nothing),
      fold: facts.fold?.onToggle,
      hasCard: true
    }
  )
  return (
    <>
      {faces.map(({ key, face }) =>
        'member' in face ? <MemberFace key={key} book={book} group={id} bot={face.member} /> : null
      )}
      {facts.fold ? <BehindFacts book={book} id={id} behind={facts.behind} /> : null}
    </>
  )
}

export function FolderFacts({
  book,
  entry,
  permissions,
  filtered,
  onReview
}: {
  book: BotFactsBook
  entry: EntryOf<'folder'>
  permissions: BotList['permissions']
  /** It has bots that the view options hide. */
  filtered: boolean
  onReview: Review
}): React.JSX.Element | null {
  const t = useTranslate()
  const { attention, unread } = useBotFolderFacts(entry, permissions)
  const { folder, members } = entry
  useSaidRow(
    book,
    entry.id,
    {
      ...NO_ROW,
      line: botFolderSize(t, members),
      needs: attention.count ? needsYouCount(attention.count) : '',
      unread,
      menuName: t('bots.folders.options', 'Options for {{name}}', { name: folder.name }),
      open: !folder.folded,
      art: { kind: 'folder', icon: folder.icon, color: folder.color ?? '' }
    },
    { open: () => toggleBotFolder(folder), review: () => onReview(attention.waiting()) }
  )
  return folder.folded || members.length > 0 ? null : (
    <EmptyFolderFacts book={book} entry={entry} filtered={filtered} />
  )
}

/** `pl-3` around what an empty folder says, BotFolderRow.tsx. */
const EMPTY_LEFT = 12
const ADD_BOTS = {
  height: 32,
  text: 30,
  size: 12,
  marks: [{ kind: 'icon', icon: 'plus', x: 8, size: 14, ink: 'var(--muted-foreground)' }]
} satisfies Partial<React.ComponentProps<typeof LinkFacts>['look']>

function EmptyFolderFacts({
  book,
  entry: { id, folder },
  filtered
}: Pick<
  React.ComponentProps<typeof FolderFacts>,
  'book' | 'entry' | 'filtered'
>): React.JSX.Element {
  const t = useTranslate()
  const menu = useContext(FolderMenuContext)
  const key = `${id} empty`
  useSaidList(book, id, { places: [{ key, gap: 0, left: EMPTY_LEFT }], dimmed: false, under: 0 })
  return (
    <LinkFacts
      book={book}
      id={key}
      look={filtered ? { height: 24, text: 10, size: 12, is: 'text' } : ADD_BOTS}
      title={
        filtered
          ? t('bots.options.noneMatch', 'No bots match these filters.')
          : t('bots.folders.add', 'Add bots or group chats')
      }
      open={() => {
        if (!filtered) {
          menu?.edit({ kind: 'add', folder })
        }
      }}
    />
  )
}

/** The heading over pinned rows; folded, how many it hides and what waits among them. */
export function PinsFacts({
  book,
  pinned: { folded, listed, reached },
  permissions,
  onReview
}: {
  book: BotFactsBook
  pinned: NonNullable<BotList['pinned']>
  permissions: BotList['permissions']
  onReview: Review
}): null {
  const { count, waiting } = useFolderAttention(
    useWithBehindMain()(folded ? reached : NONE),
    permissions,
    true
  )
  useSaidRow(
    book,
    'pins',
    {
      ...NO_ROW,
      line: folded ? String(listed.length) : '',
      needs: count ? needsYouCount(count) : '',
      open: !folded
    },
    {
      open: () => saveBotPins(() => ({ folded: !folded })),
      review: () => onReview(waiting(), 'pinned')
    }
  )
  return null
}
const NONE: NonNullable<BotList['pinned']>['reached'] = []
