import { KeyRound } from 'lucide-react'
import { isMac } from '@/app-shell/chrome/app-window-chrome'
import { useTranslate } from '@/i18n/use-translate'
import { LOOK_APP_NAME } from '@/components/looks/look-app-name'
import type { BrowserImportSourceOption } from '@/lib/browser/cookies/browser-data-import-model'
import { ImportNote } from './BrowserImportLayout'

const FAMILIES_WITHOUT_KEY = new Set(['firefox', 'safari', 'folder', 'file'])

/** What macOS asks during an import from a browser on this Mac, before it asks. */
export function BrowserImportAccessNote({
  source,
  needsKey
}: {
  source: BrowserImportSourceOption
  needsKey: boolean
}): React.JSX.Element | null {
  const t = useTranslate()
  if (
    !isMac ||
    source.machine === 'remote' ||
    !needsKey ||
    FAMILIES_WITHOUT_KEY.has(source.browserFamily)
  ) {
    return null
  }
  const names = { app: LOOK_APP_NAME, browser: source.browserLabel }
  return (
    <ImportNote icon={KeyRound}>
      {t(
        'browser.import.keychainNote',
        'macOS may ask for your Mac password, in a window from “security”. The key that opens {{browser}}’s cookies and passwords is in your keychain. Choose Allow, not Always Allow. {{app}} only reads, and changes nothing in {{browser}}.',
        names
      )}
    </ImportNote>
  )
}
