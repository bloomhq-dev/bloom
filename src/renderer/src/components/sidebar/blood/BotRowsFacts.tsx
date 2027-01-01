import { memo } from 'react'
import { botSidebarEntryKey } from '@/components/bots/hosts/bot-sidebar-entry-keys'
import type { useBotSidebarList } from '@/components/bots/sidebar/use-bot-sidebar-list'
import { botRefKey } from '@/lib/bot-hosts'
import type { Bot } from '#shared/bot-types'
import { botGroupMemberBots } from '#shared/bots/groups/bot-group-roster'
import { folderWorkspaceKey } from '#shared/workspace/identity/workspace-scope'
import type { BotFactsBook } from './bot-facts'
import type { ShownBot } from './bot-facts-feed'
import { BotFacts, FaceFacts, FolderFacts, GroupFacts, PinsFacts } from './BotFacts'

type BotList = ReturnType<typeof useBotSidebarList>

/** `activeId` is the open workspace; a group is open by its room. */
export const isActiveBotRow = (
  entry: ShownBot,
  activeId: string | null,
  activeGroupId: string | null | undefined
): boolean =>
  entry.kind === 'group'
    ? activeGroupId === entry.group.id
    : entry.kind === 'bot' && activeId === folderWorkspaceKey(entry.home.id)

/** Orca's own hooks for each row Blood draws. They put nothing in the page. */
export const BotRowsFacts = memo(function BotRowsFacts({
  book,
  shown,
  facts,
  permissions,
  elsewhere,
  savedIds,
  pinned,
  allBots,
  open,
  activeId,
  activeGroupId,
  onReview
}: Pick<BotList, 'facts' | 'permissions' | 'elsewhere' | 'savedIds' | 'pinned'> & {
  book: BotFactsBook
  shown: readonly ShownBot[]
  allBots: readonly Bot[]
  /** Folded, the section shows only its bots' faces. */
  open: boolean
  activeId: string | null
  activeGroupId: string | null | undefined
  onReview: React.ComponentProps<typeof PinsFacts>['onReview']
}): React.JSX.Element {
  const factOf = new Map(open ? [] : facts.map((fact) => [botSidebarEntryKey(fact.bot), fact]))
  return (
    <>
      {shown.map((entry) => {
        const { id } = entry
        const own = { book, isActive: isActiveBotRow(entry, activeId, activeGroupId) }
        if (!open) {
          const fact = factOf.get(id)
          return fact ? <FaceFacts {...own} key={id} id={id} fact={fact} /> : null
        }
        switch (entry.kind) {
          case 'bot':
            return (
              <BotFacts
                {...own}
                key={id}
                entry={entry}
                asks={permissions.get(botRefKey(entry.bot))?.length ?? 0}
                elsewhere={elsewhere.get(id)}
              />
            )
          case 'group':
            return (
              <GroupFacts
                {...own}
                key={id}
                entry={entry}
                members={botGroupMemberBots(entry.group, allBots)}
              />
            )
          case 'folder':
            return (
              <FolderFacts
                key={id}
                book={book}
                entry={entry}
                permissions={permissions}
                filtered={entry.folder.keys.some((key) => savedIds.has(key))}
                onReview={onReview}
              />
            )
          case 'pins':
            return pinned ? (
              <PinsFacts
                key={id}
                book={book}
                pinned={pinned}
                permissions={permissions}
                onReview={onReview}
              />
            ) : null
        }
      })}
    </>
  )
})
