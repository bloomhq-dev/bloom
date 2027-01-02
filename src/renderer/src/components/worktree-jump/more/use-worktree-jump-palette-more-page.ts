import { useCallback, useEffect, useMemo } from 'react'
import { flushSync } from 'react-dom'
import { useTranslate } from '@/i18n/use-translate'
import type { CmdJSettingsResult } from '@/components/cmd-j/palette-results'
import type { WorktreeJumpPaletteLocalState } from '../state/use-worktree-jump-palette-local-state'
import type { WorktreeJumpPaletteListEntries } from '../results/use-worktree-jump-palette-list-entries'
import type { WorktreeJumpPaletteSelectionLifecycle } from '../selection/use-worktree-jump-palette-selection-lifecycle'
import { MORE_PAGE_BACK_ITEM_ID, type PaletteItem } from '../worktree-jump-palette-model'
import { morePageFor, questionPageFor, settingsPageOf } from './palette-more-page'

type Input = Pick<
  WorktreeJumpPaletteLocalState,
  | 'morePage'
  | 'setMorePage'
  | 'setScopeHeldQuery'
  | 'scope'
  | 'liveQueryRef'
  | 'inputRef'
  | 'listRef'
  | 'explicitSelectionRef'
  | 'setSelectedItemId'
> &
  Pick<WorktreeJumpPaletteListEntries, 'listEntries' | 'listEntryRenderKeys'> &
  Pick<WorktreeJumpPaletteSelectionLifecycle, 'handleQueryChange'> & {
    visible: boolean
    settingsResults: readonly CmdJSettingsResult[]
  }

/** The page inside the window: right arrow opens the parts of a row, left arrow or Backspace goes back. */
export function useWorktreeJumpPaletteMorePage({
  visible,
  morePage,
  setMorePage,
  setScopeHeldQuery,
  scope,
  liveQueryRef,
  inputRef,
  listRef,
  listEntries,
  listEntryRenderKeys,
  explicitSelectionRef,
  setSelectedItemId,
  settingsResults,
  handleQueryChange
}: Input) {
  const t = useTranslate()

  const chosenRow = useCallback((): { item: PaletteItem; renderKey: string } | null => {
    const renderKey = listRef.current?.querySelector<HTMLElement>(
      '[cmdk-item][data-selected="true"]'
    )?.dataset.value
    const entry = renderKey ? listEntries[listEntryRenderKeys.indexOf(renderKey)] : undefined
    return entry &&
      renderKey &&
      entry.type !== 'section-header' &&
      entry.type !== 'hint' &&
      entry.type !== 'create-worktree'
      ? { item: entry, renderKey }
      : null
  }, [listEntries, listEntryRenderKeys, listRef])

  const open = useCallback(
    (content: ReturnType<typeof morePageFor>, fromItemId: string): boolean => {
      if (!content || scope === 'bots') {
        return false
      }
      // The other sections keep what they had, so nothing is searched again behind the page.
      setScopeHeldQuery(liveQueryRef.current)
      setMorePage({ ...content, heldQuery: liveQueryRef.current, fromItemId })
      handleQueryChange('')
      inputRef.current?.focus()
      return true
    },
    [handleQueryChange, inputRef, liveQueryRef, scope, setMorePage, setScopeHeldQuery]
  )

  const back = useCallback((): void => {
    if (!morePage) {
      return
    }
    flushSync(() => {
      setMorePage(null)
      handleQueryChange(morePage.heldQuery)
    })
    // Back on the row the page was opened from.
    explicitSelectionRef.current = morePage.fromItemId
      ? { query: morePage.heldQuery, itemId: morePage.fromItemId }
      : null
    setSelectedItemId(morePage.fromItemId)
    inputRef.current?.focus()
  }, [explicitSelectionRef, handleQueryChange, inputRef, morePage, setMorePage, setSelectedItemId])

  /** True when choosing the row opened or closed a page instead of running it. */
  const choosesPage = useCallback(
    (item: PaletteItem): boolean => {
      if (item.id === MORE_PAGE_BACK_ITEM_ID) {
        back()
        return true
      }
      if (morePage?.question) {
        return false
      }
      return open(questionPageFor(item, t), chosenRow()?.renderKey ?? '')
    },
    [back, chosenRow, morePage, open, t]
  )

  useEffect(() => {
    if (!visible) {
      return
    }
    const onKeyDown = (event: KeyboardEvent): void => {
      const input = inputRef.current
      if (
        !input ||
        event.target !== input ||
        event.isComposing ||
        event.keyCode === 229 ||
        event.metaKey ||
        event.ctrlKey ||
        event.altKey ||
        event.shiftKey
      ) {
        return
      }
      const atEnd =
        input.selectionStart === input.value.length && input.selectionEnd === input.value.length
      const atStart = input.selectionStart === 0 && input.selectionEnd === 0
      if (event.key === 'ArrowRight' && atEnd && !morePage) {
        const chosen = chosenRow()
        if (chosen && open(morePageFor(chosen.item, settingsResults), chosen.renderKey)) {
          event.preventDefault()
          event.stopPropagation()
        }
      } else if (
        morePage &&
        ((event.key === 'ArrowLeft' && atStart) ||
          (event.key === 'Backspace' && input.value === '' && !event.repeat))
      ) {
        event.preventDefault()
        event.stopPropagation()
        back()
      }
    }
    document.addEventListener('keydown', onKeyDown, true)
    return () => document.removeEventListener('keydown', onKeyDown, true)
  }, [back, chosenRow, inputRef, morePage, open, settingsResults, visible])

  const pagesWithParts = useMemo(
    () =>
      new Set(
        settingsResults
          .filter((result) => result.targetSectionId !== undefined)
          .map((result) => result.sectionId)
      ),
    [settingsResults]
  )
  /** Whether the right arrow opens something for this row. */
  const hasMore = useCallback(
    (item: PaletteItem): boolean => {
      if (morePage || scope === 'bots') {
        return false
      }
      const sectionId = settingsPageOf(item)
      return sectionId !== undefined && pagesWithParts.has(sectionId)
    },
    [morePage, pagesWithParts, scope]
  )

  return { morePage, choosesPage, leaveMorePage: back, hasMore }
}
