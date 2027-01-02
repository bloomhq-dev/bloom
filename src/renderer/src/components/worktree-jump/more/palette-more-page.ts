import { ArrowLeft } from 'lucide-react'
import type { Translate } from '@/i18n/use-translate'
import type { CmdJSettingsResult } from '@/components/cmd-j/palette-results'
import {
  cmdJPaletteTokenScore,
  uniqueCmdJPaletteQueryTokens
} from '@/components/cmd-j/palette-query-tokens'
import {
  MORE_PAGE_BACK_ITEM_ID,
  type PaletteItem,
  type PaletteMorePage,
  type QuickActionPaletteItem,
  type SettingsPaletteItem
} from '../worktree-jump-palette-model'

type PageContent = Pick<PaletteMorePage, 'title' | 'items' | 'question'>

function backRow(title: string): QuickActionPaletteItem {
  return {
    id: MORE_PAGE_BACK_ITEM_ID,
    type: 'quick-action',
    result: {
      id: 'more-page-back',
      kind: 'action',
      title,
      description: '',
      icon: ArrowLeft,
      verbKeywords: [],
      enterWord: title,
      order: 1,
      qualityClass: 'fuzzy-evidence',
      isAvailable: () => ({ available: true }),
      run: async () => ({ status: 'ok' })
    }
  }
}

/** The parts of a settings page that have a row of their own. */
function partsOfPage(
  sectionId: string,
  settingsResults: readonly CmdJSettingsResult[]
): SettingsPaletteItem[] {
  return settingsResults
    .filter((result) => result.sectionId === sectionId && result.targetSectionId !== undefined)
    .map((result) => ({
      id: result.id,
      type: 'settings',
      result: { ...result, qualityClass: 'fuzzy-evidence' }
    }))
}

/** The question a command asks before it ends or restarts something. */
export function questionPageFor(item: PaletteItem, t: Translate): PageContent | null {
  if (item.type !== 'quick-action' || !item.result.asks) {
    return null
  }
  const { asks, ...action } = item.result
  return {
    title: asks.title,
    question: true,
    items: [
      { ...item, result: { ...action, title: asks.yes, enterWord: t('commandK.more.yes', 'Yes') } },
      backRow(t('commandK.more.no', 'No, go back'))
    ]
  }
}

/** The settings page behind a row, when the row is a whole page. */
export function settingsPageOf(item: PaletteItem): string | undefined {
  if (item.type === 'settings') {
    return item.result.targetSectionId === undefined ? item.result.sectionId : undefined
  }
  return item.type === 'quick-action' ? item.result.settingsPane : undefined
}

/** What the right arrow opens for a row: the parts of a settings page, or nothing. */
export function morePageFor(
  item: PaletteItem,
  settingsResults: readonly CmdJSettingsResult[]
): PageContent | null {
  const sectionId = settingsPageOf(item)
  if (!sectionId || (item.type !== 'settings' && item.type !== 'quick-action')) {
    return null
  }
  const items = partsOfPage(sectionId, settingsResults)
  return items.length > 0 ? { title: item.result.title, question: false, items } : null
}

/** The rows of an open page that fit what is typed; a question keeps both its answers. */
export function visibleMorePageItems(
  page: PaletteMorePage,
  query: string
): PaletteMorePage['items'] {
  const tokens = uniqueCmdJPaletteQueryTokens(query)
  if (page.question || tokens.length === 0) {
    return page.items
  }
  return page.items.filter(
    ({ result }) =>
      cmdJPaletteTokenScore(tokens, [
        result.title,
        result.description,
        ...(result.kind === 'settings' ? result.configKeywords : result.verbKeywords)
      ]) > 0
  )
}
