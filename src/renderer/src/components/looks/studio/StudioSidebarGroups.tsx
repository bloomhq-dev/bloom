import {
  Bell,
  BookOpen,
  CalendarClock,
  Clock,
  ListChecks,
  Monitor,
  Network,
  Plug
} from 'lucide-react'
import { threadAgentStateLabel } from '@/components/activity/threads/activity-thread-presentation'
import {
  shouldShowAutomationsButton,
  shouldShowSkillsButton
} from '@/components/sidebar/chrome/SidebarNav'
import { AgentQuestionIcon } from '@/components/agent/status/AgentQuestionIcon'
import { useServicesWait } from '@/components/services/services-waiting'
import { useHighlightedNavPage } from '@/components/sidebar/chrome/sidebar-nav-controls'
import type { SidebarThread } from '@/components/sidebar/threads/thread-record'
import { threadMark } from '@/components/sidebar/threads/unified/thread-mark'
import { ThreadMarkGlyph } from '@/components/sidebar/threads/unified/ThreadMarkGlyph'
import { threadRowTitle } from '@/components/sidebar/threads/unified/thread-list-title'
import { ThreadRowTime } from '@/components/sidebar/threads/unified/ThreadRowTime'
import { useUnifiedThreads } from '@/components/sidebar/threads/unified/unified-threads-store'
import { useTranslate } from '@/i18n/use-translate'
import { cn } from '@/lib/class-names'
import { appStoreActions } from '@/store/actions'
import { useAppStoreKey } from '@/store/use-app-store-keys'
import { RECENT_SESSIONS_GROUP_KEY } from '#shared/sidebar-list/sections/group-keys'
import { StudioDot } from './StudioDot'
import { StudioGroup, StudioRow } from './StudioRow'
import { useStudioComputers } from './studio-computers'
import { useRecentSessions } from './use-recent-sessions'

/** Orca's own pages; the picture's Knowledge has none. */
function StudioNav(): React.JSX.Element {
  const t = useTranslate()
  const shownPage = useHighlightedNavPage()
  const settings = useAppStoreKey('settings')
  const servicesWait = useServicesWait()
  const activity = useAppStoreKey('sidebarBody', (body) => body === 'agents')
  // One row is marked: the activity list, else the page.
  const page = activity ? null : shownPage
  const go = (open: () => void) => () => {
    appStoreActions.setSidebarBody('workspaces')
    open()
  }
  const unread = useUnifiedThreads((state) => state.threads.filter((each) => each.unread).length)
  return (
    <nav className="flex shrink-0 flex-col p-2">
      <StudioRow
        active={activity}
        aria-current={undefined}
        aria-pressed={activity}
        onClick={() => appStoreActions.setSidebarBody(activity ? 'workspaces' : 'agents')}
      >
        <Bell className="size-4" />
        {t('studio.activity', 'Activity')}
        {unread > 0 ? (
          <span className="flex h-4 min-w-4 items-center justify-center rounded-full bg-primary px-1 text-2xs font-semibold text-primary-foreground tabular-nums">
            {unread}
          </span>
        ) : null}
      </StudioRow>
      <StudioRow active={page === 'tasks'} onClick={go(() => appStoreActions.openTaskPage())}>
        <ListChecks className="size-4" />
        {t('studio.tasks', 'Tasks')}
      </StudioRow>
      {shouldShowAutomationsButton(settings) ? (
        <StudioRow
          active={page === 'automations'}
          onClick={go(() => appStoreActions.openAutomationsPage())}
        >
          <CalendarClock className="size-4" />
          {t('auto.components.sidebar.SidebarNav.f323383e9a', 'Automations')}
        </StudioRow>
      ) : null}
      <StudioRow active={page === 'team'} onClick={go(() => appStoreActions.openTeamPage())}>
        <Network className="size-4" />
        {t('team.title', 'Team')}
      </StudioRow>
      <StudioRow
        active={page === 'services'}
        onClick={go(() => appStoreActions.openServicesPage())}
      >
        <Plug className="size-4" />
        {t('services.title', 'Services')}
        {servicesWait ? (
          <>
            <AgentQuestionIcon className="ml-auto size-4" />
            <span className="sr-only">{t('services.waits', 'Waits for you')}</span>
          </>
        ) : null}
      </StudioRow>
      {shouldShowSkillsButton(settings) ? (
        <StudioRow active={page === 'skills'} onClick={go(() => appStoreActions.openSkillsPage())}>
          <BookOpen className="size-4" />
          {t('auto.components.sidebar.SidebarNav.skills', 'Skills')}
        </StudioRow>
      ) : null}
    </nav>
  )
}

function StudioComputers(): React.JSX.Element {
  const t = useTranslate()
  const { computers } = useStudioComputers()
  return (
    <StudioGroup icon={<Monitor />} title={t('studio.computers', 'Computers')}>
      <div className="max-h-28 overflow-y-auto scrollbar-sleek">
        {computers.map((computer) => (
          <StudioRow
            key={computer.id}
            active={computer.current}
            aria-current={computer.current ? 'true' : undefined}
            aria-pressed={computer.listed}
            title={t('studio.computerTip', '{{state}}. Click to list or hide its sessions.', {
              state: computer.state
            })}
            className={cn(!computer.listed && 'opacity-60')}
            onClick={computer.toggle}
          >
            <StudioDot tone={computer.tone} />
            <span className="min-w-0 flex-1 truncate">{computer.name}</span>
            {computer.tone === 'on' ? null : (
              <span className="text-xs text-muted-foreground">{computer.state}</span>
            )}
          </StudioRow>
        ))}
      </div>
    </StudioGroup>
  )
}

function SessionSign({ thread }: { thread: SidebarThread }): React.JSX.Element {
  const t = useTranslate()
  const mark = threadMark(thread)
  return (
    <span
      className="flex size-4 shrink-0 items-center justify-center"
      title={threadAgentStateLabel(thread, t)}
    >
      {mark ? <ThreadMarkGlyph mark={mark} /> : null}
    </span>
  )
}

/** Only where Blood does not draw the sidebar: use-blood-sessions.ts. */
function StudioSessions(): React.JSX.Element | null {
  const t = useTranslate()
  const { recent, frontKey, folded } = useRecentSessions()
  const open = useUnifiedThreads((state) => state.actions?.open)
  return recent.length === 0 ? null : (
    <StudioGroup
      icon={<Clock />}
      title={t('studio.sessions', 'Recent sessions')}
      fold={{
        folded,
        toggle: () => appStoreActions.toggleCollapsedGroup(RECENT_SESSIONS_GROUP_KEY)
      }}
    >
      {recent.map((thread) => (
        <StudioRow
          key={thread.paneKey}
          active={thread.paneKey === frontKey}
          aria-current={thread.paneKey === frontKey ? 'true' : undefined}
          onClick={() => open?.(thread)}
        >
          <SessionSign thread={thread} />
          <span className="min-w-0 flex-1 truncate">
            {threadRowTitle(thread, thread.worktree.displayName?.trim(), t)}
          </span>
          <ThreadRowTime at={thread.latestTimestamp} layout="corner" />
        </StudioRow>
      ))}
    </StudioGroup>
  )
}

const GROUPS = { nav: StudioNav, computers: StudioComputers, sessions: StudioSessions }

export default function StudioSidebarGroups({
  which
}: {
  which: keyof typeof GROUPS
}): React.JSX.Element {
  const Group = GROUPS[which]
  return <Group />
}
