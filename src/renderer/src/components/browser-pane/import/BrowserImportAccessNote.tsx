import { isMac } from '@/app-shell/chrome/app-window-chrome'
import { useTranslate } from '@/i18n/use-translate'
import { LOOK_APP_NAME } from '@/components/looks/look-app-name'
import {
  CHROMIUM_DATA_IMPORT_FAMILIES,
  type BrowserImportSourceOption
} from '@/lib/browser/cookies/browser-data-import-model'
import type { BrowserDataImportSelection } from '#shared/browser/import/browser-data-import-types'

/** What macOS asks during an import from a browser on this Mac, before it asks. */
export function BrowserImportAccessNote({
  source,
  selection
}: {
  source: BrowserImportSourceOption
  selection: BrowserDataImportSelection
}): React.JSX.Element | null {
  const t = useTranslate()
  const needsKey =
    CHROMIUM_DATA_IMPORT_FAMILIES.has(source.browserFamily) &&
    (selection.cookies || selection.passwords)
  if (!isMac || source.machine === 'remote' || !needsKey) {
    return null
  }
  const names = { app: LOOK_APP_NAME, browser: source.browserLabel }
  return (
    <p className="px-2 text-xs text-pretty text-muted-foreground">
      {t(
        'browser.import.keychainNote',
        'macOS may ask for your Mac password, in a window from “security”. The key that opens {{browser}}’s cookies and passwords is in your keychain. Choose Allow, not Always Allow. {{app}} only reads, and changes nothing in {{browser}}.',
        names
      )}
    </p>
  )
}
