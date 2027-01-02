// The bots in the hover card of a main row or a group: each with its state, a click away. On a server it also has
// the switch between separate rows and all under one.
import { use, useMemo, useState } from 'react'
import { ListTree } from 'lucide-react'
import StatusIndicator from '@/components/sidebar/workspace-card/surface/StatusIndicator'
import { Button } from '@/components/ui/button'
import { ContextMenuItem } from '@/components/ui/context-menu'
import { useTranslate, type Translate } from '@/i18n/use-translate'
import { useBots } from '@/lib/bot-catalog'
import { botRefKey } from '@/lib/bot-hosts'
import { cn } from '@/lib/class-names'
import { getWorktreeStatusLabel } from '@/lib/workspace/activity/worktree-status'
import {
  EXECUTION_HOST_LABEL_FIELDS,
  selectExecutionHostDisplayLabel
} from '@/runtime/hosts/display/execution-host-display-label'
import { useAppStoreFields } from '@/store/use-app-store-keys'
import type { Bot } from '#shared/bot-types'
import type { BotGroup } from '#shared/bots/groups/bot-group'
import { botGroupFaces } from '#shared/bots/groups/bot-group-face-layout'
import { botGroupMemberBots } from '#shared/bots/groups/bot-group-roster'
import { BotAvatar } from '../../avatars/BotAvatar'
import { useAttentionByRow } from '../../folders/bot-folder-attention'
import { BotGroupFaces } from '../../groups/BotGroupFaces'
import { botSidebarEntryKey } from '../../hosts/bot-sidebar-entry-keys'
import { BotCardNeeds } from '../../needs-you/BotCardNeeds'
import { BotNeedsYouBadge } from '../../needs-you/BotNeedsYouBadge'
import type { BotSidebarSelectionEntry as Entry } from '../ordering/use-bot-sidebar-selection'
import { openBotFromSidebar, openBotGroupFromSidebar } from '../rows/open-bot-row'
import { behindRank } from './behind-rank'
import { MainBotsContext, NO_MAIN_BOTS, type BehindState } from './use-main-bots'
import { useServerRows } from './use-server-rows'

const nothing = (): void => {}
/** A member whose home is not loaded has no state to show. */
type Row = Entry | { kind: 'bot'; id: string; bot: Bot; home: null }
const NO_MEMBERS: readonly Bot[] = []

/** A group's rooms as one of each member, named as its bot, so a question asked there counts for who asks it. */
const roomsByMember = (group: BotGroup): BotGroup[] =>
  group.members.map((member) => ({
    ...group,
    id: member.botId,
    members: [member],
    threads: group.threads?.map((thread) => ({
      ...thread,
      members: thread.members.filter(({ botId }) => botId === member.botId)
    }))
  }))

const toggleWords = (t: Translate, to: 'one' | 'separate'): string =>
  to === 'one' ? t('bots.main.oneRow', 'Under one row') : t('bots.main.separate', 'Separate rows')

/** The same switch in the menu of a row, and there also which row it is that the others stand under. */
export function ServerRowsItems({ rowId }: { rowId: string }): React.JSX.Element | null {
  const t = useTranslate()
  const server = useServerRows(rowId)
  return server?.toggle || server?.makeMain ? (
    <>
      {server.toggle ? (
        <ContextMenuItem onSelect={server.toggle.run}>
          <ListTree className="size-3.5" />
          {toggleWords(t, server.toggle.to)}
        </ContextMenuItem>
      ) : null}
      {server.makeMain ? (
        <ContextMenuItem onSelect={server.makeMain}>
          <ListTree className="size-3.5" />
          {t('bots.main.underThis', 'Put the others under this')}
        </ContextMenuItem>
      ) : null}
    </>
  ) : null
}

export function CardBots({
  rowId,
  group,
  members = NO_MEMBERS
}: {
  rowId: string
  /** The group whose card it is. */
  group?: BotGroup
  /** A group's, which its card lists unless it stands for its whole server. */
  members?: readonly Bot[]
}): React.JSX.Element | null {
  const t = useTranslate()
  const all = use(MainBotsContext) ?? NO_MAIN_BOTS
  const server = useServerRows(rowId)
  const host = useAppStoreFields(EXECUTION_HOST_LABEL_FIELDS, (state) =>
    server ? selectExecutionHostDisplayLabel(state, server.hostId, { t }) : ''
  )
  const listed: readonly Row[] = server?.isMain
    ? server.rows.filter(({ id }) => id !== rowId)
    : members.map((bot) => {
        const id = botSidebarEntryKey(bot)
        return all.saved.get(id) ?? { kind: 'bot', id, bot, home: null }
      })
  const known = listed.filter((row): row is Entry => row.home !== null)
  const rooms = useMemo(() => (group ? roomsByMember(group) : []), [group])
  const counts = useAttentionByRow(
    known,
    all.permissions,
    all.groups.filter((each) => botSidebarEntryKey(each) !== rowId),
    rooms
  )
  const { states } = all
  // As it was when the card opened, so nothing moves under the pointer.
  const [order] = useState(() => {
    const rank = (row: Row): number => (row.home ? behindRank(row, { counts, states }) : 4)
    return new Map(listed.toSorted((a, b) => rank(a) - rank(b)).map(({ id }, at) => [id, at]))
  })
  const placeOf = ({ id }: Row): number => order.get(id) ?? order.size
  const rows = listed.toSorted((a, b) => placeOf(a) - placeOf(b))
  const toggle = server?.toggle
  return rows.length > 0 || toggle ? (
    <div className="flex flex-col gap-1 border-t border-border pt-2">
      {toggle ? (
        <div className="flex min-w-0 items-center gap-2 text-xs text-muted-foreground">
          <span className="min-w-0 flex-1 truncate">
            {server.isMain
              ? t('bots.main.alsoOn', 'Also on {{host}}', { host })
              : t('bots.main.on', 'On {{host}}', { host })}
          </span>
          <Button type="button" variant="link" size="inlineText" onClick={toggle.run}>
            {toggleWords(t, toggle.to)}
          </Button>
        </div>
      ) : null}
      {rows.length > 0 ? (
        <div className="-mx-1.5 flex max-h-64 flex-col overflow-y-auto scrollbar-sleek">
          {rows.map((row) => (
            <BotOfCard
              key={row.id}
              row={row}
              count={counts.get(row.id) ?? 0}
              state={states.get(row.id)}
            />
          ))}
        </div>
      ) : null}
    </div>
  ) : null
}

function BotOfCard({
  row: entry,
  count,
  state
}: {
  row: Row
  count: number
  state: BehindState | undefined
}): React.JSX.Element {
  const t = useTranslate()
  const open = (): void => {
    if (entry.kind === 'bot') {
      openBotFromSidebar(entry.bot, nothing)
    } else {
      openBotGroupFromSidebar(entry.group, nothing)
    }
  }
  const isUnread = entry.home?.isUnread === true
  const paused = entry.kind === 'bot' && entry.bot.paused
  const words = paused
    ? t('bots.row.paused', 'Paused')
    : state === 'worker-failed'
      ? t('bots.main.workerFailed', 'A worker failed')
      : state === 'failed' || state === 'unconfirmed'
        ? getWorktreeStatusLabel(state)
        : isUnread && !count && !state
          ? t('bots.chats.unread', 'Unread')
          : null
  return (
    <>
      <button
        type="button"
        className="flex h-7 min-w-0 shrink-0 cursor-pointer items-center gap-2 rounded-md px-1.5 text-left text-xs text-foreground outline-none hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset"
        onClick={open}
      >
        {entry.kind === 'bot' ? (
          <BotAvatar bot={entry.bot} className="size-5 rounded text-2xs" />
        ) : (
          <GroupPicture group={entry.group} />
        )}
        <span className={cn('min-w-0 flex-1 truncate', isUnread && 'font-semibold')}>
          {entry.kind === 'bot' ? entry.bot.name : entry.group.name}
        </span>
        {words ? <span className="shrink-0 text-muted-foreground">{words}</span> : null}
        {count ? (
          <BotNeedsYouBadge count={count} />
        ) : state ? (
          <StatusIndicator status={state === 'worker-failed' ? 'failed' : state} />
        ) : null}
      </button>
      {entry.kind === 'bot' && count ? <BotCardNeeds bot={entry.bot} onMore={open} /> : null}
    </>
  )
}

function GroupPicture({
  group
}: Pick<Extract<Entry, { kind: 'group' }>, 'group'>): React.JSX.Element {
  const members = botGroupMemberBots(group, useBots())
  return <BotGroupFaces faces={botGroupFaces(members, botRefKey)} className="size-5" slot={20} />
}
