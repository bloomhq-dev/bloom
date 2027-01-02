import {
  AppWindow,
  ArrowRight,
  Columns2,
  Monitor,
  Palette,
  Plus,
  SquareTerminal,
  type LucideIcon
} from 'lucide-react'
import { useAppStore } from '@/store'
import { selectFrontTab } from '@/store/slices/tabs/active-tab-selection'
import { isEditorTabContentType } from '@/store/slices/editor/tabs/editor-tab-content-type'
import { navigateFromRail } from '@/components/app-rail/app-rail-navigation'
import { dispatchAppCommand } from '@/lib/app-commands/app-command-dispatch'
import { createLocalizedCatalog } from '@/i18n/localized-catalog'
import { translate } from '@/i18n/i18n'
import type { KeybindingActionId } from '#shared/keybindings/types'
import type { CmdJQuickAction } from '../quick-actions'
import type { CmdJQuickActionContext } from '../quick-action-context'
import { bloomCall } from './bloom-command-calls'
import { BLOOM_COMMAND_ICONS } from './bloom-command-icons'
import type { BloomCommandGroup, BloomCommandPlace, BloomCommandSpec } from './bloom-command-spec'
import { getBloomCommandSpecs } from './bloom-command-specs'
import { replayShortcut, shortcutKeyDown } from './replay-shortcut'

const GROUP_ICONS: Record<BloomCommandGroup, LucideIcon> = {
  here: Columns2,
  go: ArrowRight,
  new: Plus,
  look: Palette,
  computers: Monitor,
  app: AppWindow
}

/** The actions the window had before Command K: where each shows, its shortcut and its plain words. */
const EARLIER_ACTIONS: Record<
  string,
  { group: BloomCommandGroup; shortcut?: KeybindingActionId; words?: string[]; icon?: LucideIcon }
> = {
  'open-pull-request': { group: 'go' },
  'git-graph': { group: 'go' },
  'new-terminal-tab': {
    group: 'new',
    shortcut: 'tab.newTerminal',
    words: ['terminal', 'shell'],
    icon: SquareTerminal
  },
  'new-browser-tab': { group: 'new', shortcut: 'tab.newBrowser', words: ['browser'] },
  'new-browser-tab-split-right': { group: 'new', shortcut: 'tab.newBrowserSplitRight' },
  'browser-in-window': { group: 'new', shortcut: 'tab.newBrowserWindow' },
  'new-markdown-file': { group: 'new', shortcut: 'tab.newMarkdown' },
  'create-workspace': { group: 'new', words: ['new workspace'] },
  'add-quick-command': { group: 'new' },
  'delete-workspace': { group: 'here', shortcut: 'workspace.delete' },
  'reload-file-from-disk': { group: 'here' },
  'open-onboarding': { group: 'app' }
}

/** Split right and Split down of Command K do these for a chat too. */
const REPLACED_ACTIONS = new Set(['split-chat-right', 'split-chat-down'])

export function frontPlaces(ctx: CmdJQuickActionContext): ReadonlySet<BloomCommandPlace> {
  const places = new Set<BloomCommandPlace>()
  if (ctx.activeView === 'settings') {
    places.add('settings')
  } else if (ctx.activeView !== 'terminal') {
    places.add('page')
  }
  if (ctx.activeView !== 'terminal' || !ctx.activeWorktreeId) {
    return places
  }
  places.add('workspace')
  const tab = selectFrontTab(useAppStore.getState())
  if (!tab) {
    return places
  }
  places.add('tab')
  if (tab.contentType === 'terminal') {
    places.add(tab.viewMode === 'chat' ? 'chat' : 'terminal')
  } else if (tab.contentType === 'agent-session' || tab.contentType === 'room') {
    places.add('chat')
  } else if (tab.contentType === 'browser') {
    places.add('browser')
  } else if (isEditorTabContentType(tab.contentType)) {
    places.add('editor')
  }
  return places
}

function possible(spec: BloomCommandSpec, ctx: CmdJQuickActionContext): boolean {
  if (spec.place && !frontPlaces(ctx).has(spec.place)) {
    return false
  }
  if (spec.call) {
    return bloomCall(spec.call).can?.(ctx) ?? true
  }
  if (spec.replay === 'key' && spec.shortcut) {
    return shortcutKeyDown(spec.shortcut, useAppStore.getState().keybindings) !== null
  }
  return true
}

async function run(spec: BloomCommandSpec, ctx: CmdJQuickActionContext): Promise<void> {
  if (spec.call) {
    await bloomCall(spec.call).run(ctx)
  } else if (spec.pane) {
    const { pane } = spec
    navigateFromRail(() => {
      const state = useAppStore.getState()
      state.openSettingsTarget({ pane, repoId: null })
      state.openSettingsPage()
    })
  } else if (spec.shortcut && spec.replay === 'app') {
    dispatchAppCommand(spec.shortcut, 'command-palette')
  } else if (spec.shortcut) {
    replayShortcut(spec.shortcut, useAppStore.getState().keybindings)
  }
}

const getBloomQuickActions = createLocalizedCatalog((): CmdJQuickAction[] =>
  getBloomCommandSpecs().map((spec) => ({
    id: `bloom:${spec.id}`,
    kind: 'action',
    title: spec.title,
    description: '',
    icon: BLOOM_COMMAND_ICONS[spec.id] ?? GROUP_ICONS[spec.group],
    verbKeywords: [spec.title, ...spec.words],
    group: spec.group,
    ...(spec.shortcut ? { shortcut: spec.shortcut } : {}),
    ...(spec.pane ? { settingsPane: spec.pane } : {}),
    ...(spec.asks ? { asks: { title: spec.asks, yes: spec.title } } : {}),
    // The chat, terminal or file the person was in gets the keyboard back before the command runs there.
    returnsFocus: spec.group === 'here' || spec.group === 'look' || spec.replay === 'key',
    isAvailable: (ctx) =>
      possible(spec, ctx)
        ? { available: true }
        : { available: false, reason: 'client-action-unsupported' },
    run: async (ctx) => {
      await run(spec, ctx)
      return { status: 'ok' }
    }
  }))
)

/** Every command of the window: Bloom's own list, then the earlier actions and the plugins', each in its group. */
export function placeCmdJActions(earlier: readonly CmdJQuickAction[]): CmdJQuickAction[] {
  return [
    ...getBloomQuickActions(),
    ...earlier
      .filter((action) => !REPLACED_ACTIONS.has(action.id))
      .map((action): CmdJQuickAction => {
        const place = EARLIER_ACTIONS[action.id]
        if (action.id === 'restart-orca') {
          return {
            ...action,
            group: 'app',
            asks: {
              title: translate('commandK.app.restartAsk', 'Restart Bloom?'),
              yes: action.title
            }
          }
        }
        if (!place) {
          return { ...action, group: action.id.startsWith('plugin-new-file:') ? 'new' : 'app' }
        }
        return {
          ...action,
          group: place.group,
          ...(place.shortcut ? { shortcut: place.shortcut } : {}),
          ...(place.icon ? { icon: place.icon } : {}),
          verbKeywords: [...action.verbKeywords, ...(place.words ?? [])]
        }
      })
  ]
}
