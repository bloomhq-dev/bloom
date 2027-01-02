import { describe, expect, it, vi } from 'vitest'
import { translate } from '@/i18n/i18n'
import { buildSettingsNavigationMetadata } from '@/components/settings/navigation/build-settings-navigation-metadata'
import { KEYBINDING_DEFINITIONS } from '#shared/keybindings/definitions'
import type { KeybindingActionId } from '#shared/keybindings/types'
import type { TopLevelView } from '#shared/ui-chrome/ui-chrome-types'
import { getCmdJQuickActions } from '../quick-actions'
import { placeCmdJActions } from './bloom-quick-actions'
import { getBloomCommandSpecs } from './bloom-command-specs'

// Settings reads what this computer can do from the window.
vi.stubGlobal('window', {})

/** Shortcuts that have no row in Command K, each with the reason. A new shortcut must get a row or a line here. */
const NOT_IN_WINDOW: Partial<Record<KeybindingActionId, string>> = {
  'worktree.palette': 'It opens this window.',
  'workspace.selectByIndex': 'The number keys on the rows of the window and of the sidebar.',
  'tab.selectByIndex': 'The number keys on the tabs.',
  'tab.openMarkdown': 'Works only inside the floating terminal.',
  'fileExplorer.copyPath': 'Acts on the row chosen in the file list, which the window cannot see.',
  'fileExplorer.copyRelativePath':
    'Acts on the row chosen in the file list, which the window cannot see.',
  'fileExplorer.delete': 'Deletes the row chosen in the file list; never from here.',
  'terminal.copySelection': 'The plain copy key of the system.',
  'terminal.selectAll': 'The plain select-all key of the system.',
  'terminal.paste': 'The plain paste key of the system.',
  'terminal.switchInputSource':
    'Changes the keyboard language of the system, not something in Bloom.',
  'botItem.back': 'Works only inside an open item of a bot, where the key stands on its button.',
  'botItem.previous':
    'Works only inside an open item of a bot, where the key stands on its button.',
  'botItem.next': 'Works only inside an open item of a bot, where the key stands on its button.'
}

/** One row, New agent tab, opens the list of agents; a row for each would be 45 rows, most for agents that are not installed. */
const ONE_ROW_FOR_ALL = 'tab.newAgent.'

/** Every page of the app and the command that opens it. A new page does not compile until it stands here. */
const PAGE_COMMANDS: Record<TopLevelView, string> = {
  terminal: 'go.chats',
  settings: 'go.settings',
  tasks: 'go.tasks',
  activity: 'go.activity',
  automations: 'go.automations',
  space: 'go.space',
  skills: 'go.skills',
  plugins: 'go.plugins',
  team: 'go.team',
  services: 'go.services',
  artifacts: 'go.artifacts',
  mobile: 'go.mobile'
}

const specs = getBloomCommandSpecs()
const commands = placeCmdJActions(getCmdJQuickActions())

describe('everything Bloom can do is in Command K', () => {
  it('has a row for every registered shortcut, or a written reason why not', () => {
    const shown = new Set<string | undefined>(commands.map((command) => command.shortcut))
    const missing = KEYBINDING_DEFINITIONS.map((definition) => definition.id).filter(
      (id) => !shown.has(id) && !NOT_IN_WINDOW[id] && !id.startsWith(ONE_ROW_FOR_ALL)
    )
    expect(shown.has('tab.newAgent')).toBe(true)
    expect(missing).toEqual([])
    // A reason for something that has a row is a reason that went stale.
    expect(Object.keys(NOT_IN_WINDOW).filter((id) => shown.has(id))).toEqual([])
  })

  it('has a command for every page of the app', () => {
    for (const [view, id] of Object.entries(PAGE_COMMANDS)) {
      expect(specs.find((spec) => spec.id === id)?.view, `${view} by ${id}`).toBe(view)
    }
  })

  it('opens only settings pages that exist', () => {
    const pages = new Set(
      buildSettingsNavigationMetadata(
        { repos: [], isMac: true, isWindows: false, isWebClient: false, mcpServersAvailable: true },
        translate
      ).map((section) => section.id)
    )
    const gone = specs.filter((spec) => spec.pane && !pages.has(spec.pane)).map((spec) => spec.id)
    expect(gone).toEqual([])
  })

  it('says for every command exactly one way to run it', () => {
    const unclear = specs
      .filter((spec) => [spec.pane, spec.call, spec.replay].filter(Boolean).length !== 1)
      .map((spec) => spec.id)
    expect(unclear).toEqual([])
  })
})
