/** Where the window stands in its chat, in the chat pane's own pixels. */
export type LiveBrowserGeometry = { left: number; top: number; width: number; height: number }

/** What a window stays inside; `top` is where the free part begins. */
export type LiveBrowserRoom = { width: number; height: number; top?: number }

type Room = LiveBrowserRoom & { dockHeight: number }

export const LIVE_BROWSER_MIN_WIDTH = 280
export const LIVE_BROWSER_MIN_HEIGHT = 200
/** The space the window keeps to the edges of its chat. */
const EDGE = 8
const TOP = 44
const DEFAULT_MAX_WIDTH = 640
const DEFAULT_MAX_HEIGHT = 480
export const LIVE_BROWSER_GEOMETRY_KEY = 'orca.browser-live-view.geometry'

/** Top right of the chat, above the message box. */
export function defaultLiveBrowserGeometry(room: Room): LiveBrowserGeometry {
  const width = Math.max(
    LIVE_BROWSER_MIN_WIDTH,
    Math.min(DEFAULT_MAX_WIDTH, Math.round(room.width * 0.6))
  )
  const above = room.height - room.dockHeight - TOP - EDGE
  const height = Math.max(LIVE_BROWSER_MIN_HEIGHT, Math.min(DEFAULT_MAX_HEIGHT, Math.round(above)))
  return { left: room.width - width - EDGE * 2, top: TOP, width, height }
}

/** Inside its room, and never smaller than its smallest size unless the room is. */
export function clampLiveBrowserGeometry(
  geometry: LiveBrowserGeometry,
  room: LiveBrowserRoom
): LiveBrowserGeometry {
  const top = (room.top ?? 0) + EDGE
  const width = Math.min(
    Math.max(geometry.width, LIVE_BROWSER_MIN_WIDTH),
    Math.max(0, room.width - EDGE * 2)
  )
  const height = Math.min(
    Math.max(geometry.height, LIVE_BROWSER_MIN_HEIGHT),
    Math.max(0, room.height - top - EDGE)
  )
  return {
    width,
    height,
    left: Math.max(EDGE, Math.min(geometry.left, room.width - width - EDGE)),
    top: Math.max(top, Math.min(geometry.top, room.height - height - EDGE))
  }
}

/** Grows or shrinks from the bottom right corner; the other corner stays where it is. */
export function resizeLiveBrowserGeometry(
  from: LiveBrowserGeometry,
  dx: number,
  dy: number,
  room: LiveBrowserRoom
): LiveBrowserGeometry {
  return {
    ...from,
    width: Math.min(from.width + dx, room.width - from.left - EDGE),
    height: Math.min(from.height + dy, room.height - from.top - EDGE)
  }
}

export function readLiveBrowserGeometry(storageKey: string): LiveBrowserGeometry | null {
  try {
    const saved: unknown = JSON.parse(window.localStorage.getItem(storageKey) ?? 'null')
    if (saved === null || typeof saved !== 'object') {
      return null
    }
    const read = (key: string): number => Number(Reflect.get(saved, key))
    const geometry = {
      left: read('left'),
      top: read('top'),
      width: read('width'),
      height: read('height')
    }
    return Object.values(geometry).every(Number.isFinite) ? geometry : null
  } catch {
    return null
  }
}

export function saveLiveBrowserGeometry(storageKey: string, geometry: LiveBrowserGeometry): void {
  try {
    window.localStorage.setItem(storageKey, JSON.stringify(geometry))
  } catch {
    // Without storage the place lasts until the app closes.
  }
}
