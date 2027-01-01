import { useLayoutEffect, useState } from 'react'
import {
  LIVE_BROWSER_MIN_HEIGHT,
  LIVE_BROWSER_MIN_WIDTH,
  type LiveBrowserGeometry,
  type LiveBrowserRoom
} from '../browser-live-view/live-browser-geometry'

export const OWN_BROWSER_GEOMETRY_KEY = 'orca.own-browser-window.geometry'
const MARGIN = 16
const MAX_WIDTH = 720
const MAX_HEIGHT = 560
/** The row of labels stands right above the message box. */
const LABELS = 32

type Room = Required<LiveBrowserRoom>

/** Where the top bar ends: the window buttons of a Mac stand there, and dragging it moves the app. */
function barBottom(): number {
  const bar = document.querySelector('[data-studio-bar], .titlebar')
  return bar ? Math.round(bar.getBoundingClientRect().bottom) : MARGIN * 2
}

/** The whole app under its top bar. */
export function useAppRoom(): Room | null {
  const [room, setRoom] = useState<Room | null>(null)
  useLayoutEffect(() => {
    const measure = (): void => {
      const next = { width: window.innerWidth, height: window.innerHeight, top: barBottom() }
      setRoom((previous) =>
        previous &&
        previous.width === next.width &&
        previous.height === next.height &&
        previous.top === next.top
          ? previous
          : next
      )
    }
    measure()
    window.addEventListener('resize', measure)
    return () => window.removeEventListener('resize', measure)
  }, [])
  return room
}

/** The right edge of the panes, not of the chat: its split may still be closing. */
function panesRight(room: Room): number {
  const panes = document.querySelector('[data-terminal-workbench-container]')
  return panes?.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true })
    ? panes.getBoundingClientRect().right
    : room.width
}

/** Over the right of the chat in front, above the message box. */
export function firstOwnBrowserGeometry(room: Room): LiveBrowserGeometry {
  const docks = Array.from(document.querySelectorAll('[data-native-chat-dock]')).flatMap((dock) => {
    const box = dock.getBoundingClientRect()
    const shown = box.width > 0 && box.height > 0 && dock.checkVisibility({ checkOpacity: true })
    return shown ? [box] : []
  })
  const bottom =
    docks.length > 0 ? Math.min(...docks.map((box) => box.top)) - LABELS : room.height - MARGIN
  const top = room.top + MARGIN
  const width = Math.max(LIVE_BROWSER_MIN_WIDTH, Math.min(MAX_WIDTH, Math.round(room.width * 0.45)))
  const height = Math.max(
    LIVE_BROWSER_MIN_HEIGHT,
    Math.min(MAX_HEIGHT, Math.round(bottom - top - MARGIN))
  )
  return {
    left: Math.round(panesRight(room) - width - MARGIN),
    top: Math.round(top),
    width,
    height
  }
}
