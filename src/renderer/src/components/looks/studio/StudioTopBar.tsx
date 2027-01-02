import { useEffect, useRef } from 'react'
import { ChevronDown, Columns2, Folder, Monitor, Plus, Search } from 'lucide-react'
import { RightSidebarToggle } from '@/app-shell/chrome/RightSidebarToggle'
import type { AppChromeLayout } from '@/app-shell/chrome/use-app-chrome-layout'
import { ActivityTitlebarControls } from '@/components/activity/ActivityTitlebarControls'
import { openWorkspaceCreationComposerWithTourHandoff } from '@/components/contextual-tours/workspace-creation-tour-handoff'
import { threadRowTitle } from '@/components/sidebar/threads/unified/thread-list-title'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger
} from '@/components/ui/dropdown-menu'
import { ShortcutKeyCombo } from '@/components/ui/ShortcutKeyCombo'
import { useTranslate } from '@/i18n/use-translate'
import { useShortcutKeyComboDetails } from '@/lib/keyboard/useShortcutLabel'
import { useAppStore } from '@/store'
import { appStoreActions } from '@/store/actions'
import { useAppStoreKey } from '@/store/use-app-store-keys'
import { useRepoById } from '@/store/repos/use-repository-catalog'
import { useActiveWorktree } from '@/store/workspaces/selection/use-selected-worktree'
import { splitPart } from '@/components/tab-group/split-part'
import { LOOK_APP_NAME } from '../look-app-name'
import { BloomFlower } from './BloomFlower'
import { StudioDot } from './StudioDot'
import { useStudioComputers } from './studio-computers'
import { useFrontSession } from './use-front-session'

function ComputerMenu(): React.JSX.Element | null {
  const t = useTranslate()
  const { computers, showAll } = useStudioComputers()
  // The menu is the only place to list or hide computers, so it stays when the open session's is gone.
  const shown = computers.find((computer) => computer.current) ?? computers[0]
  if (!shown) {
    return null
  }
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          variant="outline"
          size="sm"
          className="min-w-0 max-w-56 shrink bg-transparent font-normal shadow-none dark:bg-transparent"
          aria-label={t('studio.computer', 'Computer: {{name}}, {{state}}', {
            name: shown.name,
            state: shown.state
          })}
        >
          <Monitor />
          <StudioDot tone={shown.tone} />
          <span className="truncate">{shown.name}</span>
          <ChevronDown className="size-3.5 text-muted-foreground" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="w-64">
        <DropdownMenuItem onSelect={showAll}>
          {t('studio.showAllComputers', 'Show sessions from all computers')}
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        {computers.map((computer) => (
          <DropdownMenuCheckboxItem
            key={computer.id}
            checked={computer.listed}
            onCheckedChange={computer.toggle}
            onSelect={(event) => event.preventDefault()}
          >
            <StudioDot tone={computer.tone} />
            <span className="min-w-0 flex-1 truncate">{computer.name}</span>
            <span className="text-xs text-muted-foreground">{computer.state}</span>
          </DropdownMenuCheckboxItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

function Place(): React.JSX.Element | null {
  const t = useTranslate()
  const worktree = useActiveWorktree()
  const repo = useRepoById(worktree?.repoId ?? null)
  const session = useFrontSession()
  if (!worktree) {
    return null
  }
  const workspace = worktree.displayName?.trim() || worktree.branch
  const title = session ? threadRowTitle(session, workspace, t) : ''
  const names = [repo?.displayName ?? workspace, title || (repo ? workspace : '')].filter(Boolean)
  return (
    <div className="flex min-w-0 items-center gap-2 overflow-hidden border-l border-border pl-3 text-sm @max-2xl/bar:hidden">
      <Folder className="size-4 shrink-0 text-(--studio-accent-ink)" aria-hidden />
      <span className={names[1] ? 'max-w-40 shrink-0 truncate' : 'truncate'}>{names[0]}</span>
      {names[1] ? (
        <>
          <span className="text-muted-foreground" aria-hidden>
            /
          </span>
          <span className="truncate">{names[1]}</span>
        </>
      ) : null}
    </div>
  )
}

function splitRight(): void {
  const { activeWorktreeId, activeGroupIdByWorktree } = useAppStore.getState()
  const groupId = activeWorktreeId ? activeGroupIdByWorktree[activeWorktreeId] : undefined
  if (activeWorktreeId && groupId) {
    splitPart(activeWorktreeId, groupId, 'right')
  }
}

export default function StudioTopBar({
  layout,
  leftControls
}: {
  layout: AppChromeLayout
  leftControls: React.ReactNode
}): React.JSX.Element {
  const t = useTranslate()
  const combo = useShortcutKeyComboDetails('worktree.palette')[0]
  const bar = useRef<HTMLElement>(null)
  const terminalOpen = useAppStoreKey('floatingWorkspacePanelOpen')
  // Opened again without its panel, the terminal floats as in the other looks.
  useEffect(() => {
    const app = bar.current?.closest('.app-layout[data-studio-terminal="away"]')
    if (!terminalOpen) {
      app?.removeAttribute('data-studio-terminal')
    }
  }, [terminalOpen])
  return (
    <header
      ref={bar}
      data-studio-bar=""
      data-look-panel=""
      data-window-controls-inset=""
      className="@container/bar flex shrink-0 select-none items-center gap-3 pr-[calc(6px+var(--window-controls-width,0px))]"
    >
      {/* The sidebar button has 8px of its own around its icon; without them the gaps on both sides of the name are equal. */}
      <div className="-mr-2 flex h-full shrink-0 items-center">{leftControls}</div>
      {/* The flower stands where the sidebar button's own box ends. */}
      <div className="-ml-1 flex shrink-0 items-center gap-1">
        <BloomFlower />
        <span data-studio-name="" className="text-2xl leading-none">
          {LOOK_APP_NAME}
        </span>
      </div>
      <ComputerMenu />
      {layout.activeView === 'activity' ? <ActivityTitlebarControls /> : <Place />}
      <div className="ml-auto flex shrink-0 items-center gap-2">
        <Button
          variant="outline"
          size="sm"
          className="w-64 justify-start @max-5xl/bar:w-40 @max-4xl/bar:w-8 @max-4xl/bar:justify-center bg-transparent font-normal text-muted-foreground shadow-none dark:bg-transparent"
          aria-label={t('commandK.field', 'Commands and search')}
          onClick={() => appStoreActions.openModal('worktree-palette')}
        >
          <Search className="text-foreground" />
          <span className="min-w-0 flex-1 truncate text-left @max-4xl/bar:hidden">
            {t('commandK.field', 'Commands and search')}
          </span>
          {combo ? (
            <span className="flex @max-5xl/bar:hidden">
              <ShortcutKeyCombo {...combo} size="compact" />
            </span>
          ) : null}
        </Button>
        {layout.workspaceChromeActive ? (
          <Button
            variant="outline"
            size="sm"
            className="bg-transparent shadow-none dark:bg-transparent"
            onClick={splitRight}
          >
            <Columns2 />
            <span className="@max-4xl/bar:sr-only">{t('studio.splitView', 'Split View')}</span>
          </Button>
        ) : null}
        <Button size="sm" onClick={() => openWorkspaceCreationComposerWithTourHandoff()}>
          <Plus />
          <span className="@max-4xl/bar:sr-only">{t('studio.new', 'New')}</span>
        </Button>
        {layout.showRightSidebarControls && !layout.rightSidebarOpen ? (
          <RightSidebarToggle />
        ) : null}
      </div>
    </header>
  )
}
