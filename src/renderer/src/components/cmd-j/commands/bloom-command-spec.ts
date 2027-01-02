import type { KeybindingActionId } from '#shared/keybindings/types'
import type { TopLevelView } from '#shared/ui-chrome/ui-chrome-types'
import type { SettingsNavTarget } from '@/components/settings/navigation/settings-navigation-types'
import type { BloomCallId } from './bloom-command-calls'

/** The groups of the empty window, in the order they show. */
export const BLOOM_COMMAND_GROUPS = ['here', 'go', 'new', 'look', 'computers', 'app'] as const
export type BloomCommandGroup = (typeof BLOOM_COMMAND_GROUPS)[number]

/** What is in front of the window; a command with a place shows only there. */
export type BloomCommandPlace =
  | 'chat'
  | 'terminal'
  | 'editor'
  | 'browser'
  | 'tab'
  | 'workspace'
  | 'settings'
  | 'page'

export type BloomCommandSpec = {
  id: string
  group: BloomCommandGroup
  title: string
  /** Plain words people type for it, besides its title. */
  words: readonly string[]
  /** The registered shortcut this row stands for; its keys show on the row. */
  shortcut?: KeybindingActionId
  place?: BloomCommandPlace
  /** The page of the app it opens. */
  view?: TopLevelView
  /** Exactly one of these three says how it runs: a settings page, a function, or its own shortcut. */
  pane?: SettingsNavTarget
  call?: BloomCallId
  replay?: 'key' | 'app'
  /** The question the window asks first, for a command that ends or restarts something without asking itself. */
  asks?: string
}

type More = Omit<BloomCommandSpec, 'id' | 'group' | 'title' | 'words'>

export function row(
  group: BloomCommandGroup,
  id: string,
  title: string,
  words: string,
  more: More
): BloomCommandSpec {
  return { id, group, title, words: words ? words.split(', ') : [], ...more }
}
