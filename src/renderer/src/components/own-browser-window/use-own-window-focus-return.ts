import { useEffect, useRef } from 'react'
import { addAppKeyListener, removeAppKeyListener } from '@/lib/keyboard/app-keyboard-router'
import { getShortcutPlatform } from '@/lib/keyboard/shortcut-platform'
import { isImeOwnedKeyboardEvent } from '@/lib/text-input/ime/ime-composition-keyboard-event'
import { useAppStore } from '@/store'
import { keybindingMatchesAction } from '#shared/keybindings/matching'
import {
  isInOwnBrowserWindow,
  leaveOwnBrowserWindow
} from '../tab-bar/own-browser-window/own-browser-window-focus'
import { closeOwnBrowserWindow } from '../tab-bar/own-browser-window/own-browser-window-placement'

/** Escape and the close shortcut in the window give the keyboard back to where the person was. Returns that step. */
export function useOwnWindowFocusReturn(): () => void {
  const opener = useRef<HTMLElement | null>(null)
  useEffect(() => {
    const remember = (event: FocusEvent): void => {
      const from = event.relatedTarget
      if (
        isInOwnBrowserWindow(event.target) &&
        from instanceof HTMLElement &&
        from !== document.body &&
        !isInOwnBrowserWindow(from)
      ) {
        opener.current = from
      }
    }
    const onKey = (event: KeyboardEvent): void => {
      if (!isInOwnBrowserWindow(event.target)) {
        return
      }
      const { keybindings } = useAppStore.getState()
      // The chat behind would close otherwise.
      if (keybindingMatchesAction('tab.close', event, getShortcutPlatform(), keybindings)) {
        event.preventDefault()
        event.stopImmediatePropagation()
        closeOwnBrowserWindow()
        leaveOwnBrowserWindow(opener.current)
      }
    }
    const onEscape = (event: KeyboardEvent): void => {
      if (
        event.key === 'Escape' &&
        // On a button it was only the tooltip that took it.
        (!event.defaultPrevented || event.target instanceof HTMLButtonElement) &&
        isInOwnBrowserWindow(event.target) &&
        !isImeOwnedKeyboardEvent(event)
      ) {
        event.preventDefault()
        leaveOwnBrowserWindow(opener.current)
      }
    }
    document.addEventListener('focusin', remember)
    document.addEventListener('keydown', onEscape)
    addAppKeyListener('keydown', onKey, { first: true })
    return () => {
      document.removeEventListener('focusin', remember)
      document.removeEventListener('keydown', onEscape)
      removeAppKeyListener('keydown', onKey)
    }
  }, [])
  return () => leaveOwnBrowserWindow(opener.current)
}
