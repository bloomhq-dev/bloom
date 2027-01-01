import { Button } from '@/components/ui/button'
import { useTranslate } from '@/i18n/use-translate'
import {
  focusOwnBrowserWindow,
  type OwnBrowserWindow
} from '@/lib/browser/live-view/own-browser-window'
import { returnBrowserToTab } from '../tab-bar/own-browser-window/own-browser-window-placement'

/** What the page's tab shows while the page is in the window. */
export function OwnBrowserWindowPlaceholder({
  place
}: {
  place: OwnBrowserWindow
}): React.JSX.Element {
  const t = useTranslate()
  return (
    // Low, where the message box would be: the window itself stands over the middle at first.
    <div className="flex size-full flex-col items-center justify-end gap-3 px-4 pb-16 text-center text-[13px] text-muted-foreground">
      <p>{t('components.ownBrowserWindow.shownInWindow', 'This page is in its own window.')}</p>
      <div className="flex flex-wrap justify-center gap-2">
        <Button size="sm" variant="outline" onClick={() => returnBrowserToTab(place)}>
          {t('components.ownBrowserWindow.backToTab', 'Back to its tab')}
        </Button>
        <Button size="sm" variant="ghost" onClick={focusOwnBrowserWindow}>
          {t('components.ownBrowserWindow.goToWindow', 'Go to the window')}
        </Button>
      </div>
    </div>
  )
}
