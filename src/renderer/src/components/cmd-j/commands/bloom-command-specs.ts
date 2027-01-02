import { translate } from '@/i18n/i18n'
import { createLocalizedCatalog } from '@/i18n/localized-catalog'
import { row, type BloomCommandSpec } from './bloom-command-spec'
import { bloomCommandsHere } from './bloom-commands-here'

const goTo = (): BloomCommandSpec[] => [
  row('go', 'go.chats', translate('commandK.go.chats', 'Chats and workspaces'), 'sessions, home', {
    call: 'showWorkspaces',
    view: 'terminal'
  }),
  row(
    'go',
    'go.stats',
    translate('commandK.go.stats', 'Stats & usage'),
    'usage, costs, cost, limits, limit, statistics, spend, tokens, money',
    { pane: 'stats' }
  ),
  row('go', 'go.activity', translate('commandK.go.activity', 'Activity'), 'notifications, inbox', {
    call: 'showActivity',
    view: 'activity'
  }),
  row('go', 'go.tasks', translate('commandK.go.tasks', 'Tasks'), 'issues, tickets, todo', {
    call: 'openTasks',
    shortcut: 'view.tasks',
    view: 'tasks'
  }),
  row(
    'go',
    'go.automations',
    translate('commandK.go.automations', 'Automations'),
    'schedule, scheduled, recurring',
    { call: 'openAutomations', view: 'automations' }
  ),
  row('go', 'go.artifacts', translate('commandK.go.artifacts', 'Artifacts'), 'results, made', {
    call: 'openArtifacts',
    view: 'artifacts'
  }),
  row('go', 'go.team', translate('commandK.go.team', 'Team'), 'workers, model, models', {
    call: 'openTeam',
    view: 'team'
  }),
  row('go', 'go.services', translate('commandK.go.services', 'Services'), 'connections', {
    call: 'openServices',
    view: 'services'
  }),
  row('go', 'go.skills', translate('commandK.go.skills', 'Skills'), '', {
    call: 'openSkills',
    view: 'skills'
  }),
  row('go', 'go.plugins', translate('commandK.go.plugins', 'Plugins'), 'extensions', {
    call: 'openPlugins',
    shortcut: 'view.plugins',
    view: 'plugins'
  }),
  row('go', 'go.mobile', translate('commandK.go.mobile', 'Bloom on your phone'), 'mobile, phone', {
    call: 'openMobile',
    view: 'mobile'
  }),
  row('go', 'go.space', translate('commandK.go.space', 'Space on this computer'), 'disk, storage', {
    call: 'openSpace',
    view: 'space'
  }),
  row(
    'go',
    'go.accounts',
    translate('commandK.go.accounts', 'Accounts'),
    'account, sign in, login, subscription',
    { pane: 'accounts' }
  ),
  row(
    'go',
    'go.providers',
    translate('commandK.go.providers', 'Providers'),
    'provider, api key, api keys',
    { pane: 'inference-providers' }
  ),
  row('go', 'go.settings', translate('commandK.go.settings', 'Settings'), 'preferences, options', {
    call: 'openSettings',
    shortcut: 'app.settings',
    view: 'settings'
  }),
  row(
    'go',
    'go.shortcuts',
    translate('commandK.go.shortcuts', 'Keyboard shortcuts'),
    'shortcuts, keys, hotkeys, keybindings',
    { pane: 'shortcuts' }
  ),
  row('go', 'go.file', translate('commandK.go.file', 'Go to file'), 'file, open file, find file', {
    call: 'quickOpen',
    shortcut: 'worktree.quickOpen',
    place: 'workspace'
  }),
  row('go', 'go.symbol', translate('commandK.go.symbol', 'Go to symbol'), 'symbol, function', {
    call: 'goToSymbol',
    shortcut: 'editor.goToSymbolInWorkspace',
    place: 'workspace'
  }),
  row('go', 'go.back', translate('commandK.go.back', 'Back'), 'previous place', {
    call: 'historyBack',
    shortcut: 'worktree.history.back'
  }),
  row('go', 'go.forward', translate('commandK.go.forward', 'Forward'), 'next place', {
    call: 'historyForward',
    shortcut: 'worktree.history.forward'
  }),
  row(
    'go',
    'go.previousWorkspace',
    translate('commandK.go.previousWorkspace', 'Previous workspace'),
    'workspace up',
    { replay: 'key', shortcut: 'worktree.navigateUp' }
  ),
  row(
    'go',
    'go.nextWorkspace',
    translate('commandK.go.nextWorkspace', 'Next workspace'),
    'workspace down',
    { replay: 'key', shortcut: 'worktree.navigateDown' }
  ),
  row('go', 'go.board', translate('commandK.go.board', 'Workspace board'), 'board, kanban', {
    call: 'openBoard',
    shortcut: 'workspace.openBoard'
  }),
  row('go', 'go.dashboard', translate('commandK.go.dashboard', 'Agent dashboard'), 'dashboard', {
    call: 'toggleDashboard',
    shortcut: 'dashboard.toggle'
  }),
  row(
    'go',
    'go.workspaceList',
    translate('commandK.go.workspaceList', 'Focus the workspace list'),
    'sidebar list',
    { replay: 'key', shortcut: 'sidebar.focusWorktreeList' }
  ),
  row('go', 'go.pageSearch', translate('commandK.go.pageSearch', 'Search this page'), 'filter', {
    replay: 'key',
    shortcut: 'page.search',
    place: 'page'
  }),
  row(
    'go',
    'go.settingsSearch',
    translate('commandK.go.settingsSearch', 'Search settings'),
    'find setting',
    { replay: 'key', shortcut: 'settings.search', place: 'settings' }
  )
]

const newThings = (): BloomCommandSpec[] => [
  row('new', 'new.chat', translate('commandK.new.chat', 'New chat'), 'chat, start chat, ask', {
    call: 'newChat',
    shortcut: 'workspace.create'
  }),
  row('new', 'new.bot', translate('commandK.new.bot', 'New bot'), 'bot, make bot, create bot', {
    call: 'newBot'
  }),
  row(
    'new',
    'new.botTemplate',
    translate('commandK.new.botTemplate', 'New bot from a template'),
    'templates, bot templates',
    { call: 'botTemplates' }
  ),
  row(
    'new',
    'new.botLink',
    translate('commandK.new.botLink', 'New bot from a link'),
    'bot link, shared bot',
    { call: 'botFromLink' }
  ),
  row(
    'new',
    'new.agentTab',
    translate('commandK.new.agentTab', 'New agent tab'),
    'agent, new agent, claude, codex',
    { replay: 'key', shortcut: 'tab.newAgent', place: 'workspace' }
  ),
  row(
    'new',
    'new.emulator',
    translate('commandK.new.emulator', 'New mobile emulator tab'),
    'emulator, simulator, phone screen',
    { replay: 'key', shortcut: 'tab.newSimulator', place: 'workspace' }
  ),
  row(
    'new',
    'new.reopenTab',
    translate('commandK.new.reopenTab', 'Reopen closed tab'),
    'reopen, undo close',
    { call: 'reopenTab', shortcut: 'tab.reopenClosed', place: 'workspace' }
  ),
  row(
    'new',
    'new.projectFolder',
    translate('commandK.new.projectFolder', 'Add project from a folder'),
    'add project, open folder, browse folder',
    { call: 'addProjectFolder' }
  ),
  row(
    'new',
    'new.projectClone',
    translate('commandK.new.projectClone', 'Add project from a Git address'),
    'clone, git clone, repository',
    { call: 'addProjectClone' }
  ),
  row(
    'new',
    'new.projectCreate',
    translate('commandK.new.projectCreate', 'Create new project'),
    'new project, empty project',
    { call: 'addProjectCreate' }
  )
]

const look = (): BloomCommandSpec[] => [
  row('look', 'look.dark', translate('commandK.look.dark', 'Dark look'), 'dark, night, theme', {
    call: 'themeDark'
  }),
  row('look', 'look.light', translate('commandK.look.light', 'Light look'), 'light, day, theme', {
    call: 'themeLight'
  }),
  row(
    'look',
    'look.system',
    translate('commandK.look.system', 'Look of this computer'),
    'system, automatic, theme',
    { call: 'themeSystem' }
  ),
  row('look', 'look.zoomIn', translate('commandK.look.zoomIn', 'Zoom in'), 'zoom, larger, bigger', {
    call: 'zoomIn',
    shortcut: 'zoom.in'
  }),
  row('look', 'look.zoomOut', translate('commandK.look.zoomOut', 'Zoom out'), 'zoom, smaller', {
    call: 'zoomOut',
    shortcut: 'zoom.out'
  }),
  row(
    'look',
    'look.zoomReset',
    translate('commandK.look.zoomReset', 'Normal size'),
    'zoom, reset size, 100%',
    { call: 'zoomReset', shortcut: 'zoom.reset' }
  ),
  row(
    'look',
    'look.leftSidebar',
    translate('commandK.look.leftSidebar', 'Show or hide the sidebar'),
    'sidebar, left sidebar',
    { call: 'toggleLeftSidebar', shortcut: 'sidebar.left.toggle' }
  ),
  row(
    'look',
    'look.rightSidebar',
    translate('commandK.look.rightSidebar', 'Show or hide the right sidebar'),
    'right sidebar, panel',
    { call: 'toggleRightSidebar', shortcut: 'sidebar.right.toggle' }
  ),
  row('look', 'look.files', translate('commandK.look.files', 'Show files'), 'explorer, tree', {
    replay: 'app',
    shortcut: 'sidebar.explorer.toggle',
    place: 'workspace'
  }),
  row(
    'look',
    'look.searchFiles',
    translate('commandK.look.searchFiles', 'Search in files'),
    'find in files, grep',
    { replay: 'app', shortcut: 'sidebar.search.toggle', place: 'workspace' }
  ),
  row(
    'look',
    'look.sourceControl',
    translate('commandK.look.sourceControl', 'Show source control'),
    'git, changes, commit',
    { replay: 'app', shortcut: 'sidebar.sourceControl.toggle', place: 'workspace' }
  ),
  row('look', 'look.checks', translate('commandK.look.checks', 'Show checks'), 'ci, pipeline', {
    replay: 'app',
    shortcut: 'sidebar.checks.toggle',
    place: 'workspace'
  }),
  row('look', 'look.ports', translate('commandK.look.ports', 'Show ports'), 'port, localhost', {
    replay: 'app',
    shortcut: 'sidebar.ports.toggle',
    place: 'workspace'
  }),
  row(
    'look',
    'look.hiddenFiles',
    translate('commandK.look.hiddenFiles', 'Show or hide hidden files'),
    'dotfiles',
    { call: 'toggleDotfiles', shortcut: 'fileExplorer.toggleDotfiles', place: 'workspace' }
  ),
  row(
    'look',
    'look.undoFile',
    translate('commandK.look.undoFile', 'Undo the last change to files'),
    'undo move, undo rename',
    { call: 'undoFiles', shortcut: 'fileExplorer.undo', place: 'workspace' }
  ),
  row(
    'look',
    'look.redoFile',
    translate('commandK.look.redoFile', 'Redo the change to files'),
    'redo move, redo rename',
    { call: 'redoFiles', shortcut: 'fileExplorer.redo', place: 'workspace' }
  ),
  row(
    'look',
    'look.sleeping',
    translate('commandK.look.sleeping', 'Show or hide sleeping workspaces'),
    'sleeping, asleep',
    { replay: 'app', shortcut: 'sidebar.sleepingWorkspaces.toggle' }
  ),
  row(
    'look',
    'look.children',
    translate('commandK.look.children', 'Show or hide child workspaces'),
    'child, children',
    { replay: 'app', shortcut: 'sidebar.childWorkspaces.toggle' }
  ),
  row(
    'look',
    'look.projects',
    translate('commandK.look.projects', 'Fold or unfold all projects'),
    'collapse, expand',
    { replay: 'key', shortcut: 'sidebar.projects.toggleCollapse' }
  ),
  row(
    'look',
    'look.floatingTerminal',
    translate('commandK.look.floatingTerminal', 'Show or hide the floating terminal'),
    'floating, scratch terminal',
    { call: 'toggleFloatingTerminal', shortcut: 'floatingTerminal.toggle' }
  ),
  row(
    'look',
    'look.floatingLarge',
    translate('commandK.look.floatingLarge', 'Make the floating panel large'),
    'maximize floating',
    { replay: 'app', shortcut: 'floatingWorkspace.maximize' }
  ),
  row(
    'look',
    'look.floatingSmall',
    translate('commandK.look.floatingSmall', 'Put the floating panel away'),
    'minimize floating',
    { replay: 'key', shortcut: 'floatingWorkspace.minimize' }
  ),
  row(
    'look',
    'look.statusBar',
    translate('commandK.look.statusBar', 'Show or hide the status bar'),
    'status bar, bottom bar',
    { call: 'toggleStatusBar' }
  )
]

const computers = (): BloomCommandSpec[] => [
  row(
    'computers',
    'computers.all',
    translate('commandK.computers.all', 'Show sessions from all computers'),
    'all computers, every computer',
    { call: 'showAllComputers' }
  ),
  row(
    'computers',
    'computers.servers',
    translate('commandK.computers.servers', 'Servers'),
    'servers, server, remote, other computer',
    { pane: 'servers' }
  ),
  row('computers', 'computers.ssh', translate('commandK.computers.ssh', 'SSH hosts'), 'ssh, host', {
    pane: 'ssh'
  }),
  row(
    'computers',
    'computers.cloud',
    translate('commandK.computers.cloud', 'Cloud machines'),
    'cloud, machine, vm',
    { pane: 'cloud-machines' }
  ),
  row(
    'computers',
    'computers.addServer',
    translate('commandK.computers.addServer', 'Add a server'),
    'connect server, pair',
    { call: 'addServer' }
  ),
  row(
    'computers',
    'computers.addSsh',
    translate('commandK.computers.addSsh', 'Add an SSH host'),
    'connect ssh',
    { call: 'addSshHost' }
  )
]

const app = (): BloomCommandSpec[] => [
  row(
    'app',
    'app.update',
    translate('commandK.app.update', 'Check for updates'),
    'update, updates, new version, upgrade',
    { call: 'checkForUpdates' }
  ),
  row(
    'app',
    'app.gettingStarted',
    translate('commandK.app.gettingStarted', 'Getting started'),
    'milestones, checklist, first steps',
    { call: 'gettingStarted' }
  ),
  row('app', 'app.tour', translate('commandK.app.tour', 'What Bloom can do'), 'tour, explore', {
    call: 'featureTour'
  }),
  row('app', 'app.reload', translate('commandK.app.reload', 'Reload the window'), 'refresh', {
    call: 'reloadWindow',
    shortcut: 'app.forceReload',
    asks: translate('commandK.app.reloadAsk', 'Reload the window?')
  }),
  row(
    'app',
    'app.moveWindow',
    translate('commandK.app.moveWindow', 'Make the window small'),
    'minimize, hide window',
    { call: 'minimizeWindow' }
  ),
  row('app', 'app.quit', translate('commandK.app.quit', 'Quit Bloom'), 'quit, exit, close app', {
    call: 'quit',
    asks: translate('commandK.app.quitAsk', 'Quit Bloom?')
  })
]

export const getBloomCommandSpecs = createLocalizedCatalog((): BloomCommandSpec[] => [
  ...bloomCommandsHere(),
  ...goTo(),
  ...newThings(),
  ...look(),
  ...computers(),
  ...app()
])
