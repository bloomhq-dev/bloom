import type React from 'react'
import { ChevronRight } from 'lucide-react'
import { CommandItem } from '@/components/ui/command'
import { ShortcutKeyCombo } from '@/components/ui/ShortcutKeyCombo'
import { useShortcutKeyComboDetails } from '@/lib/keyboard/useShortcutLabel'
import { useTranslate } from '@/i18n/use-translate'
import type { KeybindingActionId } from '#shared/keybindings/types'
import type { QuickActionPaletteItem, SettingsPaletteItem } from '../worktree-jump-palette-model'
import type { WorktreeJumpPaletteController } from '../use-worktree-jump-palette-controller'
import { BROWSER_NAVIGATION_ACTION_ID } from '../../cmd-j/browser-navigation-action'

function CommandShortcut({ actionId }: { actionId: KeybindingActionId }): React.JSX.Element | null {
  const [combo] = useShortcutKeyComboDetails(actionId)
  return combo ? (
    <ShortcutKeyCombo keys={combo.keys} doubleTap={combo.doubleTap} size="chip" />
  ) : null
}

/** What Enter does, on the chosen row only, beside the row's own shortcut. */
function PaletteEnterWord({ word }: { word: string }): React.JSX.Element {
  return (
    <span
      data-slot="palette-enter-word"
      className="hidden shrink-0 items-center gap-1 text-[12px] text-muted-foreground group-data-[selected=true]:inline-flex"
    >
      {word}
      <span aria-hidden="true">↵</span>
    </span>
  )
}

/** One calm line: what it is, its shortcut in the signs of this computer, and what Enter does. */
export function WorktreeJumpPaletteCommandRow({
  entry,
  renderKey,
  controller
}: {
  entry: SettingsPaletteItem | QuickActionPaletteItem
  renderKey: string
  controller: WorktreeJumpPaletteController
}): React.JSX.Element {
  const t = useTranslate()
  const result = entry.result
  const Icon = result.icon
  const goes = entry.type === 'settings' || entry.result.group === 'go'
  const enterWord =
    (entry.type === 'quick-action' && entry.result.enterWord) ||
    (entry.type === 'quick-action' && result.id === BROWSER_NAVIGATION_ACTION_ID
      ? t('commandK.enter.open', 'Open')
      : goes
        ? t('commandK.enter.go', 'Go to')
        : t('commandK.enter.run', 'Run'))
  const shortcut = entry.type === 'quick-action' ? entry.result.shortcut : undefined
  // A command says it all in its name; a found setting also says on which page it is.
  const where = controller.deferredQuery.trim() ? result.description : ''

  return (
    <CommandItem
      value={renderKey}
      disabled={entry.type === 'quick-action' && entry.result.disabled}
      onSelect={() => controller.handleSelectItem(entry)}
      shape="palette-command"
    >
      <div className="flex h-5 w-4 shrink-0 items-center justify-center text-muted-foreground">
        <Icon className="size-3.5" aria-hidden="true" />
      </div>
      <div className="flex min-w-0 flex-1 items-baseline gap-2">
        <span className="max-w-[75%] shrink-0 truncate text-[13px] text-foreground">
          {result.title}
        </span>
        {where ? (
          <span className="min-w-0 truncate text-[12px] text-muted-foreground">{where}</span>
        ) : null}
      </div>
      <PaletteEnterWord word={enterWord} />
      {shortcut ? <CommandShortcut actionId={shortcut} /> : null}
      {controller.hasMore(entry) ? (
        <ChevronRight
          className="size-3.5 shrink-0 text-muted-foreground"
          aria-label={t('commandK.more.label', 'Right arrow for more')}
        />
      ) : null}
    </CommandItem>
  )
}
