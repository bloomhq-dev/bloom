import { translate } from '@/i18n/i18n'
import { row, type BloomCommandSpec } from './bloom-command-spec'

const chatAndTerminalCommands = (): BloomCommandSpec[] => [
  row('here', 'here.findInChat', translate('commandK.here.findInChat', 'Find in chat'), 'find', {
    replay: 'key',
    shortcut: 'chat.find',
    place: 'chat'
  }),
  row(
    'here',
    'here.findMine',
    translate('commandK.here.findMine', 'Find in my messages'),
    'mine, only my messages, my prompts',
    { replay: 'key', shortcut: 'chat.findMine', place: 'chat' }
  ),
  row(
    'here',
    'here.chooseModel',
    translate('commandK.here.chooseModel', 'Choose the model'),
    'model, models, switch model, agent, context',
    { call: 'chooseModel', place: 'chat' }
  ),
  row('here', 'here.reply', translate('commandK.here.reply', 'Reply to a message'), 'quote', {
    replay: 'key',
    shortcut: 'chat.reply',
    place: 'chat'
  }),
  row(
    'here',
    'here.moreEffort',
    translate('commandK.here.moreEffort', 'More reasoning effort'),
    'effort, thinking, think harder',
    { replay: 'key', shortcut: 'chat.increaseEffort', place: 'chat' }
  ),
  row(
    'here',
    'here.lessEffort',
    translate('commandK.here.lessEffort', 'Less reasoning effort'),
    'effort, thinking, think less',
    { replay: 'key', shortcut: 'chat.decreaseEffort', place: 'chat' }
  ),
  row(
    'here',
    'here.chatOrTerminal',
    translate('commandK.here.chatOrTerminal', 'Switch between chat and terminal'),
    'chat view, terminal view, raw terminal',
    { replay: 'key', shortcut: 'terminal.toggleNativeChat', place: 'tab' }
  ),
  row('here', 'here.dictate', translate('commandK.here.dictate', 'Dictate'), 'voice, speak, mic', {
    call: 'dictate',
    shortcut: 'voice.dictation'
  }),
  row('here', 'here.splitRight', translate('commandK.here.splitRight', 'Split right'), 'split', {
    call: 'splitRight',
    shortcut: 'terminal.splitRight',
    place: 'workspace'
  }),
  row('here', 'here.splitDown', translate('commandK.here.splitDown', 'Split down'), 'split', {
    call: 'splitDown',
    shortcut: 'terminal.splitDown',
    place: 'workspace'
  }),
  row(
    'here',
    'here.clearTerminal',
    translate('commandK.here.clearTerminal', 'Clear terminal'),
    'clear, clean, empty terminal',
    { call: 'terminalClear', shortcut: 'terminal.clear', place: 'terminal' }
  ),
  row(
    'here',
    'here.searchTerminal',
    translate('commandK.here.searchTerminal', 'Find in terminal'),
    'find, search terminal',
    { call: 'terminalSearch', shortcut: 'terminal.search', place: 'terminal' }
  ),
  row('here', 'here.closePane', translate('commandK.here.closePane', 'Close pane'), 'close', {
    call: 'terminalClosePane',
    shortcut: 'terminal.closePane',
    place: 'terminal'
  }),
  row(
    'here',
    'here.nextPaneAll',
    translate('keybindings.title.tabFocusNextPane', 'Focus next pane (all types)'),
    'pane, split, focus',
    { call: 'nextPane', shortcut: 'tab.focusNextPane', place: 'workspace' }
  ),
  row(
    'here',
    'here.previousPaneAll',
    translate('keybindings.title.tabFocusPreviousPane', 'Focus previous pane (all types)'),
    'pane, split, focus',
    { call: 'previousPane', shortcut: 'tab.focusPreviousPane', place: 'workspace' }
  ),
  row(
    'here',
    'here.chatEarlier',
    translate('keybindings.title.chatMoveEarlier', 'Move chat before previous pane'),
    'chat, split, move',
    { replay: 'key', shortcut: 'chat.moveEarlier', place: 'chat' }
  ),
  row(
    'here',
    'here.chatLater',
    translate('keybindings.title.chatMoveLater', 'Move chat after next pane'),
    'chat, split, move',
    { replay: 'key', shortcut: 'chat.moveLater', place: 'chat' }
  ),
  row('here', 'here.nextPane', translate('commandK.here.nextPane', 'Focus next pane'), 'pane', {
    call: 'terminalNextPane',
    shortcut: 'terminal.focusNextPane',
    place: 'terminal'
  }),
  row(
    'here',
    'here.previousPane',
    translate('commandK.here.previousPane', 'Focus previous pane'),
    'pane',
    { call: 'terminalPreviousPane', shortcut: 'terminal.focusPreviousPane', place: 'terminal' }
  ),
  row(
    'here',
    'here.equalPanes',
    translate('commandK.here.equalPanes', 'Make panes the same size'),
    'equalize, even',
    { call: 'terminalEqualPanes', shortcut: 'terminal.equalizePaneSizes', place: 'terminal' }
  ),
  row(
    'here',
    'here.expandPane',
    translate('commandK.here.expandPane', 'Make pane large or small again'),
    'expand, collapse, maximize pane',
    { call: 'terminalExpandPane', shortcut: 'terminal.expandPane', place: 'terminal' }
  ),
  row('here', 'here.paneTitle', translate('commandK.here.paneTitle', 'Name this pane'), 'title', {
    call: 'terminalSetTitle',
    shortcut: 'terminal.setTitle',
    place: 'terminal'
  }),
  row(
    'here',
    'here.noPaneTitle',
    translate('commandK.here.noPaneTitle', 'Remove the name of this pane'),
    'clear title',
    { call: 'terminalClearTitle', shortcut: 'terminal.clearPaneTitle', place: 'terminal' }
  ),
  row(
    'here',
    'here.sessionId',
    translate('commandK.here.sessionId', 'Copy session ID'),
    'session id, copy id',
    { call: 'terminalCopySessionId', shortcut: 'terminal.copySessionId', place: 'terminal' }
  )
]

const tabCommands = (): BloomCommandSpec[] => [
  row('here', 'here.closeTab', translate('commandK.here.closeTab', 'Close tab'), 'close', {
    call: 'closeTab',
    shortcut: 'tab.close',
    place: 'tab'
  }),
  row(
    'here',
    'here.closeFiles',
    translate('commandK.here.closeFiles', 'Close all file tabs'),
    'close all, close editors',
    { replay: 'key', shortcut: 'tab.closeAll', place: 'tab' }
  ),
  row('here', 'here.renameTab', translate('commandK.here.renameTab', 'Rename tab'), 'rename', {
    replay: 'app',
    shortcut: 'tab.rename',
    place: 'tab'
  }),
  row(
    'here',
    'here.renameWorkspace',
    translate('commandK.here.renameWorkspace', 'Rename workspace'),
    'rename',
    { replay: 'app', shortcut: 'workspace.rename', place: 'workspace' }
  ),
  row('here', 'here.tabLeft', translate('commandK.here.tabLeft', 'Move tab left'), 'move tab', {
    call: 'moveTabLeft',
    shortcut: 'tab.moveLeft',
    place: 'tab'
  }),
  row('here', 'here.tabRight', translate('commandK.here.tabRight', 'Move tab right'), 'move tab', {
    call: 'moveTabRight',
    shortcut: 'tab.moveRight',
    place: 'tab'
  }),
  row(
    'here',
    'here.tabToWindow',
    translate('commandK.here.tabToWindow', 'Move tab to a new window'),
    'new window, pop out',
    { call: 'moveTabToWindow', place: 'tab' }
  ),
  row('here', 'here.nextTab', translate('commandK.here.nextTab', 'Next tab'), 'switch tab', {
    call: 'nextTab',
    shortcut: 'tab.nextAllTypes',
    place: 'tab'
  }),
  row(
    'here',
    'here.previousTab',
    translate('commandK.here.previousTab', 'Previous tab'),
    'switch tab',
    { call: 'previousTab', shortcut: 'tab.previousAllTypes', place: 'tab' }
  ),
  row(
    'here',
    'here.nextSameTab',
    translate('commandK.here.nextSameTab', 'Next tab of this kind'),
    'switch tab',
    { call: 'nextSameTab', shortcut: 'tab.nextSameType', place: 'tab' }
  ),
  row(
    'here',
    'here.previousSameTab',
    translate('commandK.here.previousSameTab', 'Previous tab of this kind'),
    'switch tab',
    { call: 'previousSameTab', shortcut: 'tab.previousSameType', place: 'tab' }
  ),
  row(
    'here',
    'here.nextTerminal',
    translate('commandK.here.nextTerminal', 'Next terminal tab'),
    'switch terminal',
    { call: 'nextTerminalTab', shortcut: 'tab.nextTerminal', place: 'workspace' }
  ),
  row(
    'here',
    'here.previousTerminal',
    translate('commandK.here.previousTerminal', 'Previous terminal tab'),
    'switch terminal',
    { call: 'previousTerminalTab', shortcut: 'tab.previousTerminal', place: 'workspace' }
  ),
  row(
    'here',
    'here.lastTab',
    translate('commandK.here.lastTab', 'The tab you were in before'),
    'recent tab, last tab',
    { call: 'recentTab', shortcut: 'tab.previousRecent', place: 'workspace' }
  ),
  row(
    'here',
    'here.quickCommands',
    translate('commandK.here.quickCommands', 'Quick commands'),
    'run command, scripts',
    { call: 'quickCommands', shortcut: 'tab.openQuickCommandsMenu', place: 'workspace' }
  ),
  row(
    'here',
    'here.reviewNotes',
    translate('commandK.here.reviewNotes', 'Send review notes to the agent'),
    'review, notes',
    { call: 'sendReviewNotes', shortcut: 'sourceControl.sendReviewNotes', place: 'workspace' }
  )
]

const fileAndBrowserCommands = (): BloomCommandSpec[] => [
  row('here', 'here.save', translate('commandK.here.save', 'Save file'), 'save', {
    call: 'editorSave',
    shortcut: 'editor.save',
    place: 'editor'
  }),
  row('here', 'here.findInFile', translate('commandK.here.findInFile', 'Find in file'), 'find', {
    replay: 'key',
    shortcut: 'editor.find',
    place: 'editor'
  }),
  row('here', 'here.replace', translate('commandK.here.replace', 'Replace in file'), 'replace', {
    replay: 'key',
    shortcut: 'editor.replace',
    place: 'editor'
  }),
  row(
    'here',
    'here.preview',
    translate('commandK.here.preview', 'Show Markdown preview'),
    'preview, rendered',
    { replay: 'key', shortcut: 'editor.markdownPreview', place: 'editor' }
  ),
  row('here', 'here.wordWrap', translate('commandK.here.wordWrap', 'Word wrap on or off'), 'wrap', {
    replay: 'key',
    shortcut: 'editor.toggleWordWrap',
    place: 'editor'
  }),
  row(
    'here',
    'here.changes',
    translate('commandK.here.changes', 'Show or hide the changes in this file'),
    'diff, changes view',
    { replay: 'key', shortcut: 'editor.toggleChangesView', place: 'editor' }
  ),
  row(
    'here',
    'here.copyContext',
    translate('commandK.here.copyContext', 'Copy the selection with its place'),
    'copy context, copy lines',
    { replay: 'key', shortcut: 'editor.copyContext', place: 'editor' }
  ),
  row(
    'here',
    'here.addReviewNote',
    translate('commandK.here.addReviewNote', 'Add a review note'),
    'note, comment, annotation',
    { replay: 'key', shortcut: 'editor.addReviewNote', place: 'editor' }
  ),
  row(
    'here',
    'here.previousChange',
    translate('commandK.here.previousChange', 'Previous change'),
    'diff up',
    { replay: 'key', shortcut: 'editor.previousChange', place: 'editor' }
  ),
  row(
    'here',
    'here.nextChange',
    translate('commandK.here.nextChange', 'Next change'),
    'diff down',
    {
      replay: 'key',
      shortcut: 'editor.nextChange',
      place: 'editor'
    }
  ),
  row(
    'here',
    'here.editorBack',
    translate('commandK.here.editorBack', 'Back in the file'),
    'cursor back',
    { replay: 'key', shortcut: 'editor.navigateBack', place: 'editor' }
  ),
  row(
    'here',
    'here.editorForward',
    translate('commandK.here.editorForward', 'Forward in the file'),
    'cursor forward',
    { replay: 'key', shortcut: 'editor.navigateForward', place: 'editor' }
  ),
  row('here', 'here.pageBack', translate('commandK.here.pageBack', 'Page back'), 'back', {
    call: 'browserBack',
    shortcut: 'browser.back',
    place: 'browser'
  }),
  row('here', 'here.pageForward', translate('commandK.here.pageForward', 'Page forward'), '', {
    call: 'browserForward',
    shortcut: 'browser.forward',
    place: 'browser'
  }),
  row('here', 'here.reloadPage', translate('commandK.here.reloadPage', 'Reload page'), 'refresh', {
    replay: 'key',
    shortcut: 'browser.reload',
    place: 'browser'
  }),
  row(
    'here',
    'here.hardReloadPage',
    translate('commandK.here.hardReloadPage', 'Reload page without its cache'),
    'hard reload',
    { replay: 'key', shortcut: 'browser.hardReload', place: 'browser' }
  ),
  row('here', 'here.findOnPage', translate('commandK.here.findOnPage', 'Find on page'), 'find', {
    replay: 'key',
    shortcut: 'browser.find',
    place: 'browser'
  }),
  row('here', 'here.address', translate('commandK.here.address', 'Type an address'), 'url', {
    call: 'browserAddress',
    shortcut: 'browser.focusAddressBar',
    place: 'browser'
  }),
  row('here', 'here.pageHistory', translate('commandK.here.pageHistory', 'Page history'), '', {
    replay: 'key',
    shortcut: 'browser.showHistory',
    place: 'browser'
  }),
  row(
    'here',
    'here.grab',
    translate('commandK.here.grab', 'Pick a part of the page'),
    'grab, element',
    { replay: 'key', shortcut: 'browser.grabElement', place: 'browser' }
  ),
  row(
    'here',
    'here.annotate',
    translate('commandK.here.annotate', 'Mark a part of the page'),
    'annotate, element',
    { replay: 'key', shortcut: 'browser.annotateElement', place: 'browser' }
  )
]

/** What can be done with the chat, terminal, file or page in front. */
export const bloomCommandsHere = (): BloomCommandSpec[] => [
  ...chatAndTerminalCommands(),
  ...tabCommands(),
  ...fileAndBrowserCommands()
]
