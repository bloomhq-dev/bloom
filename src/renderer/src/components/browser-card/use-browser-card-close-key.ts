import { useEffect } from 'react'
import { addAppKeyListener, removeAppKeyListener } from '@/lib/keyboard/app-keyboard-router'
import { getShortcutPlatform } from '@/lib/keyboard/shortcut-platform'
import { useAppStore } from '@/store'
import { appStoreActions } from '@/store/actions'
import { keybindingMatchesAction } from '#shared/keybindings/matching'

const PAGE = '[data-browser-overlay-tab-id][data-live-browser-float="card"]'

/** The close shortcut in the address row closes that page. The chat in front would close otherwise. */
export function useBrowserCardCloseKey(): void {
  useEffect(() => {
    const onKey = (event: KeyboardEvent): void => {
      const tabId =
        event.target instanceof Element
          ? event.target.closest(PAGE)?.getAttribute('data-browser-overlay-tab-id')
          : null
      if (
        tabId &&
        keybindingMatchesAction(
          'tab.close',
          event,
          getShortcutPlatform(),
          useAppStore.getState().keybindings
        )
      ) {
        event.preventDefault()
        event.stopImmediatePropagation()
        if (!event.repeat) {
          appStoreActions.closeBrowserTab(tabId)
        }
      }
    }
    addAppKeyListener('keydown', onKey, { first: true })
    return () => removeAppKeyListener('keydown', onKey)
  }, [])
}
