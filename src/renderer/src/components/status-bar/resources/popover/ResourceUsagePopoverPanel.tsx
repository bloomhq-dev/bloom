import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { Activity, BrushCleaning, Cloud, Terminal } from 'lucide-react'
import React, { useState } from 'react'
import { useIntlLocale, useTranslate } from '@/i18n/use-translate'
import { ResourcePtyPanel, type ResourcePtyEndAllConfirmation } from '../pty/ResourcePtyPanel'
import type { useResourceUsageStatusController } from '../use-resource-usage-status-controller'
import {
  renderDaemonUnreachableBanner,
  renderResourceUsagePopoverHeaderActions,
  renderResourceUsageSummary
} from './resource-usage-popover-summary'
import { usePopoverHeightHold } from './use-popover-height-hold'
import { renderResourceUsagePopoverBody } from './resource-usage-popover-body'
import { OrphanTerminalsBanner, ResourceUsageCleanupPanel } from './resource-usage-cleanup-panel'
import { HostRecoveryBlock } from './resource-usage-host-notice-row'
import { LocalOnlyGate } from './resource-usage-machine-scope'
import { LOOK_APP_NAME } from '@/components/looks/look-app-name'
import type { ExecutionHostId } from '#shared/execution-host/execution-host'
import { formatTerminalSessionCount } from './resource-manager-terminal-copy'
import { OpenedMachineBar } from '../machines/ResourceMachines'
import { CloudMachinesList } from '@/components/cloud-machines/CloudMachinesList'
import {
  isCloudShown,
  refreshCloud,
  useCloudMachines
} from '@/components/cloud-machines/use-cloud-machines'
import { ComputersList } from '../computers/ComputersList'
import type { UsePlace } from '../computers/uses-most'
import { UsageMachineSwitcher } from '../../usage/UsageMachineSwitcher'

export { ResourceUsageDialogs } from './ResourceUsageDialogs'

// A narrow popover has room for the words and the menu only.
const TAB_ICON = 'hidden size-3 @min-[20rem]/tabs:block'
// Four tabs leave no room for icons in the usual width.
const TAB_ICON_OF_FOUR = 'hidden size-3 @min-[28rem]/tabs:block'

/** The Resource Manager popover's tabs, loaded on first hover, focus or open of the status-bar trigger. */
export function ResourceUsagePopoverPanel({
  controller,
  onConfirmEndAll
}: {
  controller: ReturnType<typeof useResourceUsageStatusController>
  onConfirmEndAll: (confirmation: ResourcePtyEndAllConfirmation) => void
}): React.JSX.Element {
  const t = useTranslate()
  const intlLocale = useIntlLocale()
  const heightHold = usePopoverHeightHold(controller.selectedTab)
  const {
    setOpen,
    sortOption,
    setSortOption,
    collapsedRepos,
    collapsedWorktrees,
    appCollapsed,
    setAppCollapsed,
    activeWorktreeId,
    setPopoverBodyNode,
    daemonActions,
    resourceSnapshot,
    memoryUnavailable,
    serverEnvironmentId,
    serverProblem,
    unifiedRepos,
    teammateRows,
    orphanCount,
    memoryMetricCopy,
    ownerSplit,
    commitToneClass,
    commitBadgeLabel,
    daemonUnreachable,
    sessionsOnlyError,
    toggleRepo,
    toggleWorktree,
    navigateToWorktree,
    navigateToTab,
    openChat,
    sharedAgentUsage,
    deleteWorktree,
    handleOpenWorkspaceCleanup,
    handleKillSession,
    handleKillOrphans,
    endingOrphans,
    openSpaceResults
  } = controller
  const listShown = controller.machineListShown
  const cloudShown = isCloudShown(useCloudMachines('once'))
  const tabIcon = cloudShown ? TAB_ICON_OF_FOUR : TAB_ICON
  const { navigated, leftHostId, showMachine, selectTab } = useMachineNavigation(controller)

  return (
    <Tabs value={controller.selectedTab} onValueChange={selectTab} className="min-h-0 flex-1">
      {/* Why: one child, so the header row sits flush on the content; the tabs are the header, with no separate title bar. */}
      <div className="flex min-h-0 flex-1 flex-col" {...heightHold}>
        <div className="@container/tabs flex h-10 shrink-0 items-stretch justify-between gap-2 border-b border-border px-3">
          <TabsList
            variant="line"
            size="header"
            aria-label={t('auto.components.status.bar.StatusBar.d1e1a7a6bf', 'Resource Manager')}
          >
            <TabsTrigger value="resources">
              <Activity aria-hidden="true" className={tabIcon} />
              {t('resourceManager.resources', 'Computers')}
            </TabsTrigger>
            {cloudShown && (
              <TabsTrigger value="cloud">
                <Cloud aria-hidden="true" className={tabIcon} />
                {t('cloudMachines.tab', 'Cloud')}
              </TabsTrigger>
            )}
            <TabsTrigger value="ptys">
              <Terminal aria-hidden="true" className={tabIcon} />
              {t('resourceManager.ptys', 'Terminals')}
              {!serverEnvironmentId && controller.localPtyInventory.observedAt !== null && (
                <span className="font-normal text-muted-foreground tabular-nums">
                  {controller.localPtyInventory.sessionInventory.count}
                </span>
              )}
            </TabsTrigger>
            <TabsTrigger value="cleanup">
              <BrushCleaning aria-hidden="true" className={tabIcon} />
              {t('resourceManager.cleanup.tab', 'Clean up')}
              {orphanCount > 0 ? (
                <span className="rounded-full bg-status-warning-background px-1.5 py-0.5 text-[10px] leading-none font-semibold text-status-warning-text tabular-nums">
                  {orphanCount}
                </span>
              ) : null}
            </TabsTrigger>
          </TabsList>
          <div className="flex items-center">
            {renderResourceUsagePopoverHeaderActions(
              {
                daemonActions,
                // Resources moves between machines through its list.
                beforeMenu: controller.machine.hasOtherMachines &&
                  controller.selectedTab !== 'cloud' &&
                  !(controller.hasMachineList && controller.selectedTab === 'resources') && (
                    <UsageMachineSwitcher machine={controller.machine} iconOnly />
                  ),
                serverShown: serverEnvironmentId !== null,
                stale:
                  !listShown &&
                  (controller.selectedTab === 'resources' ||
                    controller.selectedTab === 'cleanup') &&
                  !daemonUnreachable &&
                  sessionsOnlyError,
                staleSince:
                  controller.resourcesObservedAt === null
                    ? null
                    : new Date(controller.resourcesObservedAt).toLocaleTimeString(intlLocale),
                onRefresh:
                  controller.selectedTab === 'cloud'
                    ? () => void refreshCloud()
                    : listShown
                      ? undefined
                      : serverEnvironmentId
                        ? controller.selectedTab === 'resources'
                          ? controller.refreshResources
                          : undefined
                        : controller.selectedTab === 'ptys'
                          ? () => void controller.localPtyInventory.refreshSessions()
                          : controller.selectedTab === 'cleanup'
                            ? controller.refreshCleanupSessions
                            : controller.refreshResources
              },
              t
            )}
          </div>
        </div>
        <TabsContent
          value="resources"
          className="flex min-h-0 flex-col data-[state=inactive]:hidden"
        >
          {controller.showsMachineList ? (
            <MachineListView
              controller={controller}
              focusHostId={leftHostId}
              onOpenMachine={showMachine}
            />
          ) : (
            // A low window has no room for a list of its own, so there the whole tab scrolls.
            <div className="flex min-h-0 flex-1 flex-col scrollbar-sleek [@media(max-height:560px)]:overflow-y-auto">
              {controller.hasMachineList && (
                <OpenedMachineBar
                  label={controller.machine.shownLabel ?? serverEnvironmentId ?? ''}
                  autoFocus={navigated}
                  onBack={() => showMachine(null)}
                />
              )}
              {controller.actionError && (
                <p role="alert" className="shrink-0 px-3 py-2 text-xs text-destructive select-text">
                  {controller.actionError}
                </p>
              )}
              {daemonUnreachable && renderDaemonUnreachableBanner({ daemonActions }, t)}
              <div className="flex shrink-0 items-baseline justify-between gap-3 px-3 pt-2.5 text-2xs text-muted-foreground">
                <h3 className="min-w-0 truncate">
                  {serverEnvironmentId
                    ? t(
                        'resourceManager.usedByAppOn',
                        'Used by {{app}} and its agents on {{host}}',
                        {
                          app: LOOK_APP_NAME,
                          host: controller.machine.shownLabel ?? serverEnvironmentId
                        }
                      )
                    : t('resourceManager.usedByApp', 'Used by {{app}} and its agents', {
                        app: LOOK_APP_NAME
                      })}
                </h3>
                {controller.triggerSessionCount !== null && (
                  <span className="shrink-0 tabular-nums">
                    {formatTerminalSessionCount(controller.triggerSessionCount, t)}
                  </span>
                )}
              </div>
              {(ownerSplit || serverProblem) && (
                <div className="shrink-0">
                  {renderResourceUsageSummary(
                    {
                      ownerSplit,
                      hostTotalMemory: resourceSnapshot?.host.totalMemory,
                      commitBadgeLabel,
                      commitToneClass,
                      agentsUnknown: controller.agentsUnknown,
                      unknownReason: controller.serverUnknownReason
                    },
                    t
                  )}
                </div>
              )}
              <OrphanTerminalsBanner
                orphanCount={orphanCount}
                endingOrphans={endingOrphans}
                onEndOrphans={handleKillOrphans}
                onOpenCleanup={() => controller.setSelectedTab('cleanup')}
                t={t}
              />
              {renderResourceUsagePopoverBody(
                {
                  setPopoverBodyNode,
                  unifiedRepos,
                  teammateRows,
                  resourceSnapshot,
                  memoryUnavailable,
                  sortOption,
                  setSortOption,
                  memoryMetricCopy,
                  collapsedRepos,
                  toggleRepo,
                  collapsedWorktrees,
                  activeWorktreeId,
                  toggleWorktree,
                  navigateToWorktree,
                  navigateToTab,
                  openChat,
                  sharedAgentUsage,
                  deleteWorktree,
                  handleKillSession,
                  appCollapsed,
                  setAppCollapsed,
                  daemonUnreachable,
                  hostRecovery:
                    serverEnvironmentId && serverProblem ? (
                      <HostRecoveryBlock
                        problem={serverProblem}
                        environmentId={serverEnvironmentId}
                        hostLabel={controller.machine.shownLabel ?? serverEnvironmentId}
                        onLeave={() => setOpen(false)}
                        onReconnected={controller.refreshResources}
                      />
                    ) : null
                },
                t
              )}
            </div>
          )}
        </TabsContent>
        <TabsContent value="cloud" className="flex min-h-0 flex-col data-[state=inactive]:hidden">
          <CloudMachinesList
            active={controller.selectedTab === 'cloud'}
            onLeave={() => setOpen(false)}
          />
        </TabsContent>
        <TabsContent value="ptys" className="flex min-h-0 flex-col data-[state=inactive]:hidden">
          <LocalOnlyGate tab="ptys" controller={controller}>
            <ResourcePtyPanel
              active={controller.ptyViewActive}
              inventory={controller.localPtyInventory}
              actions={controller.ptyActions}
              bindings={controller.ptySessionBindings}
              worktrees={controller.allWorktrees}
              repos={controller.repos}
              projectGroups={controller.projectGroups}
              runtimePaneTitlesByTabId={controller.runtimePaneTitlesByTabId}
              liveTabs={controller.resourceSessionBindings.tabsByWorktree}
              activityStamps={controller.ptyActivityStamps}
              onNavigate={navigateToTab}
              onConfirmEndAll={onConfirmEndAll}
            />
          </LocalOnlyGate>
        </TabsContent>
        <TabsContent value="cleanup" className="flex min-h-0 flex-col data-[state=inactive]:hidden">
          <LocalOnlyGate tab="cleanup" controller={controller}>
            <ResourceUsageCleanupPanel
              orphanCount={orphanCount}
              endingOrphans={endingOrphans}
              actionError={controller.actionError}
              onEndOrphans={handleKillOrphans}
              onOpenWorkspaceCleanup={handleOpenWorkspaceCleanup}
              onOpenSpaceResults={openSpaceResults}
              t={t}
            />
          </LocalOnlyGate>
        </TabsContent>
      </div>
    </Tabs>
  )
}

type Controller = ReturnType<typeof useResourceUsageStatusController>

function useMachineNavigation({
  openedHostId,
  setOpenedHostId,
  setSelectedTab
}: Pick<Controller, 'openedHostId' | 'setOpenedHostId' | 'setSelectedTab'>) {
  // Focus follows a move between the list and a machine, but never the popover's opening or a tab change.
  const [navigated, setNavigated] = useState(false)
  const [leftHostId, setLeftHostId] = useState<ExecutionHostId | null>(null)
  return {
    navigated,
    leftHostId,
    showMachine: (hostId: ExecutionHostId | null): void => {
      setNavigated(true)
      setLeftHostId(openedHostId)
      setOpenedHostId(hostId)
    },
    selectTab: (tab: string): void => {
      setNavigated(false)
      setLeftHostId(null)
      setSelectedTab(tab)
    }
  }
}

function MachineListView({
  controller,
  focusHostId,
  onOpenMachine
}: {
  controller: Controller
  /** Coming back from everything of this server. */
  focusHostId: ExecutionHostId | null
  onOpenMachine: (hostId: ExecutionHostId) => void
}): React.JSX.Element {
  const t = useTranslate()
  const { daemonActions, daemonUnreachable, machine, setOpen } = controller
  const go = (place: UsePlace): void => {
    if (place.to === 'chat') {
      controller.openChat(place.worktreeId, place.sessionId, place.runtimeHostId)
    } else if (place.to === 'terminal') {
      controller.openTerminal(place.tabId, place.paneKey)
    } else {
      onOpenMachine(place.hostId)
    }
  }
  return (
    <>
      {daemonUnreachable && renderDaemonUnreachableBanner({ daemonActions }, t)}
      <ComputersList
        active={controller.resourceViewActive}
        followed={{ hostId: controller.followedMachineHostId, label: machine.followLabel }}
        focusHostId={focusHostId}
        onGo={go}
        onLeave={() => setOpen(false)}
      />
    </>
  )
}
