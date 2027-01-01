import { Columns2, PanelRight, PanelTop } from 'lucide-react'
import { DropdownMenuItem, DropdownMenuSeparator } from '@/components/ui/dropdown-menu'
import { useTranslate } from '@/i18n/use-translate'
import { showInBrowserCard } from '@/lib/browser/card/browser-card-placement'
import type { BrowserCardControls } from '@/lib/browser/card/browser-card-context'
import { useAppStoreFields } from '@/store/use-app-store-keys'
import {
  canPutBrowserBeside,
  openCardPageInTab,
  putBrowserBeside
} from '../tab-bar/own-browser-window/own-browser-window-placement'

/** In the ... menu of a page in the card: its other places. */
export function BrowserCardMoveItems({
  card,
  deferUntilClose
}: {
  card: BrowserCardControls
  deferUntilClose: (action: () => void) => void
}): React.JSX.Element {
  const t = useTranslate()
  const place = { browserTabId: card.tabId, worktreeId: card.worktreeId }
  const splits = useAppStoreFields(
    [
      'activeView',
      'activeWorktreeId',
      'activeGroupIdByWorktree',
      'unifiedTabsByWorktree',
      'groupsByWorktree'
    ],
    (state) => canPutBrowserBeside(state, place)
  )
  return (
    <>
      <DropdownMenuItem
        disabled={!splits}
        onSelect={() => deferUntilClose(() => putBrowserBeside(place))}
      >
        <Columns2 className="size-3.5" />
        {t('components.browserCard.openInSplit', 'Open in a split')}
      </DropdownMenuItem>
      <DropdownMenuItem onSelect={() => deferUntilClose(() => openCardPageInTab(place))}>
        <PanelTop className="size-3.5" />
        {t('components.browserCard.openInTab', 'Open in a tab')}
      </DropdownMenuItem>
      <DropdownMenuSeparator />
    </>
  )
}

/** In the ... menu of a page in a tab or split. */
export function ShowInCardItem({
  tab,
  deferUntilClose
}: {
  tab: { id: string; worktreeId: string }
  deferUntilClose: (action: () => void) => void
}): React.JSX.Element {
  const t = useTranslate()
  return (
    <>
      <DropdownMenuItem onSelect={() => deferUntilClose(() => showInBrowserCard(tab))}>
        <PanelRight className="size-3.5" />
        {t('components.browserCard.show', 'Show in the sidebar')}
      </DropdownMenuItem>
      <DropdownMenuSeparator />
    </>
  )
}
