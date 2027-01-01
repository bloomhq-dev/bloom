import { useCallback, useEffect, useRef, type MouseEvent } from 'react'
import { TERMINAL_PANEL_GROUP_KEY } from '#shared/sidebar-list/sections/group-keys'
import { isFloatingTerminalOwnedByThisWindow } from '@/lib/workspace/ownership/window-ownership-index'
import { useAppStore } from '@/store'
import { appStoreActions } from '@/store/actions'
import { useAppStoreKey } from '@/store/use-app-store-keys'
import { persistFloatingTerminalPanelOpen } from '@/store/workspaces/floating/floating-terminal-panel-view-state'
import {
  selectFloatingVisibleTabCount,
  selectFloatingWorkspaceEnabled
} from '@/store/workspaces/floating/floating-workspace-panel-selector'

// As long as the slide in studio.css.
const SLIDE_MS = 260

/** Whether the terminal showed when it was folded; null after a restart. */
let shownBeforeFold: boolean | null = null

// Not through the toggle event: that moves the focus to where it was before the terminal opened.
function showTerminal(show: boolean): void {
  appStoreActions.setFloatingWorkspacePanelOpen(show)
  persistFloatingTerminalPanelOpen(show)
}

function reopenTerminal(): void {
  const state = useAppStore.getState()
  if (
    selectFloatingWorkspaceEnabled(state) &&
    isFloatingTerminalOwnedByThisWindow() &&
    (shownBeforeFold ?? selectFloatingVisibleTabCount(state) > 0)
  ) {
    showTerminal(true)
  }
}

/** Unfolded with a key, the header keeps the keyboard, or a second press would reach the shell. */
function keepFocus(header: HTMLElement): void {
  const done = new AbortController()
  const { signal } = done
  const stop = (): void => done.abort()
  document.addEventListener(
    'focusin',
    ({ target }) => {
      if (target instanceof Element && target.closest('[data-floating-terminal-panel]')) {
        header.focus({ preventScroll: true })
      }
    },
    { signal }
  )
  document.addEventListener('keydown', stop, { capture: true, signal })
  document.addEventListener('pointerdown', stop, { capture: true, signal })
  window.setTimeout(stop, 1000)
}

/** Folded, the terminal is closed but keeps running, so whatever opens it also unfolds the panel. */
export function useTerminalFold(): {
  folded: boolean
  toggle: (event: MouseEvent<HTMLElement>) => void
  fold: () => void
} {
  const folded = useAppStoreKey('collapsedGroups', (groups) => groups.has(TERMINAL_PANEL_GROUP_KEY))
  const open = useAppStoreKey('floatingWorkspacePanelOpen')
  const closing = useRef<number | null>(null)

  useEffect(() => {
    if (folded && open && closing.current === null) {
      appStoreActions.toggleCollapsedGroup(TERMINAL_PANEL_GROUP_KEY)
    }
  }, [folded, open])

  useEffect(
    () => () => {
      if (closing.current !== null) {
        window.clearTimeout(closing.current)
        closing.current = null
        showTerminal(false)
      }
    },
    []
  )

  const fold = useCallback((): void => {
    shownBeforeFold = open
    if (open) {
      const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches
      closing.current = window.setTimeout(
        () => {
          closing.current = null
          showTerminal(false)
        },
        still ? 0 : SLIDE_MS
      )
    }
    appStoreActions.toggleCollapsedGroup(TERMINAL_PANEL_GROUP_KEY)
  }, [open])

  const toggle = useCallback(
    (event: MouseEvent<HTMLElement>): void => {
      if (closing.current !== null) {
        window.clearTimeout(closing.current)
        closing.current = null
      }
      if (!folded) {
        fold()
        return
      }
      if (event.detail === 0) {
        keepFocus(event.currentTarget)
      }
      reopenTerminal()
      appStoreActions.toggleCollapsedGroup(TERMINAL_PANEL_GROUP_KEY)
    },
    [fold, folded]
  )
  return { folded, toggle, fold }
}
