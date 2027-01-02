import type React from 'react'
import { ChevronLeft } from 'lucide-react'
import { handlePaletteButtonKeyDown } from '@/components/cmd-j/palette-button-keydown'
import { useTranslate, type Translate } from '@/i18n/use-translate'
import type { PaletteMorePage } from '../worktree-jump-palette-model'

/** What the field asks for while a page is open. */
export function morePagePlaceholder(page: PaletteMorePage, t: Translate): string {
  return page.question
    ? t('commandK.more.answer', 'Choose an answer')
    : t('commandK.more.search', 'Search in {{page}}', { page: page.title })
}

/** The name of the open page in the field; a click goes back to all commands. */
export function WorktreeJumpPaletteMorePageChip({
  page,
  onBack
}: {
  page: PaletteMorePage
  onBack: () => void
}): React.JSX.Element {
  const t = useTranslate()
  return (
    <button
      type="button"
      // The left arrow and Backspace are the keyboard path; Tab doesn't stop here.
      tabIndex={-1}
      onKeyDown={handlePaletteButtonKeyDown}
      aria-label={t('commandK.more.back', 'Back to all commands')}
      className="mr-2 inline-flex max-w-[45%] shrink-0 items-center gap-1 rounded-md bg-accent px-1.5 py-0.5 text-[12px] font-medium text-foreground hover:bg-accent/80"
      onMouseDown={(event) => event.preventDefault()}
      onClick={onBack}
    >
      <ChevronLeft className="size-3 shrink-0 text-muted-foreground" aria-hidden="true" />
      <span className="truncate">{page.title}</span>
    </button>
  )
}
