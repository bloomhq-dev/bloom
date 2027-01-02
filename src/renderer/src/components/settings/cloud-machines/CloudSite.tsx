// A provider's own site beside its card, signed in as in Bloom's other browser pages. No tab registers this page,
// so it is in no list for agents, paired devices or extensions: a new key stands on it in plain sight.
import { useEffect, useRef, useState } from 'react'
import { Globe, RotateCw, X } from 'lucide-react'
import { useWebviewDragPassthroughActive } from '@/components/browser-pane/host-guest/drag/use-webview-drag-passthrough-active'
import { Button } from '@/components/ui/button'
import { useTranslate } from '@/i18n/use-translate'
import { ORCA_BROWSER_PAGE_GUEST_WEB_PREFERENCES_ATTRIBUTE } from '#shared/browser/guest-lifecycle/browser-guest-web-preferences'

/** React's types want a yes or no that it would drop. */
const MAY_ASK_FOR_WINDOWS: object = { allowpopups: 'true' }
/** Another page was asked for meanwhile. */
const REPLACED = -3

/** Where new tabs keep their sign-ins. The first question also loads the browser: before that it knows no chosen
 *  profile and refuses every page. */
async function usualPartition(): Promise<string | null> {
  const { sessionResolvePartition, sessionGetDefaultProfile } = window.api.browser
  const first = await sessionResolvePartition({ profileId: null })
  const chosen = await sessionGetDefaultProfile?.()
  return chosen ? sessionResolvePartition({ profileId: chosen }) : first
}

export function CloudSite({
  url,
  onClose
}: {
  url: string
  onClose: () => void
}): React.JSX.Element {
  const t = useTranslate()
  const [partition, setPartition] = useState<string | null>(null)
  const [host, setHost] = useState(() => new URL(url).hostname)
  const [isBroken, setIsBroken] = useState(false)
  const page = useRef<Electron.WebviewTag | null>(null)
  const passthrough = useWebviewDragPassthroughActive()
  useEffect(() => {
    let isHere = true
    usualPartition().then(
      (found) => isHere && (found ? setPartition(found) : setIsBroken(true)),
      () => isHere && setIsBroken(true)
    )
    return () => {
      isHere = false
    }
  }, [])
  useEffect(() => {
    const webview = page.current
    if (!webview) {
      return
    }
    const moved = (event: Electron.DidNavigateEvent): void => {
      setIsBroken(false)
      setHost(URL.parse(event.url)?.hostname ?? '')
    }
    const failed = (event: Electron.DidFailLoadEvent): void => {
      if (event.isMainFrame && event.errorCode !== REPLACED) {
        setIsBroken(true)
      }
    }
    webview.addEventListener('did-navigate', moved)
    webview.addEventListener('did-fail-load', failed)
    return () => {
      webview.removeEventListener('did-navigate', moved)
      webview.removeEventListener('did-fail-load', failed)
    }
  }, [partition])
  const again = (): void => {
    setIsBroken(false)
    void page.current?.loadURL(url).catch(() => undefined)
  }
  return (
    <section
      aria-label={t('cloudMachines.site.title', 'Browser')}
      data-settings-wide=""
      className="flex h-[34rem] min-w-0 flex-col overflow-hidden rounded-xl border border-border bg-card shadow-xs"
    >
      <header className="flex items-center gap-2 border-b border-border py-1.5 pr-1.5 pl-3">
        <Globe className="size-4 shrink-0" aria-hidden />
        <span className="text-sm font-semibold">{t('cloudMachines.site.title', 'Browser')}</span>
        <span className="min-w-0 flex-1 truncate text-xs text-muted-foreground">{host}</span>
        <Button
          type="button"
          variant="ghost-muted"
          size="icon-sm"
          aria-label={t('cloudMachines.site.reload', 'Load again')}
          onClick={again}
        >
          <RotateCw className="size-3.5" />
        </Button>
        <Button
          type="button"
          variant="ghost-muted"
          size="icon-sm"
          aria-label={t('cloudMachines.site.close', 'Close the browser')}
          onClick={onClose}
        >
          <X className="size-3.5" />
        </Button>
      </header>
      {isBroken ? (
        <p role="alert" className="p-4 text-sm text-muted-foreground">
          {t('cloudMachines.site.failed', 'This page does not load now. Try again in a moment.')}
        </p>
      ) : null}
      {partition ? (
        <webview
          ref={(element: HTMLElement | null) => {
            // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: Electron makes this element a WebviewTag.
            page.current = element as Electron.WebviewTag | null
          }}
          partition={partition}
          webpreferences={ORCA_BROWSER_PAGE_GUEST_WEB_PREFERENCES_ATTRIBUTE}
          src={url}
          {...MAY_ASK_FOR_WINDOWS}
          className={isBroken ? 'hidden' : 'min-h-0 flex-1'}
          style={passthrough ? { pointerEvents: 'none' } : undefined}
        />
      ) : null}
    </section>
  )
}
