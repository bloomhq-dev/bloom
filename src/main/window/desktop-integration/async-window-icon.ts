import { access } from 'node:fs/promises'
import type { BrowserWindow } from 'electron'
import standardIcon from '../../../../resources/bloom/icon-light.png?asset'
import { CUSTOM_APP_ICON_ID, normalizeAppIconId } from '#shared/app-lifecycle/identity/app-icon'
import { getCustomAppIconPath } from './custom-app-icon'

const isMac = process.platform === 'darwin'

/** Resolve the window icon path without synchronous fs calls. */
async function resolveAsyncWindowIconPath(value: unknown): Promise<string> {
  if (normalizeAppIconId(value) !== CUSTOM_APP_ICON_ID) {
    return standardIcon
  }
  const customPath = getCustomAppIconPath()
  try {
    await access(customPath)
    return customPath
  } catch {
    return standardIcon
  }
}

/** Apply the configured app icon to a newly created non-macOS window asynchronously. */
export function applyAsyncWindowIcon(window: BrowserWindow, value: unknown): void {
  if (isMac) {
    return
  }
  void resolveAsyncWindowIconPath(value)
    .then((iconPath) => {
      if (!window.isDestroyed()) {
        window.setIcon(iconPath)
      }
    })
    .catch(() => {})
}
