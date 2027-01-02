import { getAdjacentPaneFocus } from '@/components/tab-group/focus-adjacent-pane'
import { useAppStore } from '@/store'
import { appStoreActions } from '@/store/actions'
import { selectFrontTab } from '@/store/slices/tabs/active-tab-selection'
import {
  activateListRailItem,
  navigateFromRail,
  returnToTerminalView
} from '@/components/app-rail/app-rail-navigation'
import { openPluginsFromShortcut } from '@/components/app-rail/open-plugins-shortcut'
import { toggleQuickOpenFromShortcut } from '@/app-shell/app-commands/quick-open-command'
import {
  toggleFloatingTerminalFromShortcut,
  toggleLeftSidebarFromShortcut,
  toggleRightSidebarFromShortcut
} from '@/app-shell/app-commands/settings-sidebar-ipc-bridge'
import {
  navigateWorktreeHistoryFromShortcut,
  openTasksFromShortcut,
  openWorkspaceBoardFromShortcut,
  toggleAgentDashboardFromWindowShortcut,
  toggleQuickCommandsMenuFromShortcut
} from '@/app-shell/app-commands/workspace-shortcut-ipc-bridge'
import { dispatchTerminalZoom } from '@/app-shell/chrome/zoom-dispatch'
import { openWorkspaceCreationComposerWithTourHandoff } from '@/components/contextual-tours/workspace-creation-tour-handoff'
import { openBotTemplates } from '@/components/bots/templates/bot-templates-open'
import { openBotShareLink } from '@/components/bots/sharing/bot-share-receive-open'
import { requestNewBot } from '@/components/bots/sidebar/new-bot-request'
import { reopenClosedWorkspaceTab } from '@/components/terminal/tab-lifecycle/reopen-closed-workspace-tab'
import { launchAddProjectMenuAction } from '@/components/sidebar/project-admission/menu/launch-add-project-menu-action'
import { dispatchDictationControl } from '@/components/dictation/dictation-control-events'
import { requestActiveTerminalPaneSplit } from '@/components/tab-bar/pane-actions/request-active-terminal-pane-split'
import { requestActiveTerminalPaneClose } from '@/components/terminal-pane/layout/close/request-active-terminal-pane-close'
import { splitPart } from '@/components/tab-group/split-part'
import { dispatchWorkspaceTabCommand } from '@/lib/workspace/tabs/workspace-tab-commands'
import { moveActiveTabToNewWindow } from '@/lib/workspace/ownership/move-active-tab-to-new-window'
import { tryFocusActiveBrowserAddressBar } from '@/components/browser-pane/assemble-chrome/address-bar/focus-active-browser-address-bar'
import { issueBrowserGuestNavigation } from '@/lib/browser/guest/browser-guest-metadata-cache'
import { webviewRegistry } from '@/lib/browser/guest/webview-registry'
import { getEditorCmdSaveFileId } from '@/components/editor/save/commands/editor-cmd-save-target'
import {
  fileExplorerHasRedo,
  fileExplorerHasUndo,
  redoFileExplorer,
  undoFileExplorer
} from '@/lib/files/explorer/fileExplorerUndoRedo'
import { runUpdateCheck } from '@/components/settings/updates/run-update-check'
import { isWorkspaceBoardAvailable } from '#shared/settings/workspace-board-availability'
import { isGitRepoKind } from '#shared/repository/repo-kind'
import {
  ALL_EXECUTION_HOSTS_SCOPE,
  LOCAL_EXECUTION_HOST_ID
} from '#shared/execution-host/execution-host'
import { orcaAccountOff } from '#shared/bloom/bloom-build'
import {
  RUN_TERMINAL_PANE_COMMAND_EVENT,
  type RunTerminalPaneCommandDetail,
  type TerminalPaneCommand
} from '@/constants/terminal'
import type { CmdJQuickActionContext } from '../quick-action-context'

type BloomCall = {
  run: (ctx: CmdJQuickActionContext) => void | Promise<void>
  /** Left out: always possible. */
  can?: (ctx: CmdJQuickActionContext) => boolean
}

const state = () => useAppStore.getState()
const settings = () => state().settings
const store = { getState: useAppStore.getState, setState: useAppStore.setState }

/** A page of the app; leaving Settings first asks about text that was not saved. */
const page = (open: () => void, can?: BloomCall['can']): BloomCall => ({
  run: () => navigateFromRail(open),
  ...(can ? { can } : {})
})

function terminalTabId(): string | null {
  const tab = selectFrontTab(state())
  return tab?.contentType === 'terminal' ? tab.entityId : null
}

function focusPane(direction: 'next' | 'previous'): BloomCall {
  const target = ({ activeWorktreeId, activeGroupId }: CmdJQuickActionContext) =>
    activeWorktreeId && activeGroupId
      ? getAdjacentPaneFocus(activeWorktreeId, { groupId: activeGroupId }, direction, true)
      : undefined
  return { can: (ctx) => Boolean(target(ctx)), run: (ctx) => target(ctx)?.() }
}

const pane = (command: TerminalPaneCommand): BloomCall => ({
  run: () => {
    const tabId = terminalTabId()
    if (tabId) {
      window.dispatchEvent(
        new CustomEvent<RunTerminalPaneCommandDetail>(RUN_TERMINAL_PANE_COMMAND_EVENT, {
          detail: { tabId, command }
        })
      )
    }
  }
})

const tab = (command: Parameters<typeof dispatchWorkspaceTabCommand>[0]): BloomCall => ({
  run: () => void dispatchWorkspaceTabCommand(command)
})

function split(ctx: CmdJQuickActionContext, direction: 'right' | 'down'): void {
  if (ctx.canSplitActiveChat && ctx.splitActiveChat?.(direction)) {
    return
  }
  const tabId = terminalTabId()
  if (tabId) {
    requestActiveTerminalPaneSplit({
      tabId,
      direction: direction === 'right' ? 'vertical' : 'horizontal'
    })
  } else if (ctx.activeWorktreeId && ctx.activeGroupId) {
    splitPart(ctx.activeWorktreeId, ctx.activeGroupId, direction)
  }
}

function browserPageId(): string | null {
  const current = state()
  const front = selectFrontTab(current)
  if (front?.contentType !== 'browser' || !current.activeWorktreeId) {
    return null
  }
  const workspace = (current.browserTabsByWorktree[current.activeWorktreeId] ?? []).find(
    (each) => each.id === front.entityId
  )
  return workspace?.activePageId ?? null
}

/** The button of the model menu in the chat the person was in, else in the first one that shows. */
function modelMenuButton(): HTMLElement | null {
  const button =
    '[data-native-chat-root="true"] [data-native-chat-model-button]:not([aria-disabled])'
  const chat = document.activeElement?.closest('[data-native-chat-root="true"]')
  const buttons = [...document.querySelectorAll<HTMLElement>(button)].filter((each) =>
    each.checkVisibility()
  )
  return buttons.find((each) => chat?.contains(each)) ?? buttons[0] ?? null
}

const browserStep = (step: 'goBack' | 'goForward'): BloomCall => ({
  run: () => {
    const pageId = browserPageId()
    const webview = pageId ? webviewRegistry.get(pageId) : null
    if (webview) {
      issueBrowserGuestNavigation(webview, (guest) => guest[step]())
    }
  },
  can: () => Boolean(browserPageId() && webviewRegistry.get(browserPageId()!))
})

const addProject = (action: 'browse' | 'clone' | 'create'): BloomCall => ({
  run: () =>
    launchAddProjectMenuAction({
      action,
      hostId: LOCAL_EXECUTION_HOST_ID,
      onOpenEntryRequest: (entryRequest) => state().openModal('add-repo', { entryRequest })
    })
})

const addHost = (paneId: 'servers' | 'ssh', intent: 'add-remote-orca-server' | 'add-ssh-host') =>
  page(() => {
    state().openSettingsTarget({ pane: paneId, repoId: null, intent })
    state().openSettingsPage()
  })

/** Every command that runs a function of the app; a command's `call` names one of these. */
const BLOOM_CALLS = {
  showWorkspaces: page(() => returnToTerminalView(store)),
  showActivity: page(() => {
    if (state().activeView !== 'terminal' || state().sidebarBody !== 'agents') {
      activateListRailItem(store, 'activity')
    }
  }),
  openTasks: {
    run: openTasksFromShortcut,
    can: () => state().repos.some((repo) => isGitRepoKind(repo))
  },
  openAutomations: page(() => state().openAutomationsPage()),
  openArtifacts: page(
    () => state().openArtifactsPage(),
    () => !orcaAccountOff
  ),
  openTeam: page(() => state().openTeamPage()),
  openServices: page(() => state().openServicesPage()),
  openSkills: page(
    () => state().openSkillsPage(),
    () => settings()?.skillsPageAvailable === true
  ),
  openPlugins: page(openPluginsFromShortcut),
  openMobile: page(() => state().openMobilePage()),
  openSpace: page(() => state().openSpacePage()),
  openSettings: { run: () => state().openSettingsPage() },
  quickOpen: { run: () => toggleQuickOpenFromShortcut(state()) },
  goToSymbol: { run: () => state().openModal('quick-open', { initialQuery: '#' }) },
  historyBack: { run: () => navigateWorktreeHistoryFromShortcut('back') },
  historyForward: { run: () => navigateWorktreeHistoryFromShortcut('forward') },
  openBoard: {
    run: openWorkspaceBoardFromShortcut,
    can: () => isWorkspaceBoardAvailable(settings())
  },
  toggleDashboard: {
    run: toggleAgentDashboardFromWindowShortcut,
    can: () => settings()?.experimentalAgentDashboardPopout === true
  },

  newChat: page(() => openWorkspaceCreationComposerWithTourHandoff()),
  newBot: { run: requestNewBot },
  botTemplates: { run: () => openBotTemplates() },
  botFromLink: { run: () => openBotShareLink(null), can: () => !orcaAccountOff },
  reopenTab: { run: (ctx) => reopenClosedWorkspaceTab(ctx.activeWorktreeId) },
  addProjectFolder: addProject('browse'),
  addProjectClone: addProject('clone'),
  addProjectCreate: addProject('create'),

  chooseModel: { run: () => modelMenuButton()?.click(), can: () => modelMenuButton() !== null },
  dictate: {
    run: () => dispatchDictationControl('toggle'),
    can: () => settings()?.voice?.enabled === true
  },
  splitRight: { run: (ctx) => split(ctx, 'right') },
  splitDown: { run: (ctx) => split(ctx, 'down') },
  terminalClear: pane({ type: 'clearActivePane' }),
  terminalSearch: pane({ type: 'toggleSearch' }),
  terminalClosePane: {
    run: () => {
      const tabId = terminalTabId()
      if (tabId) {
        requestActiveTerminalPaneClose(tabId)
      }
    }
  },
  nextPane: focusPane('next'),
  previousPane: focusPane('previous'),
  terminalNextPane: pane({ type: 'focusPane', direction: 'next' }),
  terminalPreviousPane: pane({ type: 'focusPane', direction: 'previous' }),
  terminalEqualPanes: pane({ type: 'equalizePaneSizes' }),
  terminalExpandPane: pane({ type: 'toggleExpandActivePane' }),
  terminalSetTitle: pane({ type: 'setTitle' }),
  terminalClearTitle: pane({ type: 'clearPaneTitle' }),
  terminalCopySessionId: pane({ type: 'copySessionId' }),
  closeTab: tab({ type: 'close' }),
  moveTabLeft: tab({ type: 'move', direction: -1 }),
  moveTabRight: tab({ type: 'move', direction: 1 }),
  moveTabToWindow: { run: moveActiveTabToNewWindow },
  nextTab: tab({ type: 'switch', direction: 1, scope: 'all-types' }),
  previousTab: tab({ type: 'switch', direction: -1, scope: 'all-types' }),
  nextSameTab: tab({ type: 'switch', direction: 1, scope: 'same-type' }),
  previousSameTab: tab({ type: 'switch', direction: -1, scope: 'same-type' }),
  nextTerminalTab: tab({ type: 'switch', direction: 1, scope: 'terminal' }),
  previousTerminalTab: tab({ type: 'switch', direction: -1, scope: 'terminal' }),
  recentTab: tab({ type: 'previous-recent' }),
  quickCommands: { run: toggleQuickCommandsMenuFromShortcut },
  sendReviewNotes: {
    run: () => void appStoreActions.openDiffNotesSendMenuForActiveWorktree()
  },
  editorSave: {
    run: () => {
      const fileId = getEditorCmdSaveFileId(state(), false)
      if (fileId) {
        window.dispatchEvent(
          new CustomEvent('orca:editor-request-cmd-save', { detail: { fileId } })
        )
      }
    }
  },
  browserBack: browserStep('goBack'),
  browserForward: browserStep('goForward'),
  browserAddress: { run: () => void tryFocusActiveBrowserAddressBar(state()) },

  themeDark: { run: () => void state().updateSettings({ theme: 'dark' }) },
  themeLight: { run: () => void state().updateSettings({ theme: 'light' }) },
  themeSystem: { run: () => void state().updateSettings({ theme: 'system' }) },
  zoomIn: { run: () => dispatchTerminalZoom('in') },
  zoomOut: { run: () => dispatchTerminalZoom('out') },
  zoomReset: { run: () => dispatchTerminalZoom('reset') },
  toggleLeftSidebar: { run: toggleLeftSidebarFromShortcut },
  toggleRightSidebar: { run: () => toggleRightSidebarFromShortcut() },
  toggleDotfiles: {
    run: (ctx) => {
      if (ctx.activeWorktreeId) {
        state().toggleShowDotfilesForWorktree(ctx.activeWorktreeId)
      }
    }
  },
  undoFiles: { run: () => void undoFileExplorer(), can: () => fileExplorerHasUndo() },
  redoFiles: { run: () => void redoFileExplorer(), can: () => fileExplorerHasRedo() },
  toggleFloatingTerminal: { run: toggleFloatingTerminalFromShortcut },
  toggleStatusBar: { run: () => state().setStatusBarVisible(!state().statusBarVisible) },

  showAllComputers: {
    run: () => appStoreActions.setWorkspaceHostScope(ALL_EXECUTION_HOSTS_SCOPE)
  },
  addServer: addHost('servers', 'add-remote-orca-server'),
  addSshHost: addHost('ssh', 'add-ssh-host'),

  checkForUpdates: { run: () => runUpdateCheck(), can: () => !window.api.updater.off },
  gettingStarted: {
    run: () => state().openModal('setup-guide', { telemetrySource: 'help_menu' })
  },
  featureTour: { run: () => state().openModal('feature-wall', { source: 'help_menu' }) },
  reloadWindow: { run: () => void window.api.app.reload() },
  minimizeWindow: { run: () => void window.api.ui.minimize() },
  quit: { run: () => void window.api.app.quit() }
} satisfies Record<string, BloomCall>

export type BloomCallId = keyof typeof BLOOM_CALLS

export function bloomCall(id: BloomCallId): BloomCall {
  return BLOOM_CALLS[id]
}
