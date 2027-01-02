import type { Translate } from '@/i18n/use-translate'
import {
  EMPTY_QUERY_NEEDS_YOU_CAP,
  type PaletteItem,
  type PaletteListEntry
} from '../worktree-jump-palette-model'
import type { VisiblePaletteExtraSection } from './worktree-jump-palette-extra-list-entries'

/** What waits for the person, above everything; `rest` is the same sections without those rows. */
export function takeNeedsYouEntries(
  sections: readonly VisiblePaletteExtraSection[],
  t: Translate
): { needsYou: PaletteListEntry[]; rest: VisiblePaletteExtraSection[] } {
  const waiting = sections
    .flatMap((section) => section.visible)
    .filter((item) => item.type === 'extra' && item.result.needsYou)
    .slice(0, EMPTY_QUERY_NEEDS_YOU_CAP)
  const shownOnce = new Set(waiting)
  const rest = sections.map((section) => ({
    ...section,
    visible: section.visible.filter((item) => !shownOnce.has(item))
  }))
  if (waiting.length === 0) {
    return { needsYou: [], rest }
  }
  return {
    needsYou: [
      {
        id: '__header_needs_you__',
        type: 'section-header',
        label: t('commandK.section.needsYou', 'Needs you')
      },
      ...waiting
    ],
    rest
  }
}

/** Every command in its group, as an overview of what is possible. */
export function commandOverviewEntries(
  groups: readonly { id: string; label: string; items: readonly PaletteItem[] }[]
): PaletteListEntry[] {
  return groups.flatMap((group): PaletteListEntry[] => [
    { id: `__header_commands_${group.id}__`, type: 'section-header', label: group.label },
    ...group.items
  ])
}
