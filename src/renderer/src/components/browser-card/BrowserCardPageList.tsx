import { Layers } from 'lucide-react'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger
} from '@/components/ui/dropdown-menu'
import { useTranslate } from '@/i18n/use-translate'
import { changeBrowserCard, useBrowserCard } from '@/lib/browser/card/browser-card'
import { shownByPerson } from '@/lib/browser/card/browser-card-rules'
import { isBlankBrowserUrl } from '@/lib/browser/palette/browser-palette-search'
import { useShallow } from '@/store/shallow'
import { useAppStoreFields } from '@/store/use-app-store-keys'

/** By the address of the page that shows: the other pages of the card. */
export function BrowserCardPageList({
  worktreeId,
  tabId
}: {
  worktreeId: string
  tabId: string
}): React.JSX.Element | null {
  const t = useTranslate()
  const card = useBrowserCard(worktreeId)
  const blank = t('components.browserCard.newPage', 'New page')
  const titles = useAppStoreFields(
    ['browserTabsByWorktree'],
    useShallow((state) =>
      (card?.pages ?? []).map((page) => {
        const tab = state.browserTabsByWorktree[worktreeId]?.find(({ id }) => id === page.tabId)
        return tab ? (isBlankBrowserUrl(tab.url) ? blank : tab.title || tab.url) : null
      })
    )
  )
  const pages = (card?.pages ?? []).flatMap((page, index) => {
    const title = titles[index]
    return title ? [{ tabId: page.tabId, title }] : []
  })
  if (pages.length < 2) {
    return null
  }
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          size="xs"
          variant="muted-field-icon"
          className="shrink-0 px-1.5 tabular-nums"
          aria-label={t('components.browserCard.pages', '{{count}} pages in the sidebar', {
            count: pages.length
          })}
        >
          <Layers className="size-3.5" />
          {pages.length}
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-64">
        <DropdownMenuRadioGroup
          value={tabId}
          onValueChange={(next) =>
            changeBrowserCard(worktreeId, (now) => now && shownByPerson(now, next))
          }
        >
          {pages.map((page) => (
            <DropdownMenuRadioItem key={page.tabId} value={page.tabId}>
              <span className="truncate">{page.title}</span>
            </DropdownMenuRadioItem>
          ))}
        </DropdownMenuRadioGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
