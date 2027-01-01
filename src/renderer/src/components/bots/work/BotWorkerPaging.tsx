import React from 'react'
import { useTranslate } from '@/i18n/use-translate'
import { cn } from '@/lib/class-names'
import { findRepoOfWorktree } from '@/store/repos/repo-host-identity'
import type { AppState } from '@/store/types'
import { useAppStoreFields } from '@/store/use-app-store-keys'
import {
  botSidebarWorkerPagingLabel,
  type BotSidebarChatView
} from '#shared/bots/sidebar/bot-sidebar-tree'
import type { Worktree } from '#shared/worktree/types'
import { BotChatPaging } from '../chat-tree/BotChatRowControls'

const INDENTS = { 57: 'pl-14.25', 37: 'pl-9.25', 35: 'pl-8.75', 15: 'pl-3.75' } as const

/** The room before the paging, and the row of finished workers, in px, so it starts under the workers' names. */
export function botWorkerPagingIndent(
  lines: readonly Worktree[],
  { botSidebarView, repos }: Pick<AppState, 'botSidebarView' | 'repos'>
): keyof typeof INDENTS {
  const { projectBadge, agentIcon } = botSidebarView.workerDisplay
  if (projectBadge && lines.some((line) => findRepoOfWorktree(repos, line))) {
    return agentIcon ? 57 : 37
  }
  return agentIcon ? 35 : 15
}

/** The workers' paging, starting under their names, which the badge and logo before them move. */
export function BotWorkerPaging({
  lines,
  paging,
  steps,
  onStep
}: {
  lines: readonly Worktree[]
  paging: BotSidebarChatView<Worktree>['paging']
  steps: number
  onStep: (steps: number) => void
}): React.JSX.Element {
  const t = useTranslate()
  const indent =
    INDENTS[
      useAppStoreFields(['botSidebarView', 'repos'], (state) => botWorkerPagingIndent(lines, state))
    ]
  const label = paging && botSidebarWorkerPagingLabel(t, paging)
  return (
    <BotChatPaging
      more={label ? [{ label, onClick: () => onStep(steps + 1) }] : []}
      onFewer={steps > 0 ? () => onStep(0) : null}
      className={cn('pr-2 pb-1', indent)}
    />
  )
}
